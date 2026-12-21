-- 093_patients_per_slot.sql
-- A doctor can take more than one patient in the same slot (1–5, default 1).
--
-- doctor_availability.is_booked keeps its meaning: "this slot is FULL". Every
-- screen that lists open slots (is_booked = false) and every cancel path that
-- sets is_booked = false (a cancel always frees one place) stays correct.
-- Only the two places that TAKE a place change: reserve_slot (patient site,
-- doctor portal, HIS) and the new book_slot_clinic (clinic panel). Both count
-- the slot's live bookings under the slot's row lock, so a slot never takes
-- more than its doctor's number, and the same patient never twice.

ALTER TABLE doctors
  ADD COLUMN IF NOT EXISTS patients_per_slot SMALLINT NOT NULL DEFAULT 1
    CHECK (patients_per_slot BETWEEN 1 AND 5);

CREATE INDEX IF NOT EXISTS idx_bookings_slot_live
  ON bookings (slot_id) WHERE status <> 'cancelled';

-- Same signature as 016, so no caller changes.
CREATE OR REPLACE FUNCTION reserve_slot(
  p_slot_id      UUID,
  p_patient_id   UUID,
  p_doctor_id    UUID,
  p_session_id   UUID,
  p_patient_name TEXT DEFAULT NULL,
  p_phone_number TEXT DEFAULT NULL,
  p_notes        TEXT DEFAULT NULL
) RETURNS TABLE (
  success    BOOLEAN,
  booking_id UUID,
  error_code TEXT
) AS $$
DECLARE
  v_booking_id   UUID;
  v_slot_full    BOOLEAN;
  v_slot_future  BOOLEAN;
  v_capacity     INTEGER;
  v_taken        INTEGER;
BEGIN
  -- Lock and check slot atomically
  SELECT da.is_booked, da.slot_datetime > NOW(), COALESCE(d.patients_per_slot, 1)
  INTO   v_slot_full, v_slot_future, v_capacity
  FROM   doctor_availability da
  LEFT JOIN doctors d ON d.id = da.doctor_id
  WHERE  da.id = p_slot_id
  FOR    UPDATE OF da;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, 'SLOT_NOT_FOUND'::TEXT;
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_taken FROM bookings b
  WHERE  b.slot_id = p_slot_id AND b.status <> 'cancelled';

  -- Full, or this patient already holds a place in it
  IF v_slot_full OR v_taken >= v_capacity OR EXISTS (
    SELECT 1 FROM bookings b
    WHERE  b.slot_id = p_slot_id AND b.patient_id = p_patient_id AND b.status <> 'cancelled'
  ) THEN
    RETURN QUERY SELECT false, NULL::UUID, 'SLOT_TAKEN'::TEXT;
    RETURN;
  END IF;

  IF NOT v_slot_future THEN
    RETURN QUERY SELECT false, NULL::UUID, 'SLOT_PAST'::TEXT;
    RETURN;
  END IF;

  -- Update patient name/phone if provided (for guest patients)
  IF p_patient_name IS NOT NULL THEN
    UPDATE patients SET name_ar = p_patient_name WHERE id = p_patient_id;
  END IF;
  IF p_phone_number IS NOT NULL THEN
    UPDATE patients SET phone_number = p_phone_number WHERE id = p_patient_id;
  END IF;

  -- Full once this place is taken
  UPDATE doctor_availability SET is_booked = (v_taken + 1 >= v_capacity) WHERE id = p_slot_id;

  INSERT INTO bookings (
    patient_id, doctor_id, session_id, slot_id,
    appointment_datetime, duration_minutes, status, booking_source, notes_ar
  )
  SELECT
    p_patient_id, p_doctor_id, p_session_id, p_slot_id,
    da.slot_datetime, da.duration_minutes, 'pending', 'native', p_notes
  FROM doctor_availability da WHERE da.id = p_slot_id
  RETURNING id INTO v_booking_id;

  UPDATE triage_sessions SET booking_id = v_booking_id WHERE id = p_session_id;

  RETURN QUERY SELECT true, v_booking_id, NULL::TEXT;
END;
$$ LANGUAGE plpgsql;

-- Clinic panel booking (apps/admin POST /api/admin/bookings): same rules,
-- booking inserted under the same lock. Returns the new booking's id.
CREATE OR REPLACE FUNCTION book_slot_clinic(
  p_slot_id           UUID,
  p_patient_id        UUID,
  p_doctor_id         UUID,
  p_tenant_id         UUID,
  p_notes             TEXT,
  p_booked_by_role    TEXT,
  p_booked_by_user_id UUID,
  p_booked_by_name    TEXT
) RETURNS TABLE (
  success    BOOLEAN,
  booking_id UUID,
  error_code TEXT
) AS $$
DECLARE
  v_booking_id UUID;
  v_slot_full  BOOLEAN;
  v_capacity   INTEGER;
  v_taken      INTEGER;
BEGIN
  SELECT da.is_booked, COALESCE(d.patients_per_slot, 1)
  INTO   v_slot_full, v_capacity
  FROM   doctor_availability da
  LEFT JOIN doctors d ON d.id = da.doctor_id
  WHERE  da.id = p_slot_id AND da.doctor_id = p_doctor_id
  FOR    UPDATE OF da;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, 'SLOT_NOT_FOUND'::TEXT;
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_taken FROM bookings b
  WHERE  b.slot_id = p_slot_id AND b.status <> 'cancelled';

  IF v_slot_full OR v_taken >= v_capacity OR EXISTS (
    SELECT 1 FROM bookings b
    WHERE  b.slot_id = p_slot_id AND b.patient_id = p_patient_id AND b.status <> 'cancelled'
  ) THEN
    RETURN QUERY SELECT false, NULL::UUID, 'SLOT_TAKEN'::TEXT;
    RETURN;
  END IF;

  UPDATE doctor_availability SET is_booked = (v_taken + 1 >= v_capacity) WHERE id = p_slot_id;

  INSERT INTO bookings (
    tenant_id, patient_id, doctor_id, slot_id,
    appointment_datetime, duration_minutes, status, booking_source, notes_ar,
    booked_by_role, booked_by_user_id, booked_by_name
  )
  SELECT
    p_tenant_id, p_patient_id, p_doctor_id, p_slot_id,
    da.slot_datetime, COALESCE(da.duration_minutes, 30), 'confirmed', 'native', p_notes,
    p_booked_by_role, p_booked_by_user_id, p_booked_by_name
  FROM doctor_availability da WHERE da.id = p_slot_id
  RETURNING id INTO v_booking_id;

  RETURN QUERY SELECT true, v_booking_id, NULL::TEXT;
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION book_slot_clinic(UUID, UUID, UUID, UUID, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION book_slot_clinic(UUID, UUID, UUID, UUID, TEXT, TEXT, UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
