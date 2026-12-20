-- Migration 085: a doctor's saved price list
--
-- The extras a doctor bills on top of the visit price (scaling, a filling,
-- an injection, a dressing…). Saved once, then added to an invoice from the
-- exam page with one tap instead of being typed every time. The invoice keeps
-- its own copy of the description and price (clinic_invoices.line_items), so
-- editing or deleting an item never changes past invoices.

CREATE TABLE IF NOT EXISTS doctor_price_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id   UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  price_egp   DECIMAL(10,2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_price_items_name_len CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT doctor_price_items_price_nonneg CHECK (price_egp >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_price_items_doctor_name ON doctor_price_items (doctor_id, lower(name));

ALTER TABLE doctor_price_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON doctor_price_items;
CREATE POLICY service_role_all ON doctor_price_items
  FOR ALL USING (auth.role() = 'service_role');
