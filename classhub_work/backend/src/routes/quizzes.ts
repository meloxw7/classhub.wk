import { createHash } from 'node:crypto';
import { canAccessSubject, enrolledStudentIds } from '../lib/subjectAccess';
import { Router } from 'express';
import { pool } from '../lib/db';
import { auth, AuthRequest, role } from '../middleware/auth';
import { notifyUsers } from '../lib/notify';
import { awardXP } from '../lib/gamification';
import { validate, quizCreateSchema, quizUpdateSchema, quizStartSchema, quizAnswerSchema, quizFinishSchema, quizGradeSchema } from '../lib/validation';

function asString(val: string | string[] | undefined): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

const router = Router();
router.use(auth);

router.get('/', async (req: AuthRequest, res) => {
  const { subjectId } = req.query;
  const userId = req.user!.id;
  const userRole = req.user!.role;

  let query = `
    SELECT q.*, s.name as subject_name,
           (SELECT COUNT(*) FROM quiz_questions WHERE quiz_id = q.id) as question_count,
           (SELECT COUNT(*) FROM quiz_attempts WHERE quiz_id = q.id AND student_id = $1) as my_attempts,
           latest.score AS last_score,
           EXISTS(SELECT 1 FROM quiz_answers a WHERE a.attempt_id=latest.id AND a.is_correct IS NULL) AS last_pending
    FROM quizzes q
    JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN LATERAL (
      SELECT id, score FROM quiz_attempts
      WHERE quiz_id=q.id AND student_id=$1 AND finished_at IS NOT NULL
      ORDER BY finished_at DESC, id DESC LIMIT 1
    ) latest ON TRUE
    WHERE 1=1
  `;
  const params: any[] = [userId];

  if (subjectId) {
    params.push(subjectId);
    query += ` AND q.subject_id = $${params.length}`;
  }

  if (userRole === 'ALUNO') {
    query += ' AND EXISTS (SELECT 1 FROM subject_enrollments e WHERE e.subject_id=q.subject_id AND e.student_id=$1)';
    const now = new Date().toISOString();
    query += ` AND (q.available_from IS NULL OR q.available_from <= $${params.length + 1})`;
    params.push(now);
    query += ` AND (q.available_until IS NULL OR q.available_until >= $${params.length + 1})`;
    params.push(now);
  } else {
    query += ` AND q.author_id = $${params.length + 1}`;
    params.push(userId);
  }

  query += ` ORDER BY q.created_at DESC`;

  const r = await pool.query(query, params);
  res.json(r.rows);
});

