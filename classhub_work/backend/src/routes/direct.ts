import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { pool } from '../lib/db';
import { auth, AuthRequest } from '../middleware/auth';
import { logger } from '../lib/logger';
import { randomUUID } from 'crypto';
import { fileTypeFromBuffer } from 'file-type';
import { ensureDirectSchema } from '../lib/directSchema';
const router = Router();
router.use(auth);
router.use((_req, res, next) => {
  ensureDirectSchema().then(next).catch((error) => {
    logger.error({ err: error }, 'Falha ao preparar tabelas de mensagens diretas');
    res.status(500).json({ message: 'Mensagens diretas indisponíveis' });
  });
});
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png'];
const AUDIO_EXTENSIONS = ['.webm', '.ogg', '.mp3', '.m4a', '.wav'];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, f, cb) => {
    const type = String((req as AuthRequest).body?.type || '').toUpperCase();
    const ext = f.originalname.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || '';
    if (type === 'IMAGE') {
      if (!IMAGE_EXTENSIONS.includes(ext))
        return cb(new Error('Imagem: envie JPG ou PNG'));
      return cb(null, true);
    }
    if (type === 'AUDIO') {
      if (!AUDIO_EXTENSIONS.includes(ext)) return cb(new Error('Áudio: formato não suportado'));
      return cb(null, true);
    }
    cb(null, true);
  },
});
function validMedia(type: string, originalName: string) {
  const ext = originalName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || '';
  if (type === 'IMAGE') return IMAGE_EXTENSIONS.includes(ext);
  if (type === 'AUDIO') return AUDIO_EXTENSIONS.includes(ext);
  return false;
}
function mediaMimeType(type: string, extension: string, detected?: string): string | undefined {
  if (type === 'IMAGE') return detected === 'image/jpeg' || detected === 'image/png' ? detected : undefined;
  if (extension === '.webm' && (detected === 'video/webm' || detected === 'audio/webm')) return 'audio/webm';
  if (extension === '.m4a' && (detected === 'video/mp4' || detected === 'audio/mp4' || detected === 'audio/x-m4a')) return 'audio/mp4';
  if (extension === '.ogg' && (detected === 'audio/ogg' || detected === 'application/ogg')) return 'audio/ogg';
  if (extension === '.wav' && (detected === 'audio/wav' || detected === 'audio/x-wav')) return 'audio/wav';
  if (extension === '.mp3' && detected === 'audio/mpeg') return detected;
  return undefined;
}
async function assertPartner(me: string, partner: string) {
  if (partner === me) throw { status: 400, message: 'Você não pode conversar consigo mesmo' };
  const r = await pool.query(
    'SELECT id,name,username,avatar_path,role FROM users WHERE id=$1',
    [partner]
  );
  if (!r.rowCount) throw { status: 404, message: 'Usuário não encontrado' };
  return r.rows[0];
}
function toMessage(row: any) {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    type: row.type,
    content: row.content,
    filePath: row.file_path ? String(row.file_path).replace(/\\/g, '/') : null,
    fileName: row.file_name,
    durationMs: row.duration_ms,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}
