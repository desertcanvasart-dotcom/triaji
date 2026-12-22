-- Migration 105: who changed an ICU unit, and what
--
-- One row per create, edit, archive or restore of an ICU unit. The user's name
-- is copied in, so the log still reads correctly after the account is renamed.
-- Bed counts keep their own log (icu_availability_log).
--
-- Apply BEFORE deploying the code that goes with it: a unit change is refused
-- when it cannot be logged. Safe to run twice.
--
-- Undo (deletes the log):
--   DROP TABLE IF EXISTS icu_unit_changes;
--   NOTIFY pgrst, 'reload schema';

CREATE TABLE IF NOT EXISTS icu_unit_changes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  icu_unit_id     UUID NOT NULL REFERENCES icu_units(id) ON DELETE CASCADE,
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  action          TEXT NOT NULL CHECK (action IN ('created', 'edited', 'archived', 'restored')),
  before          JSONB,
  after           JSONB,
  changed_by      UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  changed_by_name TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_icu_unit_changes_unit
  ON icu_unit_changes (icu_unit_id, created_at DESC);

ALTER TABLE icu_unit_changes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON icu_unit_changes;
CREATE POLICY service_role_all ON icu_unit_changes
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- The browser keys get no table rights at all.
REVOKE ALL ON icu_unit_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON icu_unit_changes TO service_role;

NOTIFY pgrst, 'reload schema';