router.post('/', role('PROFESSOR'), validate(quizCreateSchema), async (req: AuthRequest, res) => {
  const { subjectId, title, description, timeLimitMinutes, maxAttempts, shuffleQuestions, shuffleOptions, showCorrectAfter, passingScore, availableFrom, availableUntil, questions } = req.body;
  const subject = await pool.query('SELECT id FROM subjects WHERE id = $1 AND professor_id = $2', [subjectId, req.user!.id]);
  if (!subject.rowCount) return res.status(404).json({ message: 'Disciplina não encontrada' });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const quizResult = await client.query(
      `INSERT INTO quizzes(subject_id, author_id, title, description, time_limit_minutes, max_attempts, shuffle_questions, shuffle_options, show_correct_after, passing_score, available_from, available_until)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [subjectId, req.user!.id, title, description || '', timeLimitMinutes || null, maxAttempts || 1, shuffleQuestions ?? true, shuffleOptions ?? true, showCorrectAfter ?? true, passingScore ?? 60, availableFrom || null, availableUntil || null]
    );

    const quiz = quizResult.rows[0];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const questionResult = await client.query(
        `INSERT INTO quiz_questions(quiz_id, question_text, question_type, points, explanation, order_index)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
        [quiz.id, q.text, q.type, q.points || 1, q.explanation || '', i]
      );

      const question = questionResult.rows[0];

      if (q.type === 'MULTIPLE_CHOICE' || q.type === 'TRUE_FALSE') {
        for (let j = 0; j < q.options.length; j++) {
          const opt = q.options[j];
          await client.query(
            `INSERT INTO quiz_options(question_id, option_text, is_correct, order_index)
             VALUES($1,$2,$3,$4)`,
            [question.id, opt.text, opt.isCorrect, j]
          );
        }
      }
    }

    await client.query('COMMIT');

    await notifyUsers(await enrolledStudentIds(subjectId), 'Novo Quiz', `${title} está disponível no ClassHub.`, 'QUIZ');

    res.status(201).json({ ...quiz, questions });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.get('/:id', async (req: AuthRequest, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  const userRole = req.user!.role;

  const quizResult = await pool.query(
    `SELECT q.*, s.name as subject_name FROM quizzes q JOIN subjects s ON s.id = q.subject_id WHERE q.id = $1`,
    [id]
  );

  if (!quizResult.rowCount) return res.status(404).json({ message: 'Quiz não encontrado' });

  const quiz = quizResult.rows[0];

  if (userRole === 'PROFESSOR' && quiz.author_id !== userId) {
    return res.status(404).json({ message: 'Quiz não encontrado' });
  }

  if (userRole === 'ALUNO') {
    if (!(await canAccessSubject(quiz.subject_id, userId))) return res.status(404).json({ message: 'Quiz não encontrado.' });
    const now = new Date().toISOString();
    if (quiz.available_from && new Date(quiz.available_from) > new Date(now)) {
      return res.status(403).json({ message: 'Quiz ainda não disponível' });
    }
    if (quiz.available_until && new Date(quiz.available_until) < new Date(now)) {
      return res.status(403).json({ message: 'Quiz expirado' });
    }
  }

  const questionsResult = await pool.query(
    `SELECT qq.*, 
            (SELECT json_agg(json_build_object('id', qo.id, 'text', qo.option_text, 'is_correct', qo.is_correct, 'order_index', qo.order_index) ORDER BY qo.order_index)
             FROM quiz_options qo WHERE qo.question_id = qq.id) as options
     FROM quiz_questions qq WHERE qq.quiz_id = $1 ORDER BY qq.order_index`,
    [id]
  );

  const myAttempts = await pool.query(
    `SELECT id, score, passed, started_at, finished_at FROM quiz_attempts WHERE quiz_id = $1 AND student_id = $2 ORDER BY started_at DESC`,
    [id, userId]
  );

  if (userRole === 'ALUNO') {
    questionsResult.rows.forEach((q: any) => {
      delete q.explanation;
      if (q.options) {
        q.options = q.options.map((o: any) => ({ ...o, is_correct: undefined }));
      }
    });
  }

  res.json({ ...quiz, questions: questionsResult.rows, myAttempts: myAttempts.rows });
});

router.patch('/:id', role('PROFESSOR'), validate(quizUpdateSchema), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { title, description, timeLimitMinutes, maxAttempts, shuffleQuestions, shuffleOptions, showCorrectAfter, passingScore, availableFrom, availableUntil } = req.body;

  const quizCheck = await pool.query('SELECT id FROM quizzes WHERE id = $1 AND author_id = $2', [id, req.user!.id]);
  if (!quizCheck.rowCount) return res.status(404).json({ message: 'Quiz não encontrado' });

  const sets: string[] = [];
  const values: any[] = [];
  let paramIndex = 1;

  const fields = { title, description, timeLimitMinutes, maxAttempts, shuffleQuestions, shuffleOptions, showCorrectAfter, passingScore, availableFrom, availableUntil };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      const dbKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
      sets.push(`${dbKey} = $${paramIndex++}`);
      values.push(value);
    }
  }

  if (sets.length === 0) return res.status(400).json({ message: 'Nenhum campo para atualizar' });

  sets.push(`updated_at = NOW()`);
  values.push(id);

  const r = await pool.query(`UPDATE quizzes SET ${sets.join(', ')} WHERE id = $${paramIndex} RETURNING *`, values);
  res.json(r.rows[0]);
});

