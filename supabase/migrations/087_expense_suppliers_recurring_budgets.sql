-- Migration 087: suppliers, part-payment, recurring expenses and budgets
--
-- Builds on doctor_expenses (086):
--   * doctor_vendors            who the practice pays (lab, landlord, staff…),
--                               with an opening balance; what is still owed to
--                               each is that balance plus their unpaid expenses.
--   * doctor_expenses.paid_egp  how much of an expense has been paid, so an
--                               expense can be unpaid, part-paid or paid.
--   * doctor_recurring_expenses templates (rent every month…) that create an
--                               expense each period. There is no scheduler:
--                               the app creates what is due when the doctor
--                               opens expenses or reports.
--   * doctor_expense_budgets    a monthly spending limit per category.

CREATE TABLE IF NOT EXISTS doctor_vendors (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id            UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  name                 TEXT NOT NULL,
  kind                 TEXT NOT NULL DEFAULT 'supplier',
  phone                TEXT,
  email                TEXT,
  opening_balance_egp  DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_vendors_name_len CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT doctor_vendors_opening_nonneg CHECK (opening_balance_egp >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_doctor_vendors_name ON doctor_vendors (doctor_id, lower(name));

CREATE TABLE IF NOT EXISTS doctor_recurring_expenses (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id   UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'other',
  amount_egp  DECIMAL(12,2) NOT NULL,
  vendor_id   UUID REFERENCES doctor_vendors(id) ON DELETE SET NULL,
  frequency   TEXT NOT NULL DEFAULT 'monthly',
  next_run    DATE NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_recurring_title_len CHECK (char_length(title) BETWEEN 1 AND 160),
  CONSTRAINT doctor_recurring_amount_pos CHECK (amount_egp > 0),
  CONSTRAINT doctor_recurring_frequency CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'yearly'))
);
CREATE INDEX IF NOT EXISTS idx_doctor_recurring_due ON doctor_recurring_expenses (doctor_id, next_run) WHERE active;

ALTER TABLE doctor_expenses
  ADD COLUMN IF NOT EXISTS paid_egp DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES doctor_vendors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recurring_id UUID REFERENCES doctor_recurring_expenses(id) ON DELETE SET NULL;

-- Expenses recorded before this migration were entered as money already spent.
UPDATE doctor_expenses SET paid_egp = amount_egp WHERE paid_egp IS NULL;
ALTER TABLE doctor_expenses ALTER COLUMN paid_egp SET DEFAULT 0;
ALTER TABLE doctor_expenses ALTER COLUMN paid_egp SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'doctor_expenses_paid_range') THEN
    ALTER TABLE doctor_expenses
      ADD CONSTRAINT doctor_expenses_paid_range CHECK (paid_egp >= 0 AND paid_egp <= amount_egp);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_doctor_expenses_vendor ON doctor_expenses (vendor_id) WHERE vendor_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS doctor_expense_budgets (
  doctor_id   UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  amount_egp  DECIMAL(12,2) NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (doctor_id, category),
  CONSTRAINT doctor_budgets_amount_pos CHECK (amount_egp > 0)
);

ALTER TABLE doctor_vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_expense_budgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON doctor_vendors;
CREATE POLICY service_role_all ON doctor_vendors FOR ALL USING (auth.role() = 'service_role');
DROP POLICY IF EXISTS service_role_all ON doctor_recurring_expenses;
CREATE POLICY service_role_all ON doctor_recurring_expenses FOR ALL USING (auth.role() = 'service_role');
DROP POLICY IF EXISTS service_role_all ON doctor_expense_budgets;
CREATE POLICY service_role_all ON doctor_expense_budgets FOR ALL USING (auth.role() = 'service_role');
