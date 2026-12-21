-- 083: packages / bundles a clinic sells, the sessions drawn from them, and
-- discounts with a reason.
--
-- Dental and physiotherapy clinics sell a course of visits at one price
-- ("6 physiotherapy sessions, 1,500") or a bundle of services ("cleaning +
-- two fillings"). Until now every visit was charged on its own.
--
--   clinic_packages          what the clinic offers (its catalogue)
--   clinic_patient_packages  one sold to a patient; billed by one invoice that
--                            can be paid in parts (migration 082)
--   clinic_package_sessions  each visit drawn from a sold package
--
-- The patient is identified by phone, as on the rest of the clinic panel: a
-- walk-in often has no patient record.

CREATE TABLE IF NOT EXISTS clinic_packages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id),
  name            TEXT NOT NULL,
  -- What is inside, in the clinic's words (for a bundle of different services).
  description     TEXT,
  sessions_count  INTEGER NOT NULL CHECK (sessions_count > 0),
  price_egp       DECIMAL(10,2) NOT NULL CHECK (price_egp >= 0),
  -- Days the package stays usable after it is sold; NULL = no expiry.
  validity_days   INTEGER CHECK (validity_days IS NULL OR validity_days > 0),
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clinic_packages_tenant ON clinic_packages (tenant_id);

CREATE TABLE IF NOT EXISTS clinic_patient_packages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id),
  package_id      UUID REFERENCES clinic_packages(id) ON DELETE SET NULL,
  invoice_id      UUID REFERENCES clinic_invoices(id) ON DELETE SET NULL,
  patient_id      UUID REFERENCES patients(id) ON DELETE SET NULL,
  patient_phone   TEXT NOT NULL,
  patient_name    TEXT NOT NULL,
  -- Copied from the catalogue at the time of sale, so later edits to the
  -- catalogue do not change what this patient bought.
  name            TEXT NOT NULL,
  sessions_total  INTEGER NOT NULL CHECK (sessions_total > 0),
  sessions_used   INTEGER NOT NULL DEFAULT 0 CHECK (sessions_used >= 0),
  price_egp       DECIMAL(10,2) NOT NULL CHECK (price_egp >= 0),
  expires_on      DATE,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  sold_by         UUID,
  sold_by_name    TEXT,
  sold_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT clinic_patient_packages_used_le_total CHECK (sessions_used <= sessions_total)
);

CREATE INDEX IF NOT EXISTS idx_patient_packages_tenant_phone ON clinic_patient_packages (tenant_id, patient_phone);
CREATE INDEX IF NOT EXISTS idx_patient_packages_invoice ON clinic_patient_packages (invoice_id);

CREATE TABLE IF NOT EXISTS clinic_package_sessions (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id),
  patient_package_id  UUID NOT NULL REFERENCES clinic_patient_packages(id) ON DELETE CASCADE,
  queue_entry_id      UUID REFERENCES clinic_queue(id) ON DELETE SET NULL,
  booking_id          UUID REFERENCES bookings(id) ON DELETE SET NULL,
  session_number      INTEGER NOT NULL,
  used_on             DATE NOT NULL,
  used_by             UUID,
  used_by_name        TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_package_sessions_package ON clinic_package_sessions (patient_package_id);
-- A visit draws at most one session.
CREATE UNIQUE INDEX IF NOT EXISTS idx_package_sessions_queue
  ON clinic_package_sessions (queue_entry_id) WHERE queue_entry_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_package_sessions_booking
  ON clinic_package_sessions (booking_id) WHERE booking_id IS NOT NULL AND queue_entry_id IS NULL;

ALTER TABLE clinic_packages         ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_patient_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_package_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_clinic_packages" ON clinic_packages;
CREATE POLICY "service_role_all_clinic_packages" ON clinic_packages
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_all_clinic_patient_packages" ON clinic_patient_packages;
CREATE POLICY "service_role_all_clinic_patient_packages" ON clinic_patient_packages
  FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_all_clinic_package_sessions" ON clinic_package_sessions;
CREATE POLICY "service_role_all_clinic_package_sessions" ON clinic_package_sessions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Discounts: why one was given, and how far staff other than the owner may go.
ALTER TABLE clinic_invoices
  ADD COLUMN IF NOT EXISTS discount_reason TEXT;

ALTER TABLE tenant_config
  ADD COLUMN IF NOT EXISTS staff_discount_max_pct INTEGER NOT NULL DEFAULT 0
    CHECK (staff_discount_max_pct BETWEEN 0 AND 100);
