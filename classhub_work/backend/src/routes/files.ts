import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { pool } from '../lib/db';
import { auth, AuthRequest } from '../middleware/auth';
import { ensureDirectSchema } from '../lib/directSchema';
const router = Router();
router.use(auth);
const uploadDir = path.resolve('uploads');
async function userCanAccessFile(userId: string, filePath: string): Promise<boolean> {
  const asset = filePath.replace(/\\/g, '/');
  const alternatives = [asset, 'uploads/' + asset, 'uploads\\' + asset.replace(/\//g, '\\')];
  const checks = await Promise.all([
    pool.query('SELECT 1 FROM users WHERE avatar_path=ANY($1::text[])', [alternatives]),
    pool.query(`SELECT 1 FROM materials m JOIN subject_members sm ON sm.subject_id=m.subject_id
      WHERE m.file_path=ANY($2::text[]) AND sm.user_id=$1`, [userId, alternatives]),
    pool.query(`SELECT 1 FROM material_versions v JOIN materials m ON m.id=v.material_id
      JOIN subject_members sm ON sm.subject_id=m.subject_id WHERE v.file_path=ANY($2::text[]) AND sm.user_id=$1`, [userId, alternatives]),
    pool.query('SELECT 1 FROM direct_messages WHERE (sender_id=$1 OR recipient_id=$1) AND file_path=ANY($2::text[])', [userId, alternatives]),
    pool.query(`SELECT 1 FROM submissions sub JOIN assignments a ON a.id=sub.assignment_id
      JOIN subjects s ON s.id=a.subject_id LEFT JOIN submission_history h ON h.submission_id=sub.id
      WHERE (sub.student_id=$1 OR s.professor_id=$1)
      AND (sub.file_path=ANY($2::text[]) OR h.file_path=ANY($2::text[]))`, [userId, alternatives]),
  ]);
  return checks.some((c) => c.rowCount && c.rowCount > 0);
}
router.get(/^\/(.+)$/, async (req: AuthRequest, res) => {
  const requestedPath = req.params[0] || '';
  const normalizedPath = requestedPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^uploads\//, '');
  const fullPath = path.resolve(uploadDir, normalizedPath);
  const relative = path.relative(uploadDir, fullPath);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return res.status(403).json({ message: 'Acesso negado' });
  }
  const canAccess = await userCanAccessFile(req.user!.id, normalizedPath);
  if (!canAccess) {
    return res.status(404).json({ message: 'Arquivo não encontrado' });
  }
  if (normalizedPath.startsWith('dm-')) {
    await ensureDirectSchema();
    const stored = await pool.query(
      `SELECT media.mime_type, media.data FROM direct_message_media media
       JOIN direct_messages dm ON dm.id=media.message_id
       WHERE (dm.sender_id=$1 OR dm.recipient_id=$1) AND dm.file_path=ANY($2::text[])`,
      [req.user!.id, [normalizedPath, 'uploads/' + normalizedPath]]
    );
    if (stored.rowCount) {
      const { mime_type, data } = stored.rows[0] as { mime_type: string; data: Buffer };
      const bytes = Buffer.from(data);
      res.setHeader('Content-Type', mime_type);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');
      const ranges = req.range(bytes.length);
      if (ranges === -1) return res.status(416).set('Content-Range', 'bytes */' + bytes.length).end();
      if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) {
        const { start, end } = ranges[0];
        return res.status(206)
          .set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.length)
          .set('Content-Length', String(end - start + 1)).end(bytes.subarray(start, end + 1));
      }
      return res.set('Content-Length', String(bytes.length)).end(bytes);
    }
  }
  const stat = await fs.promises.stat(fullPath).catch(() => null);
  if (!stat?.isFile()) return res.status(404).json({ message: 'Arquivo não encontrado' });
  const ext = path.extname(fullPath).toLowerCase();
  const mimeTypes: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': normalizedPath.startsWith('dm-') ? 'audio/webm' : 'video/webm',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.txt': 'text/plain',
    '.zip': 'application/zip',
  };
  const mimeType = mimeTypes[ext] || 'application/octet-stream';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(fullPath, { cacheControl: false });
});
export default router;