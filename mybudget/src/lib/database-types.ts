export type AccountType =
  | "cash"
  | "wallet"
  | "bank"
  | "savings"
  | "credit_card"
  | "loan"
  | "gcash"
  | "maya"
  | "other";

export type Account = {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  balance: number | string;
  color: string | null;
  created_at: string;
};

export type Category = {
  id: string;
  user_id: string;
  name: string;
  icon: string | null;
  color: string | null;
  monthly_budget: number | string;
  sort_order?: number;
  is_pinned?: boolean;
  created_at: string;
};

export type Transaction = {
  id: string;
  user_id: string;
  account_id: string | null;
  category_id: string | null;
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string | null;
  notes: string | null;
  transaction_date: string;
  created_at: string;
  recurring_transaction_id?: string | null;
  is_auto_generated?: boolean;
  accounts?: { name: string; type: string } | null;
  categories?: { name: string; color: string | null; icon: string | null } | null;
};

export type RecurringFrequency =
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "yearly"
  | "custom";

export type RecurringStatus = "active" | "paused" | "completed";

export type RecurringTransaction = {
  id: string;
  user_id: string;
  name: string;
  type: "income" | "expense";
  amount: number | string;
  category_id: string | null;
  account_id: string | null;
  description: string | null;
  frequency: RecurringFrequency;
  custom_days: number | null;
  start_date: string;
  end_date: string | null;
  next_occurrence: string | null;
  last_generated_at: string | null;
  auto_create: boolean;
  reminder_days: number;
  status: RecurringStatus;
  created_at: string;
  updated_at: string;
  categories?: { name: string; color: string | null; icon: string | null } | null;
  accounts?: { name: string; type: string } | null;
};

export type RecurringTransactionLog = {
  id: string;
  user_id: string;
  recurring_transaction_id: string;
  account_id: string | null;
  occurrence_date: string;
  amount: number | string;
  status: "generated" | "skipped";
  reason: string | null;
  message: string;
  acknowledged: boolean;
  created_at: string;
  recurring_transactions?: { name: string; type: string } | null;
  accounts?: { name: string; type: string } | null;
};

export type SavingsGoal = {
  id: string;
  user_id: string;
  name: string;
  target_amount: number | string;
  current_amount: number | string;
  monthly_contribution: number | string;
  target_date: string | null;
  status: "active" | "completed" | "archived";
  created_at: string;
};

export type FinancialGoal = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  target_amount: number | string | null;
  current_amount: number | string;
  deadline: string | null;
  priority: "low" | "medium" | "high";
  status: "active" | "completed" | "archived";
  created_at: string;
};

export type AiCreditAccount = {
  id: string;
  user_id: string;
  provider_name: string;
  account_email: string;
  exhausted_date: string;
  reset_cycle_days: number;
  predicted_reset_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type NotificationType = "success" | "info" | "warning" | "error";

export type AppNotification = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  related_entity_type: string | null;
  related_entity_id: string | null;
  event_key?: string | null;
  created_at: string;
};

export type DebtType =
  | "bnpl"
  | "credit_account"
  | "loan"
  | "major_financing"
  | "custom";

export type Debt = {
  id: string;
  user_id: string;
  name: string;
  debt_type: DebtType;
  provider: string;
  original_amount: number | string;
  current_balance: number | string;
  interest_rate: number | string | null;
  monthly_due: number | string;
  due_day: number;
  start_date: string;
  end_date: string | null;
  payment_account_id: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type DebtPaymentStatus = "pending" | "paid" | "partial" | "overpaid" | "skipped";

export type ExtraPaymentMode = "reduce_future" | "reduce_final" | "apply_principal";

export type DebtPayment = {
  id: string;
  user_id: string;
  debt_id: string;
  amount: number | string;
  payment_date: string;
  due_date?: string | null;
  status?: Exclude<DebtPaymentStatus, "pending">;
  extra_payment_mode?: ExtraPaymentMode | null;
  account_id: string | null;
  notes: string | null;
  created_at: string;
};

export type DashboardData = {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  savingsGoals: SavingsGoal[];
  aiCreditAccounts?: AiCreditAccount[];
  debts?: Debt[];
  debtPayments?: DebtPayment[];
};
