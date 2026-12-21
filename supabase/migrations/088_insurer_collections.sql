-- 088: Insurer collections — which insurer owes each invoice's insurance
-- share, what the insurer has paid against it, and what it rejected.
--
-- clinic_invoices.insurance_covered (034) already holds the insurer's share.
-- This adds:
--   doctor_insurers            the doctor's own insurer list (optionally tied
--                              to a platform insurance_providers code)
--   clinic_invoices.insurer_*  insurer, claim / approval number, the day the
--                              claim was submitted, and any amount rejected
--   doctor_insurer_payments    money received from an insurer
--   doctor_insurer_allocations how each payment is split across claims
--
-- record_insurer_payment() and set_insurer_rejection() lock the invoices they
-- touch so paid + rejected can never exceed the insurer's share.

CREATE TABLE IF NOT EXISTS doctor_insurers (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id           UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  provider_code       TEXT REFERENCES insurance_providers(code) ON DELETE SET NULL,
  coverage_pct        DECIMAL(5,2),
  payment_terms_days  INTEGER,
  phone               TEXT,
  email               TEXT,
  notes               TEXT,
  active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_insurers_name_len CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT doctor_insurers_coverage CHECK (coverage_pct IS NULL OR (coverage_pct > 0 AND coverage_pct <= 100)),
  CONSTRAINT doctor_insurers_terms CHECK (payment_terms_days IS NULL OR payment_terms_days BETWEEN 0 AND 365)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_doctor_insurers_name ON doctor_insurers (doctor_id, lower(name));

ALTER TABLE clinic_invoices
  ADD COLUMN IF NOT EXISTS insurer_id UUID REFERENCES doctor_insurers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS insurance_claim_ref TEXT,
  ADD COLUMN IF NOT EXISTS insurance_submitted_on DATE,
  ADD COLUMN IF NOT EXISTS insurance_rejected_egp DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS insurance_reject_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clinic_invoices_rejected_range') THEN
    ALTER TABLE clinic_invoices
      ADD CONSTRAINT clinic_invoices_rejected_range
      CHECK (insurance_rejected_egp >= 0 AND insurance_rejected_egp <= insurance_covered);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_invoices_insurer ON clinic_invoices (insurer_id) WHERE insurer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_doctor_insured ON clinic_invoices (doctor_id, invoice_date) WHERE insurance_covered > 0;

CREATE TABLE IF NOT EXISTS doctor_insurer_payments (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id        UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  insurer_id       UUID NOT NULL REFERENCES doctor_insurers(id) ON DELETE RESTRICT,
  payment_date     DATE NOT NULL,
  amount_egp       DECIMAL(12,2) NOT NULL,
  reference        TEXT,
  notes            TEXT,
  created_by_name  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_insurer_payments_amount CHECK (amount_egp > 0)
);
CREATE INDEX IF NOT EXISTS idx_insurer_payments_doctor ON doctor_insurer_payments (doctor_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_insurer_payments_insurer ON doctor_insurer_payments (insurer_id);

CREATE TABLE IF NOT EXISTS doctor_insurer_allocations (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_id  UUID NOT NULL REFERENCES doctor_insurer_payments(id) ON DELETE CASCADE,
  invoice_id  UUID NOT NULL REFERENCES clinic_invoices(id) ON DELETE CASCADE,
  amount_egp  DECIMAL(10,2) NOT NULL,
  CONSTRAINT doctor_insurer_allocations_amount CHECK (amount_egp > 0),
  CONSTRAINT doctor_insurer_allocations_once UNIQUE (payment_id, invoice_id)
);
CREATE INDEX IF NOT EXISTS idx_insurer_allocations_invoice ON doctor_insurer_allocations (invoice_id);

ALTER TABLE doctor_insurers ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_insurer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_insurer_allocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON doctor_insurers;
CREATE POLICY service_role_all ON doctor_insurers FOR ALL USING (auth.role() = 'service_role');
DROP POLICY IF EXISTS service_role_all ON doctor_insurer_payments;
CREATE POLICY service_role_all ON doctor_insurer_payments FOR ALL USING (auth.role() = 'service_role');
DROP POLICY IF EXISTS service_role_all ON doctor_insurer_allocations;
CREATE POLICY service_role_all ON doctor_insurer_allocations FOR ALL USING (auth.role() = 'service_role');

-- Record money from an insurer and split it across that insurer's claims.
-- p_allocations: [{ "invoice_id": uuid, "amount_egp": number }, ...]
-- Raises: insurer_not_found, claim_not_found, over_allocated, exceeds_payment.
CREATE OR REPLACE FUNCTION record_insurer_payment(
  p_doctor_id   UUID,
  p_insurer_id  UUID,
  p_date        DATE,
  p_amount      NUMERIC,
  p_reference   TEXT,
  p_notes       TEXT,
  p_by          TEXT,
  p_allocations JSONB
) RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_payment_id UUID;
  alloc       RECORD;
  inv         RECORD;
  already     NUMERIC;
  total       NUMERIC := 0;
BEGIN
  PERFORM 1 FROM doctor_insurers WHERE id = p_insurer_id AND doctor_id = p_doctor_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'insurer_not_found';
  END IF;

  INSERT INTO doctor_insurer_payments (doctor_id, insurer_id, payment_date, amount_egp, reference, notes, created_by_name)
  VALUES (p_doctor_id, p_insurer_id, p_date, p_amount, p_reference, p_notes, p_by)
  RETURNING id INTO v_payment_id;

  -- Sorted by invoice so two payments never lock the same claims in opposite order.
  FOR alloc IN
    SELECT (a->>'invoice_id')::UUID AS invoice_id, round((a->>'amount_egp')::NUMERIC, 2) AS amount
    FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::JSONB)) a
    ORDER BY 1
  LOOP
    IF alloc.amount IS NULL OR alloc.amount <= 0 THEN
      CONTINUE;
    END IF;

    SELECT id, insurance_covered, insurance_rejected_egp INTO inv
    FROM clinic_invoices
    WHERE id = alloc.invoice_id
      AND doctor_id = p_doctor_id
      AND insurer_id = p_insurer_id
      AND status <> 'cancelled'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'claim_not_found';
    END IF;

    SELECT COALESCE(SUM(amount_egp), 0) INTO already FROM doctor_insurer_allocations WHERE invoice_id = inv.id;
    IF already + alloc.amount > inv.insurance_covered - inv.insurance_rejected_egp + 0.001 THEN
      RAISE EXCEPTION 'over_allocated';
    END IF;

    INSERT INTO doctor_insurer_allocations (payment_id, invoice_id, amount_egp)
    VALUES (v_payment_id, inv.id, alloc.amount);
    total := total + alloc.amount;
  END LOOP;

  IF total > p_amount + 0.001 THEN
    RAISE EXCEPTION 'exceeds_payment';
  END IF;

  RETURN v_payment_id;
