"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  AI_TIMELINE_RANGE_OPTIONS,
  formatDaysRemaining,
  formatShortAiDate,
  getAiUsageStatus,
  getDaysRemaining,
  getProviderAccentColor,
  type AiTimelineRange,
  type AiUsageStatus,
} from "@/lib/ai-usage";
import { api } from "@/lib/api";
import type { AiCreditAccount } from "@/lib/database-types";

type AiUsageAgendaProps = {
  todayKey: string;
  selectedProvider: string;
  range: AiTimelineRange;
  onRangeChange: (next: AiTimelineRange) => void;
  refreshTrigger: number;
  onSelectAccount?: (account: AiCreditAccount) => void;
};

const BATCH_SIZE = 20;

const STATUS_TEXT_STYLES: Record<AiUsageStatus, string> = {
  available: "text-green-700 dark:text-green-400",
  reset_soon: "text-amber-700 dark:text-amber-400",
  exhausted: "text-ink-soft dark:text-[#cfc2af]",
};

export function AiUsageAgenda({
  todayKey,
  selectedProvider,
  range,
  onRangeChange,
  refreshTrigger,
  onSelectAccount,
}: AiUsageAgendaProps) {
  const [items, setItems] = useState<AiCreditAccount[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.aiUsage
      .query({
        page: 1,
        pageSize: BATCH_SIZE,
        provider: selectedProvider,
        range,
        today: todayKey,
      })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setPage(1);
        setTotalPages(res.totalPages);
        setTotal(res.total);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProvider, range, todayKey, refreshTrigger]);

  const loadMore = useCallback(async () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await api.aiUsage.query({
        page: nextPage,
        pageSize: BATCH_SIZE,
        provider: selectedProvider,
        range,
        today: todayKey,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const appended = res.items.filter((i) => !seen.has(i.id));
        return [...prev, ...appended];
      });
      setPage(res.page);
      setTotalPages(res.totalPages);
      setTotal(res.total);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, page, totalPages, selectedProvider, range, todayKey]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || page >= totalPages || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "150px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, page, totalPages, loading]);

  return (
    <section className="border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 pb-4 dark:border-white/10">
        <div>
          <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
            Agenda ({total})
          </p>
          <h2 className="mt-1 font-display text-xl font-bold">Upcoming Agenda</h2>
        </div>

        <select
          aria-label="Agenda date range"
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
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-5 text-sm text-ink-soft dark:text-[#cfc2af]">
          No upcoming resets in this time range.
        </p>
      ) : (
        <div className="mt-2 divide-y divide-ink/10 dark:divide-white/10">
          {items.map((item) => {
            const daysRemaining = getDaysRemaining(item.predicted_reset_date, todayKey);
            const status = getAiUsageStatus(daysRemaining);
            const accent = getProviderAccentColor(item.provider_name);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectAccount?.(item)}
                className="flex w-full items-start justify-between gap-3 py-3.5 text-left transition-colors hover:bg-ink/5 dark:hover:bg-white/5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[0.65rem] font-bold uppercase tracking-[0.12em] text-ember-deep">
                    {formatShortAiDate(item.predicted_reset_date)}
                  </p>
                  <p className="mt-1 truncate text-sm font-bold text-ink dark:text-[#f7eddd]">
                    {item.account_email}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-soft dark:text-[#cfc2af]">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: accent }}
                    />
                    <span className="truncate">{item.provider_name}</span>
                  </p>
                  <p className={`mt-1 text-xs font-semibold tabular-nums ${STATUS_TEXT_STYLES[status]}`}>
                    {formatDaysRemaining(daysRemaining)}
                  </p>
                </div>
                <ChevronRight className="mt-1 size-4 shrink-0 text-ink-soft/70" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      <div ref={sentinelRef} className="h-1" />

      {page < totalPages && !loading && (
        <div className="mt-3 flex justify-center border-t border-ink/10 pt-3 dark:border-white/10">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="border border-ink/15 px-4 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-ink-soft hover:border-ember-deep hover:text-ember-deep disabled:opacity-50 dark:border-white/15 dark:text-[#cfc2af]"
          >
            {loadingMore ? "Loading..." : "Load More"}
          </button>
        </div>
      )}
    </section>
  );
}
