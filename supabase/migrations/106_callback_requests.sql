-- Migration 106: patients asking a hospital's staff to phone them
--
-- Written when a chat that belongs to a hospital ends and the hospital has no
-- doctor to offer. Staff see the list on Phone Calls and ring the patient
-- themselves. This is NOT callback_queue: that one is dialled automatically.
--
-- One request per chat. Apply BEFORE deploying the code that goes with it.
-- Safe to run twice.
--
-- Undo (deletes the requests):
--   DROP TABLE IF EXISTS callback_requests;
--   NOTIFY pgrst, 'reload schema';

CREATE TABLE IF NOT EXISTS callback_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  session_id       UUID UNIQUE REFERENCES triage_sessions(id) ON DELETE SET NULL,
  patient_name     TEXT NOT NULL CHECK (char_length(patient_name) BETWEEN 2 AND 100),
  phone            TEXT NOT NULL CHECK (phone ~ '^01[0125][0-9]{8}$'),
  specialty_id     UUID REFERENCES specialties(id) ON DELETE SET NULL,
  urgency_level    TEXT,
  status           TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done', 'cancelled')),
  handled_by       UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  handled_by_name  TEXT,
  handled_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_callback_requests_tenant
  ON callback_requests (tenant_id, created_at DESC);

ALTER TABLE callback_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON callback_requests;
CREATE POLICY service_role_all ON callback_requests
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- The browser keys get no table rights at all.
REVOKE ALL ON callback_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON callback_requests TO service_role;

NOTIFY pgrst, 'reload schema';
