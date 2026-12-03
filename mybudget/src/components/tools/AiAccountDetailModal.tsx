"use client";

import { useState } from "react";
import { Calendar, Clock, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import {
  formatAiDate,
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getCycleProgressPercent,
  getDaysRemaining,
  getProviderAccentColor,
  getResetCycleLabel,
  type AiUsageStatus,
} from "@/lib/ai-usage";
import type { AiCreditAccount } from "@/lib/database-types";

type AiAccountDetailModalProps = {
  account: AiCreditAccount | null;
  todayKey: string;
  busy: boolean;
  onClose: () => void;
  onExhaustedToday: (account: AiCreditAccount) => Promise<void> | void;
  onEdit: (account: AiCreditAccount) => void;
  onDelete: (id: string) => Promise<void> | void;
};

const STATUS_BADGE_STYLES: Record<AiUsageStatus, string> = {
  available: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  reset_soon: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  exhausted: "bg-ember-deep/15 text-ember-deep dark:bg-ember-deep/20 dark:text-ember-soft",
};

export function AiAccountDetailModal({
  account,
  todayKey,
  busy,
  onClose,
  onExhaustedToday,
  onEdit,
  onDelete,
}: AiAccountDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!account) return null;

  const daysRemaining = getDaysRemaining(account.predicted_reset_date, todayKey);
  const status = getAiUsageStatus(daysRemaining);
  const progressPercent = getCycleProgressPercent(
    account.exhausted_date,
    Number(account.reset_cycle_days),
    todayKey,
  );
  const accent = getProviderAccentColor(account.provider_name);

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-70 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-detail-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mobile-modal-panel w-full border border-ink/20 bg-paper p-5 shadow-2xl sm:max-w-md sm:p-6 dark:border-white/15 dark:bg-[#211b17]"
        style={{ borderTopWidth: "3px", borderTopColor: accent }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <span className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                {account.provider_name}
              </span>
            </div>
            <h2
              id="ai-detail-title"
              className="mt-1 truncate font-display text-xl font-bold"
              title={account.account_email}
            >
              {account.account_email}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.12em] ${STATUS_BADGE_STYLES[status]}`}
            >
              {getAiUsageStatusLabel(status)}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Countdown & Cycle Progress */}
        <div className="mt-4 border border-ink/10 bg-cream/60 p-3.5 dark:border-white/10 dark:bg-[#17120f]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm font-bold text-ink dark:text-[#f7eddd]">
              <Clock className="size-4 text-ember-deep" />
              <span className="tabular-nums">{formatDaysRemaining(daysRemaining)}</span>
            </span>
            <span className="text-xs tabular-nums text-ink-soft dark:text-[#cfc2af]">
              {progressPercent}% elapsed
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full bg-ink/10 dark:bg-white/10">
            <div
              className="h-full transition-all"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: status === "available" ? "#15803d" : accent,
              }}
            />
          </div>
        </div>

        {/* Details */}
        <dl className="mt-4 grid grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Exhausted Date
            </dt>
            <dd className="mt-1 text-sm font-semibold">{formatAiDate(account.exhausted_date)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              <Calendar className="size-3" />
              Predicted Reset
            </dt>
            <dd className="mt-1 text-sm font-semibold text-ember-deep">
              {formatAiDate(account.predicted_reset_date)}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Reset Cycle
            </dt>
            <dd className="mt-1 text-sm font-semibold">
              {getResetCycleLabel(Number(account.reset_cycle_days))}
            </dd>
          </div>
        </dl>

        {account.notes && (
          <div className="mt-4 border-t border-ink/10 pt-3 dark:border-white/10">
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Notes
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink dark:text-[#f7eddd]">
              {account.notes}
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
          <button
            type="button"
            disabled={busy || account.exhausted_date === todayKey}
            onClick={() => void onExhaustedToday(account)}
            className="inline-flex w-full items-center justify-center gap-2 border border-ember-deep bg-ember-deep px-4 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-ember disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="size-3.5" />
            {account.exhausted_date === todayKey ? "Exhausted Today" : "Mark Exhausted Today"}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onEdit(account)}
              className="inline-flex items-center justify-center gap-1.5 border border-ink/20 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-ink hover:border-ink/50 dark:border-white/15 dark:text-[#f7eddd]"
            >
              <Pencil className="size-3.5" />
              Edit
            </button>

            {confirmDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDelete(account.id)}
                className="inline-flex items-center justify-center gap-1.5 bg-red-700 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white hover:bg-red-800 disabled:opacity-50"
              >
                Confirm Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center justify-center gap-1.5 border border-ink/20 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-red-700 hover:border-red-500/50 dark:border-white/15 dark:text-red-400"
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
