-- Migration 086: what the practice spends
--
-- Reports (migration-free, built on invoices and payments) already show what a
-- doctor earns. This adds the other half: rent, salaries, supplies and the
-- rest, so the reports can show income minus expenses for a period.
-- The category is a short key from a fixed list kept in the app
-- (apps/web/lib/doctor/expenses.ts); 'other' covers anything else.

CREATE TABLE IF NOT EXISTS doctor_expenses (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id     UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  expense_date  DATE NOT NULL,
  title         TEXT NOT NULL,
  category      TEXT NOT NULL DEFAULT 'other',
  amount_egp    DECIMAL(12,2) NOT NULL,
  paid_to       TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_expenses_title_len CHECK (char_length(title) BETWEEN 1 AND 160),
  CONSTRAINT doctor_expenses_amount_pos CHECK (amount_egp > 0),
  CONSTRAINT doctor_expenses_category_len CHECK (char_length(category) BETWEEN 1 AND 40)
);

CREATE INDEX IF NOT EXISTS idx_doctor_expenses_doctor_date ON doctor_expenses (doctor_id, expense_date DESC);

ALTER TABLE doctor_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON doctor_expenses;
CREATE POLICY service_role_all ON doctor_expenses
  FOR ALL USING (auth.role() = 'service_role');
