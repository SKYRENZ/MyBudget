"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ActionButton } from "@/components/ui/ActionButton";
import { getTodayDateKey } from "@/lib/ai-usage";
import { api } from "@/lib/api";
import {
  formatCurrency,
  getCurrencySymbol,
  toDisplayAmount,
  toStoredUsd,
} from "@/lib/currency";
import type { Account, Debt } from "@/lib/database-types";
import { notifyEvent, toast } from "@/lib/notifications";

type RecordDebtPaymentModalProps = {
  debt: Debt | null;
  accounts: Account[];
  onClose: () => void;
  onRecorded: () => Promise<void> | void;
};

export function RecordDebtPaymentModal({
  debt,
  accounts,
  onClose,
  onRecorded,
}: RecordDebtPaymentModalProps) {
  const defaultStored = debt
    ? Math.min(
        Number(debt.current_balance) || 0,
        Number(debt.monthly_due) > 0
          ? Number(debt.monthly_due)
          : Number(debt.current_balance) || 0,
      )
    : 0;

  const [amount, setAmount] = useState(
    defaultStored > 0 ? toDisplayAmount(defaultStored).toFixed(2) : "",
  );
  const [paymentDate, setPaymentDate] = useState(getTodayDateKey);
  const [accountId, setAccountId] = useState(debt?.payment_account_id ?? "");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!debt) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!debt) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a positive payment amount.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const storedAmount = toStoredUsd(numericAmount);
      const res = await api.debts.recordPayment(debt.id, {
        amount: storedAmount,
        payment_date: paymentDate || getTodayDateKey(),
        account_id: accountId || null,
        notes: notes.trim() || null,
      });

      void notifyEvent({
        title: "Payment Recorded",
        message: `${debt.name} payment of ${formatCurrency(storedAmount, "goals_savings")} recorded successfully.`,
        type: "success",
        related_entity_type: "debt",
        related_entity_id: debt.id,
      });

      if (res.completed) {
        void notifyEvent({
          title: "Debt Completed",
          message: `${debt.name} has been fully paid off.`,
          type: "success",
          related_entity_type: "debt",
          related_entity_id: debt.id,
          event_key: `debt_completed:${debt.id}`,
        });
      }

      window.dispatchEvent(new Event("mybudget-transactions-changed"));
      await onRecorded();
      onClose();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not record payment.";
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
      aria-labelledby="record-debt-pay-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mobile-modal-panel w-full max-w-md border border-ink/20 bg-paper p-5 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-ember-deep">
              {debt.provider}
            </p>
            <h2 id="record-debt-pay-title" className="mt-1 font-display text-2xl font-bold">
              Record Payment
            </h2>
            <p className="mt-0.5 text-xs text-ink-soft dark:text-[#cfc2af]">
              {debt.name} · Outstanding{" "}
              {formatCurrency(Number(debt.current_balance), "goals_savings")}
            </p>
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="debt-pay-amount"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Amount ({getCurrencySymbol()})
              </label>
              <input
                id="debt-pay-amount"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-pay-date"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Payment Date
              </label>
              <input
                id="debt-pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="debt-pay-account"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Account Used (Deducts Balance)
            </label>
            <select
              id="debt-pay-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            >
              <option value="">None (Track debt balance only)</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="debt-pay-notes"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Notes (Optional)
            </label>
            <input
              id="debt-pay-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Monthly installment #3"
              className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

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
              {saving ? "Recording..." : "Record Payment"}
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
}
