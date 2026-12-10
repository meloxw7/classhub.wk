import { Router } from 'express';
import { pool } from '../lib/db';
import { auth, AuthRequest, role } from '../middleware/auth';
import { ownsSubject } from '../lib/subjectAccess';

const router = Router();
router.use(auth);

router.get('/', async (req: AuthRequest, res) => {
  const r = await pool.query(
    `SELECT s.*,u.name professor_name FROM subjects s LEFT JOIN users u ON u.id=s.professor_id
     JOIN subject_members m ON m.subject_id=s.id WHERE m.user_id=$1 ORDER BY s.name`,
    [req.user!.id]
  );
  res.json(r.rows);
});

router.post('/', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const { name, code } = req.body;
  if (typeof name !== 'string' || !name.trim() || name.length > 160) {
    return res.status(400).json({ message: 'Informe um nome válido para a disciplina.' });
  }
  const r = await pool.query(
    'INSERT INTO subjects(name,code,professor_id) VALUES($1,$2,$3) RETURNING *',
    [name.trim(), code, req.user!.id]
  );
  res.status(201).json(r.rows[0]);
});

router.use('/:id/enrollments', role('PROFESSOR'), async (req: AuthRequest, res, next) => {
  if (!(await ownsSubject(req.params.id, req.user!.id))) {
    return res.status(404).json({ message: 'Disciplina não encontrada.' });
  }
  next();
});

router.get('/:id/enrollments', async (req, res) => {
  const r = await pool.query(
    `SELECT u.id,u.name,u.email FROM subject_enrollments e JOIN users u ON u.id=e.student_id
     WHERE e.subject_id=$1 ORDER BY u.name`, [req.params.id]
  );
  res.json(r.rows);
});

router.post('/:id/enrollments', async (req: AuthRequest, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const r = await pool.query("SELECT id,name,email FROM users WHERE email=$1 AND role='ALUNO'", [email]);
  const student = r.rows[0];
  if (!student) return res.status(404).json({ message: 'Nenhuma conta de aluno encontrada com esse e-mail.' });
  await pool.query(
    `WITH added AS (
       INSERT INTO subject_enrollments(subject_id,student_id) VALUES($1,$2)
       ON CONFLICT DO NOTHING RETURNING subject_id
     )
     INSERT INTO audit_logs(user_id,action,metadata)
     SELECT $3,'ENROLLMENT_ADDED',jsonb_build_object('subjectId',subject_id,'studentId',$2::uuid) FROM added`,
    [req.params.id, student.id, req.user!.id]
  );
  res.status(201).json(student);
});

router.delete('/:id/enrollments/:studentId', async (req: AuthRequest, res) => {
  await pool.query(
    `WITH removed AS (
       DELETE FROM subject_enrollments WHERE subject_id=$1 AND student_id=$2 RETURNING subject_id
     )
     INSERT INTO audit_logs(user_id,action,metadata)
     SELECT $3,'ENROLLMENT_REMOVED',jsonb_build_object('subjectId',subject_id,'studentId',$2::uuid) FROM removed`,
    [req.params.id, req.params.studentId, req.user!.id]
  );
  res.status(204).end();
});

export default router;
