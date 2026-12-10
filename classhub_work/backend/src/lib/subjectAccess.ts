import { pool } from './db';

export async function ensureSubjectAccessSchema(): Promise<void> {
  await pool.query(`
CREATE TABLE IF NOT EXISTS subject_enrollments (
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (subject_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_subject_enrollments_student ON subject_enrollments(student_id);
CREATE OR REPLACE VIEW subject_members AS
  SELECT id AS subject_id, professor_id AS user_id FROM subjects WHERE professor_id IS NOT NULL
  UNION
  SELECT subject_id, student_id FROM subject_enrollments;

ALTER TABLE submissions ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS submission_history (
  submission_id UUID NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  file_path TEXT, file_name TEXT, file_size BIGINT,
  score NUMERIC(5,2), feedback TEXT,
  submitted_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (submission_id, version)
);
CREATE TABLE IF NOT EXISTS classhub_migrations (name TEXT PRIMARY KEY);
WITH first_run AS (
  INSERT INTO classhub_migrations(name) VALUES ('enrollments-from-existing-activity')
  ON CONFLICT DO NOTHING RETURNING name
), activity AS (
  SELECT a.subject_id, s.student_id FROM submissions s JOIN assignments a ON a.id=s.assignment_id
  UNION SELECT m.subject_id, p.user_id FROM material_progress p JOIN materials m ON m.id=p.material_id
  UNION SELECT n.subject_id, n.user_id FROM notes n
  UNION SELECT q.subject_id, a.student_id FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id
)
INSERT INTO subject_enrollments(subject_id, student_id)
SELECT a.subject_id, a.student_id FROM activity a
JOIN users u ON u.id=a.student_id AND u.role='ALUNO'
CROSS JOIN first_run
ON CONFLICT DO NOTHING;
`);
}

export async function canAccessSubject(subjectId: unknown, userId: string): Promise<boolean> {
  const result = await pool.query(
    'SELECT 1 FROM subject_members WHERE subject_id::text=$1 AND user_id=$2',
    [subjectId, userId]
  );
  return Boolean(result.rowCount);
}

export async function ownsSubject(subjectId: unknown, professorId: string): Promise<boolean> {
  const result = await pool.query('SELECT 1 FROM subjects WHERE id::text=$1 AND professor_id=$2', [subjectId, professorId]);
  return Boolean(result.rowCount);
}

export async function enrolledStudentIds(subjectId: string): Promise<string[]> {
  const result = await pool.query('SELECT student_id FROM subject_enrollments WHERE subject_id=$1', [subjectId]);
  return result.rows.map(({ student_id }) => student_id);
}
