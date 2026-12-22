-- 101: Insurance for labs and pharmacies.
--
-- lab_invoices / pharmacy_invoices already hold the insurer's share
-- (insurance_covered). This adds, per lab or pharmacy (tenant):
--
--   provider_insurers               its own insurer list
--   {lab,pharmacy}_invoices.*       insurer, claim number, day sent, and what
--                                   the insurer paid and rejected
--   provider_insurer_payments       money received from an insurer
--   provider_insurer_allocations    how each payment is split across claims
--
-- insurance_paid_egp is kept on the invoice, so one CHECK guarantees that paid
-- + rejected never passes the insurer's share. Only the two functions below
-- change it. Changes no existing data. Safe to run twice.

CREATE TABLE IF NOT EXISTS provider_insurers (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  provider_code       TEXT REFERENCES insurance_providers(code) ON DELETE SET NULL,
  coverage_pct        DECIMAL(5,2),
  payment_terms_days  INTEGER,
  phone               TEXT,
  notes               TEXT,
  active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT provider_insurers_name_len CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT provider_insurers_coverage CHECK (coverage_pct IS NULL OR (coverage_pct > 0 AND coverage_pct <= 100)),
  CONSTRAINT provider_insurers_terms CHECK (payment_terms_days IS NULL OR payment_terms_days BETWEEN 0 AND 365)
);
CREATE UNIQUE INDEX IF NOT EXISTS provider_insurers_name ON provider_insurers (tenant_id, lower(name));

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['lab_invoices', 'pharmacy_invoices'] LOOP
    EXECUTE format('ALTER TABLE %I
      ADD COLUMN IF NOT EXISTS insurer_id UUID REFERENCES provider_insurers(id) ON DELETE RESTRICT,
      ADD COLUMN IF NOT EXISTS insurance_claim_ref TEXT,
      ADD COLUMN IF NOT EXISTS insurance_submitted_on DATE,
      ADD COLUMN IF NOT EXISTS insurance_paid_egp DECIMAL(10,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS insurance_rejected_egp DECIMAL(10,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS insurance_reject_reason TEXT', t);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_insurer_range') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (
        insurance_paid_egp >= 0 AND insurance_rejected_egp >= 0
        AND insurance_paid_egp + insurance_rejected_egp <= insurance_covered)', t, t || '_insurer_range');
    END IF;
    -- An invoice the insurer paid on can't be cancelled under that money.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_cancel_unpaid') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (status <> ''cancelled'' OR insurance_paid_egp = 0)',
        t, t || '_cancel_unpaid');
    END IF;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id, invoice_date) WHERE insurance_covered > 0', t || '_insured', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (insurer_id) WHERE insurer_id IS NOT NULL', t || '_insurer', t);
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS provider_insurer_payments (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  insurer_id       UUID NOT NULL REFERENCES provider_insurers(id) ON DELETE RESTRICT,
  payment_date     DATE NOT NULL,
  amount_egp       DECIMAL(12,2) NOT NULL CHECK (amount_egp > 0),
  reference        TEXT,
  notes            TEXT,
  created_by_name  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS provider_insurer_payments_tenant ON provider_insurer_payments (tenant_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS provider_insurer_payments_insurer ON provider_insurer_payments (insurer_id);

CREATE TABLE IF NOT EXISTS provider_insurer_allocations (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_id           UUID NOT NULL REFERENCES provider_insurer_payments(id) ON DELETE CASCADE,
  lab_invoice_id       UUID REFERENCES lab_invoices(id) ON DELETE RESTRICT,
  pharmacy_invoice_id  UUID REFERENCES pharmacy_invoices(id) ON DELETE RESTRICT,
  amount_egp           DECIMAL(10,2) NOT NULL CHECK (amount_egp > 0),
  CONSTRAINT provider_insurer_allocations_one CHECK (num_nonnulls(lab_invoice_id, pharmacy_invoice_id) = 1),
  UNIQUE (payment_id, lab_invoice_id),
  UNIQUE (payment_id, pharmacy_invoice_id)
);
CREATE INDEX IF NOT EXISTS provider_insurer_allocations_lab ON provider_insurer_allocations (lab_invoice_id) WHERE lab_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS provider_insurer_allocations_pharmacy ON provider_insurer_allocations (pharmacy_invoice_id) WHERE pharmacy_invoice_id IS NOT NULL;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['provider_insurers', 'provider_insurer_payments', 'provider_insurer_allocations'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS service_role_all ON %I', t);
    EXECUTE format('CREATE POLICY service_role_all ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- Record money from an insurer against its claims; the payment is their total.
-- p_allocations: [{ "invoice_id": uuid, "amount_egp": number }, ...]
-- Raises: unknown_kind, insurer_not_found, no_allocations, claim_not_open.
CREATE OR REPLACE FUNCTION record_provider_insurer_payment(
  p_kind        TEXT,
  p_tenant_id   UUID,
  p_insurer_id  UUID,
  p_date        DATE,
  p_reference   TEXT,
  p_notes       TEXT,
  p_by          TEXT,
  p_allocations JSONB
) RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_payment UUID;
  v_total   NUMERIC;
  v_rows    INTEGER;
  alloc     RECORD;
BEGIN
  IF p_kind NOT IN ('lab', 'pharmacy') THEN
    RAISE EXCEPTION 'unknown_kind';
  END IF;
  PERFORM 1 FROM provider_insurers WHERE id = p_insurer_id AND tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'insurer_not_found';
  END IF;
  SELECT SUM(round((a->>'amount_egp')::NUMERIC, 2)) INTO v_total FROM jsonb_array_elements(p_allocations) a;
  IF v_total IS NULL OR v_total <= 0 THEN
    RAISE EXCEPTION 'no_allocations';
  END IF;

  INSERT INTO provider_insurer_payments (tenant_id, insurer_id, payment_date, amount_egp, reference, notes, created_by_name)
  VALUES (p_tenant_id, p_insurer_id, p_date, v_total, p_reference, p_notes, p_by)
  RETURNING id INTO v_payment;

  -- Sorted by invoice so two payments never lock the same claims in opposite order.
  FOR alloc IN
    SELECT (a->>'invoice_id')::UUID AS invoice_id, round((a->>'amount_egp')::NUMERIC, 2) AS amount
    FROM jsonb_array_elements(p_allocations) a
    ORDER BY 1
  LOOP
    EXECUTE format(
      'UPDATE %I SET insurance_paid_egp = insurance_paid_egp + $1
       WHERE id = $2 AND tenant_id = $3 AND insurer_id = $4 AND status <> ''cancelled''
         AND insurance_paid_egp + insurance_rejected_egp + $1 <= insurance_covered', p_kind || '_invoices')
    USING alloc.amount, alloc.invoice_id, p_tenant_id, p_insurer_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'claim_not_open';
    END IF;
    EXECUTE format('INSERT INTO provider_insurer_allocations (payment_id, %I, amount_egp) VALUES ($1, $2, $3)', p_kind || '_invoice_id')
    USING v_payment, alloc.invoice_id, alloc.amount;
  END LOOP;
  RETURN v_payment;
END $$;

-- Undo a payment entered by mistake: its claims are owed again.
-- Raises: payment_not_found.
CREATE OR REPLACE FUNCTION delete_provider_insurer_payment(p_tenant_id UUID, p_payment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM provider_insurer_payments WHERE id = p_payment_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_not_found';
  END IF;
  UPDATE lab_invoices i SET insurance_paid_egp = i.insurance_paid_egp - a.amount_egp
    FROM provider_insurer_allocations a WHERE a.payment_id = p_payment_id AND a.lab_invoice_id = i.id;
  UPDATE pharmacy_invoices i SET insurance_paid_egp = i.insurance_paid_egp - a.amount_egp
    FROM provider_insurer_allocations a WHERE a.payment_id = p_payment_id AND a.pharmacy_invoice_id = i.id;
  DELETE FROM provider_insurer_payments WHERE id = p_payment_id;
END $$;

REVOKE ALL ON FUNCTION record_provider_insurer_payment(TEXT, UUID, UUID, DATE, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION delete_provider_insurer_payment(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_provider_insurer_payment(TEXT, UUID, UUID, DATE, TEXT, TEXT, TEXT, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION delete_provider_insurer_payment(UUID, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