router.delete('/:id', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const r = await pool.query('DELETE FROM quizzes WHERE id = $1 AND author_id = $2 RETURNING id', [req.params.id, req.user!.id]);
  if (!r.rowCount) return res.status(404).json({ message: 'Quiz não encontrado' });
  res.status(204).end();
});

router.post('/:id/start', role('ALUNO'), validate(quizStartSchema), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const quizResult = await pool.query(
    `SELECT q.*, s.name as subject_name FROM quizzes q JOIN subjects s ON s.id = q.subject_id WHERE q.id = $1`,
    [id]
  );

  if (!quizResult.rowCount) return res.status(404).json({ message: 'Quiz não encontrado' });

  const quiz = quizResult.rows[0];
  if (!(await canAccessSubject(quiz.subject_id, userId))) return res.status(404).json({ message: 'Quiz não encontrado.' });
  const existing = await pool.query(
    'SELECT id, started_at FROM quiz_attempts WHERE quiz_id=$1 AND student_id=$2 AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1',
    [id, userId]
  );
  let attempt = existing.rows[0];
  const resumed = Boolean(attempt);
  const now = Date.now();
  if (quiz.available_from && new Date(quiz.available_from).getTime() > now) {
    return res.status(403).json({ message: 'Quiz ainda não disponível' });
  }
  if (quiz.available_until && new Date(quiz.available_until).getTime() <= now) {
    return res.status(403).json({ message: 'Quiz expirado' });
  }
  if (!attempt) {
    const count = await pool.query('SELECT COUNT(*)::int AS count FROM quiz_attempts WHERE quiz_id=$1 AND student_id=$2', [id, userId]);
    if (count.rows[0].count >= quiz.max_attempts) {
      return res.status(403).json({ message: 'Número máximo de tentativas atingido' });
    }
    const created = await pool.query(
      'INSERT INTO quiz_attempts(quiz_id,student_id,ip_address,user_agent) VALUES($1,$2,$3,$4) RETURNING id,started_at',
      [id, userId, req.ip || 'unknown', req.headers['user-agent'] || '']
    );
    attempt = created.rows[0];
  }
  const questionsResult = await pool.query(
    `SELECT qq.id, qq.question_text, qq.question_type, qq.points, qq.order_index,
            (SELECT json_agg(json_build_object('id', qo.id, 'text', qo.option_text, 'order_index', qo.order_index) ORDER BY qo.order_index)
             FROM quiz_options qo WHERE qo.question_id = qq.id) as options
     FROM quiz_questions qq WHERE qq.quiz_id = $1 ORDER BY qq.order_index`,
    [id]
  );

  function orderByAttempt<T extends { id: string }>(entries: T[]): T[] {
    const rank = (item: T) => createHash('sha256').update(attempt.id + ':' + item.id).digest('hex');
    return entries.map((item) => ({ item, rank: rank(item) }))
      .sort((a, b) => a.rank.localeCompare(b.rank)).map(({ item }) => item);
  }
  const questions = quiz.shuffle_questions ? orderByAttempt(questionsResult.rows) : questionsResult.rows;
  if (quiz.shuffle_options) {
    for (const question of questions) {
      if (question.options) question.options = orderByAttempt(question.options);
    }
  }
  const saved = await pool.query(
    'SELECT question_id AS "questionId",selected_option_id AS "selectedOptionId",text_answer AS "textAnswer" FROM quiz_answers WHERE attempt_id=$1',
    [attempt.id]
  );
  const deadlineAt = quiz.time_limit_minutes
    ? new Date(new Date(attempt.started_at).getTime() + quiz.time_limit_minutes * 60000).toISOString()
    : null;
  res.status(resumed ? 200 : 201).json({
    resumed,
    attempt: { id: attempt.id, startedAt: attempt.started_at, deadlineAt },
    quiz: { id: quiz.id, title: quiz.title, timeLimitMinutes: quiz.time_limit_minutes, shuffleQuestions: quiz.shuffle_questions, shuffleOptions: quiz.shuffle_options, showCorrectAfter: quiz.show_correct_after },
    questions,
    answers: saved.rows,
  });
});
router.post('/attempts/:attemptId/answer', validate(quizAnswerSchema), async (req: AuthRequest, res) => {
  const { attemptId } = req.params;
  const { questionId, selectedOptionId, textAnswer } = req.body;
  const userId = req.user!.id;

  const attemptResult = await pool.query(
    `SELECT qa.*, q.time_limit_minutes FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id WHERE qa.id = $1 AND qa.student_id = $2 AND EXISTS (SELECT 1 FROM subject_enrollments e WHERE e.subject_id=q.subject_id AND e.student_id=$2)`,
    [attemptId, userId]
  );

  if (!attemptResult.rowCount) return res.status(404).json({ message: 'Tentativa não encontrada' });

  const attempt = attemptResult.rows[0];

  if (attempt.finished_at) return res.status(400).json({ message: 'Tentativa já finalizada' });

  if (attempt.time_limit_minutes) {
    const elapsed = (Date.now() - new Date(attempt.started_at).getTime()) / 1000 / 60;
    if (elapsed > attempt.time_limit_minutes) {
      return res.status(400).json({ message: 'Tempo esgotado' });
    }
  }

  const questionResult = await pool.query(
    `SELECT qq.*, 
            (SELECT json_agg(json_build_object('id', qo.id, 'is_correct', qo.is_correct) ORDER BY qo.order_index)
             FROM quiz_options qo WHERE qo.question_id = qq.id) as options
     FROM quiz_questions qq WHERE qq.id = $1 AND qq.quiz_id = $2`,
    [questionId, attempt.quiz_id]
  );

  if (!questionResult.rowCount) return res.status(404).json({ message: 'Questão não encontrada' });

  const question = questionResult.rows[0];
  let isCorrect: boolean | null = false;
  let pointsEarned = 0;

  if (question.question_type === 'MULTIPLE_CHOICE' || question.question_type === 'TRUE_FALSE') {
    if (!selectedOptionId) return res.status(400).json({ message: 'Opção obrigatória' });
    const option = question.options?.find((o: any) => o.id === selectedOptionId);
    if (!option) return res.status(400).json({ message: 'Opção inválida' });
    isCorrect = option.is_correct;
    pointsEarned = isCorrect ? Number(question.points) : 0;
  } else if (question.question_type === 'SHORT_ANSWER') {
    if (!textAnswer) return res.status(400).json({ message: 'Resposta obrigatória' });
    isCorrect = null;
    pointsEarned = 0;
  } else if (question.question_type === 'ESSAY') {
    if (!textAnswer) return res.status(400).json({ message: 'Resposta obrigatória' });
    isCorrect = null;
    pointsEarned = 0;
  }

  await pool.query(
    `INSERT INTO quiz_answers(attempt_id, question_id, selected_option_id, text_answer, is_correct, points_earned)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT (attempt_id, question_id) DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id, text_answer = EXCLUDED.text_answer, is_correct = EXCLUDED.is_correct, points_earned = EXCLUDED.points_earned`,
    [attemptId, questionId, selectedOptionId || null, textAnswer || null, isCorrect, pointsEarned]
  );

  res.status(204).end();
});

