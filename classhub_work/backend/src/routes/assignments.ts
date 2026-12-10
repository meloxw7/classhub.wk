import { Router } from 'express';
import multer from 'multer';
import { unlink } from 'node:fs/promises';
import { enrolledStudentIds, ownsSubject } from '../lib/subjectAccess';
import { isUserAdmin } from '../lib/admin';
import { pool } from '../lib/db';
import { auth, AuthRequest, role, roleOrAdmin } from '../middleware/auth';
import { notifyUsers } from '../lib/notify';
const router = Router();
router.use(auth);
const upload = multer({ dest: 'uploads/', limits: { fileSize: 50 * 1024 * 1024 } });
router.get('/', async (req: AuthRequest, res) => {
  const r = await pool.query(
    `SELECT a.*,s.name subject_name,sub.id submission_id,sub.version submission_version,sub.file_name,sub.score,sub.feedback,sub.submitted_at,(SELECT COUNT(*) FROM submissions x WHERE x.assignment_id=a.id)::int submission_count,(SELECT COUNT(*) FROM submissions y WHERE y.assignment_id=a.id AND y.score IS NULL)::int pending_grading FROM assignments a JOIN subjects s ON s.id=a.subject_id LEFT JOIN submissions sub ON sub.assignment_id=a.id AND sub.student_id=$1 WHERE EXISTS (SELECT 1 FROM subject_members m WHERE m.subject_id=a.subject_id AND m.user_id=$1) ORDER BY due_date`,
    [req.user!.id]
  );
  res.json(r.rows);
});
router.post('/', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const { subjectId, title, description, dueDate, maxScore } = req.body;
  if (!subjectId || !title || !dueDate || (maxScore !== undefined && (!Number.isFinite(Number(maxScore)) || Number(maxScore) <= 0)))
    return res.status(400).json({ message: 'Campos obrigatórios' });
  if (!(await ownsSubject(subjectId, req.user!.id))) return res.status(404).json({ message: 'Disciplina não encontrada.' });
  const r = await pool.query(
    'INSERT INTO assignments(subject_id,title,description,due_date,max_score) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [subjectId, title, description || '', dueDate, maxScore || 10]
  );
  const assignment = r.rows[0];
  await pool.query(
    'INSERT INTO events(subject_id,title,description,event_date,type,color,source_assignment_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [subjectId, title, description || '', dueDate, 'TRABALHO', '#f59e0b', assignment.id]
  );
  await notifyUsers(
    await enrolledStudentIds(subjectId),
    'Novo trabalho',
    `${title} foi criado. Entrega: ${new Date(dueDate).toLocaleString('pt-BR')}`,
    'ASSIGNMENT'
  );
  res.status(201).json(assignment);
});
router.delete('/:id', roleOrAdmin('PROFESSOR'), async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const r = await pool.query(
    `WITH removed AS (
       DELETE FROM assignments a USING subjects s WHERE a.id::text=$1 AND a.subject_id=s.id
         AND (s.professor_id=$2 OR $3::boolean) RETURNING a.id
     )
     INSERT INTO audit_logs(user_id,action,metadata)
     SELECT $2,'ASSIGNMENT_DELETED',jsonb_build_object('assignmentId',id) FROM removed`,
    [req.params.id, userId, await isUserAdmin(userId)]
  );
  if (!r.rowCount) return res.status(404).json({ message: 'Trabalho não encontrado.' });
  res.status(204).end();
});

router.get('/:id/submissions', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const work = await pool.query(
    'SELECT 1 FROM assignments a JOIN subjects s ON s.id=a.subject_id WHERE a.id::text=$1 AND s.professor_id=$2',
    [req.params.id, req.user!.id]
  );
  if (!work.rowCount) return res.status(404).json({ message: 'Trabalho não encontrado.' });
  const r = await pool.query(
    `SELECT sub.*,u.name student_name,u.email FROM submissions sub JOIN users u ON u.id=sub.student_id
     WHERE sub.assignment_id=$1 ORDER BY sub.submitted_at DESC`, [req.params.id]
  );
  res.json(r.rows);
});

