"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Circle, CircleDot, SkipForward, Sparkles, X } from "lucide-react";
import { ActionButton } from "@/components/ui/ActionButton";
import { formatAiDate, getTodayDateKey } from "@/lib/ai-usage";
import { api } from "@/lib/api";
import {
  formatCurrency,
  getCurrencySymbol,
  toDisplayAmount,
  toStoredUsd,
} from "@/lib/currency";
import type {
  Account,
  Debt,
  DebtPayment,
  DebtPaymentStatus,
  ExtraPaymentMode,
} from "@/lib/database-types";
import { buildDebtInstallmentTimeline } from "@/lib/debts";
import { notifyEvent, toast } from "@/lib/notifications";

type ManageDebtPaymentsModalProps = {
  debt: Debt | null;
  payments: DebtPayment[];
  accounts: Account[];
  todayKey: string;
  onClose: () => void;
  onRecorded: () => Promise<void> | void;
};

const STATUS_BADGE: Record<DebtPaymentStatus, string> = {
  paid: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  partial: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  overpaid: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  skipped: "bg-ink/10 text-ink-soft dark:bg-white/10 dark:text-[#cfc2af]",
  pending: "bg-ember-deep/15 text-ember-deep",
};

const STATUS_LABEL: Record<DebtPaymentStatus, string> = {
  paid: "Paid",
  partial: "Partial",
  overpaid: "Overpaid",
  skipped: "Skipped",
  pending: "Pending",
};

const EXTRA_PAYMENT_OPTIONS: ReadonlyArray<{
  value: ExtraPaymentMode;
  label: string;
  description: string;
}> = [
  {
    value: "reduce_future",
    label: "Reduce Future Installments",
    description: "Shortens upcoming schedule and lowers total remaining payments.",
  },
  {
    value: "reduce_final",
    label: "Reduce Final Payment",
    description: "Applies extra amount so your final installment is smaller.",
  },
  {
    value: "apply_principal",
    label: "Apply To Principal Balance",
    description: "Reduces outstanding principal directly and boosts payoff progress.",
  },
];