router.post('/attempts/:attemptId/finish', validate(quizFinishSchema), async (req: AuthRequest, res) => {
  const { attemptId } = req.params;
  const userId = req.user!.id;

  const attemptResult = await pool.query(
    `SELECT qa.*, q.passing_score, q.show_correct_after, q.time_limit_minutes, s.name as subject_name
     FROM quiz_attempts qa 
     JOIN quizzes q ON q.id = qa.quiz_id
     JOIN subjects s ON s.id = q.subject_id
     WHERE qa.id = $1 AND qa.student_id = $2 AND EXISTS (SELECT 1 FROM subject_enrollments e WHERE e.subject_id=q.subject_id AND e.student_id=$2)`,
    [attemptId, userId]
  );

  if (!attemptResult.rowCount) return res.status(404).json({ message: 'Tentativa não encontrada' });

  const attempt = attemptResult.rows[0];

  if (attempt.finished_at) return res.status(400).json({ message: 'Tentativa já finalizada' });

  const answersResult = await pool.query(
    `SELECT qa.*, qq.points, qq.question_type, qq.explanation
     FROM quiz_answers qa
     JOIN quiz_questions qq ON qq.id = qa.question_id
     WHERE qa.attempt_id = $1`,
    [attemptId]
  );

  const pointsResult = await pool.query('SELECT COALESCE(SUM(points), 0) AS total FROM quiz_questions WHERE quiz_id = $1', [attempt.quiz_id]);
  const totalPoints = Number(pointsResult.rows[0].total);
  let earnedPoints = 0;
  let autoGradedCount = 0;
  let correctCount = 0;
  let pendingGradingCount = 0;

  for (const ans of answersResult.rows) {
    if (ans.is_correct !== null) {
      earnedPoints += Number(ans.points_earned);
      autoGradedCount++;
      if (ans.is_correct) correctCount++;
    } else {
      pendingGradingCount++;
    }
  }

  const score = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
  const passed = score >= Number(attempt.passing_score);
  const timeSpent = Math.floor((Date.now() - new Date(attempt.started_at).getTime()) / 1000);

  const finished = await pool.query(
    `UPDATE quiz_attempts SET finished_at = NOW(), score = $1, passed = $2, time_spent_seconds = $3 WHERE id = $4 AND finished_at IS NULL`,
    [score, passed, timeSpent, attemptId]
  );

  if (!finished.rowCount) return res.status(409).json({ message: 'Tentativa já finalizada' });

  if (passed) {
    await awardXP(userId, 'QUIZ_PASS', asString(attemptId), { score, quizId: asString(attempt.quiz_id) });
  } else {
    await awardXP(userId, 'QUIZ_ATTEMPT', asString(attemptId), { score, quizId: asString(attempt.quiz_id) });
  }

  const response: any = { score, passed, timeSpent, autoGradedCount, correctCount, pendingGradingCount };

  if (attempt.show_correct_after) {
    const detailResult = await pool.query(
      `SELECT qa.*, qq.question_text, qq.question_type, qq.explanation,
              (SELECT json_agg(json_build_object('id', qo.id, 'text', qo.option_text, 'is_correct', qo.is_correct, 'order_index', qo.order_index) ORDER BY qo.order_index)
               FROM quiz_options qo WHERE qo.question_id = qq.id) as options
       FROM quiz_answers qa
       JOIN quiz_questions qq ON qq.id = qa.question_id
       WHERE qa.attempt_id = $1 ORDER BY qq.order_index`,
      [attemptId]
    );
    response.questions = detailResult.rows;
  }

  res.json(response);
});

