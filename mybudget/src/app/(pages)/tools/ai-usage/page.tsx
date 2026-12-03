"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useAccessControl } from "@/lib/access-control";
import { AiAccountDetailModal } from "@/components/tools/AiAccountDetailModal";
import { AiUsageAgenda } from "@/components/tools/AiUsageAgenda";
import { AiUsageCalendar } from "@/components/tools/AiUsageCalendar";
import { AiUsageFormModal } from "@/components/tools/AiUsageFormModal";
import { AiUsageTimeline } from "@/components/tools/AiUsageTimeline";
import { ActionButton } from "@/components/ui/ActionButton";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  AI_PROVIDER_PRESETS,
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getDaysRemaining,
  getProviderAccentColor,
  getTodayDateKey,
  type AiTimelineRange,
  type AiUsageStatus,
} from "@/lib/ai-usage";
import { api } from "@/lib/api";
import type { AiCreditAccount } from "@/lib/database-types";
import { notifyEvent, toast } from "@/lib/notifications";

const PROVIDER_FILTER_KEY = "mybudget-ai-provider-filter";

const STATUS_TEXT_STYLES: Record<AiUsageStatus, string> = {
  available: "text-green-700 dark:text-green-400",
  reset_soon: "text-amber-700 dark:text-amber-400",
  exhausted: "text-ink-soft dark:text-[#cfc2af]",
};

const STATUS_BADGE_STYLES: Record<AiUsageStatus, string> = {
  available: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  reset_soon: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  exhausted: "bg-ember-deep/15 text-ember-deep dark:bg-ember-deep/20 dark:text-ember-soft",
};

