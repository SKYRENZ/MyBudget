-- ============================================================
-- Migration: Debt & Obligations (Planning -> Debts)
-- ============================================================

CREATE TABLE IF NOT EXISTS debts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name               text NOT NULL,
  debt_type          text NOT NULL CHECK (debt_type IN ('bnpl', 'credit_account', 'loan', 'major_financing', 'custom')),
  provider           text NOT NULL,
  original_amount    numeric(14,4) NOT NULL CHECK (original_amount >= 0),
  current_balance    numeric(14,4) NOT NULL CHECK (current_balance >= 0),
  interest_rate      numeric(7,4),
  monthly_due        numeric(14,4) NOT NULL DEFAULT 0 CHECK (monthly_due >= 0),
  due_day            integer NOT NULL CHECK (due_day >= 1 AND due_day <= 31),
  start_date         date NOT NULL,
  end_date           date,
  payment_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  notes              text,
  is_active          boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS debt_payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_id      uuid NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  amount       numeric(14,4) NOT NULL CHECK (amount > 0),
  payment_date date NOT NULL,
  account_id   uuid REFERENCES accounts(id) ON DELETE SET NULL,
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_debts_user_active ON debts(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_debt_payments_debt_date ON debt_payments(debt_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_debt_payments_user_date ON debt_payments(user_id, payment_date DESC);

ALTER TABLE debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE debt_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own debts"
  ON debts FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own debts"
  ON debts FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own debts"
  ON debts FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own debts"
  ON debts FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own debt payments"
  ON debt_payments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own debt payments"
  ON debt_payments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own debt payments"
  ON debt_payments FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION update_debts_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_debts_updated_at ON debts;
CREATE TRIGGER trg_debts_updated_at
  BEFORE UPDATE ON debts
  FOR EACH ROW EXECUTE FUNCTION update_debts_updated_at();