router.patch('/submissions/:id', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const { score, feedback, version = 1 } = req.body;
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || !Number.isInteger(version) || version < 1) {
    return res.status(400).json({ message: 'Informe uma nota e versão válidas.' });
  }
  const check = await pool.query(
    `SELECT a.max_score,sub.version FROM submissions sub JOIN assignments a ON a.id=sub.assignment_id
     JOIN subjects s ON s.id=a.subject_id WHERE sub.id::text=$1 AND s.professor_id=$2`, [req.params.id, req.user!.id]
  );
  const submission = check.rows[0];
  if (!submission) return res.status(404).json({ message: 'Entrega não encontrada.' });
  if (score > Number(submission.max_score)) return res.status(400).json({ message: 'A nota excede o máximo do trabalho.' });
  if (version !== submission.version) return res.status(409).json({ message: 'O aluno reenviou o trabalho. Abra a versão atual antes de corrigir.' });
  const r = await pool.query(
    `WITH graded AS (
       UPDATE submissions sub SET score=$1,feedback=$2 FROM assignments a,subjects s
       WHERE sub.id::text=$3 AND sub.version=$4 AND a.id=sub.assignment_id
         AND s.id=a.subject_id AND s.professor_id=$5 AND $1<=a.max_score
       RETURNING sub.*
     ), audit AS (
       INSERT INTO audit_logs(user_id,action,metadata)
       SELECT $5,'SUBMISSION_GRADED',jsonb_build_object('submissionId',id,'version',version,'score',score) FROM graded
     ) SELECT * FROM graded`,
    [score, typeof feedback === 'string' ? feedback : '', req.params.id, version, req.user!.id]
  );
  if (!r.rowCount) return res.status(409).json({ message: 'A entrega mudou. Atualize a correção.' });
  await notifyUsers([r.rows[0].student_id], 'Trabalho corrigido', 'Seu professor publicou uma nota ou feedback.', 'GRADE');
  res.json(r.rows[0]);
});

router.get('/submissions/:id/history', async (req: AuthRequest, res) => {
  const submission = await pool.query(
    `SELECT sub.id,sub.student_id,s.professor_id FROM submissions sub JOIN assignments a ON a.id=sub.assignment_id
     JOIN subjects s ON s.id=a.subject_id WHERE sub.id::text=$1 AND (sub.student_id=$2 OR s.professor_id=$2)`,
    [req.params.id, req.user!.id]
  );
  if (!submission.rowCount) return res.status(404).json({ message: 'Entrega não encontrada.' });
  const r = await pool.query('SELECT * FROM submission_history WHERE submission_id=$1 ORDER BY version DESC', [req.params.id]);
  res.json(r.rows);
});

router.post('/:id/submit', role('ALUNO'), upload.single('file'), async (req: AuthRequest, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ message: 'Arquivo obrigatório.' });
  let retained = false;
  try {
    if (file.size === 0) return res.status(400).json({ message: 'O arquivo selecionado não pode estar vazio.' });
    if (!/\.(pdf|docx|zip|mp4|png|jpe?g)$/i.test(file.originalname)) {
      return res.status(400).json({ message: 'Formato não permitido.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const access = await client.query(
        `SELECT a.id FROM assignments a JOIN subject_enrollments e ON e.subject_id=a.subject_id
         WHERE a.id::text=$1 AND e.student_id=$2 FOR UPDATE OF a, e`, [req.params.id, req.user!.id]
      );
      if (!access.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'Trabalho não encontrado.' });
      }
      await client.query(
        `INSERT INTO submission_history(submission_id,version,file_path,file_name,file_size,score,feedback,submitted_at)
         SELECT id,version,file_path,file_name,file_size,score,feedback,submitted_at
         FROM submissions WHERE assignment_id=$1 AND student_id=$2 FOR UPDATE`, [req.params.id, req.user!.id]
      );
      const r = await client.query(
        `INSERT INTO submissions(assignment_id,student_id,file_path,file_name,file_size) VALUES($1,$2,$3,$4,$5)
         ON CONFLICT(assignment_id,student_id) DO UPDATE SET file_path=EXCLUDED.file_path,file_name=EXCLUDED.file_name,
           file_size=EXCLUDED.file_size,submitted_at=NOW(),version=submissions.version+1,score=NULL,feedback=NULL
         RETURNING *`, [req.params.id, req.user!.id, file.path, file.originalname, file.size]
      );
      await client.query('COMMIT');
      retained = true;
      res.status(201).json(r.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    if (!retained) await unlink(file.path).catch(() => {});
  }
});

export default router;
