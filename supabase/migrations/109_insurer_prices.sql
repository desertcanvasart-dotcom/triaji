-- Migration 109: what an insurer pays by contract
--
-- A doctor's insurers (088) already carry the usual coverage share. A contract
-- also fixes what the visit costs for that insurer's patients:
--   doctor_insurers.discount_pct   a discount off the doctor's own prices
--   doctor_insurer_prices          an agreed price for one visit type (079)
--
-- On an invoice the agreed price of the visit type wins; a visit type without
-- one takes the insurer's discount.
--
-- Safe to run twice.

ALTER TABLE doctor_insurers
  ADD COLUMN IF NOT EXISTS discount_pct DECIMAL(5,2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'doctor_insurers_discount') THEN
    ALTER TABLE doctor_insurers
      ADD CONSTRAINT doctor_insurers_discount CHECK (discount_pct IS NULL OR (discount_pct > 0 AND discount_pct <= 100));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS doctor_insurer_prices (
  insurer_id     UUID NOT NULL REFERENCES doctor_insurers(id) ON DELETE CASCADE,
  visit_type_id  UUID NOT NULL REFERENCES doctor_visit_types(id) ON DELETE CASCADE,
  price_egp      DECIMAL(10,2) NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (insurer_id, visit_type_id),
  CONSTRAINT doctor_insurer_prices_nonneg CHECK (price_egp >= 0)
);
CREATE INDEX IF NOT EXISTS idx_doctor_insurer_prices_type ON doctor_insurer_prices (visit_type_id);

ALTER TABLE doctor_insurer_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all ON doctor_insurer_prices;
CREATE POLICY service_role_all ON doctor_insurer_prices FOR ALL USING (auth.role() = 'service_role');
