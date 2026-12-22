-- ============================================================
-- Migration 102: insurer decisions and payments, all or nothing
--
-- The insurer panel decided claims and paid them in separate steps, so two
-- people acting at once could count a claim twice against the patient's limit,
-- or pay it twice. These two functions lock the claims and do each in one step.
--
-- No table or existing row is changed. Safe to run twice.
-- p_tenant_id NULL means any insurer (platform admin).
-- ============================================================

-- Decide a claim. claimed_amount_egp is already without the patient's share,
-- so the provider receives exactly what is approved.
-- Raises: claim_not_found, claim_not_open, bad_decision, bad_amount.
CREATE OR REPLACE FUNCTION decide_insurance_claim(
  p_tenant_id UUID,
  p_claim_id  UUID,
  p_by        UUID,
  p_decision  TEXT,
  p_amount    NUMERIC,
  p_note      TEXT,
  p_code      TEXT
) RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  c        insurance_claims%ROWTYPE;
  v_amount NUMERIC;
BEGIN
  SELECT * INTO c FROM insurance_claims
    WHERE id = p_claim_id AND (p_tenant_id IS NULL OR insurer_tenant_id = p_tenant_id)
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'claim_not_found';
  END IF;
  IF c.status NOT IN ('submitted', 'under_review', 'appealed') THEN
    RAISE EXCEPTION 'claim_not_open';
  END IF;

  IF p_decision = 'approved' THEN
    v_amount := c.claimed_amount_egp;
  ELSIF p_decision = 'approved_partial' THEN
    v_amount := round(p_amount, 2);
    IF v_amount IS NULL OR v_amount <= 0 OR v_amount >= c.claimed_amount_egp THEN
      RAISE EXCEPTION 'bad_amount';
    END IF;
  ELSIF p_decision <> 'rejected' OR p_decision IS NULL THEN
    RAISE EXCEPTION 'bad_decision';
  END IF;

  UPDATE insurance_claims SET
    status = p_decision::claim_status,
    reviewed_at = NOW(),
    reviewed_by = p_by,
    approved_amount_egp = v_amount,
    provider_receives_egp = v_amount,
    patient_copay_egp = CASE WHEN v_amount IS NULL THEN NULL ELSE GREATEST(c.total_amount_egp - c.claimed_amount_egp, 0) END,
    partial_approval_notes_ar = CASE WHEN v_amount IS NULL THEN NULL ELSE p_note END,
    rejection_reason_ar = CASE WHEN v_amount IS NULL THEN p_note END,
    rejection_code = CASE WHEN v_amount IS NULL THEN p_code END,
    appeal_outcome = CASE WHEN c.status = 'appealed' THEN p_decision ELSE c.appeal_outcome END,
    updated_at = NOW()
  WHERE id = c.id;

  IF v_amount IS NOT NULL THEN
    UPDATE patient_insurance_policies
      SET used_limit_egp = COALESCE(used_limit_egp, 0) + v_amount, updated_at = NOW()
      WHERE id = c.policy_id;
  END IF;
END $$;

-- Record one payment to a provider for the given approved claims; every claim
-- must still be payable, otherwise nothing is recorded.
-- Raises: no_claims, claims_changed, one_insurer.
CREATE OR REPLACE FUNCTION pay_insurance_claims(
  p_tenant_id   UUID,
  p_provider_id UUID,
  p_start       DATE,
  p_end         DATE,
  p_paid_on     DATE,
  p_reference   TEXT,
  p_claim_ids   UUID[]
) RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ids     UUID[];
  v_count   INTEGER;
  v_total   NUMERIC;
  v_insurer UUID;
  v_code    TEXT;
  v_id      UUID;
  v_number  TEXT;
  v_paid_at TIMESTAMPTZ := (p_paid_on + TIME '12:00') AT TIME ZONE 'Africa/Cairo';
BEGIN
  SELECT array_agg(DISTINCT x) INTO v_ids FROM unnest(p_claim_ids) x WHERE x IS NOT NULL;
  IF v_ids IS NULL THEN
    RAISE EXCEPTION 'no_claims';
  END IF;

  PERFORM 1 FROM insurance_claims WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;
  SELECT COUNT(*), SUM(COALESCE(provider_receives_egp, 0)) INTO v_count, v_total
    FROM insurance_claims
    WHERE id = ANY (v_ids)
      AND provider_tenant_id = p_provider_id
      AND (p_tenant_id IS NULL OR insurer_tenant_id = p_tenant_id)
      AND status IN ('approved', 'approved_partial')
      AND remittance_id IS NULL;
  IF v_count <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'claims_changed';
  END IF;

  SELECT COUNT(DISTINCT (insurer_tenant_id, insurer_code)) INTO v_count FROM insurance_claims WHERE id = ANY (v_ids);
  SELECT insurer_tenant_id, insurer_code INTO v_insurer, v_code FROM insurance_claims WHERE id = v_ids[1];
  IF v_count <> 1 OR v_insurer IS NULL THEN
    RAISE EXCEPTION 'one_insurer';
  END IF;

  -- One number at a time per insurer.
  PERFORM pg_advisory_xact_lock(hashtext('remittance:' || v_code));
  v_number := next_remittance_number(v_code);
  INSERT INTO remittance_records (insurer_tenant_id, provider_tenant_id, insurer_code, remittance_number, period_start,
    period_end, total_claims, total_amount_egp, status, paid_at, payment_reference)
  VALUES (v_insurer, p_provider_id, v_code, v_number, p_start, p_end, cardinality(v_ids), v_total, 'paid', v_paid_at, p_reference)
  RETURNING id INTO v_id;
  UPDATE insurance_claims SET remittance_id = v_id, status = 'paid', paid_at = v_paid_at, updated_at = NOW()
    WHERE id = ANY (v_ids);
  RETURN v_number;
END $$;

REVOKE ALL ON FUNCTION decide_insurance_claim(UUID, UUID, UUID, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION pay_insurance_claims(UUID, UUID, DATE, DATE, DATE, TEXT, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION decide_insurance_claim(UUID, UUID, UUID, TEXT, NUMERIC, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION pay_insurance_claims(UUID, UUID, DATE, DATE, DATE, TEXT, UUID[]) TO service_role;

NOTIFY pgrst, 'reload schema';
