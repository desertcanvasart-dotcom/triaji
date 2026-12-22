-- 097: the working day at a place (batch 4, stage D).
--
-- Queue entries and invoices say which of the doctor's clinics they belong to,
-- so the Today board, the queue and the money can be shown per clinic.
--
-- Existing rows: the place of their booking, else the place of their queue
-- entry (invoices), else the doctor's place for that facility / main place
-- (doctor_default_location, migration 095).
--
-- New rows: a BEFORE INSERT trigger fills location_id the same way when the
-- caller did not set it, so every screen that inserts queue entries or
-- invoices (doctor portal, clinic panel, self check-in) keeps working and is
-- always placed. A place of another doctor is refused.

ALTER TABLE clinic_queue
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES doctor_locations(id) ON DELETE SET NULL;
ALTER TABLE clinic_invoices
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES doctor_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS clinic_queue_location_day_idx
  ON clinic_queue (location_id, queue_date) WHERE location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS clinic_invoices_location_day_idx
  ON clinic_invoices (location_id, invoice_date) WHERE location_id IS NOT NULL;

-- ── Fill ────────────────────────────────────────────────────────────────────
UPDATE clinic_queue q
SET    location_id = COALESCE(
         (SELECT b.location_id FROM bookings b WHERE b.id = q.booking_id),
         doctor_default_location(q.doctor_id, q.tenant_id)
       )
WHERE  q.location_id IS NULL AND q.doctor_id IS NOT NULL;

UPDATE clinic_invoices i
SET    location_id = COALESCE(
         (SELECT b.location_id FROM bookings b WHERE b.id = i.booking_id),
         (SELECT q.location_id FROM clinic_queue q WHERE q.id = i.queue_entry_id),
         doctor_default_location(i.doctor_id, i.tenant_id)
       )
WHERE  i.location_id IS NULL AND i.doctor_id IS NOT NULL;

-- ── New rows ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION clinic_queue_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.location_id IS NULL AND NEW.doctor_id IS NOT NULL THEN
    NEW.location_id := COALESCE(
      (SELECT b.location_id FROM bookings b WHERE b.id = NEW.booking_id),
      doctor_default_location(NEW.doctor_id, NEW.tenant_id)
    );
  ELSIF NEW.location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM doctor_locations l WHERE l.id = NEW.location_id AND l.doctor_id = NEW.doctor_id
  ) THEN
    RAISE EXCEPTION 'LOCATION_NOT_DOCTORS' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clinic_queue_location ON clinic_queue;
CREATE TRIGGER clinic_queue_location
  BEFORE INSERT ON clinic_queue
  FOR EACH ROW EXECUTE FUNCTION clinic_queue_location();

CREATE OR REPLACE FUNCTION clinic_invoices_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.location_id IS NULL AND NEW.doctor_id IS NOT NULL THEN
    NEW.location_id := COALESCE(
      (SELECT b.location_id FROM bookings b WHERE b.id = NEW.booking_id),
      (SELECT q.location_id FROM clinic_queue q WHERE q.id = NEW.queue_entry_id),
      doctor_default_location(NEW.doctor_id, NEW.tenant_id)
    );
  ELSIF NEW.location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM doctor_locations l WHERE l.id = NEW.location_id AND l.doctor_id = NEW.doctor_id
  ) THEN
    RAISE EXCEPTION 'LOCATION_NOT_DOCTORS' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clinic_invoices_location ON clinic_invoices;
CREATE TRIGGER clinic_invoices_location
  BEFORE INSERT ON clinic_invoices
  FOR EACH ROW EXECUTE FUNCTION clinic_invoices_location();

NOTIFY pgrst, 'reload schema';
