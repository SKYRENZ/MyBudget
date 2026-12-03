"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { DebtFormModal, type DebtFormPrefill } from "@/components/debts/DebtFormModal";
import { ActionButton } from "@/components/ui/ActionButton";
import { evaluateTransactionBalance } from "@/lib/account-balance";
import { api } from "@/lib/api";
import { useOverspendingProtection } from "@/lib/app-preferences";
import { getCurrencySymbol, toStoredUsd } from "@/lib/currency";
import type { Account, Category } from "@/lib/database-types";
import { detectDebtFinancedAccount } from "@/lib/debts";
import { notifyEvent, toast } from "@/lib/notifications";

type QuickAddTransactionModalProps = {
  open: boolean;
  onClose: () => void;
};

function currentLocalDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function QuickAddTransactionModal({ open, onClose }: QuickAddTransactionModalProps) {
  const overspendingProtection = useOverspendingProtection();
  const [txType, setTxType] = useState<"expense" | "income">("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [transactionDate, setTransactionDate] = useState(currentLocalDate);
  const [notes, setNotes] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [debtPromptPrefill, setDebtPromptPrefill] = useState<DebtFormPrefill | null>(null);
  const [debtModalOpen, setDebtModalOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([api.accounts.list(), api.categories.list()])
      .then(([accRows, catRows]) => {
        if (cancelled) return;
        setAccounts(accRows);
        setCategories(catRows);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const selectedAccount = useMemo(
    () => accounts.find((acc) => acc.id === accountId),
    [accounts, accountId],
  );

  const storedAmount = useMemo(() => {
    const parsed = Number(amount);
    return Number.isFinite(parsed) && parsed > 0 ? toStoredUsd(parsed) : 0;
  }, [amount]);

  const balanceEvaluation = useMemo(() => {
    if (!selectedAccount || txType !== "expense") return null;
    return evaluateTransactionBalance({
      account: selectedAccount,
      transactionType: "expense",
      amount: storedAmount,
      overspendingProtection,
    });
  }, [selectedAccount, txType, storedAmount, overspendingProtection]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!description.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a description and an amount greater than zero.");
      return;
    }
    if (balanceEvaluation?.isBlocked) {
      const msg = "Insufficient Funds. Select another account or reduce the amount.";
      setError(msg);
      toast.error("Insufficient Funds", "Select another account or reduce the amount.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const storedAmt = toStoredUsd(numericAmount);
      const usedDate = transactionDate || currentLocalDate();
      const created = await api.transactions.create({
        type: txType,
        description: description.trim(),
        amount: storedAmt,
        category_id: txType === "expense" ? categoryId || null : null,
        account_id: accountId || null,
        transaction_date: usedDate,
        notes: notes.trim() || null,
      });
      void notifyEvent({
        title: "Transaction Added",
        message: `${txType === "income" ? "Income" : "Expense"} "${description.trim()}" recorded.`,
        type: "success",
        related_entity_type: "transaction",
        related_entity_id: created?.id ?? null,
      });
      window.dispatchEvent(new Event("mybudget-transactions-changed"));

      const detection = txType === "expense" ? detectDebtFinancedAccount(selectedAccount) : null;
      setDescription("");
      setAmount("");
      setNotes("");

      if (detection?.detected) {
        setDebtPromptPrefill({
          name: description.trim(),
          debt_type: detection.suggestedDebtType,
          provider: detection.suggestedProvider,
          original_amount: storedAmt,
          start_date: usedDate,
        });
      } else {
        onClose();
      }
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not save transaction.";
      setError(msg);
      toast.error(
        msg.toLowerCase().includes("insufficient") ? "Insufficient Funds" : "Unable to Save Changes",
        msg,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-70 flex items-end justify-center bg-ink/45 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-tx-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mobile-modal-panel w-full max-w-lg border border-ink/20 bg-paper p-5 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-ember-deep">
              Quick Entry
            </p>
            <h2 id="quick-add-tx-title" className="mt-1 font-display text-2xl font-bold">
              Add Transaction
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            <X className="size-4" />
          </button>
        </div>

        {debtPromptPrefill ? (
          <div className="mt-4 space-y-4 border border-amber-500/30 bg-amber-50/70 p-4 dark:border-amber-500/25 dark:bg-amber-950/20">
            <div>
              <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-amber-800 dark:text-amber-300">
                Debt Auto-Detection
              </p>
              <p className="mt-1 text-sm font-semibold">
                This appears to be a debt-financed purchase.
              </p>
              <p className="mt-1 text-xs text-ink-soft dark:text-[#cfc2af]">
                Do you want to create a debt entry for {debtPromptPrefill.provider}?
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <ActionButton
                type="button"
                onClick={() => {
                  setDebtPromptPrefill(null);
                  onClose();
                }}
              >
                Expense Only
              </ActionButton>
              <ActionButton
                type="button"
                primary
                onClick={() => setDebtModalOpen(true)}
              >
                Create Debt
              </ActionButton>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Type Toggle */}
          <div className="grid grid-cols-2 border border-ink/15 dark:border-white/15">
            <button
              type="button"
              onClick={() => setTxType("expense")}
              className={`py-2.5 text-xs font-bold uppercase tracking-[0.14em] transition-colors ${
                txType === "expense"
                  ? "bg-ember-deep text-white"
                  : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => setTxType("income")}
              className={`border-l border-ink/15 py-2.5 text-xs font-bold uppercase tracking-[0.14em] transition-colors dark:border-white/15 ${
                txType === "income"
                  ? "bg-green-700 text-white"
                  : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
              }`}
            >
              Income
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="quick-tx-desc"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Description
              </label>
              <input
                id="quick-tx-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={txType === "expense" ? "e.g. Coffee, Groceries" : "e.g. Salary, Freelance"}
                autoFocus
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="quick-tx-amount"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Amount ({getCurrencySymbol()})
              </label>
              <input
                id="quick-tx-amount"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="quick-tx-account"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Account
              </label>
              <select
                id="quick-tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                disabled={loadingMeta}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              >
                <option value="">No account</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {txType === "expense" ? (
              <div>
                <label
                  htmlFor="quick-tx-category"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Category
                </label>
                <select
                  id="quick-tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  disabled={loadingMeta}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="quick-tx-date"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Date
                </label>
                <input
                  id="quick-tx-date"
                  type="date"
                  value={transactionDate}
                  onChange={(e) => setTransactionDate(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>
            )}
          </div>

          {txType === "expense" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quick-tx-date-exp"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Date
                </label>
                <input
                  id="quick-tx-date-exp"
                  type="date"
                  value={transactionDate}
                  onChange={(e) => setTransactionDate(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>
              <div>
                <label
                  htmlFor="quick-tx-notes"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Notes (Optional)
                </label>
                <input
                  id="quick-tx-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional details..."
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
            <ActionButton type="button" onClick={onClose}>
              Cancel
            </ActionButton>
            <ActionButton type="submit" primary disabled={saving}>
              {saving ? "Saving..." : "Save Transaction"}
            </ActionButton>
          </div>
        </form>
        )}
      </div>

      {debtModalOpen && debtPromptPrefill && (
        <DebtFormModal
          open={debtModalOpen}
          editing={null}
          prefill={debtPromptPrefill}
          accounts={accounts}
          onClose={() => {
            setDebtModalOpen(false);
            setDebtPromptPrefill(null);
            onClose();
          }}
          onSaved={() => {
            setDebtModalOpen(false);
            setDebtPromptPrefill(null);
            onClose();
          }}
        />
      )}
    </div>
  );
}
