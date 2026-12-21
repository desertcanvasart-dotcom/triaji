-- 089 — Self check-in.
--
-- Patients with a booking can check themselves in at the clinic (a kiosk
-- tablet at reception, or their own phone after scanning the clinic's QR
-- poster). Their queue entry is marked with its own source so the doctor's
-- Today screen and the reception view can tell who checked in by themselves.

ALTER TYPE queue_entry_source ADD VALUE IF NOT EXISTS 'self_check_in';

-- One queue entry per booking per day. Two taps on the kiosk (or the kiosk and
-- the desk at the same moment) must not give one booking two numbers.
CREATE UNIQUE INDEX IF NOT EXISTS uq_clinic_queue_booking_day
  ON clinic_queue (booking_id, queue_date)
  WHERE booking_id IS NOT NULL;
