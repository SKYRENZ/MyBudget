-- ============================================================
-- Migration: Installment-aware fields on debt_payments
-- ============================================================

ALTER TABLE debt_payments
  DROP CONSTRAINT IF EXISTS debt_payments_amount_check;

ALTER TABLE debt_payments
  ADD CONSTRAINT debt_payments_amount_check CHECK (amount >= 0);

ALTER TABLE debt_payments
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid'
    CHECK (status IN ('paid', 'partial', 'overpaid', 'skipped')),
  ADD COLUMN IF NOT EXISTS extra_payment_mode text
    CHECK (extra_payment_mode IN ('reduce_future', 'reduce_final', 'apply_principal'));

CREATE INDEX IF NOT EXISTS idx_debt_payments_debt_due
  ON debt_payments(debt_id, due_date);
