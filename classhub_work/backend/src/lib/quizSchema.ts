import { pool } from './db';

export async function ensureQuizSchema(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS quizzes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(200) NOT NULL,
      description TEXT,
      time_limit_minutes INTEGER,
      max_attempts INTEGER DEFAULT 1,
      shuffle_questions BOOLEAN DEFAULT TRUE,
      shuffle_options BOOLEAN DEFAULT TRUE,
      show_correct_after BOOLEAN DEFAULT TRUE,
      passing_score NUMERIC(5,2) DEFAULT 60,
      available_from TIMESTAMPTZ,
      available_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS quiz_questions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      question_type VARCHAR(20) NOT NULL CHECK (question_type IN ('MULTIPLE_CHOICE','TRUE_FALSE','SHORT_ANSWER','ESSAY')),
      points NUMERIC(5,2) DEFAULT 1,
      explanation TEXT,
      order_index INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS quiz_options (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      question_id UUID NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
      option_text TEXT NOT NULL,
      is_correct BOOLEAN NOT NULL DEFAULT FALSE,
      order_index INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ,
      score NUMERIC(5,2),
      passed BOOLEAN,
      time_spent_seconds INTEGER,
      ip_address VARCHAR(45),
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS quiz_answers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      attempt_id UUID NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
      question_id UUID NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
      selected_option_id UUID REFERENCES quiz_options(id) ON DELETE SET NULL,
      text_answer TEXT,
      is_correct BOOLEAN,
      points_earned NUMERIC(5,2) DEFAULT 0,
      graded_by UUID REFERENCES users(id) ON DELETE SET NULL,
      graded_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS badges (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(50) UNIQUE NOT NULL,
      name VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      icon VARCHAR(100) NOT NULL,
      category VARCHAR(30) NOT NULL CHECK (category IN ('ACADEMIC','SOCIAL','ENGAGEMENT','SPECIAL')),
      rarity VARCHAR(20) DEFAULT 'COMMON' CHECK (rarity IN ('COMMON','RARE','EPIC','LEGENDARY')),
      xp_reward INTEGER DEFAULT 0,
      condition_json JSONB NOT NULL,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_id UUID NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
      earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      context_json JSONB,
      UNIQUE(user_id, badge_id)
    );

    CREATE TABLE IF NOT EXISTS user_gamification (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      total_xp INTEGER NOT NULL DEFAULT 0,
      current_level INTEGER NOT NULL DEFAULT 1,
      xp_to_next_level INTEGER NOT NULL DEFAULT 1000,
      current_streak INTEGER NOT NULL DEFAULT 0,
      longest_streak INTEGER NOT NULL DEFAULT 0,
      last_activity_date DATE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS xp_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type VARCHAR(50) NOT NULL,
      xp_amount INTEGER NOT NULL,
      reference_id UUID,
      metadata JSONB DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_quizzes_subject ON quizzes(subject_id);

    CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz ON quiz_questions(quiz_id, order_index);

    CREATE INDEX IF NOT EXISTS idx_quiz_options_question ON quiz_options(question_id);

    CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON quiz_attempts(student_id, quiz_id);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_answers_attempt_question ON quiz_answers(attempt_id, question_id);

    CREATE INDEX IF NOT EXISTS idx_user_badges_user ON user_badges(user_id);

    CREATE INDEX IF NOT EXISTS idx_xp_log_user_date ON xp_log(user_id, created_at DESC);
  `);
}
