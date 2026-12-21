-- 092_doctor_patient_files.sql
-- The doctor's own file on a patient, edited from the visit page.
--
-- Clinic-side only: the patient's own profile (allergies, chronic conditions
-- they entered) is never changed or deleted from here. The doctor ADDS
-- allergies / conditions, and keeps blood type, national ID, a note and
-- attachments (scans, old reports) for this patient. One file per doctor per
-- patient; the patient does not see it.

CREATE TABLE IF NOT EXISTS doctor_patient_files (
  doctor_id           UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id          UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  blood_type          TEXT CHECK (blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  national_id         TEXT CHECK (national_id ~ '^[0-9]{14}$'),
  allergies           TEXT[] NOT NULL DEFAULT '{}',
  chronic_conditions  TEXT[] NOT NULL DEFAULT '{}',
  notes               TEXT,
  updated_by_name     TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (doctor_id, patient_id)
);

CREATE TABLE IF NOT EXISTS doctor_patient_attachments (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id         UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id        UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  booking_id        UUID REFERENCES bookings(id) ON DELETE SET NULL,
  storage_path      TEXT NOT NULL UNIQUE,   -- inside the private clinical-documents bucket
  file_name         TEXT NOT NULL,
  mime_type         TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL,
  title             TEXT,
  uploaded_by_name  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doctor_patient_attachments
  ON doctor_patient_attachments (doctor_id, patient_id, created_at DESC);

ALTER TABLE doctor_patient_files       ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_patient_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all_doctor_patient_files ON doctor_patient_files;
CREATE POLICY service_role_all_doctor_patient_files ON doctor_patient_files
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS service_role_all_doctor_patient_attachments ON doctor_patient_attachments;
CREATE POLICY service_role_all_doctor_patient_attachments ON doctor_patient_attachments
  FOR ALL TO service_role USING (true) WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
