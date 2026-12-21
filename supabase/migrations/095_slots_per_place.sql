-- 095_slots_per_place.sql
-- Batch 4, stage B: every slot belongs to one of the doctor's places
-- (doctor_locations, migration 094), and so does every booking.
--
-- * doctor_availability.location_id and bookings.location_id.
-- * Existing slots get the place linked to their facility, else the main place.
-- * A new slot with no place gets the same default, so the clinic panel and
--   HIS sync (which set tenant_id) need no change. A place must belong to the
--   slot's own doctor.
-- * A new booking takes its slot's place, so reserve_slot / book_slot_clinic
--   need no change to their inserts.
-- * Patients per slot now comes from the slot's place (falling back to the
--   doctor's number) in reserve_slot and book_slot_clinic. Nothing else in
--   either function changes.
-- * Deleting a place leaves its old slots and bookings with no place (NULL);
--   the API refuses to delete a place that has bookings or future slots.

ALTER TABLE doctor_availability
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES doctor_locations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_doctor_availability_location
  ON doctor_availability (location_id, slot_datetime);

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES doctor_locations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_location
  ON bookings (location_id, appointment_datetime);

-- The place a slot belongs to when none is given: the doctor's active place
-- linked to the slot's facility, else the doctor's main place.
CREATE OR REPLACE FUNCTION doctor_default_location(p_doctor_id UUID, p_tenant_id UUID)
RETURNS UUID
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT id FROM (
    SELECT l.id, 0 AS rank FROM doctor_locations l
    WHERE p_tenant_id IS NOT NULL AND l.doctor_id = p_doctor_id
      AND l.tenant_id = p_tenant_id AND l.is_active
    UNION ALL
    SELECT l.id, 1 FROM doctor_locations l
    WHERE l.doctor_id = p_doctor_id AND l.is_main
  ) c ORDER BY rank LIMIT 1
$$;

-- Fill: existing slots, then existing bookings from their slot.
UPDATE doctor_availability da
SET location_id = doctor_default_location(da.doctor_id, da.tenant_id)
WHERE da.location_id IS NULL;

UPDATE bookings b
SET location_id = da.location_id
FROM doctor_availability da
WHERE b.slot_id = da.id AND b.location_id IS NULL AND da.location_id IS NOT NULL;

-- Slots: default the place on insert; a given place must be the doctor's own.
CREATE OR REPLACE FUNCTION doctor_availability_location() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.location_id IS NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.location_id := doctor_default_location(NEW.doctor_id, NEW.tenant_id);
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM doctor_locations l WHERE l.id = NEW.location_id AND l.doctor_id = NEW.doctor_id
  ) THEN
    RAISE EXCEPTION 'LOCATION_NOT_DOCTORS' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_doctor_availability_location ON doctor_availability;
CREATE TRIGGER trg_doctor_availability_location
  BEFORE INSERT OR UPDATE OF location_id, doctor_id ON doctor_availability
  FOR EACH ROW EXECUTE FUNCTION doctor_availability_location();

-- Bookings: take the slot's place (on insert, and when the slot changes).
CREATE OR REPLACE FUNCTION bookings_location_from_slot() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.slot_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.slot_id IS DISTINCT FROM OLD.slot_id)
     AND (TG_OP = 'UPDATE' OR NEW.location_id IS NULL) THEN
    SELECT da.location_id INTO NEW.location_id FROM doctor_availability da WHERE da.id = NEW.slot_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_location_from_slot ON bookings;
CREATE TRIGGER trg_bookings_location_from_slot
  BEFORE INSERT OR UPDATE OF slot_id ON bookings
  FOR EACH ROW EXECUTE FUNCTION bookings_location_from_slot();

-- reserve_slot: as 093, but patients per slot comes from the slot's place.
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
  SELECT da.is_booked, da.slot_datetime > NOW(), COALESCE(l.patients_per_slot, d.patients_per_slot, 1)
  INTO   v_slot_full, v_slot_future, v_capacity
  FROM   doctor_availability da
  LEFT JOIN doctors d ON d.id = da.doctor_id
  LEFT JOIN doctor_locations l ON l.id = da.location_id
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

-- book_slot_clinic: as 093, but patients per slot comes from the slot's place.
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
  SELECT da.is_booked, COALESCE(l.patients_per_slot, d.patients_per_slot, 1)
  INTO   v_slot_full, v_capacity
  FROM   doctor_availability da
  LEFT JOIN doctors d ON d.id = da.doctor_id
  LEFT JOIN doctor_locations l ON l.id = da.location_id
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
