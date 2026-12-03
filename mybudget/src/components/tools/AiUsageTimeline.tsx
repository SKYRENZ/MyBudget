"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  AI_TIMELINE_RANGE_OPTIONS,
  formatAiDate,
  formatDaysRemaining,
  formatMonthYearFromDateKey,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getDaysRemaining,
  getMonthKeyFromDateKey,
  getProviderAccentColor,
  getResetCycleLabel,
  type AiTimelineRange,
} from "@/lib/ai-usage";
import { api } from "@/lib/api";
import type { AiCreditAccount } from "@/lib/database-types";

type AiUsageTimelineProps = {
  todayKey: string;
  selectedProvider: string;
  range: AiTimelineRange;
  onRangeChange: (next: AiTimelineRange) => void;
  refreshTrigger: number;
  onSelectAccount?: (account: AiCreditAccount) => void;
};

const PAGE_SIZE = 10;

export function AiUsageTimeline({
  todayKey,
  selectedProvider,
  range,
  onRangeChange,
  refreshTrigger,
  onSelectAccount,
}: AiUsageTimelineProps) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AiCreditAccount[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [toggledMonths, setToggledMonths] = useState<Record<string, boolean>>({});

  // Reset to page 1 when filter or range changes
  useEffect(() => {
    let cancelled = false;
    api.aiUsage
      .query({
        page: 1,
        pageSize: PAGE_SIZE,
        provider: selectedProvider,
        range,
        today: todayKey,
      })
      .then((res) => {
        if (cancelled) return;
        setPage(1);
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setToggledMonths({});
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProvider, range, todayKey, refreshTrigger]);

  async function goToPage(nextPage: number) {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    setLoading(true);
    try {
      const res = await api.aiUsage.query({
        page: nextPage,
        pageSize: PAGE_SIZE,
        provider: selectedProvider,
        range,
        today: todayKey,
      });
      setPage(res.page);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setToggledMonths({});
    } finally {
      setLoading(false);
    }
  }

  const monthGroups = useMemo(() => {
    const map = new Map<string, { label: string; entries: AiCreditAccount[] }>();
    for (const item of items) {
      const monthKey = getMonthKeyFromDateKey(item.predicted_reset_date);
      const existing = map.get(monthKey);
      if (existing) {
        existing.entries.push(item);
      } else {
        map.set(monthKey, {
          label: formatMonthYearFromDateKey(item.predicted_reset_date),
          entries: [item],
        });
      }
    }
    return Array.from(map.entries()).map(([monthKey, group], index) => ({
      monthKey,
      label: group.label,
      entries: group.entries,
      // First month expanded by default, subsequent months collapsed by default
      defaultExpanded: index === 0,
    }));
  }, [items]);

  function isMonthExpanded(monthKey: string, defaultExpanded: boolean): boolean {
    if (monthKey in toggledMonths) return toggledMonths[monthKey];
    return defaultExpanded;
  }

  function toggleMonth(monthKey: string, currentlyExpanded: boolean) {
    setToggledMonths((prev) => ({
      ...prev,
      [monthKey]: !currentlyExpanded,
    }));
  }

  function renderTimelineRow(item: AiCreditAccount) {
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

        <button
          type="button"
          onClick={() => onSelectAccount?.(item)}
          className="block w-full border border-ink/10 bg-cream/55 p-3.5 text-left transition-colors hover:border-ember-deep/50 dark:border-white/10 dark:bg-[#17120f]"
        >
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
        </button>
      </li>
    );
  }

  return (
    <section className="flex flex-col justify-between border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]">
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
              Reset Schedule ({total})
            </p>
            <h2 className="mt-1 font-display text-xl font-bold">Upcoming Timeline</h2>
          </div>

          <select
            aria-label="Timeline date range"
            value={range}
            onChange={(e) => onRangeChange(e.target.value as AiTimelineRange)}
            className="border border-ink/20 bg-cream px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
          >
            {AI_TIMELINE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="mt-5 space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : items.length === 0 ? (
          <p className="mt-5 text-sm text-ink-soft dark:text-[#cfc2af]">
            No reset events found in this time range.
          </p>
        ) : (
          <>
            {/* Desktop Chronological Timeline */}
            <ol className="relative mt-5 hidden space-y-3.5 border-l-2 border-ink/15 pl-5 sm:block dark:border-white/15">
              {items.map((item) => renderTimelineRow(item))}
            </ol>

            {/* Mobile Month-Grouped Timeline */}
            <div className="mt-4 space-y-3 sm:hidden">
              {monthGroups.map((group) => {
                const expanded = isMonthExpanded(group.monthKey, group.defaultExpanded);
                return (
                  <div
                    key={group.monthKey}
                    className="border border-ink/10 bg-cream/35 dark:border-white/10 dark:bg-[#17120f]/60"
                  >
                    <button
                      type="button"
                      onClick={() => toggleMonth(group.monthKey, expanded)}
                      aria-expanded={expanded}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em]">
                        {expanded ? (
                          <ChevronDown className="size-3.5 text-ink-soft" />
                        ) : (
                          <ChevronRight className="size-3.5 text-ink-soft" />
                        )}
                        {group.label}
                      </span>
                      <span className="text-[0.65rem] font-bold tabular-nums text-ink-soft dark:text-[#cfc2af]">
                        {group.entries.length}
                      </span>
                    </button>

                    {expanded && (
                      <ol className="relative ml-4 space-y-3 border-l-2 border-ink/15 pb-3 pl-4 pr-3 dark:border-white/15">
                        {group.entries.map((item) => renderTimelineRow(item))}
                      </ol>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="mt-5 flex items-center justify-between gap-2 border-t border-ink/10 pt-4 text-xs dark:border-white/10">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => void goToPage(page - 1)}
            className="inline-flex items-center gap-1 border border-ink/15 px-3 py-1.5 font-bold uppercase tracking-[0.1em] text-ink-soft hover:border-ink/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:text-[#cfc2af]"
          >
            <ChevronLeft className="size-3.5" />
            Previous
          </button>

          <span className="font-semibold tabular-nums text-ink-soft dark:text-[#cfc2af]">
            Page {page} of {totalPages}
          </span>

          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => void goToPage(page + 1)}
            className="inline-flex items-center gap-1 border border-ink/15 px-3 py-1.5 font-bold uppercase tracking-[0.1em] text-ink-soft hover:border-ink/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:text-[#cfc2af]"
          >
            Next
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}
