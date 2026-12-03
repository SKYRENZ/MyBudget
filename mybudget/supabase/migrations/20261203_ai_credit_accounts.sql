-- ============================================================
-- Migration: AI Credit Accounts (Developer Tools)
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_credit_accounts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_name        text NOT NULL,
  account_email        text NOT NULL,
  exhausted_date       date NOT NULL,
  reset_cycle_days     integer NOT NULL CHECK (reset_cycle_days > 0),
  predicted_reset_date date NOT NULL,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_credit_accounts_user_reset
  ON ai_credit_accounts(user_id, predicted_reset_date ASC);

CREATE INDEX IF NOT EXISTS idx_ai_credit_accounts_user_provider
  ON ai_credit_accounts(user_id, provider_name);

ALTER TABLE ai_credit_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own AI credit accounts"
  ON ai_credit_accounts FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own AI credit accounts"
  ON ai_credit_accounts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own AI credit accounts"
  ON ai_credit_accounts FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own AI credit accounts"
  ON ai_credit_accounts FOR DELETE
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION update_ai_credit_accounts_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_credit_accounts_updated_at ON ai_credit_accounts;
CREATE TRIGGER trg_ai_credit_accounts_updated_at
  BEFORE UPDATE ON ai_credit_accounts
  FOR EACH ROW EXECUTE FUNCTION update_ai_credit_accounts_updated_at();
