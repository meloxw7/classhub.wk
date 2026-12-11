import { z } from 'zod';
import { Router } from 'express';
import { pool } from '../lib/db';
import { auth, role, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(auth);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const gradeFilters = z.object({
  subjectId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  status: z.enum(['pending', 'graded', 'missing']).optional(),
}).refine(({ from, to }) => !from || !to || from <= to);

async function professorGrades(uid: string, filters: z.infer<typeof gradeFilters>) {
  return pool.query<{
    student_id: string; name: string; email: string;
    subject_id: string; subject: string; total: number; submitted: number; graded: number; avg: number | null;
  }>(
    `WITH totals AS (
      SELECT u.id AS student_id, u.name, u.email, s.id AS subject_id, s.name AS subject,
             COUNT(a.id)::int AS total, COUNT(sub.id)::int AS submitted, COUNT(sub.score)::int AS graded,
             AVG(sub.score / NULLIF(a.max_score,0) * 10)::float AS avg
      FROM subjects s JOIN subject_enrollments e ON e.subject_id=s.id JOIN users u ON u.id=e.student_id
      LEFT JOIN assignments a ON a.subject_id=s.id
        AND ($3::date IS NULL OR a.due_date >= ($3::date::timestamp AT TIME ZONE 'America/Recife'))
        AND ($4::date IS NULL OR a.due_date < (($4::date + 1)::timestamp AT TIME ZONE 'America/Recife'))
      LEFT JOIN submissions sub ON sub.assignment_id=a.id AND sub.student_id=u.id
      WHERE s.professor_id=$1 AND ($2::uuid IS NULL OR s.id=$2)
      GROUP BY s.id,u.id
    )
    SELECT * FROM totals
    WHERE $5::text IS NULL
      OR ($5='pending' AND submitted > graded)
      OR ($5='graded' AND graded > 0)
      OR ($5='missing' AND total > submitted)
    ORDER BY name, subject, student_id, subject_id`,
    [uid, filters.subjectId ?? null, filters.from ?? null, filters.to ?? null, filters.status ?? null]
  );
}

router.get('/export', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const filters = gradeFilters.safeParse(req.query);
  if (!filters.success) return res.status(400).json({ message: 'Filtros ou período inválidos.' });
  const result = await professorGrades(req.user!.id, filters.data);
  function csvField(value: string): string {
    const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  const lines = ['Aluno;Email;Disciplina;Entregas;Corrigidas;Media (0-10)'];
  for (const row of result.rows) {
    lines.push([csvField(row.name),csvField(row.email),csvField(row.subject),row.submitted,row.graded,
      row.avg === null ? '' : round1(row.avg)].join(';'));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="boletim-classhub.csv"');
  res.send('\ufeff' + lines.join('\r\n'));
});

router.get('/', async (req: AuthRequest, res) => {
  const uid = req.user!.id;
  const subjects = await pool.query(
    'SELECT s.id,s.name,s.code FROM subjects s JOIN subject_members m ON m.subject_id=s.id WHERE m.user_id=$1 ORDER BY s.name',
    [uid]
  );

  if (req.user!.role === 'ALUNO') {
    const [assignments, progress] = await Promise.all([
      pool.query(
        `SELECT a.id, a.subject_id, a.title, a.due_date, a.max_score, s.score, s.feedback, s.submitted_at
         FROM assignments a
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $1
         WHERE EXISTS (SELECT 1 FROM subject_enrollments e WHERE e.subject_id=a.subject_id AND e.student_id=$1)
         ORDER BY a.due_date`,
        [uid]
      ),
      pool.query(
        `SELECT m.subject_id,
                COUNT(*)::int total,
                COUNT(mp.user_id)::int done
         FROM materials m
         LEFT JOIN material_progress mp ON mp.material_id = m.id AND mp.user_id = $1 AND mp.completed
         WHERE EXISTS (SELECT 1 FROM subject_enrollments e WHERE e.subject_id=m.subject_id AND e.student_id=$1)
         GROUP BY m.subject_id`,
        [uid]
      ),
    ]);

    const progMap = new Map(progress.rows.map((r: any) => [r.subject_id, r]));
    const now = Date.now();

    const subjectsOut = subjects.rows.map((s: any) => {
      const list = assignments.rows.filter((a: any) => a.subject_id === s.id);
      const graded = list.filter(
        (a: any) => a.score !== null && a.score !== undefined && a.max_score
      );
      const avg = graded.length
        ? round1(
            graded.reduce(
              (acc: number, a: any) => acc + (Number(a.score) / Number(a.max_score || 10)) * 10,
              0
            ) / graded.length
          )
        : null;
      const prog = progMap.get(s.id) || { total: 0, done: 0 };
      return {
        id: s.id,
        name: s.name,
        code: s.code,
        avg,
        progress: { done: prog.done, total: prog.total, pct: prog.total ? Math.round((prog.done / prog.total) * 100) : null },
        assignments: list.map((a: any) => ({
          id: a.id,
          title: a.title,
          dueDate: a.due_date,
          maxScore: Number(a.max_score || 10),
          score: a.score !== null && a.score !== undefined ? Number(a.score) : null,
          submittedAt: a.submitted_at,
          feedback: a.feedback,
          status: a.submitted_at
            ? a.score !== null && a.score !== undefined
              ? 'GRADED'
              : 'SUBMITTED'
            : new Date(a.due_date).getTime() < now
              ? 'LATE'
              : 'PENDING',
        })),
      };
    });

    const allGraded = assignments.rows.filter(
      (a: any) => a.score !== null && a.score !== undefined && a.max_score
    );
    const overallAvg = allGraded.length
      ? round1(
          allGraded.reduce(
            (acc: number, a: any) => acc + (Number(a.score) / Number(a.max_score || 10)) * 10,
            0
          ) / allGraded.length
        )
      : null;
    const progTotals = [...progMap.values()].reduce(
      (acc, r) => ({ done: acc.done + r.done, total: acc.total + r.total }),
      { done: 0, total: 0 }
    );

    res.json({
      role: 'ALUNO',
      overall: {
        avg: overallAvg,
        progressPct: progTotals.total ? Math.round((progTotals.done / progTotals.total) * 100) : null,
        pending: subjectsOut.reduce(
          (acc, s) => acc + s.assignments.filter((a: any) => a.status === 'PENDING').length,
          0
        ),
        late: subjectsOut.reduce(
          (acc, s) => acc + s.assignments.filter((a: any) => a.status === 'LATE').length,
          0
        ),
      },
      subjects: subjectsOut,
    });
    return;
  }

  const filters = gradeFilters.safeParse(req.query);
  if (!filters.success) return res.status(400).json({ message: 'Filtros ou período inválidos.' });
  const { rows } = await professorGrades(uid, filters.data);
  const students = new Map<string, {
    id: string; name: string; email: string; grades: Record<string, { submitted: number; graded: number; avg: number | null }>;
  }>();
  const totals = new Map<string, { assignments: number; pendingGrading: number }>();
  for (const row of rows) {
    let student = students.get(row.student_id);
    if (!student) {
      student = { id: row.student_id, name: row.name, email: row.email, grades: {} };
      students.set(row.student_id, student);
    }
    student.grades[row.subject_id] = {
      submitted: row.submitted, graded: row.graded, avg: row.avg === null ? null : round1(row.avg),
    };
    const pendingGrading = (totals.get(row.subject_id)?.pendingGrading ?? 0) + row.submitted - row.graded;
    totals.set(row.subject_id, { assignments: row.total, pendingGrading });
  }
  res.json({
    role: 'PROFESSOR',
    subjects: subjects.rows.filter((subject) => !filters.data.subjectId || subject.id === filters.data.subjectId)
      .map((subject) => ({ ...subject, ...(totals.get(subject.id) ?? { assignments: 0, pendingGrading: 0 }) })),
    subjectOptions: subjects.rows,
    students: [...students.values()],
  });
});

export default router;
