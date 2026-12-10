import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import app from './app';
import { pool } from './lib/db';
import { notifyUsers } from './lib/notify';
import { logger } from './lib/logger';
import { ensureAdminSchema } from './lib/admin';
import { ensureAuthSchema } from './lib/authSchema';
import { ensureQuizSchema } from './lib/quizSchema';
import { verifyRealtimeTicket } from './lib/realtime';
import { canAccessSubject, enrolledStudentIds, ensureSubjectAccessSchema } from './lib/subjectAccess';
import { initRedis, closeRedis } from './lib/rateLimit';
import { wsRateLimit } from './lib/rateLimit';
import { cleanupExpiredTokens, cleanupOldAuditLogs } from './lib/cleanup';
import { sanitizeChatMessage } from './lib/sanitize';
async function eventReminders() {
  try {
    const r = await pool.query(
      "SELECT e.*,s.name subject_name FROM events e LEFT JOIN subjects s ON s.id=e.subject_id WHERE e.reminder_sent_at IS NULL AND e.event_date>NOW() AND e.event_date<=NOW()+INTERVAL '24 hours'"
    );
    if (!r.rows.length) return;
    let allUsers: string[] | null = null;
    for (const e of r.rows) {
      let ids: string[];
      if (e.visibility === 'ALL' && e.subject_id) {
        ids = await enrolledStudentIds(e.subject_id);
      } else if (e.visibility === 'ALL') {
        if (!allUsers) {
          const users = await pool.query('SELECT id FROM users');
          allUsers = users.rows.map((x) => x.id);
        }
        ids = allUsers;
      } else if (e.visibility === 'SELECTED') {
        const t = await pool.query('SELECT user_id FROM event_targets WHERE event_id=$1', [e.id]);
        ids = t.rows.map((x) => x.user_id);
      } else {
        ids = e.author_id ? [e.author_id] : [];
      }
      const when = new Date(e.event_date).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
      });
      if (e.visibility === 'SELECTED' && e.subject_id) {
        const enrolled = new Set(await enrolledStudentIds(e.subject_id));
        ids = ids.filter((id) => enrolled.has(id));
      }
      await notifyUsers(
        ids,
        'Amanhã: ' + e.title,
        `${e.title} está marcado para ${when}${e.subject_name ? ' — ' + e.subject_name : ''}.`,
        'EVENT'
      );
      await pool.query('UPDATE events SET reminder_sent_at=NOW() WHERE id=$1', [e.id]);
    }
    logger.info(`Lembretes de evento enviados: ${r.rows.length}`);
  } catch (error) {
    logger.error({ err: error }, 'Erro nos lembretes de evento');
  }
}
const port = Number(process.env.PORT) || 4000;
const server = http.createServer(app);
server.headersTimeout = 30000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 5000;
const wss = new WebSocketServer({
  server,
  handleProtocols: (protocols) => protocols.has('classhub') ? 'classhub' : false,
});
type ChatEntry = { ws: WebSocket; userId: string; name: string; avatar: string | null };
const chatRooms = new Map<string, Set<ChatEntry>>();
function chatLeave(socket: WebSocket, room: string) {
  const set = chatRooms.get(room);
  if (!set) return;
  for (const entry of [...set]) if (entry.ws === socket) set.delete(entry);
  if (!set.size) chatRooms.delete(room);
}
async function roomRecipients(room: string): Promise<ChatEntry[]> {
  const entries = [...(chatRooms.get(room) ?? [])];
  if (!entries.length || !room.startsWith('subject:')) return entries;
  const allowed = await pool.query('SELECT user_id FROM subject_members WHERE subject_id::text=$1', [room.slice('subject:'.length)])
    .catch(() => ({ rows: [] }));
  const ids = new Set(allowed.rows.map((row) => row.user_id));
  return entries.filter((entry) => ids.has(entry.userId) && chatRooms.get(room)?.has(entry));
}

async function chatBroadcast(room: string, data: string, exclude?: WebSocket) {
  for (const entry of await roomRecipients(room)) {
    if (entry.ws !== exclude && entry.ws.readyState === WebSocket.OPEN) entry.ws.send(data);
  }
}

