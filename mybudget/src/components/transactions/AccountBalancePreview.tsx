"use client";

import {
  evaluateTransactionBalance,
  getAccountTypeLabel,
} from "@/lib/account-balance";
import { formatUnmaskedCurrency } from "@/lib/currency";
import type { Account } from "@/lib/database-types";

type AccountBalancePreviewProps = {
  account: Account | undefined;
  transactionType: "income" | "expense" | "transfer";
  storedAmount: number;
  overspendingProtection: boolean;
  existingTransaction?: {
    account_id: string | null;
    type: "income" | "expense" | "transfer";
    amount: number | string;
  } | null;
};

export function AccountBalancePreview({
  account,
  transactionType,
  storedAmount,
  overspendingProtection,
  existingTransaction,
}: AccountBalancePreviewProps) {
  if (!account) return null;

  const evaluation = evaluateTransactionBalance({
    account,
    transactionType,
    amount: storedAmount,
    overspendingProtection,
    existingTransaction,
  });

  const hasAmount = evaluation.transactionAmount > 0;
  const isEditingSameAccount =
    Boolean(existingTransaction) && existingTransaction?.account_id === account.id;

  return (
    <div
      className={`sm:col-span-2 border p-3.5 text-sm transition-colors ${
        evaluation.isBlocked
          ? "border-red-600/40 bg-red-50/90 dark:border-red-500/40 dark:bg-red-950/30"
          : evaluation.isNegativeResult && hasAmount
            ? "border-amber-500/40 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-950/20"
            : "border-ink/15 bg-cream/60 dark:border-white/10 dark:bg-white/[0.03]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink dark:text-[#f7eddd]">
            {evaluation.accountName}
          </span>
          <span className="border border-ink/15 px-1.5 py-0.5 text-[0.55rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:border-white/15 dark:text-[#cfc2af]">
            {getAccountTypeLabel(evaluation.accountType)}
          </span>
        </div>
        <p className="text-xs text-ink-soft dark:text-[#cfc2af]">
          {isEditingSameAccount ? "Available Balance: " : "Current Balance: "}
          <span className="font-bold tabular-nums text-ink dark:text-white">
            {formatUnmaskedCurrency(evaluation.availableBalance)}
          </span>
        </p>
      </div>

      {hasAmount && (
        <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-ink/10 pt-2.5 text-xs dark:border-white/10">
          <div>
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Balance
            </p>
            <p className="mt-0.5 font-semibold tabular-nums">
              {formatUnmaskedCurrency(evaluation.availableBalance)}
            </p>
          </div>
          <div>
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              {transactionType === "income" ? "Income" : "Expense"}
            </p>
            <p className="mt-0.5 font-semibold tabular-nums">
              {formatUnmaskedCurrency(evaluation.transactionAmount)}
            </p>
          </div>
          <div>
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Remaining
            </p>
            <p
              className={`mt-0.5 font-bold tabular-nums ${
                evaluation.isBlocked
                  ? "text-red-700 dark:text-red-400"
                  : evaluation.isNegativeResult
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-ink dark:text-white"
              }`}
            >
              {formatUnmaskedCurrency(evaluation.remainingBalance)}
            </p>
          </div>
        </div>
      )}

      {evaluation.isBlocked && (
        <div className="mt-3 border-t border-red-600/20 pt-2.5 text-xs text-red-800 dark:border-red-500/20 dark:text-red-300">
          <p className="font-bold uppercase tracking-[0.12em]">Insufficient Funds</p>
          <p className="mt-1 tabular-nums">
            Available Balance: {formatUnmaskedCurrency(evaluation.availableBalance)} · Transaction Amount:{" "}
            {formatUnmaskedCurrency(evaluation.transactionAmount)}
          </p>
          <p className="mt-1">
            Please select another account or reduce the transaction amount.
          </p>
        </div>
      )}

      {!evaluation.isBlocked && evaluation.isNegativeResult && hasAmount && (
        <p className="mt-2.5 text-xs text-amber-800 dark:text-amber-300">
          {evaluation.isCreditAccount
            ? "Credit account — negative balance / credit usage is allowed."
            : "Overspending protection is disabled — negative balance is allowed."}
        </p>
      )}
    </div>
  );
}
