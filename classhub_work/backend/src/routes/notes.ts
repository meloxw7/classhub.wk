import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { canAccessSubject } from '../lib/subjectAccess';
import { pool } from '../lib/db';
import { auth, AuthRequest } from '../middleware/auth';
const router = Router();
router.use(auth);
router.use('/:subjectId', async (req: AuthRequest, res, next) => {
  if (!(await canAccessSubject(req.params.subjectId, req.user!.id))) {
    return res.status(404).json({ message: 'Disciplina não encontrada.' });
  }
  next();
});
router.get('/:subjectId/pdf', async (req: AuthRequest, res) => {
  const result = await pool.query<{ name: string; content: string }>(
    "SELECT s.name, COALESCE(n.content, '') content FROM subjects s LEFT JOIN notes n ON n.subject_id=s.id AND n.user_id=$1 WHERE s.id::text=$2",
    [req.user!.id, req.params.subjectId]
  );
  const note = result.rows[0];
  if (!note) return res.status(404).json({ message: 'Disciplina não encontrada.' });

  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'ClassHub — ' + note.name } });
  res.type('application/pdf').attachment('classhub-anotacoes.pdf').set('Cache-Control', 'private, no-store');
  doc.pipe(res);
  doc.fontSize(20).text(note.name).moveDown(0.5);
  doc.fontSize(10).text(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife' }).format(new Date())).moveDown(1);
  doc.fontSize(12).text(note.content || 'Sem anotações.');
  doc.end();
});
router.get('/:subjectId', async (req: AuthRequest, res) => {
  const r = await pool.query('SELECT * FROM notes WHERE user_id=$1 AND subject_id=$2', [
    req.user!.id,
    req.params.subjectId,
  ]);
  res.json(r.rows[0] || { content: '' });
});
router.put('/:subjectId', async (req: AuthRequest, res) => {
  const { content, baseUpdatedAt } = req.body;
  if (typeof content !== 'string' || (baseUpdatedAt !== undefined && baseUpdatedAt !== null
    && (typeof baseUpdatedAt !== 'string' || Number.isNaN(Date.parse(baseUpdatedAt))))) {
    return res.status(400).json({ message: 'Dados de anotação inválidos.' });
  }
  const r = await pool.query(
    "INSERT INTO notes(user_id,subject_id,content) VALUES($1,$2,$3) ON CONFLICT(user_id,subject_id) DO UPDATE SET content=EXCLUDED.content,updated_at=NOW() WHERE $4::boolean OR date_trunc('milliseconds', notes.updated_at) = $5::timestamptz RETURNING *",
    [req.user!.id, req.params.subjectId, content, baseUpdatedAt === undefined, baseUpdatedAt ?? null]
  );
  if (!r.rowCount) {
    const current = await pool.query('SELECT content,updated_at FROM notes WHERE user_id=$1 AND subject_id=$2', [
      req.user!.id, req.params.subjectId,
    ]);
    return res.status(409).json(current.rows[0] || { content: '', updated_at: null });
  }
  res.json(r.rows[0]);
});
export default router;
