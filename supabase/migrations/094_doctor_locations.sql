-- 094_doctor_locations.sql
-- عياداتي: the places where a doctor works (batch 4, stage A).
--
-- A place is light: name, address, phone, governorate + area, map pin,
-- visit / follow-up price, patients per slot and weekly hours. It may point
-- at a facility (tenant) that is itself on DoctorTrio, but it is not one.
-- Up to 5 per doctor (checked by the API); exactly one is the MAIN place.
--
-- Until later stages move each reader to "the booking's place", the main
-- place and the old fields on doctors stay in step BOTH ways, by trigger:
--   doctor_locations (main)  ->  doctors.clinic_address_ar, governorate_id,
--                                location, consultation_fee_egp, patients_per_slot
--   doctors (those fields)   ->  the main place
-- so every existing reader and writer of those doctors fields keeps working.
-- pg_trigger_depth() stops the two triggers from feeding each other.

CREATE TABLE IF NOT EXISTS doctor_locations (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id          UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  tenant_id          UUID REFERENCES tenants(id) ON DELETE SET NULL,
  name_ar            TEXT NOT NULL CHECK (char_length(btrim(name_ar)) BETWEEN 1 AND 80),
  name_en            TEXT CHECK (name_en IS NULL OR char_length(name_en) <= 80),
  address_ar         TEXT CHECK (address_ar IS NULL OR char_length(address_ar) <= 300),
  address_en         TEXT CHECK (address_en IS NULL OR char_length(address_en) <= 300),
  phone              TEXT CHECK (phone IS NULL OR char_length(phone) <= 30),
  governorate_id     UUID REFERENCES governorates(id),
  area_ar            TEXT CHECK (area_ar IS NULL OR char_length(area_ar) <= 80),
  lat                DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  lng                DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  location           geometry(Point, 4326) GENERATED ALWAYS AS (
                       CASE WHEN lat IS NOT NULL AND lng IS NOT NULL
                            THEN ST_SetSRID(ST_MakePoint(lng, lat), 4326) END
                     ) STORED,
  visit_fee_egp      NUMERIC(10,2) CHECK (visit_fee_egp IS NULL OR visit_fee_egp >= 0),
  follow_up_fee_egp  NUMERIC(10,2) CHECK (follow_up_fee_egp IS NULL OR follow_up_fee_egp >= 0),
  patients_per_slot  SMALLINT NOT NULL DEFAULT 1 CHECK (patients_per_slot BETWEEN 1 AND 5),
  -- Weekly hours, day 0 = Sunday … 6 = Saturday; a missing day is closed:
  -- {"0": {"from": "17:00", "to": "21:00"}, ...}
  hours              JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(hours) = 'object'),
  is_main            BOOLEAN NOT NULL DEFAULT false,
  is_active          BOOLEAN NOT NULL DEFAULT true,
  sort_order         SMALLINT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((lat IS NULL) = (lng IS NULL)),
  CHECK (NOT is_main OR is_active)
);
CREATE INDEX IF NOT EXISTS idx_doctor_locations_doctor ON doctor_locations (doctor_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS uq_doctor_locations_main ON doctor_locations (doctor_id) WHERE is_main;

ALTER TABLE doctor_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all_doctor_locations ON doctor_locations;
CREATE POLICY service_role_all_doctor_locations ON doctor_locations
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Fill: one main place per doctor from what is on doctors today.
INSERT INTO doctor_locations (
  doctor_id, tenant_id, name_ar, address_ar, phone, governorate_id,
  lat, lng, visit_fee_egp, patients_per_slot, is_main, is_active
)
SELECT
  d.id,
  d.tenant_id,
  LEFT(COALESCE(NULLIF(btrim(da.clinic_name_ar), ''), NULLIF(btrim(t.name_ar), ''), 'العيادة'), 80),
  LEFT(COALESCE(NULLIF(btrim(d.clinic_address_ar), ''), NULLIF(btrim(da.clinic_address_ar), '')), 300),
  LEFT(NULLIF(btrim(da.clinic_phone), ''), 30),
  d.governorate_id,
  CASE WHEN d.location IS NOT NULL THEN ST_Y(d.location::geometry) END,
  CASE WHEN d.location IS NOT NULL THEN ST_X(d.location::geometry) END,
  d.consultation_fee_egp,
  d.patients_per_slot,
  true,
  true
FROM doctors d
LEFT JOIN LATERAL (
  SELECT clinic_name_ar, clinic_address_ar, clinic_phone
  FROM doctor_accounts a WHERE a.doctor_id = d.id
  ORDER BY a.created_at LIMIT 1
) da ON true
LEFT JOIN tenants t ON t.id = d.tenant_id
WHERE NOT EXISTS (SELECT 1 FROM doctor_locations l WHERE l.doctor_id = d.id);

-- Main place -> doctors
CREATE OR REPLACE FUNCTION doctor_locations_to_doctor() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR NOT NEW.is_main THEN
    RETURN NEW;
  END IF;
  UPDATE doctors d SET
    clinic_address_ar    = NEW.address_ar,
    governorate_id       = COALESCE(NEW.governorate_id, d.governorate_id),
    location             = NEW.location,
    consultation_fee_egp = NEW.visit_fee_egp,
    patients_per_slot    = NEW.patients_per_slot
  WHERE d.id = NEW.doctor_id
    AND (d.clinic_address_ar    IS DISTINCT FROM NEW.address_ar
      OR d.governorate_id       IS DISTINCT FROM COALESCE(NEW.governorate_id, d.governorate_id)
      OR d.location::text       IS DISTINCT FROM NEW.location::text
      OR d.consultation_fee_egp IS DISTINCT FROM NEW.visit_fee_egp
      OR d.patients_per_slot    IS DISTINCT FROM NEW.patients_per_slot);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_doctor_locations_to_doctor ON doctor_locations;
CREATE TRIGGER trg_doctor_locations_to_doctor
  AFTER INSERT OR UPDATE ON doctor_locations
  FOR EACH ROW EXECUTE FUNCTION doctor_locations_to_doctor();

-- doctors -> main place (and a new doctor gets a main place)
CREATE OR REPLACE FUNCTION doctor_to_main_location() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO doctor_locations (
      doctor_id, tenant_id, name_ar, address_ar, governorate_id, lat, lng,
      visit_fee_egp, patients_per_slot, is_main, is_active
    ) VALUES (
      NEW.id, NEW.tenant_id, 'العيادة', LEFT(NULLIF(btrim(NEW.clinic_address_ar), ''), 300), NEW.governorate_id,
      CASE WHEN NEW.location IS NOT NULL THEN ST_Y(NEW.location::geometry) END,
      CASE WHEN NEW.location IS NOT NULL THEN ST_X(NEW.location::geometry) END,
      NEW.consultation_fee_egp, NEW.patients_per_slot, true, true
    );
    RETURN NEW;
  END IF;
  UPDATE doctor_locations l SET
    address_ar        = LEFT(NULLIF(btrim(NEW.clinic_address_ar), ''), 300),
    governorate_id    = NEW.governorate_id,
    lat               = CASE WHEN NEW.location IS NOT NULL THEN ST_Y(NEW.location::geometry) END,
    lng               = CASE WHEN NEW.location IS NOT NULL THEN ST_X(NEW.location::geometry) END,
    visit_fee_egp     = NEW.consultation_fee_egp,
    patients_per_slot = NEW.patients_per_slot,
    updated_at        = NOW()
  WHERE l.doctor_id = NEW.id AND l.is_main;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_doctor_to_main_location_ins ON doctors;
CREATE TRIGGER trg_doctor_to_main_location_ins
  AFTER INSERT ON doctors
  FOR EACH ROW EXECUTE FUNCTION doctor_to_main_location();

DROP TRIGGER IF EXISTS trg_doctor_to_main_location_upd ON doctors;
CREATE TRIGGER trg_doctor_to_main_location_upd
  AFTER UPDATE OF clinic_address_ar, governorate_id, location, consultation_fee_egp, patients_per_slot ON doctors
  FOR EACH ROW
  WHEN (OLD.clinic_address_ar    IS DISTINCT FROM NEW.clinic_address_ar
     OR OLD.governorate_id       IS DISTINCT FROM NEW.governorate_id
     OR OLD.location::text       IS DISTINCT FROM NEW.location::text
     OR OLD.consultation_fee_egp IS DISTINCT FROM NEW.consultation_fee_egp
     OR OLD.patients_per_slot    IS DISTINCT FROM NEW.patients_per_slot)
  EXECUTE FUNCTION doctor_to_main_location();

NOTIFY pgrst, 'reload schema';