router.get('/:id/attempts', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const r = await pool.query(
    `SELECT qa.*, u.name as student_name, u.email as student_email
     FROM quiz_attempts qa
     JOIN users u ON u.id = qa.student_id
     JOIN quizzes q ON q.id = qa.quiz_id
     WHERE qa.quiz_id = $1 AND q.author_id = $2
     ORDER BY qa.started_at DESC`,
    [req.params.id, req.user!.id]
  );
  res.json(r.rows);
});

router.post('/attempts/:attemptId/grade', role('PROFESSOR'), validate(quizGradeSchema), async (req: AuthRequest, res) => {
  const { attemptId } = req.params;
  const { answers } = req.body;

  const attemptResult = await pool.query(
    `SELECT qa.*, q.passing_score FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id
     WHERE qa.id = $1 AND q.author_id = $2 AND qa.finished_at IS NOT NULL`,
    [attemptId, req.user!.id]
  );

  if (!attemptResult.rowCount) return res.status(404).json({ message: 'Tentativa não encontrada' });

  const attempt = attemptResult.rows[0];

  let totalPoints = 0;
  let earnedPoints = 0;

  for (const ans of answers) {
    const { questionId, isCorrect, pointsEarned } = ans;
    totalPoints += Number(pointsEarned) + (isCorrect ? 0 : 0);
    
    const questionResult = await pool.query('SELECT points FROM quiz_questions WHERE id = $1', [questionId]);
    const qPoints = questionResult.rows[0]?.points || 1;
    
    if (isCorrect) earnedPoints += qPoints;

    await pool.query(
      `UPDATE quiz_answers SET is_correct = $1, points_earned = $2, graded_by = $3, graded_at = NOW() WHERE attempt_id = $4 AND question_id = $5`,
      [isCorrect, isCorrect ? qPoints : 0, req.user!.id, attemptId, questionId]
    );
  }

  const score = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
  const passed = score >= Number(attempt.passing_score);

  await pool.query(
    `UPDATE quiz_attempts SET score = $1, passed = $2 WHERE id = $3`,
    [score, passed, attemptId]
  );

  if (passed) {
    await awardXP(attemptResult.rows[0].student_id, 'QUIZ_PASS', asString(attemptId), { score, quizId: asString(attempt.quiz_id) });
  }

  res.json({ score, passed });
});