async function chatPresence(room: string) {
  const entries = await roomRecipients(room);
  const users = new Map(entries.map((entry) => [
    entry.userId, { id: entry.userId, name: entry.name, avatar: entry.avatar },
  ]));
  const data = JSON.stringify({ type: 'presence', users: [...users.values()] });
  for (const entry of entries) if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(data);
}
wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  let user: { id: string; name: string } | null = null;
  let joinedRoom = '';
  let dmRoom = '';
  try {
    const origin = req.headers.origin;
    const allowed = [process.env.CLIENT_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'];
    if (origin && !allowed.includes(origin)) throw new Error('Origem inválida.');
    const [protocol, ticket] = (req.headers['sec-websocket-protocol'] || '').split(',').map((value) => value.trim());
    if (protocol !== 'classhub' || !ticket) throw new Error('Credencial ausente.');
    user = verifyRealtimeTicket(ticket);
  } catch {
    ws.close(4001, 'Não autenticado');
    return;
  }
  function dmRoomKey(a: string, b: string) {
    return 'dm:' + [a, b].sort().join(':');
  }
  ws.on('message', async (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const wsRateLimitResult = await wsRateLimit(user!.id, 30, 60000);
    if (!wsRateLimitResult.allowed) {
      ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded. Slow down.' }));
      return;
    }
    if (msg?.type === 'join' && user) {
      const room = String(msg.subjectId || '');
      if (!room || !(await canAccessSubject(room, user.id).catch(() => false))) {
        ws.send(JSON.stringify({ type: 'error', message: 'Disciplina indisponível.' }));
        return;
      }
      if (joinedRoom) {
        chatLeave(ws, joinedRoom);
        void chatPresence(joinedRoom);
      }
      joinedRoom = 'subject:' + room;
      if (!chatRooms.has(joinedRoom)) chatRooms.set(joinedRoom, new Set());
      let avatar: string | null = null;
      try {
        const a = await pool.query('SELECT avatar_path FROM users WHERE id=$1', [user.id]);
        avatar = a.rows[0]?.avatar_path || null;
      } catch {}
      chatRooms.get(joinedRoom)!.add({ ws, userId: user.id, name: user.name, avatar });
      ws.send(JSON.stringify({ type: 'joined', subjectId: room }));
      void chatPresence(joinedRoom);
      return;
    }
    if (msg?.type === 'dm-join' && user) {
      const partnerId = String(msg.recipientId || '');
      if (!partnerId) return;
      const exists = await pool.query('SELECT 1 FROM users WHERE id=$1', [partnerId]);
      if (!exists.rowCount) return;
      if (dmRoom) chatLeave(ws, dmRoom);
      dmRoom = dmRoomKey(user.id, partnerId);
      if (!chatRooms.has(dmRoom)) chatRooms.set(dmRoom, new Set());
      chatRooms.get(dmRoom)!.add({ ws, userId: user.id, name: user.name, avatar: null });
      ws.send(JSON.stringify({ type: 'dm-joined', partnerId }));
      return;
    }
    if (msg?.type === 'dm-typing' && user && dmRoom) {
      void chatBroadcast(
        dmRoom,
        JSON.stringify({
          type: 'dm-typing',
          userId: user.id,
          userName: user.name,
          typing: !!msg.typing,
        }),
        ws
      );
      return;
    }
    if (msg?.type === 'dm-message' && user && dmRoom) {
      const wsRateLimitResult = await wsRateLimit(user.id, 20, 60000);
      if (!wsRateLimitResult.allowed) {
        ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded. Slow down.' }));
        return;
      }
      const rawContent = String(msg.content || '').trim().slice(0, 2000);
      const recipientId = String(msg.recipientId || '');
      if (!rawContent || !recipientId || dmRoom !== dmRoomKey(user.id, recipientId)) return;
      const content = sanitizeChatMessage(rawContent);
      try {
        const r = await pool.query(
          "INSERT INTO direct_messages(sender_id,recipient_id,type,content) VALUES($1,$2,'TEXT',$3) RETURNING *",
          [user.id, recipientId, content]
        );
        const m = r.rows[0];
        void chatBroadcast(
          dmRoom,
          JSON.stringify({
            type: 'dm-message',
            message: {
              id: m.id,
              senderId: m.sender_id,
              recipientId: m.recipient_id,
              type: m.type,
              content: m.content,
              filePath: m.file_path ? String(m.file_path).replace(/\\/g, '/') : null,
              fileName: m.file_name,
              durationMs: m.duration_ms,
              readAt: m.read_at,
              createdAt: m.created_at,
            },
          })
        );
      } catch (error) {
        logger.error({ err: error }, 'Erro em mensagem direta');
      }
      return;
    }
    if (msg?.type === 'dm-file' && user && dmRoom) {
      const messageId = String(msg.messageId || '');
      if (!messageId) return;
      try {
        const r = await pool.query('SELECT * FROM direct_messages WHERE id=$1 AND sender_id=$2', [
          messageId,
          user.id,
        ]);
        if (!r.rowCount) return;
        const m = r.rows[0];
        if (dmRoom !== dmRoomKey(user.id, m.recipient_id)) return;
        void chatBroadcast(
          dmRoom,
          JSON.stringify({
            type: 'dm-message',
            message: {
              id: m.id,
              senderId: m.sender_id,
              recipientId: m.recipient_id,
              type: m.type,
              content: m.content,
              filePath: m.file_path ? String(m.file_path).replace(/\\/g, '/') : null,
              fileName: m.file_name,
              durationMs: m.duration_ms,
              readAt: m.read_at,
              createdAt: m.created_at,
            },
          })
        );
      } catch (error) {
        logger.error({ err: error }, 'Erro ao transmitir mídia de mensagem direta');
      }
      return;
    }
    if (msg?.type === 'message' && user && joinedRoom) {
      const wsRateLimitResult = await wsRateLimit(user.id, 30, 60000);
      if (!wsRateLimitResult.allowed) {
        ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded. Slow down.' }));
        return;
      }
      const rawContent = String(msg.content || '').trim().slice(0, 1000);
      if (!rawContent) return;
      const content = sanitizeChatMessage(rawContent);
      const room = joinedRoom;
      if (!(await canAccessSubject(room.slice('subject:'.length), user.id).catch(() => false))) return;
      const self = [...(chatRooms.get(room) || [])].find((e) => e.ws === ws);
      try {
        const r = await pool.query(
          'INSERT INTO chat_messages(subject_id,user_id,content) VALUES($1,$2,$3) RETURNING id,created_at',
          [room.replace('subject:', ''), user.id, content]
        );
        void chatBroadcast(
          room,
          JSON.stringify({
            type: 'message',
            id: r.rows[0].id,
            subjectId: room.replace('subject:', ''),
            content,
            userName: user.name,
            userId: user.id,
            user_name: user.name,
            user_id: user.id,
            avatar: self?.avatar || null,
            avatar_path: self?.avatar || null,
            createdAt: r.rows[0].created_at,
            created_at: r.rows[0].created_at,
          })
        );
      } catch (error) {
        logger.error({ err: error }, 'Erro no chat');
      }
      return;
    }
    if (msg?.type === 'typing' && user && joinedRoom &&
        await canAccessSubject(joinedRoom.slice('subject:'.length), user.id).catch(() => false)) {
      void chatBroadcast(
        joinedRoom,
        JSON.stringify({
          type: 'typing',
          userId: user.id,
          userName: user.name,
          typing: !!msg.typing,
        }),
        ws
      );
      return;
    }
  });
  ws.on('close', () => {
    if (joinedRoom) {
      const room = joinedRoom;
      chatLeave(ws, room);
      void chatPresence(room);
    }
    if (dmRoom) chatLeave(ws, dmRoom);
  });
  ws.on('error', () => {});
});
async function start() {
  await ensureAuthSchema();
  await ensureQuizSchema();
  await ensureSubjectAccessSchema();
  server.listen(port, async () => {
    logger.info(`ClassHub API em http://localhost:${port}`);
    if (!process.env.AI_API_KEY)
      logger.warn(
        'Lumi (tutor IA) desativada: crie uma chave gratuita em https://aistudio.google.com, defina AI_API_KEY no .env do backend e reinicie.'
      );
    await initRedis();
    ensureAdminSchema()
      .then(() => logger.info('Conta de administrador verificada'))
      .catch((error) => logger.error({ err: error }, 'Falha ao preparar conta de administrador'));
    eventReminders();
    setInterval(eventReminders, 30 * 60 * 1000);
    setInterval(cleanupExpiredTokens, 60 * 60 * 1000);
    setInterval(cleanupOldAuditLogs, 24 * 60 * 60 * 1000);
  });
}

start().catch((error) => {
  logger.error({ err: error }, 'Falha ao inicializar o esquema do banco');
  process.exit(1);
});

async function shutdown() {
  logger.info('Encerrando servidor...');
  await closeRedis();
  await pool.end();
  server.close(() => {
    logger.info('Servidor encerrado');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
