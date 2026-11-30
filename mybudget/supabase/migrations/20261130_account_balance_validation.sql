-- ============================================================
-- Migration: Account Balance Validation, Account Types,
-- Overspending Protection, and Recurring Transaction Logs
-- ============================================================

-- 1. Expand accounts.type check constraint to support asset & credit types
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT con.conname
  INTO v_constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE rel.relname = 'accounts'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE accounts DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE accounts
    ADD CONSTRAINT accounts_type_check
    CHECK (type IN (
      'cash',
      'wallet',
      'bank',
      'savings',
      'credit_card',
      'loan',
      'gcash',
      'maya',
      'other'
    ));
END $$;

-- 2. Add overspending_protection preference to profiles (default true = Prevent Overspending)
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS overspending_protection boolean NOT NULL DEFAULT true;

-- 3. Create recurring_transactions table if not present
CREATE TABLE IF NOT EXISTS recurring_transactions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name              text NOT NULL,
  type              text NOT NULL CHECK (type IN ('income', 'expense')),
  amount            numeric(14,4) NOT NULL CHECK (amount > 0),
  category_id       uuid REFERENCES categories(id) ON DELETE SET NULL,
  account_id        uuid REFERENCES accounts(id) ON DELETE SET NULL,
  description       text,
  frequency         text NOT NULL CHECK (frequency IN ('daily','weekly','biweekly','monthly','quarterly','yearly','custom')),
  custom_days       integer,
  start_date        date NOT NULL,
  end_date          date,
  next_occurrence   date,
  last_generated_at timestamptz,
  auto_create       boolean DEFAULT false,
  reminder_days     integer DEFAULT 0,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed')),
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now()
);

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS recurring_transaction_id uuid REFERENCES recurring_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_auto_generated boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_recurring_transactions_user_id
  ON recurring_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_recurring_transactions_next_occurrence
  ON recurring_transactions(next_occurrence)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_transactions_recurring_id
  ON transactions(recurring_transaction_id)
  WHERE recurring_transaction_id IS NOT NULL;

ALTER TABLE recurring_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transactions' AND policyname = 'Users can view own recurring transactions'
  ) THEN
    CREATE POLICY "Users can view own recurring transactions"
      ON recurring_transactions FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transactions' AND policyname = 'Users can insert own recurring transactions'
  ) THEN
    CREATE POLICY "Users can insert own recurring transactions"
      ON recurring_transactions FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transactions' AND policyname = 'Users can update own recurring transactions'
  ) THEN
    CREATE POLICY "Users can update own recurring transactions"
      ON recurring_transactions FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transactions' AND policyname = 'Users can delete own recurring transactions'
  ) THEN
    CREATE POLICY "Users can delete own recurring transactions"
      ON recurring_transactions FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 4. Create recurring_transaction_logs table for skipped/generated occurrences & notifications
CREATE TABLE IF NOT EXISTS recurring_transaction_logs (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recurring_transaction_id uuid NOT NULL REFERENCES recurring_transactions(id) ON DELETE CASCADE,
  account_id               uuid REFERENCES accounts(id) ON DELETE SET NULL,
  occurrence_date          date NOT NULL,
  amount                   numeric(14,4) NOT NULL,
  status                   text NOT NULL CHECK (status IN ('generated', 'skipped')),
  reason                   text,
  message                  text NOT NULL,
  acknowledged             boolean NOT NULL DEFAULT false,
  created_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recurring_logs_user_unread
  ON recurring_transaction_logs(user_id, acknowledged, created_at DESC);

ALTER TABLE recurring_transaction_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transaction_logs' AND policyname = 'Users can view own recurring logs'
  ) THEN
    CREATE POLICY "Users can view own recurring logs"
      ON recurring_transaction_logs FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transaction_logs' AND policyname = 'Users can insert own recurring logs'
  ) THEN
    CREATE POLICY "Users can insert own recurring logs"
      ON recurring_transaction_logs FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transaction_logs' AND policyname = 'Users can update own recurring logs'
  ) THEN
    CREATE POLICY "Users can update own recurring logs"
      ON recurring_transaction_logs FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'recurring_transaction_logs' AND policyname = 'Users can delete own recurring logs'
  ) THEN
    CREATE POLICY "Users can delete own recurring logs"
      ON recurring_transaction_logs FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 5. Derived account balance helper from transactions & transfers
CREATE OR REPLACE FUNCTION get_account_derived_balance(p_account_id uuid)
RETURNS numeric(14,4)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE((
      SELECT SUM(
        CASE
          WHEN t.type = 'income' THEN t.amount
          WHEN t.type IN ('expense', 'transfer') THEN -t.amount
          ELSE 0
        END
      )
      FROM transactions t
      WHERE t.account_id = p_account_id
    ), 0)
    + COALESCE((
      SELECT SUM(tr.amount)
      FROM account_transfers tr
      WHERE tr.to_account_id = p_account_id
    ), 0)
    - COALESCE((
      SELECT SUM(tr.amount)
      FROM account_transfers tr
      WHERE tr.from_account_id = p_account_id
    ), 0);
$$;
