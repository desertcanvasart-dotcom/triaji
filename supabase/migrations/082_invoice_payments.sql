-- 082: partial payments — each payment on a clinic invoice is its own row.
--
-- An invoice was either unpaid or paid in full: a patient who paid 100 of 300
-- could not be recorded, and nothing showed what a patient still owed.
--
-- clinic_invoice_payments holds every payment. An invoice's paid total is the
-- sum of its rows; it stays 'issued' while something is left and becomes
-- 'paid' when the rows reach patient_pays_egp.
--
-- Several older paths mark an invoice paid directly (billing page, doctor
-- portal, online-payment webhook). The trigger below records the missing
-- amount as a payment whenever an invoice is (or becomes) 'paid', so those
-- paths stay consistent without each having to know about this table.

CREATE TABLE IF NOT EXISTS clinic_invoice_payments (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id),
  invoice_id        UUID NOT NULL REFERENCES clinic_invoices(id) ON DELETE CASCADE,
  amount_egp        DECIMAL(10,2) NOT NULL CHECK (amount_egp > 0),
  payment_method    payment_method NOT NULL DEFAULT 'cash',
  -- The clinic's (Cairo) calendar day the money was taken: what the daily
  -- cash report groups by.
  payment_date      DATE NOT NULL,
  paid_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  collected_by      UUID,
  collected_by_name TEXT,
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice     ON clinic_invoice_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_tenant_date ON clinic_invoice_payments (tenant_id, payment_date);

ALTER TABLE clinic_invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_clinic_invoice_payments" ON clinic_invoice_payments;
CREATE POLICY "service_role_all_clinic_invoice_payments" ON clinic_invoice_payments
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- When an invoice is paid, make its payment rows add up to what the patient pays.
CREATE OR REPLACE FUNCTION clinic_invoice_fill_payment() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  already DECIMAL(10,2);
  missing DECIMAL(10,2);
BEGIN
  IF NEW.status = 'paid' THEN
    SELECT COALESCE(SUM(amount_egp), 0) INTO already
      FROM clinic_invoice_payments WHERE invoice_id = NEW.id;
    missing := NEW.patient_pays_egp - already;
    IF missing > 0 THEN
      INSERT INTO clinic_invoice_payments
        (tenant_id, invoice_id, amount_egp, payment_method, payment_date, paid_at)
      VALUES (
        NEW.tenant_id, NEW.id, missing,
        COALESCE(NEW.payment_method, 'cash'),
        (COALESCE(NEW.paid_at, NOW()) AT TIME ZONE 'Africa/Cairo')::date,
        COALESCE(NEW.paid_at, NOW())
      );
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinic_invoice_fill_payment ON clinic_invoices;
CREATE TRIGGER trg_clinic_invoice_fill_payment
  AFTER INSERT OR UPDATE OF status, patient_pays_egp ON clinic_invoices
  FOR EACH ROW EXECUTE FUNCTION clinic_invoice_fill_payment();

-- Invoices already paid before this migration get their one payment row.
INSERT INTO clinic_invoice_payments (tenant_id, invoice_id, amount_egp, payment_method, payment_date, paid_at)
SELECT i.tenant_id, i.id, i.patient_pays_egp, COALESCE(i.payment_method, 'cash'),
       (COALESCE(i.paid_at, i.created_at) AT TIME ZONE 'Africa/Cairo')::date,
       COALESCE(i.paid_at, i.created_at)
FROM clinic_invoices i
WHERE i.status = 'paid'
  AND i.patient_pays_egp > 0
  AND NOT EXISTS (SELECT 1 FROM clinic_invoice_payments p WHERE p.invoice_id = i.id);