router.get('/conversations', async (req: AuthRequest, res) => {
  const me = req.user!.id;
  const r = await pool.query(
    `WITH conv AS (
       SELECT CASE WHEN sender_id=$1 THEN recipient_id ELSE sender_id END partner_id, *
       FROM direct_messages WHERE sender_id=$1 OR recipient_id=$1
     )
     SELECT partner_id,id,sender_id,recipient_id,type,content,file_path,file_name,duration_ms,read_at,created_at,
       (SELECT COUNT(*)::int FROM direct_messages d WHERE d.sender_id=partner_id AND d.recipient_id=$1 AND d.read_at IS NULL) unread
     FROM conv c
     WHERE created_at = (SELECT MAX(created_at) FROM conv c2 WHERE c2.partner_id=c.partner_id)
     ORDER BY created_at DESC`,
    [me]
  );
  const partnerIds = r.rows.map((row: any) => row.partner_id);
  const users = partnerIds.length
    ? await pool.query(
        `SELECT id,name,username,avatar_path,role FROM users WHERE id = ANY($1::uuid[])`,
        [partnerIds]
      )
    : { rows: [] };
  const userMap = new Map<string, any>();
  for (const u of users.rows) userMap.set(u.id, u);
  res.json(
    r.rows.map((row: any) => {
      const partner = userMap.get(row.partner_id) || {};
      return {
        partner: {
          id: row.partner_id,
          name: partner.name || '?',
          username: partner.username || null,
          avatar_path: partner.avatar_path,
          role: partner.role,
        },
        lastMessage: toMessage(row),
        unread: Number(row.unread),
      };
    })
  );
});
router.get('/:partnerId', async (req: AuthRequest, res) => {
  const me = req.user!.id;
  const partnerId = String(req.params.partnerId);
  try {
    const partner = await assertPartner(me, partnerId);
    const r = await pool.query(
      `SELECT * FROM direct_messages
       WHERE (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1)
       ORDER BY created_at DESC LIMIT 300`,
      [me, partnerId]
    );
    await pool.query(
      'UPDATE direct_messages SET read_at=NOW() WHERE recipient_id=$1 AND sender_id=$2 AND read_at IS NULL',
      [me, partnerId]
    );
    res.json({
      partner,
      messages: r.rows.reverse().map(toMessage),
    });
  } catch (error: any) {
    res.status(error?.status || 400).json({ message: error?.message || 'Erro inesperado' });
  }
});
router.patch('/:partnerId/read', async (req: AuthRequest, res) => {
  const me = req.user!.id;
  const partnerId = String(req.params.partnerId);
  if (partnerId === me)
    return res.status(400).json({ message: 'Parceiro inválido' });
  const r = await pool.query(
    'UPDATE direct_messages SET read_at=NOW() WHERE recipient_id=$1 AND sender_id=$2 AND read_at IS NULL RETURNING id',
    [me, partnerId]
  );
  res.json({ ok: true, marked: r.rowCount });
});
router.post('/upload', upload.single('file'), async (req: AuthRequest, res) => {
  const file = req.file;
  const { recipientId, type, durationMs } = req.body || {};
  const me = req.user!.id;
  if (!file) return res.status(400).json({ message: 'Arquivo obrigatório' });
  try {
    const partner = await assertPartner(me, String(recipientId || ''));
    const mediaType = String(type).toUpperCase();
    if (!validMedia(mediaType, file.originalname)) {
      return res.status(400).json({ message: 'Tipo ou formato de mídia inválido' });
    }
    const extension = path.extname(file.originalname).toLowerCase();
    const detected = await fileTypeFromBuffer(file.buffer);
    const mimeType = mediaMimeType(mediaType, extension, detected?.mime);
    if (!mimeType) return res.status(400).json({ message: 'Conteúdo de mídia inválido' });
    const r = await pool.query(
      `WITH message AS (
         INSERT INTO direct_messages(sender_id,recipient_id,type,content,file_path,file_name,file_size,duration_ms)
         VALUES($1,$2,$3,'',$4,$5,$6,$7) RETURNING *
       ), media AS (
         INSERT INTO direct_message_media(message_id,mime_type,data)
         SELECT id,$8,$9 FROM message RETURNING message_id
       ) SELECT message.* FROM message JOIN media ON media.message_id=message.id`,
      [
        me,
        partner.id,
        mediaType,
        'uploads/dm-' + randomUUID() + extension,
        file.originalname,
        file.size,
        Number(durationMs) || null,
        mimeType,
        file.buffer,
      ]
    );
    res.status(201).json(toMessage(r.rows[0]));
  } catch (error: any) {
    res.status(error?.status || 400).json({ message: error?.message || 'Erro inesperado' });
  }
});
export default router;
