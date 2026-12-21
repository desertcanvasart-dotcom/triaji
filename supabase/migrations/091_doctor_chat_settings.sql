-- 091 — Doctor chat settings.
--
-- A doctor can turn patient chat off, and choose how many days after the
-- patient's last booking with them the patient may still write. Defaults keep
-- today's behaviour (on, 365 days — the old fixed ELIGIBLE_DAYS).
--
-- Enforced in the web app's patient message routes (lib/messages.ts,
-- patientMayWrite). The doctor's own side is not limited.

ALTER TABLE doctors
  ADD COLUMN IF NOT EXISTS chat_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS chat_days_after_visit INT NOT NULL DEFAULT 365;

ALTER TABLE doctors DROP CONSTRAINT IF EXISTS doctors_chat_days_after_visit_check;
ALTER TABLE doctors
  ADD CONSTRAINT doctors_chat_days_after_visit_check
  CHECK (chat_days_after_visit BETWEEN 1 AND 365);
