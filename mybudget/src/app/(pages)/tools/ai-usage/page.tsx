"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { AiUsageCalendar } from "@/components/tools/AiUsageCalendar";
import { AiUsageFormModal } from "@/components/tools/AiUsageFormModal";
import { AiUsageTimeline } from "@/components/tools/AiUsageTimeline";
import { ActionButton } from "@/components/ui/ActionButton";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  formatAiDate,
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getCycleProgressPercent,
  getDaysRemaining,
  getProviderAccentColor,
  getResetCycleLabel,
  getTodayDateKey,
  type AiUsageStatus,
} from "@/lib/ai-usage";
import { api } from "@/lib/api";
import type { AiCreditAccount } from "@/lib/database-types";
import { notifyEvent, toast } from "@/lib/notifications";

type StatusFilter = "all" | AiUsageStatus;
type ViewMode = "grouped" | "cards";

type EnrichedAccount = {
  item: AiCreditAccount;
  daysRemaining: number;
  status: AiUsageStatus;
  progressPercent: number;
};

const STATUS_BADGE_STYLES: Record<AiUsageStatus, string> = {
  available: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  reset_soon: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  exhausted: "bg-ember-deep/15 text-ember-deep dark:bg-ember-deep/20 dark:text-ember-soft",
};

function AccountCard({
  entry,
  todayKey,
  busyId,
  confirmDeleteId,
  onExhaustedToday,
  onEdit,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: {
  entry: EnrichedAccount;
  todayKey: string;
  busyId: string | null;
  confirmDeleteId: string | null;
  onExhaustedToday: (item: AiCreditAccount) => void;
  onEdit: (item: AiCreditAccount) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: (id: string) => void;
}) {
  const { item, daysRemaining, status, progressPercent } = entry;
  const accent = getProviderAccentColor(item.provider_name);
  const isConfirmingDelete = confirmDeleteId === item.id;
  const isBusy = busyId === item.id;

  return (
    <article
      className="flex flex-col justify-between border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]"
      style={{ borderTopWidth: "3px", borderTopColor: accent }}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-bold" title={item.account_email}>
              {item.account_email}
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-ink-soft dark:text-[#cfc2af]">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <span>{item.provider_name}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[0.68rem] uppercase tracking-[0.08em]">
                {getResetCycleLabel(Number(item.reset_cycle_days))}
              </span>
            </p>
          </div>
          <span
            className={`shrink-0 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.12em] ${STATUS_BADGE_STYLES[status]}`}
          >
            {getAiUsageStatusLabel(status)}
          </span>
        </div>

        {/* Days Remaining & Progress */}
        <div className="mt-4 border border-ink/10 bg-cream/60 p-3 dark:border-white/10 dark:bg-[#17120f]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink dark:text-[#f7eddd]">
              <Clock className="size-3.5 text-ember-deep" />
              <span className="tabular-nums">{formatDaysRemaining(daysRemaining)}</span>
            </span>
            <span className="text-[0.65rem] tabular-nums text-ink-soft dark:text-[#cfc2af]">
              {progressPercent}% elapsed
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-ink/10 dark:bg-white/10">
            <div
              className="h-full transition-all"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: status === "available" ? "#15803d" : accent,
              }}
            />
          </div>
        </div>

        {/* Dates */}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <dt className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              Exhausted
            </dt>
            <dd className="mt-0.5 font-semibold">{formatAiDate(item.exhausted_date)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
              <Calendar className="size-3" />
              Predicted Reset
            </dt>
            <dd className="mt-0.5 font-semibold text-ember-deep">
              {formatAiDate(item.predicted_reset_date)}
            </dd>
          </div>
        </dl>

        {item.notes && (
          <p className="mt-3 border-t border-ink/10 pt-3 text-xs leading-relaxed text-ink-soft dark:border-white/10 dark:text-[#cfc2af]">
            {item.notes}
          </p>
        )}
      </div>

      {/* Card Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 dark:border-white/10">
        <button
          type="button"
          disabled={isBusy || item.exhausted_date === todayKey}
          onClick={() => onExhaustedToday(item)}
          className="inline-flex items-center gap-1.5 border border-ink/15 px-2.5 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.1em] text-ink-soft transition-colors hover:border-ember-deep hover:text-ember-deep disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/15 dark:text-[#cfc2af]"
          title="Reset countdown starting from today"
        >
          <RotateCcw className="size-3" />
          Exhausted Today
        </button>

        <div className="flex items-center gap-1.5">
          {isConfirmingDelete ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDelete(item.id)}
                className="bg-red-700 px-2.5 py-1.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-white hover:bg-red-800"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={onCancelDelete}
                className="border border-ink/15 px-2 py-1.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-ink-soft dark:border-white/15 dark:text-[#cfc2af]"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onEdit(item)}
                aria-label={`Edit ${item.account_email}`}
                className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onConfirmDelete(item.id)}
                aria-label={`Delete ${item.account_email}`}
                className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-red-500/50 hover:text-red-600 dark:border-white/15 dark:text-[#cfc2af]"
              >
                <Trash2 className="size-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export default function AiUsageTrackerPage() {
  const [accounts, setAccounts] = useState<AiCreditAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grouped");
  const [collapsedProviders, setCollapsedProviders] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AiCreditAccount | null>(null);
  const [defaultProvider, setDefaultProvider] = useState<string | undefined>(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string>("");

  async function loadAccounts() {
    const rows = await api.aiUsage.list();
    setAccounts(rows);
  }

  useEffect(() => {
    api.aiUsage
      .list()
      .then((rows) => {
        setTodayKey(getTodayDateKey());
        setAccounts(rows);
      })
      .catch((reason) => {
        setTodayKey(getTodayDateKey());
        setError(
          reason instanceof Error ? reason.message : "Could not load AI credit accounts",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  const enriched = useMemo<EnrichedAccount[]>(() => {
    if (!todayKey) return [];
    return accounts
      .map((item) => {
        const daysRemaining = getDaysRemaining(item.predicted_reset_date, todayKey);
        const status = getAiUsageStatus(daysRemaining);
        const progressPercent = getCycleProgressPercent(
          item.exhausted_date,
          Number(item.reset_cycle_days),
          todayKey,
        );
        return { item, daysRemaining, status, progressPercent };
      })
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [accounts, todayKey]);

  const counts = useMemo(() => {
    let available = 0;
    let resetSoon = 0;
    let exhausted = 0;
    for (const entry of enriched) {
      if (entry.status === "available") available += 1;
      else if (entry.status === "reset_soon") resetSoon += 1;
      else exhausted += 1;
    }
    return { total: enriched.length, available, resetSoon, exhausted };
  }, [enriched]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return enriched;
    return enriched.filter((entry) => entry.status === statusFilter);
  }, [enriched, statusFilter]);

  const groupedByProvider = useMemo(() => {
    const groups = new Map<string, EnrichedAccount[]>();
    for (const entry of filtered) {
      const provider = entry.item.provider_name;
      const list = groups.get(provider) ?? [];
      list.push(entry);
      groups.set(provider, list);
    }
    return Array.from(groups.entries()).map(([provider, entries]) => {
      const availableCount = entries.filter((e) => e.status === "available").length;
      return { provider, entries, availableCount };
    });
  }, [filtered]);

  function openCreate(provider?: string) {
    setEditing(null);
    setDefaultProvider(provider);
    setModalOpen(true);
  }

  function openEdit(account: AiCreditAccount) {
    setEditing(account);
    setDefaultProvider(undefined);
    setModalOpen(true);
  }

  function toggleProviderGroup(provider: string) {
    setCollapsedProviders((prev) => ({
      ...prev,
      [provider]: !prev[provider],
    }));
  }

  function setAllCollapsed(collapsed: boolean) {
    const next: Record<string, boolean> = {};
    for (const group of groupedByProvider) {
      next[group.provider] = collapsed;
    }
    setCollapsedProviders(next);
  }

  async function handleExhaustedToday(account: AiCreditAccount) {
    setBusyId(account.id);
    setError("");
    try {
      await api.aiUsage.update(account.id, { exhausted_date: todayKey });
      toast.info("Exhausted Date Updated", `${account.account_email} reset cycle restarted today.`);
      await loadAccounts();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not update exhausted date";
      setError(msg);
      toast.error("Unable to Save Changes", msg);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.aiUsage.delete(id);
      setConfirmDeleteId(null);
      void notifyEvent({
        title: "AI Account Removed",
        message: "AI credit account removed from tracker.",
        type: "info",
        related_entity_type: "ai_credit_account",
        related_entity_id: id,
      });
      await loadAccounts();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not delete AI credit account";
      setError(msg);
      toast.error("Unable to Save Changes", msg);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Container>
      <PageHeader
        eyebrow="Developer Tools"
        title="AI Credit Reset Tracker"
        description="Track individual AI accounts by email, grouped under each provider, and predict when free-tier credits become available again."
        actions={
          <ActionButton primary onClick={() => openCreate()}>
            <span className="inline-flex items-center gap-1.5">
              <Plus className="size-3.5" />
              Add Account
            </span>
          </ActionButton>
        }
      />

      {error && (
        <div className="mt-5 border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-52" />
            <Skeleton className="h-52" />
            <Skeleton className="h-52" />
          </div>
        </div>
      ) : (
        <>
          {/* Summary KPIs */}
          <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                Tracked Accounts
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">{counts.total}</p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-green-700 dark:text-green-400">
                Available
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">
                {counts.available}
              </p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-400">
                Reset Soon (≤ 3d)
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">
                {counts.resetSoon}
              </p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
                Exhausted
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">
                {counts.exhausted}
              </p>
            </div>
          </section>

          {/* Filter & View Mode Bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
              {(
                [
                  ["all", `All (${counts.total})`],
                  ["available", `Available (${counts.available})`],
                  ["reset_soon", `Reset Soon (${counts.resetSoon})`],
                  ["exhausted", `Exhausted (${counts.exhausted})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                  className={`border px-3 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] transition-colors ${
                    statusFilter === value
                      ? "border-ember-deep bg-ember-deep text-white"
                      : "border-ink/15 bg-paper text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:bg-[#211b17] dark:text-[#cfc2af]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {viewMode === "grouped" && groupedByProvider.length > 1 && (
                <div className="flex items-center gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em]">
                  <button
                    type="button"
                    onClick={() => setAllCollapsed(false)}
                    className="text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  >
                    Expand All
                  </button>
                  <span className="text-ink/25 dark:text-white/20">/</span>
                  <button
                    type="button"
                    onClick={() => setAllCollapsed(true)}
                    className="text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  >
                    Collapse All
                  </button>
                </div>
              )}

              <div className="flex border border-ink/15 bg-paper dark:border-white/15 dark:bg-[#211b17]">
                <button
                  type="button"
                  onClick={() => setViewMode("grouped")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.1em] transition-colors ${
                    viewMode === "grouped"
                      ? "bg-ember-deep text-white"
                      : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
                  }`}
                >
                  <Layers className="size-3.5" />
                  Grouped
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.1em] transition-colors ${
                    viewMode === "cards"
                      ? "bg-ember-deep text-white"
                      : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
                  }`}
                >
                  <LayoutGrid className="size-3.5" />
                  Cards
                </button>
              </div>
            </div>
          </div>

          {/* Account Cards / Grouped Provider List */}
          {filtered.length === 0 ? (
            <section className="mt-5 border border-ink/15 bg-paper p-6 text-center sm:p-8 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-ember-deep">
                {accounts.length === 0 ? "No AI accounts tracked yet" : "No matching accounts"}
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold">
                {accounts.length === 0
                  ? "Add your first AI account"
                  : "Nothing in this status filter"}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft dark:text-[#cfc2af]">
                {accounts.length === 0
                  ? "Track multiple emails across GitHub Copilot, AntiGravity, Claude, ChatGPT, Gemini, or custom AI tools."
                  : "Switch filters above or add another AI account."}
              </p>
              {accounts.length === 0 && (
                <div className="mt-5 flex justify-center">
                  <ActionButton primary onClick={() => openCreate()}>
                    + Add AI Account
                  </ActionButton>
                </div>
              )}
            </section>
          ) : viewMode === "grouped" ? (
            <div className="mt-5 space-y-4">
              {groupedByProvider.map(({ provider, entries, availableCount }) => {
                const isCollapsed = Boolean(collapsedProviders[provider]);
                const accent = getProviderAccentColor(provider);

                return (
                  <section
                    key={provider}
                    className="border border-ink/15 bg-paper dark:border-white/10 dark:bg-[#211b17]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                      <button
                        type="button"
                        onClick={() => toggleProviderGroup(provider)}
                        aria-expanded={!isCollapsed}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="size-4 shrink-0 text-ink-soft" />
                        ) : (
                          <ChevronDown className="size-4 shrink-0 text-ink-soft" />
                        )}
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        <h2 className="truncate font-display text-lg font-bold sm:text-xl">
                          {provider}
                        </h2>
                        <span className="border border-ink/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-ink-soft dark:border-white/15 dark:text-[#cfc2af]">
                          {entries.length} {entries.length === 1 ? "Account" : "Accounts"}
                        </span>
                        {availableCount > 0 && (
                          <span className="bg-green-100 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-green-800 dark:bg-green-900/30 dark:text-green-300">
                            {availableCount} Available
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openCreate(provider)}
                        className="inline-flex items-center gap-1 border border-ink/15 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.12em] text-ink-soft hover:border-ember-deep hover:text-ember-deep dark:border-white/15 dark:text-[#cfc2af]"
                      >
                        <Plus className="size-3" />
                        Add Account
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="border-t border-ink/10 p-4 sm:p-5 dark:border-white/10">
                        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                          {entries.map((entry) => (
                            <AccountCard
                              key={entry.item.id}
                              entry={entry}
                              todayKey={todayKey}
                              busyId={busyId}
                              confirmDeleteId={confirmDeleteId}
                              onExhaustedToday={handleExhaustedToday}
                              onEdit={openEdit}
                              onConfirmDelete={setConfirmDeleteId}
                              onCancelDelete={() => setConfirmDeleteId(null)}
                              onDelete={handleDelete}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((entry) => (
                <AccountCard
                  key={entry.item.id}
                  entry={entry}
                  todayKey={todayKey}
                  busyId={busyId}
                  confirmDeleteId={confirmDeleteId}
                  onExhaustedToday={handleExhaustedToday}
                  onEdit={openEdit}
                  onConfirmDelete={setConfirmDeleteId}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                  onDelete={handleDelete}
                />
              ))}
            </section>
          )}

          {/* Calendar & Timeline Views */}
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <AiUsageCalendar accounts={accounts} todayKey={todayKey} />
            <AiUsageTimeline accounts={accounts} todayKey={todayKey} />
          </div>
        </>
      )}

      {modalOpen && todayKey && (
        <AiUsageFormModal
          key={editing?.id ?? defaultProvider ?? "new"}
          open={modalOpen}
          editing={editing}
          defaultProvider={defaultProvider}
          todayKey={todayKey}
          onClose={() => setModalOpen(false)}
          onSaved={loadAccounts}
        />
      )}
    </Container>
  );
}
