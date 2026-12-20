-- 081: who cancelled a booking, when and why; who marked a no-show and when.
--
-- Until now a cancelled or no-show booking only carried its status: there was
-- no reason, no actor and no timestamp, so a clinic could not tell a patient's
-- own cancellation from one made at the desk, nor count reasons or no-shows.
--
-- Additive and nullable: existing rows and existing code are unaffected.

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS cancelled_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by        TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_note   TEXT,
  ADD COLUMN IF NOT EXISTS no_show_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS no_show_by          TEXT;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_cancelled_by_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_cancelled_by_check
  CHECK (cancelled_by IS NULL OR cancelled_by IN ('patient', 'clinic', 'doctor', 'system'));

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_no_show_by_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_no_show_by_check
  CHECK (no_show_by IS NULL OR no_show_by IN ('clinic', 'doctor', 'system'));

COMMENT ON COLUMN bookings.cancellation_reason IS
  'Reason code from packages/shared/constants/cancellation.ts';

-- Counting a patient's past no-shows when they book again.
CREATE INDEX IF NOT EXISTS idx_bookings_patient_no_show
  ON bookings (patient_id) WHERE status = 'no_show';
