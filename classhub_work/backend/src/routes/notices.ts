import { Router } from 'express';
import { pool } from '../lib/db';
import { auth, AuthRequest, role } from '../middleware/auth';
import { notifyUsers } from '../lib/notify';
import { enrolledStudentIds, ownsSubject } from '../lib/subjectAccess';
import { isUserAdmin } from '../lib/admin';
import { sanitizeNotificationContent } from '../lib/sanitize';
import { validate, noticeCreateSchema } from '../lib/validation';

const router = Router();
router.use(auth);
router.get('/', async (req: AuthRequest, res) => {
  const r = await pool.query(
    'SELECT n.*,s.name subject_name,u.name author_name FROM notices n LEFT JOIN subjects s ON s.id=n.subject_id LEFT JOIN users u ON u.id=n.author_id WHERE n.subject_id IS NULL OR EXISTS(SELECT 1 FROM subject_members sm WHERE sm.subject_id=n.subject_id AND sm.user_id=$1) ORDER BY pinned DESC,created_at DESC', [req.user!.id]
  );
  res.json(r.rows);
});
router.post('/', role('PROFESSOR'), validate(noticeCreateSchema), async (req: AuthRequest, res) => {
  const { subjectId, title, content, pinned } = req.body;
  if (!(await ownsSubject(subjectId, req.user!.id))) return res.status(404).json({ message: 'Disciplina não encontrada.' });
  const sanitizedContent = sanitizeNotificationContent(content);
  const r = await pool.query(
    'INSERT INTO notices(subject_id,author_id,title,content,pinned) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [subjectId, req.user!.id, title, sanitizedContent, !!pinned]
  );
  await notifyUsers(await enrolledStudentIds(subjectId), 'Novo aviso', title, 'NOTICE');
  res.status(201).json(r.rows[0]);
});
router.delete('/:id', async (req: AuthRequest, res) => {
  const admin = await isUserAdmin(req.user!.id);
  const r = await pool.query(
    `WITH removed AS (
       DELETE FROM notices WHERE id::text=$1 AND (author_id=$2 OR $3::boolean) RETURNING id
     ) INSERT INTO audit_logs(user_id,action,metadata)
       SELECT $2,'NOTICE_DELETED',jsonb_build_object('id',id) FROM removed`,
    [req.params.id, req.user!.id, admin]
  );
  if (!r.rowCount) return res.status(404).json({ message: 'Aviso não encontrado' });
  res.json({ ok: true });
});
export default router;
