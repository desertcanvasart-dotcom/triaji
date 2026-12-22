-- Migration 103: messages from the public contact page
--
-- The contact form used to write its message to the server log and nowhere
-- else. Each message is now one row here, saved before the team is emailed, so
-- a failed email never loses it. email_status says how the email went:
--   pending: saved, email not confirmed (the server stopped in between)
--   sent:    the email service accepted it
--   failed:  it did not; email_error says why
--
-- Only the server reads or writes this table. Safe to run twice.

CREATE TABLE IF NOT EXISTS contact_messages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  locale             TEXT NOT NULL CHECK (locale IN ('ar', 'en')),
  name               TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  phone              TEXT NOT NULL CHECK (char_length(phone) BETWEEN 1 AND 30),
  email              TEXT CHECK (char_length(email) BETWEEN 1 AND 254),
  subject            TEXT NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 150),
  message            TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 5000),
  email_status       TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_error        TEXT,
  email_attempted_at TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages (created_at DESC);

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON contact_messages;
CREATE POLICY service_role_all ON contact_messages
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Belt and braces: the browser keys get no table rights at all.
REVOKE ALL ON contact_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_messages TO service_role;

NOTIFY pgrst, 'reload schema';
