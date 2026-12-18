CREATE EXTENSION IF NOT EXISTS "pgcrypto";
DROP VIEW IF EXISTS subject_members;
DROP TABLE IF EXISTS subject_enrollments, submission_history, classhub_migrations, quiz_answers, quiz_attempts, quiz_options, quiz_questions, quizzes, xp_log, user_badges, badges, user_gamification, push_subscriptions, password_resets, refresh_tokens, notifications, event_targets, abnt_references, flashcards, direct_message_media, direct_messages, social_poll_votes, social_comments, social_likes, social_posts, follows, study_posts, study_rooms, chat_messages, material_progress, material_versions, submissions, assignments, forum_replies, forum_questions, notes, materials, notices, events, subjects, users, login_attempts, audit_logs CASCADE;
CREATE TABLE users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name VARCHAR(120) NOT NULL, email VARCHAR(180) UNIQUE NOT NULL, password_hash TEXT NOT NULL, role VARCHAR(20) NOT NULL CHECK (role IN ('PROFESSOR','ALUNO')), avatar_path TEXT, course VARCHAR(120), semester VARCHAR(30), ra VARCHAR(40), institution VARCHAR(120), bio VARCHAR(300), username VARCHAR(20) UNIQUE, two_factor_secret TEXT, two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE, two_factor_backup_codes TEXT[], created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());

CREATE TABLE subjects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name VARCHAR(160) NOT NULL, code VARCHAR(50), professor_id UUID REFERENCES users(id) ON DELETE SET NULL, semester VARCHAR(30) DEFAULT '26.2', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());

