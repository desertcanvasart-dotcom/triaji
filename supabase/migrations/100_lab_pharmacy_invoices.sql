-- 100: Invoices for labs and pharmacies.
--
-- Labs had no invoice table. Pharmacies had one (038), but it demanded a
-- prescription and a doctor on every invoice, so a counter sale was impossible,
-- and the number function its API calls never existed.
--
--   lab_invoices                    new, same shape as pharmacy_invoices
--   pharmacy_invoices               prescription and doctor become optional
--   both                            who collected, one live invoice per order /
--                                   prescription, unique numbers, sane amounts
--   next_provider_invoice_number()  LAB-2026-00001 / PH-2026-00001 per tenant
--
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS lab_invoices (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id),
  routing_id        UUID REFERENCES lab_order_routing(id),
  patient_id        UUID REFERENCES patients(id),
  patient_name_ar   TEXT NOT NULL,
  doctor_id         UUID REFERENCES doctors(id),
  invoice_date      DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Africa/Cairo')::date,
  invoice_number    TEXT NOT NULL,

  -- [{ description, qty, unit_price_egp }]
  line_items        JSONB NOT NULL DEFAULT '[]',
  subtotal_egp      DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount_egp      DECIMAL(10,2) NOT NULL DEFAULT 0,
  insurance_covered DECIMAL(10,2) NOT NULL DEFAULT 0,
  patient_pays_egp  DECIMAL(10,2) NOT NULL DEFAULT 0,

  status            invoice_status NOT NULL DEFAULT 'issued',
  payment_method    payment_method,
  paid_at           TIMESTAMPTZ,

  notes_ar          TEXT,
  created_by        UUID REFERENCES admin_users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE lab_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_all_lab_invoices" ON lab_invoices;
CREATE POLICY "service_role_all_lab_invoices" ON lab_invoices
  FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE pharmacy_invoices
  ALTER COLUMN routing_id DROP NOT NULL,
  ALTER COLUMN doctor_id  DROP NOT NULL;

ALTER TABLE lab_invoices      ADD COLUMN IF NOT EXISTS collected_by_name TEXT;
ALTER TABLE pharmacy_invoices ADD COLUMN IF NOT EXISTS collected_by_name TEXT;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['lab_invoices', 'pharmacy_invoices'] LOOP
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I (tenant_id, invoice_number)', t || '_number', t);
    -- A cancelled invoice frees its order for a new one.
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I (routing_id) WHERE status <> ''cancelled''', t || '_one_per_order', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id, invoice_date)', t || '_tenant_date', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id, paid_at) WHERE paid_at IS NOT NULL', t || '_tenant_paid', t);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_amounts') THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I CHECK (discount_egp >= 0 AND insurance_covered >= 0 AND patient_pays_egp = subtotal_egp - discount_egp - insurance_covered AND patient_pays_egp >= 0)',
        t, t || '_amounts');
    END IF;
  END LOOP;
END $$;

-- The next free number. Two desks can read the same one; the unique index then
-- refuses the second and the API asks again.
CREATE OR REPLACE FUNCTION next_provider_invoice_number(p_kind TEXT, p_tenant_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  prefix TEXT;
  seq    INTEGER;
BEGIN
  IF p_kind NOT IN ('lab', 'pharmacy') THEN
    RAISE EXCEPTION 'unknown_kind';
  END IF;
  prefix := CASE p_kind WHEN 'lab' THEN 'LAB-' ELSE 'PH-' END
            || to_char(NOW() AT TIME ZONE 'Africa/Cairo', 'YYYY') || '-';
  EXECUTE format(
    'SELECT COALESCE(MAX(substring(invoice_number FROM ''\d+$'')::INTEGER), 0) + 1 FROM %I WHERE tenant_id = $1 AND invoice_number ~ (''^'' || $2 || ''\d{1,9}$'')',
    p_kind || '_invoices')
  INTO seq USING p_tenant_id, prefix;
  RETURN prefix || lpad(seq::TEXT, 5, '0');
END;
$$;

REVOKE ALL ON FUNCTION next_provider_invoice_number(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION next_provider_invoice_number(TEXT, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
