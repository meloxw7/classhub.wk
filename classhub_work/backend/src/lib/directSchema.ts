import { pool } from './db';

const SQL = `
CREATE TABLE IF NOT EXISTS direct_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(10) NOT NULL DEFAULT 'TEXT' CHECK (type IN ('TEXT','IMAGE','AUDIO')),
  content TEXT NOT NULL DEFAULT '',
  file_path TEXT,
  file_name TEXT,
  file_size BIGINT,
  duration_ms INTEGER,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dm_sender ON direct_messages(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_recipient ON direct_messages(recipient_id, read_at, created_at DESC);
CREATE TABLE IF NOT EXISTS direct_message_media (
  message_id UUID PRIMARY KEY REFERENCES direct_messages(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data BYTEA NOT NULL
);
`;
let schemaPromise: Promise<void> | null = null;

export function ensureDirectSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = pool.query(SQL).then(() => undefined).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}