export default function AiUsageTrackerPage() {
  const router = useRouter();
  const access = useAccessControl();
  const [accounts, setAccounts] = useState<AiCreditAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedProvider, setSelectedProvider] = useState<string>("all");
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [scheduleRange, setScheduleRange] = useState<AiTimelineRange>("30d");
  const [mobileScheduleTab, setMobileScheduleTab] = useState<"calendar" | "timeline" | "agenda">("agenda");
  const [desktopRightTab, setDesktopRightTab] = useState<"timeline" | "agenda">("timeline");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AiCreditAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [todayKey, setTodayKey] = useState<string>("");

  async function loadAccounts() {
    const rows = await api.aiUsage.list();
    setAccounts(rows);
    setRefreshTrigger((n) => n + 1);
  }

  useEffect(() => {
    if (!access.hydrated) return;
    if (!access.canAccessAiTracker) {
      router.replace("/dashboard");
      return;
    }

    api.aiUsage
      .list()
      .then((rows) => {
        try {
          const savedProvider = window.sessionStorage.getItem(PROVIDER_FILTER_KEY);
          if (savedProvider) setSelectedProvider(savedProvider);
        } catch {
          // Ignore storage errors
        }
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
  }, [access.hydrated, access.canAccessAiTracker, router]);

  function handleSelectProvider(provider: string) {
    setSelectedProvider(provider);
    try {
      window.sessionStorage.setItem(PROVIDER_FILTER_KEY, provider);
    } catch {
      // Ignore storage errors
    }
  }

  const enriched = useMemo(() => {
    if (!todayKey) return [];
    return accounts
      .map((item) => {
        const daysRemaining = getDaysRemaining(item.predicted_reset_date, todayKey);
        const status = getAiUsageStatus(daysRemaining);
        return { item, daysRemaining, status };
      })
      .sort((a, b) => {
        if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
        return a.item.account_email.localeCompare(b.item.account_email);
      });
  }, [accounts, todayKey]);

  const overview = useMemo(() => {
    let available = 0;
    let waiting = 0;
    for (const entry of enriched) {
      if (entry.status === "available") available += 1;
      else waiting += 1;
    }
    return { total: enriched.length, available, waiting };
  }, [enriched]);

  const providerChips = useMemo(() => {
    const chips: Array<{ value: string; label: string }> = [{ value: "all", label: "All" }];
    const seen = new Set<string>(["all"]);

    for (const preset of AI_PROVIDER_PRESETS) {
      seen.add(preset.name.toLowerCase());
      chips.push({ value: preset.name, label: preset.shortName });
    }

    for (const entry of enriched) {
      const raw = entry.item.provider_name.trim();
      const lower = raw.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        chips.push({ value: raw, label: raw });
      }
    }

    return chips;
  }, [enriched]);

  const filtered = useMemo(() => {
    if (selectedProvider === "all") return enriched;
    const target = selectedProvider.toLowerCase();
    return enriched.filter((entry) => entry.item.provider_name.toLowerCase() === target);
  }, [enriched, selectedProvider]);

  const groupedByProvider = useMemo(() => {
    const groups = new Map<string, typeof enriched>();
    for (const entry of filtered) {
      const provider = entry.item.provider_name;
      const list = groups.get(provider) ?? [];
      list.push(entry);
      groups.set(provider, list);
    }
    return Array.from(groups.entries()).map(([provider, entries]) => ({
      provider,
      entries,
      availableCount: entries.filter((e) => e.status === "available").length,
    }));
  }, [filtered]);

  function toggleProviderGroup(provider: string) {
    setExpandedProviders((prev) => ({
      ...prev,
      [provider]: !prev[provider],
    }));
  }

  function setAllExpanded(expanded: boolean) {
    const next: Record<string, boolean> = {};
    for (const group of groupedByProvider) {
      next[group.provider] = expanded;
    }
    setExpandedProviders(next);
  }

  const selectedAccount = useMemo(
    () => accounts.find((acc) => acc.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(account: AiCreditAccount) {
    setSelectedAccountId(null);
    setEditing(account);
    setModalOpen(true);
  }

  async function handleExhaustedToday(account: AiCreditAccount) {
    setBusy(true);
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
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError("");
    try {
      await api.aiUsage.delete(id);
      setSelectedAccountId(null);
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
      setBusy(false);
    }
  }

  if (!access.hydrated || !access.canAccessAiTracker) {
    return (
      <Container>
        <div className="mt-8 space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-48" />
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader
        eyebrow="Developer Tools"
        title="AI Credit Reset Tracker"
        description="Track individual AI accounts and see when free-tier quotas reset."
        actions={
          <ActionButton primary onClick={openCreate}>
            <span className="inline-flex items-center gap-1.5">
              <Plus className="size-3.5" />
              Add Account
            </span>
          </ActionButton>
        }
      />

      {error && (
        <div className="mt-4 border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-5 space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-10" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <>
          {/* Single AI Overview Card */}
          <section className="mt-5 border border-ink/15 bg-paper p-4 sm:p-5 dark:border-white/10 dark:bg-[#211b17]">
            <p className="text-[0.58rem] font-bold uppercase tracking-[0.18em] text-ember-deep">
              AI Overview
            </p>
            <div className="mt-3 grid grid-cols-3 divide-x divide-ink/10 dark:divide-white/10">
              <div className="pr-3">
                <p className="font-display text-2xl font-bold tabular-nums sm:text-3xl">
                  {overview.total}
                </p>
                <p className="mt-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-ink-soft dark:text-[#cfc2af]">
                  {overview.total === 1 ? "Account" : "Accounts"}
                </p>
              </div>
              <div className="px-3">
                <p className="font-display text-2xl font-bold tabular-nums text-green-700 sm:text-3xl dark:text-green-400">
                  {overview.available}
                </p>
                <p className="mt-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-ink-soft dark:text-[#cfc2af]">
                  Available
                </p>
              </div>
              <div className="pl-3">
                <p className="font-display text-2xl font-bold tabular-nums text-ember-deep sm:text-3xl">
                  {overview.waiting}
                </p>
                <p className="mt-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-ink-soft dark:text-[#cfc2af]">
                  Waiting
                </p>
              </div>
            </div>
          </section>

          {/* Sticky Horizontal Provider Filter Chips */}
          <div className="sticky top-16 z-30 -mx-4 mt-4 border-b border-ink/10 bg-cream/95 px-4 py-2.5 backdrop-blur sm:top-18 sm:mx-0 sm:px-0 dark:border-white/10 dark:bg-[#17120f]/95">
            <div
              className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="tablist"
              aria-label="Filter by AI provider"
            >
              {providerChips.map((chip) => {
                const active = selectedProvider.toLowerCase() === chip.value.toLowerCase();
                return (
                  <button
                    key={chip.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectProvider(chip.value)}
                    className={`shrink-0 border px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.1em] transition-colors ${
                      active
                        ? "border-ember-deep bg-ember-deep text-white"
                        : "border-ink/15 bg-paper text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:bg-[#211b17] dark:text-[#cfc2af]"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact Account List (Grouped & Collapsed by Default when All is selected) */}
          {filtered.length === 0 ? (
            <section className="mt-4 border border-ink/15 bg-paper p-6 text-center dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-ember-deep">
                {accounts.length === 0 ? "No AI accounts yet" : "No matching accounts"}
              </p>
              <h2 className="mt-1.5 font-display text-xl font-bold">
                {accounts.length === 0
                  ? "Add your first AI account"
                  : `No accounts under ${selectedProvider}`}
              </h2>
              <div className="mt-4 flex justify-center">
                <ActionButton primary onClick={openCreate}>
                  + Add Account
                </ActionButton>
              </div>
            </section>
          ) : selectedProvider === "all" ? (
            <div className="mt-4 space-y-2.5">
              {groupedByProvider.length > 1 && (
                <div className="hidden items-center justify-end gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] sm:flex">
                  <button
                    type="button"
                    onClick={() => setAllExpanded(true)}
                    className="text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  >
                    Expand All
                  </button>
                  <span className="text-ink/25 dark:text-white/20">/</span>
                  <button
                    type="button"
                    onClick={() => setAllExpanded(false)}
                    className="text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  >
                    Collapse All
                  </button>
                </div>
              )}

              {groupedByProvider.map(({ provider, entries, availableCount }) => {
                const isExpanded = Boolean(expandedProviders[provider]);
                const accent = getProviderAccentColor(provider);

                return (
                  <section
                    key={provider}
                    className="border border-ink/15 bg-paper dark:border-white/10 dark:bg-[#211b17]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleProviderGroup(provider)}
                      aria-expanded={isExpanded}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ink/5 sm:px-5 dark:hover:bg-white/5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isExpanded ? (
                          <ChevronDown className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
                        )}
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        <h2 className="truncate font-display text-base font-bold sm:text-lg">
                          {provider}
                        </h2>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="border border-ink/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-ink-soft tabular-nums dark:border-white/15 dark:text-[#cfc2af]">
                          {entries.length} {entries.length === 1 ? "Account" : "Accounts"}
                        </span>
                        {availableCount > 0 && (
                          <span className="bg-green-100 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-green-800 tabular-nums dark:bg-green-900/30 dark:text-green-300">
                            {availableCount} Available
                          </span>
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="divide-y divide-ink/10 border-t border-ink/10 dark:divide-white/10 dark:border-white/10">
                        {entries.map(({ item, daysRemaining, status }) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedAccountId(item.id)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/5 sm:px-5 dark:hover:bg-white/5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-ink dark:text-[#f7eddd]">
                                {item.account_email}
                              </p>
                              <p className={`mt-0.5 text-xs font-semibold tabular-nums ${STATUS_TEXT_STYLES[status]}`}>
                                {formatDaysRemaining(daysRemaining)}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <span
                                className={`px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.1em] ${STATUS_BADGE_STYLES[status]}`}
                              >
                                {getAiUsageStatusLabel(status)}
                              </span>
                              <ChevronRight className="size-4 text-ink-soft/70" aria-hidden="true" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <section className="mt-4 border border-ink/15 bg-paper divide-y divide-ink/10 dark:border-white/10 dark:bg-[#211b17] dark:divide-white/10">
              {filtered.map(({ item, daysRemaining, status }) => {
                const accent = getProviderAccentColor(item.provider_name);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedAccountId(item.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ink/5 sm:px-5 dark:hover:bg-white/5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink dark:text-[#f7eddd]">
                        {item.account_email}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-ink-soft dark:text-[#cfc2af]">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        <span className="truncate font-medium">{item.provider_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold tabular-nums ${STATUS_TEXT_STYLES[status]}`}>
                          {formatDaysRemaining(daysRemaining)}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.1em] ${STATUS_BADGE_STYLES[status]}`}
                      >
                        {getAiUsageStatusLabel(status)}
                      </span>
                      <ChevronRight className="size-4 text-ink-soft/70" aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </section>
          )}

          {/* Schedule Views: Calendar, Timeline & Agenda */}
          <div className="mt-6">
            {/* Mobile Switcher: Calendar | Timeline | Agenda */}
            <div className="mb-3 grid grid-cols-3 border border-ink/15 bg-paper lg:hidden dark:border-white/15 dark:bg-[#211b17]">
              {(
                [
                  ["calendar", "Calendar"],
                  ["timeline", "Timeline"],
                  ["agenda", "Agenda"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMobileScheduleTab(value)}
                  className={`py-2.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] transition-colors ${
                    mobileScheduleTab === value
                      ? "bg-ember-deep text-white"
                      : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="lg:hidden">
              {mobileScheduleTab === "calendar" && (
                <AiUsageCalendar
                  accounts={filtered.map((f) => f.item)}
                  todayKey={todayKey}
                  onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
                />
              )}
              {mobileScheduleTab === "timeline" && (
                <AiUsageTimeline
                  todayKey={todayKey}
                  selectedProvider={selectedProvider}
                  range={scheduleRange}
                  onRangeChange={setScheduleRange}
                  refreshTrigger={refreshTrigger}
                  onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
                />
              )}
              {mobileScheduleTab === "agenda" && (
                <AiUsageAgenda
                  todayKey={todayKey}
                  selectedProvider={selectedProvider}
                  range={scheduleRange}
                  onRangeChange={setScheduleRange}
                  refreshTrigger={refreshTrigger}
                  onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
                />
              )}
            </div>

            {/* Desktop Side-by-Side: Calendar + (Timeline | Agenda) */}
            <div className="hidden gap-5 lg:grid lg:grid-cols-2">
              <AiUsageCalendar
                accounts={filtered.map((f) => f.item)}
                todayKey={todayKey}
                onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
              />

              <div>
                <div className="mb-3 flex justify-end">
                  <div className="inline-flex border border-ink/15 bg-paper dark:border-white/15 dark:bg-[#211b17]">
                    {(
                      [
                        ["timeline", "Timeline"],
                        ["agenda", "Agenda"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setDesktopRightTab(value)}
                        className={`px-3.5 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] transition-colors ${
                          desktopRightTab === value
                            ? "bg-ember-deep text-white"
                            : "text-ink-soft hover:text-ink dark:text-[#cfc2af]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {desktopRightTab === "timeline" ? (
                  <AiUsageTimeline
                    todayKey={todayKey}
                    selectedProvider={selectedProvider}
                    range={scheduleRange}
                    onRangeChange={setScheduleRange}
                    refreshTrigger={refreshTrigger}
                    onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
                  />
                ) : (
                  <AiUsageAgenda
                    todayKey={todayKey}
                    selectedProvider={selectedProvider}
                    range={scheduleRange}
                    onRangeChange={setScheduleRange}
                    refreshTrigger={refreshTrigger}
                    onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
                  />
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Detail Bottom Sheet (Mobile) / Modal (Desktop) */}
      <AiAccountDetailModal
        key={selectedAccount?.id ?? "detail-closed"}
        account={selectedAccount}
        todayKey={todayKey}
        busy={busy}
        onClose={() => setSelectedAccountId(null)}
        onExhaustedToday={handleExhaustedToday}
        onEdit={openEdit}
        onDelete={handleDelete}
      />

      {modalOpen && todayKey && (
        <AiUsageFormModal
          key={editing?.id ?? (selectedProvider !== "all" ? selectedProvider : "new")}
          open={modalOpen}
          editing={editing}
          defaultProvider={selectedProvider !== "all" ? selectedProvider : undefined}
          todayKey={todayKey}
          onClose={() => setModalOpen(false)}
          onSaved={loadAccounts}
        />
      )}
    </Container>
  );
}