router.get('/:id/results', role('PROFESSOR'), async (req: AuthRequest, res) => {
  const { id } = req.params;

  const quizResult = await pool.query('SELECT * FROM quizzes WHERE id = $1 AND author_id = $2', [id, req.user!.id]);
  if (!quizResult.rowCount) return res.status(404).json({ message: 'Quiz não encontrado' });

  const attemptsResult = await pool.query(
    `SELECT qa.*, u.name as student_name
     FROM quiz_attempts qa
     JOIN users u ON u.id = qa.student_id
     WHERE qa.quiz_id = $1 AND qa.finished_at IS NOT NULL
     ORDER BY qa.started_at DESC`,
    [id]
  );

  const questionsResult = await pool.query(
    `SELECT qq.*,
            COUNT(qa.id) FILTER (WHERE qa.is_correct = true)::int AS correct_count,
            COUNT(qa.id) FILTER (WHERE qa.is_correct = false)::int AS incorrect_count,
            COUNT(qa.id) FILTER (WHERE qa.is_correct IS NULL)::int AS pending_count,
            AVG(qa.points_earned)::float AS avg_points
     FROM quiz_questions qq
     LEFT JOIN (
       SELECT a.* FROM quiz_answers a
       JOIN quiz_attempts t ON t.id = a.attempt_id AND t.finished_at IS NOT NULL
     ) qa ON qa.question_id = qq.id
     WHERE qq.quiz_id = $1
     GROUP BY qq.id
     ORDER BY qq.order_index`,
    [id]
  );

  const stats = {
    totalAttempts: attemptsResult.rowCount,
    avgScore: attemptsResult.rows.reduce((sum, a) => sum + Number(a.score || 0), 0) / (attemptsResult.rowCount || 1),
    passRate: attemptsResult.rows.filter(a => a.passed).length / (attemptsResult.rowCount || 1) * 100,
    avgTime: attemptsResult.rows.reduce((sum, a) => sum + Number(a.time_spent_seconds || 0), 0) / (attemptsResult.rowCount || 1),
  };

  res.json({ quiz: quizResult.rows[0], stats, attempts: attemptsResult.rows, questions: questionsResult.rows });
});

export default router;