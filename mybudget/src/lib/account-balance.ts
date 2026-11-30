import type { AccountType } from "@/lib/database-types";

export const ASSET_ACCOUNT_TYPES = [
  "cash",
  "wallet",
  "bank",
  "savings",
  "gcash",
  "maya",
  "other",
] as const satisfies readonly AccountType[];

export const CREDIT_ACCOUNT_TYPES = [
  "credit_card",
  "loan",
] as const satisfies readonly AccountType[];

export const ALL_ACCOUNT_TYPES = [
  ...ASSET_ACCOUNT_TYPES,
  ...CREDIT_ACCOUNT_TYPES,
] as const satisfies readonly AccountType[];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: "Cash",
  wallet: "Wallet",
  bank: "Bank Account",
  savings: "Savings Account",
  gcash: "GCash",
  maya: "Maya",
  other: "Other E-Wallets",
  credit_card: "Credit Card",
  loan: "Loan Account",
};

const CREDIT_TYPE_SET = new Set<string>(CREDIT_ACCOUNT_TYPES);
const VALID_TYPE_SET = new Set<string>(ALL_ACCOUNT_TYPES);

export function isValidAccountType(type: unknown): type is AccountType {
  return typeof type === "string" && VALID_TYPE_SET.has(type);
}

export function isCreditAccountType(type: string | null | undefined): boolean {
  return typeof type === "string" && CREDIT_TYPE_SET.has(type);
}

export function isAssetAccountType(type: string | null | undefined): boolean {
  return !isCreditAccountType(type);
}

export function getAccountTypeLabel(type: string | null | undefined): string {
  if (!type) return "Account";
  return ACCOUNT_TYPE_LABELS[type as AccountType] ?? type.replace(/_/g, " ");
}

/**
 * Returns true if an expense/negative balance change should be blocked
 * when it would push the account balance below zero.
 */
export function shouldBlockOverspending(
  accountType: string | null | undefined,
  overspendingProtection: boolean,
): boolean {
  if (!overspendingProtection) return false;
  return isAssetAccountType(accountType);
}

export function transactionBalanceDelta(type: unknown, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (type === "income") return amount;
  if (type === "expense") return -amount;
  return 0;
}

export type BalanceEvaluation = {
  accountName: string;
  accountType: string;
  isCreditAccount: boolean;
  /** Stored account balance before this edit/create (or effective available balance for edits). */
  availableBalance: number;
  /** Positive transaction amount being evaluated (stored currency). */
  transactionAmount: number;
  /** Projected balance after applying the transaction (stored currency). */
  remainingBalance: number;
  /** True if remainingBalance < 0. */
  isNegativeResult: boolean;
  /** True if the transaction should be blocked (isNegativeResult && overspending protection applies). */
  isBlocked: boolean;
};

/**
 * Evaluates the balance impact of creating or editing a transaction on a selected account.
 * All monetary arguments are in stored currency units.
 */
export function evaluateTransactionBalance({
  account,
  transactionType,
  amount,
  overspendingProtection,
  existingTransaction,
}: {
  account: { id: string; name: string; type: string; balance: number | string };
  transactionType: "income" | "expense" | "transfer";
  amount: number;
  overspendingProtection: boolean;
  existingTransaction?: {
    account_id: string | null;
    type: "income" | "expense" | "transfer";
    amount: number | string;
  } | null;
}): BalanceEvaluation {
  const currentBalance = Number(account.balance) || 0;
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;

  // When editing a transaction that already belongs to this same account,
  // undo its previous effect first to compute the true available balance.
  let availableBalance = currentBalance;
  if (existingTransaction && existingTransaction.account_id === account.id) {
    const prevDelta = transactionBalanceDelta(
      existingTransaction.type,
      Number(existingTransaction.amount) || 0,
    );
    availableBalance = currentBalance - prevDelta;
  }

  const nextDelta = transactionBalanceDelta(transactionType, safeAmount);
  const remainingBalance = availableBalance + nextDelta;
  const isCreditAccount = isCreditAccountType(account.type);
  const isNegativeResult = remainingBalance < 0;
  const isBlocked =
    transactionType === "expense" &&
    isNegativeResult &&
    shouldBlockOverspending(account.type, overspendingProtection);

  return {
    accountName: account.name,
    accountType: account.type,
    isCreditAccount,
    availableBalance,
    transactionAmount: safeAmount,
    remainingBalance,
    isNegativeResult,
    isBlocked,
  };
}
