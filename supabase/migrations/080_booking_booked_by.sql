-- 080: record who took a manual booking.
--
-- Staff-made bookings (clinic reception, a doctor, a doctor's assistant) were
-- stored exactly like online ones, so nobody could tell later who took an
-- appointment, or report on manual vs online. These three columns are NULL for
-- a booking the patient made themselves and filled in for one taken by staff:
--
--   booked_by_role     which kind of staff: an admin_users role
--                      (clinic_receptionist, clinic_owner, ...), 'doctor' or
--                      'assistant'. NOT NULL here is what marks a booking manual.
--   booked_by_user_id  the auth user who was signed in.
--   booked_by_name     their display name at the time, so the record still
--                      reads correctly after the account is renamed or removed.
--
-- Additive and nullable; safe to run more than once.

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS booked_by_role    TEXT,
  ADD COLUMN IF NOT EXISTS booked_by_user_id UUID,
  ADD COLUMN IF NOT EXISTS booked_by_name    TEXT;

COMMENT ON COLUMN bookings.booked_by_role IS
  'Staff role that took the booking manually; NULL when the patient booked online.';
COMMENT ON COLUMN bookings.booked_by_user_id IS
  'Auth user id of the staff member who took the booking; NULL for online bookings.';
COMMENT ON COLUMN bookings.booked_by_name IS
  'Display name of the staff member at booking time; NULL for online bookings.';

-- Manual-vs-online reporting filters on this.
CREATE INDEX IF NOT EXISTS idx_bookings_booked_by_role
  ON bookings (booked_by_role)
  WHERE booked_by_role IS NOT NULL;
