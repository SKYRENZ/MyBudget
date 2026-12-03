"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getDaysRemaining,
  getProviderAccentColor,
} from "@/lib/ai-usage";
import type { AiCreditAccount } from "@/lib/database-types";

type AiUsageCalendarProps = {
  accounts: AiCreditAccount[];
  todayKey: string;
  onSelectAccount?: (account: AiCreditAccount) => void;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function AiUsageCalendar({ accounts, todayKey, onSelectAccount }: AiUsageCalendarProps) {
  const [todayYear, todayMonth] = todayKey
    ? todayKey.split("-").map(Number)
    : [2026, 12];

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth); // 1-12
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const monthLabel = useMemo(() => {
    const date = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    return date.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }, [viewYear, viewMonth]);

  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, "0")}-`;

  const resetsByDate = useMemo(() => {
    const map = new Map<string, AiCreditAccount[]>();
    for (const account of accounts) {
      const key = account.predicted_reset_date;
      const list = map.get(key) ?? [];
      list.push(account);
      map.set(key, list);
    }
    return map;
  }, [accounts]);

  const monthResets = useMemo(() => {
    return accounts
      .filter((t) => t.predicted_reset_date.startsWith(monthPrefix))
      .sort((a, b) => a.predicted_reset_date.localeCompare(b.predicted_reset_date));
  }, [accounts, monthPrefix]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ day: null, dateKey: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${monthPrefix}${String(day).padStart(2, "0")}`;
      cells.push({ day, dateKey });
    }
    return cells;
  }, [viewYear, viewMonth, monthPrefix]);

  function goPrevMonth() {
    setSelectedDateKey(null);
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    setSelectedDateKey(null);
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    setSelectedDateKey(null);
    setViewYear(todayYear);
    setViewMonth(todayMonth);
  }

  const displayedResets = selectedDateKey
    ? monthResets.filter((item) => item.predicted_reset_date === selectedDateKey)
    : monthResets;

  return (
    <section className="border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-4 dark:border-white/10">
        <div>
          <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
            Calendar View
          </p>
          <h2 className="mt-1 font-display text-xl font-bold">{monthLabel}</h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="border border-ink/15 px-2.5 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {/* Compact Month Grid */}
      <div className="mt-4">
        <div className="grid grid-cols-7 gap-1 text-center text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarCells.map((cell, index) => {
            if (!cell.day || !cell.dateKey) {
              return <div key={`empty-${index}`} className="h-11 sm:h-12" />;
            }
            const dayTrackers = resetsByDate.get(cell.dateKey) ?? [];
            const isToday = cell.dateKey === todayKey;
            const isSelected = cell.dateKey === selectedDateKey;
            const hasResets = dayTrackers.length > 0;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() =>
                  setSelectedDateKey((prev) => (prev === cell.dateKey ? null : cell.dateKey))
                }
                className={`relative flex h-11 flex-col items-center justify-between border p-1.5 text-xs transition-colors sm:h-12 ${
                  isSelected
                    ? "border-ember-deep bg-ember-deep/15 font-bold text-ink dark:text-white"
                    : hasResets
                      ? "border-ink/25 bg-cream/80 font-semibold hover:border-ember-deep dark:border-white/20 dark:bg-[#17120f]"
                      : "border-ink/10 bg-transparent text-ink-soft hover:border-ink/25 dark:border-white/10 dark:text-[#cfc2af]"
                }`}
              >
                <span
                  className={`tabular-nums leading-none ${
                    isToday
                      ? "rounded-full bg-ember-deep px-1.5 py-0.5 text-[0.65rem] font-bold text-white"
                      : "text-[0.72rem]"
                  }`}
                >
                  {cell.day}
                </span>

                {hasResets && (
                  <span className="flex items-center gap-0.5">
                    {dayTrackers.slice(0, 3).map((item) => (
                      <span
                        key={item.id}
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: getProviderAccentColor(item.provider_name) }}
                        title={`${item.account_email} (${item.provider_name})`}
                      />
                    ))}
                    {dayTrackers.length > 3 && (
                      <span className="ml-0.5 text-[0.55rem] font-bold leading-none tabular-nums text-ember-deep">
                        +{dayTrackers.length - 3}
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upcoming Resets List for Month */}
      <div className="mt-5 border-t border-ink/10 pt-4 dark:border-white/10">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
            {selectedDateKey
              ? `Resets on ${selectedDateKey}`
              : `${monthLabel} Resets`}
          </p>
          {selectedDateKey && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              className="text-[0.6rem] font-bold uppercase tracking-[0.12em] text-ember-deep hover:underline"
            >
              Show All Month
            </button>
          )}
        </div>

        {displayedResets.length === 0 ? (
          <p className="mt-3 text-xs text-ink-soft dark:text-[#cfc2af]">
            No AI credit resets scheduled {selectedDateKey ? "for this date" : `in ${monthLabel}`}.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-ink/10 dark:divide-white/10">
            {displayedResets.map((item) => {
              const dayNum = Number(item.predicted_reset_date.split("-")[2]);
              const daysRemaining = getDaysRemaining(item.predicted_reset_date, todayKey);
              const status = getAiUsageStatus(daysRemaining);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectAccount?.(item)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm transition-colors hover:bg-ink/5 dark:hover:bg-white/5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: getProviderAccentColor(item.provider_name) }}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          <span className="tabular-nums text-ember-deep">{dayNum}</span>
                          {" - "}
                          {item.account_email}
                        </p>
                        <p className="text-[0.65rem] text-ink-soft dark:text-[#cfc2af]">
                          {item.provider_name}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs tabular-nums text-ink-soft dark:text-[#cfc2af]">
                        {formatDaysRemaining(daysRemaining)}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[0.55rem] font-bold uppercase tracking-[0.08em] ${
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
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
