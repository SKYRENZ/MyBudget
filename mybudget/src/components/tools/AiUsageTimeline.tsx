"use client";

import {
  formatAiDate,
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getDaysRemaining,
  getProviderAccentColor,
  getResetCycleLabel,
} from "@/lib/ai-usage";
import type { AiCreditAccount } from "@/lib/database-types";

type AiUsageTimelineProps = {
  accounts: AiCreditAccount[];
  todayKey: string;
};

export function AiUsageTimeline({ accounts, todayKey }: AiUsageTimelineProps) {
  const sorted = [...accounts].sort((a, b) =>
    a.predicted_reset_date.localeCompare(b.predicted_reset_date),
  );

  return (
    <section className="border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]">
      <div className="border-b border-ink/10 pb-4 dark:border-white/10">
        <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
          Reset Schedule
        </p>
        <h2 className="mt-1 font-display text-xl font-bold">Upcoming Timeline</h2>
      </div>

      {sorted.length === 0 ? (
        <p className="mt-5 text-sm text-ink-soft dark:text-[#cfc2af]">
          Add an AI credit account to see your chronological reset timeline.
        </p>
      ) : (
        <ol className="relative mt-5 space-y-4 border-l-2 border-ink/15 pl-5 dark:border-white/15">
          {sorted.map((item) => {
            const daysRemaining = getDaysRemaining(item.predicted_reset_date, todayKey);
            const status = getAiUsageStatus(daysRemaining);
            const accent = getProviderAccentColor(item.provider_name);

            return (
              <li key={item.id} className="relative">
                <span
                  className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-paper dark:border-[#211b17]"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />

                <div className="border border-ink/10 bg-cream/55 p-3.5 dark:border-white/10 dark:bg-[#17120f]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ember-deep">
                      {formatAiDate(item.predicted_reset_date)}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.1em] ${
                        status === "available"
                          ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                          : status === "reset_soon"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                            : "bg-ink/10 text-ink-soft dark:bg-white/10 dark:text-[#cfc2af]"
                      }`}
                    >
                      {getAiUsageStatusLabel(status)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold">
                        {item.account_email}
                      </h3>
                      <p className="text-[0.68rem] font-semibold text-ink-soft dark:text-[#cfc2af]">
                        {item.provider_name}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-ink dark:text-[#f7eddd]">
                      {formatDaysRemaining(daysRemaining)}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-ink-soft dark:text-[#cfc2af]">
                    Exhausted {formatAiDate(item.exhausted_date)} ·{" "}
                    {getResetCycleLabel(Number(item.reset_cycle_days))}
                  </p>
                  {item.notes && (
                    <p className="mt-1.5 text-xs italic text-ink-soft/90 dark:text-[#cfc2af]/90">
                      {item.notes}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
