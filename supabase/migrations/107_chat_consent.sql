-- Migration 107: the patient's consent, kept on each chat
--
-- Consent is asked before the first question, so it covers guests too.
-- consent_version names the exact wording that was shown
-- (packages/shared/constants/consent.ts). Both are empty on older chats and on
-- chats started where consent is not asked yet.
--
-- Apply BEFORE deploying the code that goes with it. Safe to run twice.
--
-- Undo (deletes the record of who agreed):
--   ALTER TABLE triage_sessions DROP COLUMN IF EXISTS consent_given_at, DROP COLUMN IF EXISTS consent_version;
--   NOTIFY pgrst, 'reload schema';

ALTER TABLE triage_sessions
  ADD COLUMN IF NOT EXISTS consent_given_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_version  TEXT;

NOTIFY pgrst, 'reload schema';