export function ManageDebtPaymentsModal({
  debt,
  payments,
  accounts,
  todayKey,
  onClose,
  onRecorded,
}: ManageDebtPaymentsModalProps) {
  const timeline = useMemo(
    () => (debt ? buildDebtInstallmentTimeline(debt, payments, todayKey) : []),
    [debt, payments, todayKey],
  );

  const pendingItems = useMemo(
    () => timeline.filter((item) => item.status === "pending"),
    [timeline],
  );

  const [selectedDueDate, setSelectedDueDate] = useState<string>(
    pendingItems[0]?.dueDate ?? "",
  );
  const selectedInstallment = useMemo(
    () =>
      pendingItems.find((item) => item.dueDate === selectedDueDate) ??
      pendingItems[0] ??
      null,
    [pendingItems, selectedDueDate],
  );

  const [amount, setAmount] = useState(
    selectedInstallment
      ? toDisplayAmount(selectedInstallment.amountDue).toFixed(2)
      : "",
  );
  const [paymentDate, setPaymentDate] = useState(getTodayDateKey);
  const [accountId, setAccountId] = useState(debt?.payment_account_id ?? "");
  const [notes, setNotes] = useState("");
  const [extraMode, setExtraMode] = useState<ExtraPaymentMode>("reduce_future");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!debt) return null;

  const numericAmount = Number(amount);
  const storedInputAmount =
    Number.isFinite(numericAmount) && numericAmount > 0 ? toStoredUsd(numericAmount) : 0;
  const isExtraPayment = Boolean(
    selectedInstallment && storedInputAmount > selectedInstallment.amountDue + 0.01,
  );

  function handleSelectInstallment(dueDate: string, amountDue: number) {
    setSelectedDueDate(dueDate);
    setAmount(toDisplayAmount(amountDue).toFixed(2));
    setError("");
  }

  async function handleRecordPayment(event: React.FormEvent) {
    event.preventDefault();
    if (!debt) return;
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
        due_date: selectedInstallment?.dueDate ?? null,
        extra_payment_mode: isExtraPayment ? extraMode : null,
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

  async function handleSkipInstallment() {
    if (!debt || !selectedInstallment) return;
    setSaving(true);
    setError("");
    try {
      await api.debts.recordPayment(debt.id, {
        amount: 0,
        payment_date: getTodayDateKey(),
        due_date: selectedInstallment.dueDate,
        status: "skipped",
        notes: notes.trim() || `Skipped ${formatAiDate(selectedInstallment.dueDate)} installment`,
      });
      toast.info(
        "Installment Skipped",
        `${formatAiDate(selectedInstallment.dueDate)} moved forward.`,
      );
      await onRecorded();
      onClose();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not skip installment.";
      setError(msg);
      toast.error("Unable to Save Changes", msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-70 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-payments-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mobile-modal-panel w-full max-w-xl border border-ink/20 bg-paper p-5 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-ember-deep">
              {debt.provider} · Payment Schedule
            </p>
            <h2 id="manage-payments-title" className="mt-1 font-display text-2xl font-bold">
              Manage Payments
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

        {/* Installment Timeline */}
        <div className="mt-4">
          <p className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
            Installment Timeline (Select an upcoming installment)
          </p>
          <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
            {timeline.length === 0 ? (
              <p className="border border-ink/10 bg-cream/50 p-3 text-xs text-ink-soft dark:border-white/10 dark:bg-[#17120f]">
                No installments remaining.
              </p>
            ) : (
              timeline.map((item) => {
                const isPending = item.status === "pending";
                const isSelected = isPending && selectedInstallment?.dueDate === item.dueDate;

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!isPending}
                    onClick={() =>
                      isPending && handleSelectInstallment(item.dueDate, item.amountDue)
                    }
                    className={`flex w-full items-center justify-between gap-3 border px-3 py-2.5 text-left text-xs transition-colors ${
                      isSelected
                        ? "border-ember-deep bg-ember-deep/10"
                        : isPending
                          ? "border-ink/15 bg-cream/55 hover:border-ink/35 dark:border-white/15 dark:bg-[#17120f]"
                          : "cursor-default border-ink/10 bg-cream/25 opacity-80 dark:border-white/10 dark:bg-[#17120f]/50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {item.status === "paid" ? (
                        <CheckCircle2 className="size-4 shrink-0 text-green-700 dark:text-green-400" />
                      ) : item.status === "partial" ? (
                        <CircleDot className="size-4 shrink-0 text-amber-600" />
                      ) : item.status === "overpaid" ? (
                        <Sparkles className="size-4 shrink-0 text-blue-600" />
                      ) : item.status === "skipped" ? (
                        <SkipForward className="size-4 shrink-0 text-ink-soft" />
                      ) : (
                        <Circle
                          className={`size-4 shrink-0 ${
                            isSelected ? "text-ember-deep" : "text-ink-soft"
                          }`}
                        />
                      )}

                      <div className="min-w-0">
                        <p className="font-bold text-ink dark:text-[#f7eddd]">
                          {formatAiDate(item.dueDate)}
                          {item.isFinalPayment ? " · Final" : ""}
                        </p>
                        <p className="text-[0.65rem] text-ink-soft dark:text-[#cfc2af]">
                          {item.paymentDate
                            ? `Paid ${formatAiDate(item.paymentDate)}`
                            : "Scheduled installment"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-bold tabular-nums">
                        {item.status === "skipped"
                          ? "—"
                          : formatCurrency(
                              isPending ? item.amountDue : item.paidAmount,
                              "goals_savings",
                            )}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[0.55rem] font-bold uppercase tracking-[0.08em] ${STATUS_BADGE[item.status]}`}
                      >
                        {STATUS_LABEL[item.status]}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Payment Form for Selected Installment */}
        {selectedInstallment && (
          <form onSubmit={handleRecordPayment} className="mt-4 space-y-4 border-t border-ink/10 pt-4 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-ember-deep">
                Paying installment: {formatAiDate(selectedInstallment.dueDate)}
              </span>
              <span className="text-ink-soft dark:text-[#cfc2af]">
                Scheduled:{" "}
                <strong className="tabular-nums">
                  {formatCurrency(selectedInstallment.amountDue, "goals_savings")}
                </strong>
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="manage-pay-amount"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Payment Amount ({getCurrencySymbol()})
                </label>
                <input
                  id="manage-pay-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>

              <div>
                <label
                  htmlFor="manage-pay-account"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Pay From Account
                </label>
                <select
                  id="manage-pay-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                >
                  <option value="">None (Debt balance only)</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Extra / Early Payment Prompt */}
            {isExtraPayment && (
              <div className="border border-blue-500/30 bg-blue-50/60 p-3 dark:border-blue-400/25 dark:bg-blue-950/20">
                <p className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-blue-700 dark:text-blue-300">
                  Apply Extra Payment
                </p>
                <div className="mt-2 space-y-1.5">
                  {EXTRA_PAYMENT_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className="flex cursor-pointer items-start gap-2 text-xs"
                    >
                      <input
                        type="radio"
                        name="extra_payment_mode"
                        checked={extraMode === opt.value}
                        onChange={() => setExtraMode(opt.value)}
                        className="mt-0.5 accent-ember-deep"
                      />
                      <span>
                        <strong className="block">{opt.label}</strong>
                        <span className="text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                          {opt.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="manage-pay-date"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Payment Date
                </label>
                <input
                  id="manage-pay-date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>

              <div>
                <label
                  htmlFor="manage-pay-notes"
                  className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                >
                  Notes (Optional)
                </label>
                <input
                  id="manage-pay-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional reference..."
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>
            </div>

            {error && (
              <p className="border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSkipInstallment()}
                className="border border-ink/20 px-3 py-2 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ink-soft hover:border-ink/50 hover:text-ink disabled:opacity-50 dark:border-white/15 dark:text-[#cfc2af]"
              >
                Skip Installment
              </button>

              <div className="flex gap-2">
                <ActionButton type="button" onClick={onClose}>
                  Cancel
                </ActionButton>
                <ActionButton type="submit" primary disabled={saving}>
                  {saving ? "Recording..." : "Record Payment"}
                </ActionButton>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
