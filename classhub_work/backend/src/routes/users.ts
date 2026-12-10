import { Router } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool } from '../lib/db';
import { auth, role, AuthRequest } from '../middleware/auth';
import { ensureUsernameSchema } from '../lib/username';
import { randomUUID } from 'crypto';
import { fileTypeFromBuffer } from 'file-type';
import { validate, profileUpdateSchema, changePasswordSchema } from '../lib/validation';
import { validatePasswordPolicy } from '../lib/passwordPolicy';

async function auditLog(userId: string, action: string, metadata: object, ip: string, userAgent: string | undefined) {
  await pool.query(
    'INSERT INTO audit_logs(user_id, action, metadata, ip, user_agent) VALUES($1, $2, $3, $4, $5)',
    [userId, action, JSON.stringify(metadata), ip, userAgent || null]
  );
}

const router = Router();
router.use(auth);
const AVATAR_EXTENSIONS = ['.jpg', '.jpeg', '.png'];
const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png'];
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: 'uploads/',
    filename: (_, f, cb) =>
      cb(null, `avatar-${randomUUID()}${path.extname(f.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_, f, cb) => {
    const extOk = AVATAR_EXTENSIONS.some((x) => f.originalname.toLowerCase().endsWith(x));
    if (!extOk) return cb(new Error('Envie uma imagem JPG ou PNG'));
    cb(null, true);
  },
});

async function validateAvatarMimeType(filePath: string): Promise<boolean> {
  const buffer = await fs.promises.readFile(filePath);
  const type = await fileTypeFromBuffer(buffer);
  return !!(type && AVATAR_MIME_TYPES.includes(type.mime));
}
router.get('/students', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const r = await pool.query(
    `SELECT DISTINCT u.id,u.name,u.email FROM users u JOIN subject_enrollments e ON e.student_id=u.id
     JOIN subjects s ON s.id=e.subject_id WHERE s.professor_id=$1 ORDER BY u.name`, [req.user!.id]
  );
  res.json(r.rows);
});
router.get('/me', async (req: AuthRequest, res) => {
  await ensureUsernameSchema();
  const r = await pool.query(
    'SELECT id,name,username,email,role,avatar_path,course,semester,ra,institution,bio,is_admin FROM users WHERE id=$1',
    [req.user!.id]
  );
  if (!r.rowCount) return res.status(404).json({ message: 'Usuário não encontrado' });
  res.json(r.rows[0]);
});
router.put('/me', validate(profileUpdateSchema), async (req: AuthRequest, res) => {
  const { name, bio, username } = req.body;
  await ensureUsernameSchema();
  if (username !== undefined) {
    const taken = await pool.query('SELECT 1 FROM users WHERE username=$1 AND id<>$2', [
      username,
      req.user!.id,
    ]);
    if (taken.rowCount) return res.status(409).json({ message: 'Este @usuário já está em uso' });
  }
  const sets: string[] = [];
  const values: any[] = [];
  if (name !== undefined) {
    values.push(name);
    sets.push(`name=$${values.length}`);
  }
  if (bio !== undefined) {
    values.push(bio || null);
    sets.push(`bio=$${values.length}`);
  }
  if (username !== undefined) {
    values.push(username);
    sets.push(`username=$${values.length}`);
  }
  if (sets.length === 0) return res.status(400).json({ message: 'Nenhum campo para atualizar' });
  values.push(req.user!.id);
  const updated = await pool.query(
    `UPDATE users SET ${sets.join(', ')} WHERE id=$${values.length} RETURNING id,name,username,email,role,avatar_path,bio`,
    values
  );
  const ip = req.ip || 'unknown';
  const userAgent = req.headers['user-agent'];
  await auditLog(req.user!.id, 'PROFILE_UPDATE', { fields: Object.keys(req.body) }, ip, userAgent);
  res.json(updated.rows[0]);
});
router.put('/password', validate(changePasswordSchema), async (req: AuthRequest, res) => {
  const { currentPassword, newPassword } = req.body;
  const passwordCheck = validatePasswordPolicy(newPassword);
  if (!passwordCheck.valid) {
    return res.status(400).json({ message: passwordCheck.message });
  }
  const r = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.user!.id]);
  if (!r.rowCount || !(await bcrypt.compare(currentPassword, r.rows[0].password_hash)))
    return res.status(401).json({ message: 'Senha atual incorreta' });
  const hash = await bcrypt.hash(newPassword, 10);
  await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [hash, req.user!.id]);
  const ip = req.ip || 'unknown';
  const userAgent = req.headers['user-agent'];
  await auditLog(req.user!.id, 'PASSWORD_CHANGE', {}, ip, userAgent);
  await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1', [req.user!.id]);
  res.json({ ok: true });
});
router.post('/me/avatar', avatarUpload.single('avatar'), async (req, res) => {
  const file = req.file;
  const user = (req as AuthRequest).user;
  if (!user) return res.status(401).json({ message: 'Não autenticado' });
  if (!file) return res.status(400).json({ message: 'Arquivo obrigatório (JPG ou PNG)' });
  const valid = await validateAvatarMimeType(file.path);
  if (!valid) {
    await fs.promises.unlink(file.path).catch(() => {});
    return res.status(400).json({ message: 'Tipo de arquivo não permitido (assinatura inválida)' });
  }
  const previous = await pool.query('SELECT avatar_path FROM users WHERE id=$1', [user.id]);
  const oldPath = previous.rows[0]?.avatar_path;
  const r = await pool.query(
    'UPDATE users SET avatar_path=$1 WHERE id=$2 RETURNING id,name,email,role,avatar_path',
    [file.path.replace(/\\/g, '/'), user.id]
  );
  if (oldPath && oldPath !== r.rows[0].avatar_path) {
    fs.promises.unlink(path.resolve(oldPath)).catch(() => {});
  }
  const ip = req.ip || 'unknown';
  const userAgent = req.headers['user-agent'];
  await auditLog(user.id, 'AVATAR_UPDATE', { filename: file.originalname }, ip, userAgent);
  res.json(r.rows[0]);
});
export default router;
