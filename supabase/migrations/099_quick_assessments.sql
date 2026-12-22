-- Migration 099: saved quick assessments
--
-- A quick assessment is saved only when someone puts the patient in today's
-- queue with it, or links it to a patient already waiting. It hangs off the
-- queue entry, which already knows the clinic, the booking and the patient.
-- `input` is what was entered; `result` is the full answer, including the
-- possible causes only the doctor may see. Only the server reads this table.

CREATE TABLE IF NOT EXISTS quick_assessments (
  id               UUID PRIMARY KEY,
  doctor_id        UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  queue_id         UUID NOT NULL REFERENCES clinic_queue(id) ON DELETE CASCADE,
  urgency          TEXT NOT NULL CHECK (urgency IN ('routine', 'urgent', 'emergency')),
  input            JSONB NOT NULL,
  result           JSONB NOT NULL,
  assessed_at      TIMESTAMPTZ NOT NULL,
  created_by       UUID,
  created_by_role  TEXT NOT NULL CHECK (created_by_role IN ('doctor', 'assistant')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quick_assessments_queue ON quick_assessments (queue_id, assessed_at);
CREATE INDEX IF NOT EXISTS idx_quick_assessments_doctor ON quick_assessments (doctor_id);

ALTER TABLE quick_assessments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON quick_assessments;
CREATE POLICY service_role_all ON quick_assessments
  FOR ALL USING (auth.role() = 'service_role');

NOTIFY pgrst, 'reload schema';
