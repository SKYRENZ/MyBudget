"use client";

import { useState } from "react";
import { Archive, Calendar, CreditCard, Pencil, Trash2, X } from "lucide-react";
import { formatAiDate } from "@/lib/ai-usage";
import { formatCurrency } from "@/lib/currency";
import type { Debt, DebtPayment } from "@/lib/database-types";
import {
  computeDebtProgress,
  computeNextDueDate,
  computeRemainingMonths,
  formatRemainingPayments,
  getDebtTypeLabel,
} from "@/lib/debts";

type DebtDetailModalProps = {
  debt: Debt | null;
  payments: DebtPayment[];
  todayKey: string;
  busy: boolean;
  onClose: () => void;
  onRecordPayment: (debt: Debt) => void;
  onEditPayment: (debt: Debt, payment: DebtPayment) => void;
  onDeletePayment: (debt: Debt, payment: DebtPayment) => Promise<void> | void;
  onEdit: (debt: Debt) => void;
  onToggleArchive: (debt: Debt) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

export function DebtDetailModal({
  debt,
  payments,
  todayKey,
  busy,
  onClose,
  onRecordPayment,
  onEditPayment,
  onDeletePayment,
  onEdit,
  onToggleArchive,
  onDelete,
}: DebtDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);

  if (!debt) return null;

  const original = Number(debt.original_amount) || 0;
  const current = Number(debt.current_balance) || 0;
  const monthlyDue = Number(debt.monthly_due) || 0;
  const progress = computeDebtProgress(original, current);
  const remainingMonths = computeRemainingMonths(current, monthlyDue);
  const allDebtPayments = payments.filter((p) => p.debt_id === debt.id);
  const nextDue = computeNextDueDate(
    Number(debt.due_day),
    debt.start_date,
    todayKey,
    allDebtPayments,
  );
  const debtPayments = allDebtPayments.slice(0, 5);

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-70 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-detail-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mobile-modal-panel w-full border border-ink/20 bg-paper p-5 shadow-2xl sm:max-w-lg sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4 dark:border-white/10">
          <div className="min-w-0">
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.18em] text-ember-deep">
              {debt.provider} · {getDebtTypeLabel(debt.debt_type)}
            </p>
            <h2 id="debt-detail-title" className="mt-1 truncate font-display text-2xl font-bold">
              {debt.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close debt details"
            className="grid size-8 shrink-0 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Balance & Progress */}
        <div className="mt-4 border border-ink/10 bg-cream/60 p-4 dark:border-white/10 dark:bg-[#17120f]">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
                Outstanding
              </p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums">
                {formatCurrency(current, "goals_savings")}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
                Paid Off
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-green-700 dark:text-green-400">
                {progress}%
              </p>
            </div>
          </div>
          <div className="mt-3 h-2 w-full bg-ink/10 dark:bg-white/10">
            <div className="h-full bg-ember-deep transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Key Metrics */}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Monthly Due
            </dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(monthlyDue, "goals_savings")}
            </dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Payments Remaining
            </dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums">
              {formatRemainingPayments(remainingMonths)}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="flex items-center gap-1 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              <Calendar className="size-3" />
              Next Due
            </dt>
            <dd className="mt-1 text-sm font-semibold text-ember-deep">
              {current > 0 ? formatAiDate(nextDue) : "Paid Off"}
            </dd>
          </div>
        </dl>

        {debt.notes && (
          <p className="mt-3 border-t border-ink/10 pt-3 text-xs text-ink-soft dark:border-white/10 dark:text-[#cfc2af]">
            {debt.notes}
          </p>
        )}

        {/* Recent Payments */}
        {debtPayments.length > 0 && (
          <div className="mt-4 border-t border-ink/10 pt-3 dark:border-white/10">
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
              Recent Payments
            </p>
            <ul className="mt-2 divide-y divide-ink/10 text-xs dark:divide-white/10">
              {debtPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="text-ink-soft dark:text-[#cfc2af]">
                      {formatAiDate(p.payment_date)}
                    </p>
                    {p.notes && (
                      <p className="truncate text-[0.65rem] italic text-ink-soft/80 dark:text-[#cfc2af]/80">
                        {p.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-bold tabular-nums text-green-700 dark:text-green-400">
                      −{formatCurrency(Number(p.amount), "goals_savings")}
                    </span>
                    {confirmDeletePaymentId === p.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeletePaymentId(null);
                            void onDeletePayment(debt, p);
                          }}
                          className="bg-red-700 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.08em] text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePaymentId(null)}
                          className="border border-ink/20 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase dark:border-white/15"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditPayment(debt, p)}
                          aria-label="Edit payment"
                          className="grid size-6 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
                        >
                          <Pencil className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePaymentId(p.id)}
                          aria-label="Delete payment"
                          className="grid size-6 place-items-center border border-ink/15 text-ink-soft hover:border-red-500/50 hover:text-red-600 dark:border-white/15 dark:text-[#cfc2af]"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
          {current > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRecordPayment(debt)}
              className="inline-flex w-full items-center justify-center gap-2 border-2 border-ink bg-ember-deep px-4 py-3 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-ember disabled:opacity-50"
            >
              <CreditCard className="size-4" />
              Manage Payments
            </button>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onEdit(debt)}
              className="inline-flex items-center justify-center gap-1.5 border border-ink/20 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] hover:border-ink/50 dark:border-white/15"
            >
              <Pencil className="size-3.5" />
              Edit
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void onToggleArchive(debt)}
              className="inline-flex items-center justify-center gap-1.5 border border-ink/20 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] hover:border-ink/50 dark:border-white/15"
            >
              <Archive className="size-3.5" />
              {debt.is_active ? "Archive" : "Restore"}
            </button>

            {confirmDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDelete(debt.id)}
                className="inline-flex items-center justify-center bg-red-700 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] text-white hover:bg-red-800"
              >
                Confirm
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center justify-center gap-1.5 border border-ink/20 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] text-red-700 hover:border-red-500/50 dark:border-white/15 dark:text-red-400"
              >
                <Trash2 className="size-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