END $$;

-- Set how much of one claim the insurer rejected (0 clears it).
-- Raises: claim_not_found, over_rejected.
CREATE OR REPLACE FUNCTION set_insurer_rejection(
  p_doctor_id  UUID,
  p_invoice_id UUID,
  p_amount     NUMERIC,
  p_reason     TEXT
) RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  inv      RECORD;
  v_paid   NUMERIC;
BEGIN
  SELECT id, insurance_covered INTO inv
  FROM clinic_invoices
  WHERE id = p_invoice_id AND doctor_id = p_doctor_id AND insurance_covered > 0 AND status <> 'cancelled'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'claim_not_found';
  END IF;

  SELECT COALESCE(SUM(amount_egp), 0) INTO v_paid FROM doctor_insurer_allocations WHERE invoice_id = inv.id;
  IF p_amount < 0 OR v_paid + p_amount > inv.insurance_covered + 0.001 THEN
    RAISE EXCEPTION 'over_rejected';
  END IF;

  UPDATE clinic_invoices
  SET insurance_rejected_egp = round(p_amount, 2),
      insurance_reject_reason = CASE WHEN p_amount > 0 THEN p_reason ELSE NULL END
  WHERE id = inv.id;
END $$;

REVOKE ALL ON FUNCTION record_insurer_payment(UUID, UUID, DATE, NUMERIC, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION set_insurer_rejection(UUID, UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_insurer_payment(UUID, UUID, DATE, NUMERIC, TEXT, TEXT, TEXT, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION set_insurer_rejection(UUID, UUID, NUMERIC, TEXT) TO service_role;
