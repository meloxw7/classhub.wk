import { canAccessSubject } from '../lib/subjectAccess';
import { Router } from 'express';
import { pool } from '../lib/db';
import { auth, AuthRequest, role } from '../middleware/auth';
const router = Router();
router.use(auth);
router.get('/', async (req: AuthRequest, res) => {
  const r = await pool.query(
    'SELECT r.*,s.name subject_name,u.name creator_name,(SELECT COUNT(*) FROM study_posts p WHERE p.room_id=r.id) post_count FROM study_rooms r JOIN subjects s ON s.id=r.subject_id LEFT JOIN users u ON u.id=r.created_by JOIN subject_members sm ON sm.subject_id=r.subject_id WHERE sm.user_id=$1 ORDER BY r.created_at DESC', [req.user!.id]
  );
  res.json(r.rows);
});
router.post('/', role('PROFESSOR', 'ALUNO'), async (req: AuthRequest, res) => {
  const { subjectId, name, description } = req.body;
  if (!(await canAccessSubject(subjectId, req.user!.id))) return res.status(404).json({ message: 'Disciplina não encontrada.' });
  const r = await pool.query(
    'INSERT INTO study_rooms(subject_id,name,description,created_by) VALUES($1,$2,$3,$4) RETURNING *',
    [subjectId, name, description || '', req.user!.id]
  );
  res.status(201).json(r.rows[0]);
});
router.use('/:id/posts', async (req: AuthRequest, res, next) => {
  const room = await pool.query(
    'SELECT 1 FROM study_rooms r JOIN subject_members m ON m.subject_id=r.subject_id WHERE r.id::text=$1 AND m.user_id=$2',
    [req.params.id, req.user!.id]
  );
  if (!room.rowCount) return res.status(404).json({ message: 'Sala não encontrada.' });
  next();
});
router.get('/:id/posts', async (req: AuthRequest, res) => {
  const r = await pool.query(
    'SELECT p.*,u.name author_name FROM study_posts p LEFT JOIN users u ON u.id=p.author_id WHERE room_id=$1 ORDER BY p.created_at ASC',
    [req.params.id]
  );
  res.json(r.rows);
});
router.post('/:id/posts', async (req: AuthRequest, res) => {
  const { content, link } = req.body;
  if (!content) return res.status(400).json({ message: 'Mensagem obrigatória' });
  const r = await pool.query(
    'INSERT INTO study_posts(room_id,author_id,content,link) VALUES($1,$2,$3,$4) RETURNING *',
    [req.params.id, req.user!.id, content, link || null]
  );
  res.status(201).json(r.rows[0]);
});
export default router;