-- Quiz System
CREATE TABLE quizzes (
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

CREATE TABLE quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  question_type VARCHAR(20) NOT NULL CHECK (question_type IN ('MULTIPLE_CHOICE','TRUE_FALSE','SHORT_ANSWER','ESSAY')),
  points NUMERIC(5,2) DEFAULT 1,
  explanation TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE quiz_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE quiz_attempts (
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

CREATE TABLE quiz_answers (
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

-- Gamification
CREATE TABLE badges (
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

CREATE TABLE user_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id UUID NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  context_json JSONB,
  UNIQUE(user_id, badge_id)
);

CREATE TABLE user_gamification (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  total_xp INTEGER NOT NULL DEFAULT 0,
  current_level INTEGER NOT NULL DEFAULT 1,
  xp_to_next_level INTEGER NOT NULL DEFAULT 1000,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_activity_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE xp_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  xp_amount INTEGER NOT NULL,
  reference_id UUID,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE materials (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, description TEXT, type VARCHAR(30) NOT NULL CHECK (type IN ('VIDEO','PDF','LINK','EXERCICIO','PROVA')), url TEXT, file_path TEXT, tags TEXT[] DEFAULT '{}', version INTEGER NOT NULL DEFAULT 1, due_date TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE material_versions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE, version INTEGER NOT NULL, file_path TEXT, file_name TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(material_id, version));
CREATE TABLE material_progress (user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE, completed BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(user_id, material_id));
CREATE TABLE notes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, content TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(user_id, subject_id));
CREATE TABLE notices (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, content TEXT NOT NULL, pinned BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE assignments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, description TEXT, due_date TIMESTAMPTZ NOT NULL, max_score NUMERIC(5,2) DEFAULT 10, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL, description TEXT, event_date TIMESTAMPTZ NOT NULL, type VARCHAR(30) DEFAULT 'OUTRO', color VARCHAR(20), visibility VARCHAR(20) NOT NULL DEFAULT 'ALL' CHECK (visibility IN ('ALL','SELECTED','PRIVATE')), reminder_sent_at TIMESTAMPTZ, source_assignment_id UUID REFERENCES assignments(id) ON DELETE CASCADE, source_material_id UUID REFERENCES materials(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE event_targets (event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(event_id, user_id));
CREATE TABLE submissions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE, student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, file_path TEXT, file_name TEXT, file_size BIGINT, score NUMERIC(5,2), feedback TEXT, submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(assignment_id, student_id));
CREATE TABLE forum_questions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, question TEXT NOT NULL, answered BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE forum_replies (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), question_id UUID NOT NULL REFERENCES forum_questions(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, content TEXT NOT NULL, official BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE study_rooms (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, name VARCHAR(160) NOT NULL, description TEXT, created_by UUID REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE study_posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), room_id UUID NOT NULL REFERENCES study_rooms(id) ON DELETE CASCADE, author_id UUID REFERENCES users(id) ON DELETE SET NULL, content TEXT NOT NULL, link TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE chat_messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, content TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE notifications (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL, body TEXT NOT NULL, type VARCHAR(40) DEFAULT 'INFO', read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE abnt_references (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL, type VARCHAR(30) NOT NULL, data JSONB NOT NULL DEFAULT '{}', formatted TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE push_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT UNIQUE NOT NULL, subscription JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE refresh_tokens (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash CHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE password_resets (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash CHAR(64) NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE login_attempts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email VARCHAR(180) NOT NULL, ip VARCHAR(45) NOT NULL, success BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE audit_logs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL, action VARCHAR(60) NOT NULL, metadata JSONB DEFAULT '{}', ip VARCHAR(45), user_agent TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE follows (follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, following_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(follower_id, following_id), CHECK (follower_id <> following_id));
CREATE TABLE social_posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, content TEXT NOT NULL, poll_options TEXT[], repost_material_id UUID REFERENCES materials(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE social_likes (post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(post_id, user_id));
CREATE TABLE social_comments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, content TEXT NOT NULL, parent_id UUID REFERENCES social_comments(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE social_poll_votes (post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, option_index INTEGER NOT NULL CHECK (option_index >= 0), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(post_id, user_id));
CREATE TABLE direct_messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, type VARCHAR(10) NOT NULL DEFAULT 'TEXT' CHECK (type IN ('TEXT','IMAGE','AUDIO')), content TEXT NOT NULL DEFAULT '', file_path TEXT, file_name TEXT, file_size BIGINT, duration_ms INTEGER, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE flashcards (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL, material_id UUID REFERENCES materials(id) ON DELETE SET NULL, front TEXT NOT NULL, back TEXT NOT NULL, box INTEGER NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5), due_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_reviewed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE direct_message_media (message_id UUID PRIMARY KEY REFERENCES direct_messages(id) ON DELETE CASCADE, mime_type TEXT NOT NULL, data BYTEA NOT NULL);

CREATE INDEX idx_materials_subject ON materials(subject_id); CREATE INDEX idx_events_date ON events(event_date); CREATE INDEX idx_event_targets_user ON event_targets(user_id); CREATE INDEX idx_assignments_due ON assignments(due_date); CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC); CREATE INDEX idx_abnt_refs_user ON abnt_references(user_id); CREATE INDEX idx_chat_subject ON chat_messages(subject_id, created_at DESC); CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id); CREATE INDEX idx_social_posts_author ON social_posts(author_id, created_at DESC); CREATE INDEX idx_follows_following ON follows(following_id); CREATE INDEX idx_social_poll_votes_post ON social_poll_votes(post_id); CREATE INDEX idx_dm_sender ON direct_messages(sender_id, created_at DESC); CREATE INDEX idx_dm_recipient ON direct_messages(recipient_id, read_at, created_at DESC); CREATE INDEX idx_flashcards_user_due ON flashcards(user_id, due_at); CREATE INDEX idx_social_comments_parent ON social_comments(parent_id); CREATE INDEX idx_login_attempts_email_ip ON login_attempts(email, ip, created_at DESC); CREATE INDEX idx_audit_logs_user ON audit_logs(user_id, created_at DESC); CREATE INDEX idx_quizzes_subject ON quizzes(subject_id); CREATE INDEX idx_quiz_questions_quiz ON quiz_questions(quiz_id, order_index); CREATE INDEX idx_quiz_options_question ON quiz_options(question_id); CREATE INDEX idx_quiz_attempts_student ON quiz_attempts(student_id, quiz_id); CREATE UNIQUE INDEX idx_quiz_answers_attempt_question ON quiz_answers(attempt_id, question_id); CREATE INDEX idx_user_badges_user ON user_badges(user_id); CREATE INDEX idx_xp_log_user_date ON xp_log(user_id, created_at DESC); CREATE INDEX idx_user_gamification_xp ON user_gamification(total_xp DESC);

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
