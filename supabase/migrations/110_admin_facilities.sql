-- Migration 110: more facilities for one login
--
-- admin_users has one row per login, so one facility and one role. A doctor who
-- owns a clinic can also run a lab, a pharmacy or a hospital with the same login:
-- each extra facility is a row here, next to the clinic in admin_users.
--
-- The facility is waiting for approval while tenants.is_active is false. Which
-- facility the login works on is chosen per browser (the admin-facility cookie);
-- the server checks the choice against this table on every request.
--
-- Insurers are left out on purpose: they decide on the claims that clinics, labs
-- and pharmacies send, so one login must not be on both sides.
--
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS admin_facilities (
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_id),
  CONSTRAINT admin_facilities_role CHECK (role IN ('lab_owner', 'pharmacy_owner', 'tenant_admin'))
);
CREATE INDEX IF NOT EXISTS idx_admin_facilities_tenant ON admin_facilities (tenant_id);

ALTER TABLE admin_facilities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all ON admin_facilities;
CREATE POLICY service_role_all ON admin_facilities FOR ALL USING (auth.role() = 'service_role');
