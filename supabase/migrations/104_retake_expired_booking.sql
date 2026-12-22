-- Migration 104: a payment confirmed after its booking expired
--
-- When a payment runs out of time, the booking is cancelled and its slot is given back.
-- If the payment company confirms the payment later, this takes the slot back and
-- confirms the booking in one step, or changes nothing and says why.
--
-- Same rules and the same slot lock as reserve_slot / book_slot_clinic (095), so a slot
-- never takes more patients than it should. Returns:
--   RESTORED       the slot was free: the booking is confirmed again
--   NOT_CANCELLED  the booking is not cancelled; nothing to do
--   OTHER_REASON   the patient, clinic or doctor cancelled it
--   NO_SLOT        no slot to check, so nobody can say the time is free
--   SLOT_TAKEN / SLOT_PAST / DOCTOR_OFF / NOT_FOUND
--
-- Safe to run twice.

CREATE OR REPLACE FUNCTION retake_expired_booking(p_booking_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_booking   bookings%ROWTYPE;
  v_slot      doctor_availability%ROWTYPE;
  v_slot_id   UUID;
  v_capacity  INTEGER;
  v_taken     INTEGER;
BEGIN
  -- The slot first, then the booking: everything that takes a place locks the slot.
  SELECT slot_id INTO v_slot_id FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  SELECT * INTO v_slot FROM doctor_availability WHERE id = v_slot_id FOR UPDATE;
  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id FOR UPDATE;

  IF v_booking.status <> 'cancelled' THEN RETURN 'NOT_CANCELLED'; END IF;

  -- Before this migration the expiry job left only this note.
  IF v_booking.cancellation_reason IS DISTINCT FROM 'payment_expired'
     AND NOT (v_booking.cancelled_by IS NULL
              AND v_booking.notes_ar IS NOT DISTINCT FROM 'تم الإلغاء — انتهت صلاحية الدفع') THEN
    RETURN 'OTHER_REASON';
  END IF;

  -- No slot, or it is no longer the time the patient paid for.
  IF v_slot.id IS NULL OR v_slot.slot_datetime <> v_booking.appointment_datetime THEN
    RETURN 'NO_SLOT';
  END IF;

  -- slot_datetime is the clinic's wall clock labelled as UTC, so compare it with Cairo's.
  IF v_slot.slot_datetime <= (NOW() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'UTC' THEN
    RETURN 'SLOT_PAST';
  END IF;

  IF EXISTS (
    SELECT 1 FROM doctor_time_off t
    WHERE t.doctor_id = v_slot.doctor_id
      AND t.starts_at < v_slot.slot_datetime + make_interval(mins => COALESCE(v_slot.duration_minutes, 30))
      AND t.ends_at > v_slot.slot_datetime
  ) THEN
    RETURN 'DOCTOR_OFF';
  END IF;

  SELECT COALESCE(l.patients_per_slot, d.patients_per_slot, 1) INTO v_capacity
  FROM doctors d
  LEFT JOIN doctor_locations l ON l.id = v_slot.location_id
  WHERE d.id = v_slot.doctor_id;

  SELECT COUNT(*) INTO v_taken FROM bookings
  WHERE slot_id = v_slot.id AND status <> 'cancelled';

  IF v_slot.is_booked OR v_taken >= COALESCE(v_capacity, 1) OR EXISTS (
    SELECT 1 FROM bookings
    WHERE slot_id = v_slot.id AND patient_id = v_booking.patient_id AND status <> 'cancelled'
  ) THEN
    RETURN 'SLOT_TAKEN';
  END IF;

  UPDATE doctor_availability SET is_booked = (v_taken + 1 >= COALESCE(v_capacity, 1)) WHERE id = v_slot.id;

  UPDATE bookings
  SET status = 'confirmed', updated_at = NOW(),
      cancelled_at = NULL, cancelled_by = NULL, cancellation_reason = NULL, cancellation_note = NULL,
      notes_ar = NULLIF(notes_ar, 'تم الإلغاء — انتهت صلاحية الدفع')
  WHERE id = p_booking_id;

  RETURN 'RESTORED';
END;
$$;

REVOKE ALL ON FUNCTION retake_expired_booking(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION retake_expired_booking(UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
