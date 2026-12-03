"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { BudgetTutorial, triggerTutorialReplay } from "@/components/tutorial/BudgetTutorial";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { QuickAddTransactionModal } from "@/components/transactions/QuickAddTransactionModal";
import { evaluateAndRefreshNotifications, notifyEvent, toast } from "@/lib/notifications";
import {
  resetAccessControl,
  updateAccessControl,
  useAccessControl,
} from "@/lib/access-control";
import { Container } from "@/components/ui/Container";
import { Wordmark } from "@/components/ui/Wordmark";
import { api, clearLegacyAuthStorage } from "@/lib/api";
import {
  updateBudgetBehavior,
  updateDateFormat,
  updateDefaultCategorySort,
  updateDefaultPageSize,
  updateDefaultSort,
  updateExpenseLayout,
  updateOverspendingProtection,
} from "@/lib/app-preferences";
import type { RecurringTransactionLog } from "@/lib/database-types";
import { getCurrencySnapshot, getServerCurrencySnapshot, subscribeCurrencySettings } from "@/lib/currency";
import {
  getAutoHideOnStartup,
  toggleHideAmounts,
  updateAutoHideOnStartup,
  updateDefaultAmountVisibility,
  updateHideAmounts,
  updatePrivacyConfig,
  useHideAmounts,
} from "@/lib/privacy-preferences";
import {
  getServerTransactionDisplaySnapshot,
  getTransactionDisplaySnapshot,
  subscribeTransactionDisplayMode,
  updateCategoryIndicatorStyle,
  updateTransactionDisplayMode,
  updateTransactionInteraction,
} from "@/lib/transaction-preferences";
import { updateLastSeenVersion } from "@/lib/changelog";

const nav = [
  ["Overview", "/dashboard"],
  ["Expenses", "/expenses"],
  ["Planning", "/savings"],
  ["Reports", "/reports"],
  ["Accounts", "/accounts"],
] as const;

const THEME_EVENT = "mybudget-theme-change";
let hasHydratedPrivacy = false;
let hasProcessedRecurring = false;
let hasEvaluatedNotifications = false;

function subscribeToTheme(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getThemeSnapshot() {
  const stored = window.localStorage.getItem("mybudget-theme");
  if (stored === "dark") return true;
  if (stored === "light") return false;
  // "system" — follow OS preference
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getServerThemeSnapshot() {
  return false;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const dark = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getServerThemeSnapshot);
  const hideAmounts = useHideAmounts();
  const access = useAccessControl();
  const showToolsMenu = access.canAccessDeveloperTools || access.canAccessAiTracker;
  useSyncExternalStore(subscribeCurrencySettings, getCurrencySnapshot, getServerCurrencySnapshot);
  useSyncExternalStore(
    subscribeTransactionDisplayMode,
    getTransactionDisplaySnapshot,
    getServerTransactionDisplaySnapshot,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [toolsOpenPath, setToolsOpenPath] = useState<string | null>(null);
  const [mobileToolsOpenPath, setMobileToolsOpenPath] = useState<string | null>(null);
  const toolsOpen = toolsOpenPath === pathname;
  const mobileToolsOpen = mobileToolsOpenPath === pathname;
  const setToolsOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setToolsOpenPath((prevPath) => {
      const prev = prevPath === pathname;
      const resolved = typeof next === "function" ? next(prev) : next;
      return resolved ? pathname : null;
    });
  };
  const setMobileToolsOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setMobileToolsOpenPath((prevPath) => {
      const prev = prevPath === pathname;
      const resolved = typeof next === "function" ? next(prev) : next;
      return resolved ? pathname : null;
    });
  };
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);
  const [sessionUser, setSessionUser] = useState<{ id: string; username: string } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [skippedRecurringLogs, setSkippedRecurringLogs] = useState<RecurringTransactionLog[]>([]);

  function openSettings() {
    setSettingsOpen(true);
    api.auth
      .session()
      .then((res) => setSessionUser(res.authenticated ? res.user : null))
      .catch(() => setSessionUser(null));
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await api.auth.logout();
      clearLegacyAuthStorage();
      resetAccessControl();
      setSessionUser(null);
      setSettingsOpen(false);
      router.replace("/auth");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function toggleTheme() {
    // If currently dark, switch to light; otherwise switch to dark.
    window.localStorage.setItem("mybudget-theme", dark ? "light" : "dark");
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  function handleToggleVisibility() {
    hasHydratedPrivacy = true;
    const next = toggleHideAmounts();
    void api.profile
      .update({ hide_amounts: next })
      .then(() => {
        toast.success("Privacy Settings Updated", next ? "Amounts hidden." : "Amounts visible.");
      })
      .catch(() => {
        toast.error("Unable to Save Changes", "Could not update privacy preference.");
      });
  }

  function handleExportCsv() {
    // Trigger CSV export via the reports page download mechanism
    const link = document.createElement("a");
    link.href = "/api/transactions/export?format=csv";
    link.download = "mybudget-transactions.csv";
    link.click();
    toast.success("Export Completed", "Your CSV export has started downloading.");
  }

  useEffect(() => {
    if (pathname === "/" || pathname === "/auth") return;
    let cancelled = false;
    api.auth
      .session()
      .then((res) => {
        if (cancelled) return;
        if (!res.authenticated) {
          clearLegacyAuthStorage();
          router.replace("/auth");
        } else {
          setSessionUser(res.user);
          api.preferences
            .get()
            .then(({ preferences }) => {
              if (cancelled || !preferences) return;
              if (preferences.expenseLayout) updateExpenseLayout(preferences.expenseLayout);
              if (preferences.transactionDisplay)
                updateTransactionDisplayMode(preferences.transactionDisplay);
              if (preferences.categoryIndicatorStyle)
                updateCategoryIndicatorStyle(preferences.categoryIndicatorStyle);
              if (preferences.dateFormat) updateDateFormat(preferences.dateFormat);
              if (preferences.budgetBehavior) updateBudgetBehavior(preferences.budgetBehavior);
              if (preferences.pageSize) updateDefaultPageSize(preferences.pageSize);
              if (preferences.defaultSort) updateDefaultSort(preferences.defaultSort);
              if (preferences.defaultCategorySort)
                updateDefaultCategorySort(preferences.defaultCategorySort);
              if (preferences.defaultAmountVisibility)
                updateDefaultAmountVisibility(preferences.defaultAmountVisibility);
              if (typeof preferences.autoHideOnStartup === "boolean")
                updateAutoHideOnStartup(preferences.autoHideOnStartup);
              if (preferences.transactionInteraction)
                updateTransactionInteraction(preferences.transactionInteraction);
              if (preferences.lastSeenVersion)
                updateLastSeenVersion(preferences.lastSeenVersion);

              const autoHide =
                typeof preferences.autoHideOnStartup === "boolean"
                  ? preferences.autoHideOnStartup
                  : getAutoHideOnStartup();

              if (!hasHydratedPrivacy) {
                hasHydratedPrivacy = true;
                api.profile
                  .get()
                  .then((profile) => {
                    if (cancelled) return;
                    updateAccessControl({
                      role: profile.role ?? "user",
                      ai_tracker_enabled: Boolean(profile.ai_tracker_enabled),
                      developer_tools_enabled: Boolean(profile.developer_tools_enabled),
                      beta_features_enabled: Boolean(profile.beta_features_enabled),
                      hydrated: true,
                    });
                    updatePrivacyConfig({
                      ...(typeof profile.hide_dashboard === "boolean"
                        ? { hide_dashboard: profile.hide_dashboard }
                        : {}),
                      ...(typeof profile.hide_category_budgets === "boolean"
                        ? { hide_category_budgets: profile.hide_category_budgets }
                        : {}),
                      ...(typeof profile.hide_transactions === "boolean"
                        ? { hide_transactions: profile.hide_transactions }
                        : {}),
                      ...(typeof profile.hide_accounts === "boolean"
                        ? { hide_accounts: profile.hide_accounts }
                        : {}),
                      ...(typeof profile.hide_goals_savings === "boolean"
                        ? { hide_goals_savings: profile.hide_goals_savings }
                        : {}),
                      ...(typeof profile.hide_reports === "boolean"
                        ? { hide_reports: profile.hide_reports }
                        : {}),
                    });

                    if (typeof profile.overspending_protection === "boolean") {
                      updateOverspendingProtection(profile.overspending_protection);
                    }

                    if (autoHide) {
                      updateHideAmounts(true);
                    } else if (typeof profile.hide_amounts === "boolean") {
                      updateHideAmounts(profile.hide_amounts);
                    } else if (preferences.defaultAmountVisibility) {
                      updateHideAmounts(preferences.defaultAmountVisibility === "hide");
                    }
                  })
                  .catch(() => {
                    updateAccessControl({ hydrated: true });
                    if (autoHide) updateHideAmounts(true);
                  });
              }

              if (!hasProcessedRecurring) {
                hasProcessedRecurring = true;
                api.recurringTransactions
                  .process()
                  .then((result) => {
                    if (cancelled) return;
                    if (result?.generated > 0) {
                      void notifyEvent({
                        title: "Recurring Transaction Generated",
                        message: `${result.generated} recurring ${result.generated === 1 ? "transaction was" : "transactions were"} processed.`,
                        type: "info",
                        related_entity_type: "recurring_transaction",
                      });
                    }
                    return api.recurringTransactions.logs(true);
                  })
                  .then((logs) => {
                    if (cancelled || !logs) return;
                    setSkippedRecurringLogs(logs.filter((log) => log.status === "skipped"));
                  })
                  .catch(() => {});
              }

              if (!hasEvaluatedNotifications) {
                hasEvaluatedNotifications = true;
                void evaluateAndRefreshNotifications();
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    if (!toolsOpen && !mobileToolsOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (toolsOpen && toolsMenuRef.current && !toolsMenuRef.current.contains(target)) {
        setToolsOpenPath(null);
      }
      if (mobileToolsOpen && mobileToolsRef.current && !mobileToolsRef.current.contains(target)) {
        setMobileToolsOpenPath(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [toolsOpen, mobileToolsOpen]);


  if (pathname === "/" || pathname === "/auth") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-cream text-ink dark:bg-[#17120f] dark:text-[#f7eddd]">
      <header className="sticky top-0 z-40 border-b border-ink/12 bg-cream/95 backdrop-blur dark:border-white/10 dark:bg-[#17120f]/95">
        <Container className="flex h-16 items-center justify-between gap-4 sm:h-18">
          <Link href="/dashboard" className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4">
            <Wordmark className="text-lg sm:text-xl" />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
            {nav.map(([label, href]) => {
              const active =
                pathname === href ||
                (href === "/savings" && (pathname === "/recurring" || pathname === "/debts"));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`px-3 py-2 text-[0.67rem] font-bold uppercase tracking-[0.14em] transition-colors ${
                    active
                      ? "border-b-2 border-ember-deep text-ink dark:text-white"
                      : "text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
            {showToolsMenu && (
              <div className="relative" ref={toolsMenuRef}>
                <button
                  type="button"
                  onClick={() => setToolsOpen((prev) => !prev)}
                  aria-expanded={toolsOpen}
                  aria-haspopup="menu"
                  className={`flex items-center gap-1 px-3 py-2 text-[0.67rem] font-bold uppercase tracking-[0.14em] transition-colors ${
                    pathname.startsWith("/tools")
                      ? "border-b-2 border-ember-deep text-ink dark:text-white"
                      : "text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
                  }`}
                >
                  Tools
                  <span className="text-[0.55rem]" aria-hidden="true">
                    {toolsOpen ? "▴" : "▾"}
                  </span>
                </button>
                {toolsOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 top-full z-50 mt-2 w-60 border border-ink/15 bg-paper p-2 shadow-lg dark:border-white/15 dark:bg-[#211b17]"
                  >
                    <p className="px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                      Developer Tools
                    </p>
                    {access.canAccessAiTracker ? (
                      <Link
                        href="/tools/ai-usage"
                        role="menuitem"
                        onClick={() => setToolsOpen(false)}
                        className={`mt-1 block px-2.5 py-2 text-xs font-semibold transition-colors ${
                          pathname === "/tools/ai-usage"
                            ? "bg-ember-deep/10 text-ember-deep"
                            : "text-ink hover:bg-ink/5 dark:text-[#f7eddd] dark:hover:bg-white/5"
                        }`}
                      >
                        <span className="block font-bold">AI Usage Tracker</span>
                        <span className="mt-0.5 block text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                          Track free-tier AI credit resets
                        </span>
                      </Link>
                    ) : (
                      <p className="mt-1 px-2.5 py-2 text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                        No tools enabled. Enable modules in Account Settings.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={triggerTutorialReplay}
              aria-label="Open tutorial"
              title="Setup tutorial"
              className="grid size-9 place-items-center border border-ink/15 text-xs font-bold hover:border-ink/40 dark:border-white/15 dark:hover:border-white/35"
            >
              ?
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="grid size-9 place-items-center border border-ink/15 text-sm hover:border-ink/40 dark:border-white/15 dark:hover:border-white/35"
            >
              {dark ? "☀" : "☾"}
            </button>
            <NotificationCenter />
            <button
              type="button"
              onClick={handleToggleVisibility}
              aria-label={hideAmounts ? "Show amounts" : "Hide amounts"}
              title={hideAmounts ? "Show amounts" : "Hide amounts"}
              aria-pressed={hideAmounts}
              className={`grid size-9 place-items-center border transition-colors ${
                hideAmounts
                  ? "border-ember-deep bg-ember-deep/10 text-ember-deep"
                  : "border-ink/15 hover:border-ink/40 dark:border-white/15 dark:hover:border-white/35"
              }`}
            >
              {hideAmounts ? (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-4"
                  aria-hidden="true"
                >
                  <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                  <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                  <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                  <path d="m2 2 20 20" />
                </svg>
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-4"
                  aria-hidden="true"
                >
                  <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={openSettings}
              aria-label="Open settings"
              className="grid size-9 place-items-center border border-ink/15 text-sm hover:border-ink/40 dark:border-white/15 dark:hover:border-white/35"
            >
              ⚙
            </button>
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="hidden shrink-0 items-center justify-center whitespace-nowrap bg-ember-deep px-4 py-2.5 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-ember lg:flex"
            >
              + Add transaction
            </button>
          </div>
        </Container>
      </header>

      <main className="pb-[calc(6rem+var(--keyboard-inset,0px))] lg:pb-[calc(2.5rem+var(--keyboard-inset,0px))]">
        {skippedRecurringLogs.length > 0 && (
          <div className="border-b border-amber-500/30 bg-amber-50/90 px-4 py-3 dark:border-amber-500/20 dark:bg-amber-950/30">
            <Container className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-amber-800 dark:text-amber-300">
                  Recurring Transaction Skipped
                </p>
                <ul className="mt-1 space-y-0.5 text-sm text-amber-900 dark:text-amber-100">
                  {skippedRecurringLogs.map((log) => (
                    <li key={log.id}>{log.message}</li>
                  ))}
                </ul>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/recurring"
                  className="border border-amber-700/30 px-3 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-amber-900 hover:bg-amber-100 dark:border-amber-400/30 dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  Review
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    const ids = skippedRecurringLogs.map((l) => l.id);
                    setSkippedRecurringLogs([]);
                    void api.recurringTransactions.acknowledgeLogs(ids).catch(() => {});
                  }}
                  className="border border-amber-700/30 bg-amber-800 px-3 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-white hover:bg-amber-900 dark:bg-amber-600 dark:hover:bg-amber-500"
                >
                  Dismiss
                </button>
              </div>
            </Container>
          </div>
        )}
        {children}
      </main>

      <nav
        className={`mobile-bottom-nav fixed inset-x-3 bottom-3 z-50 grid ${
          showToolsMenu ? "grid-cols-6" : "grid-cols-5"
        } border border-ink/15 bg-paper/95 px-1 py-1 shadow-lg backdrop-blur lg:hidden dark:border-white/10 dark:bg-[#211b17]/95`}
        aria-label="Mobile navigation"
      >
        {nav.map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className={`flex min-w-0 flex-col items-center gap-1 py-2 text-[0.5rem] font-bold uppercase tracking-[0.08em] ${pathname === href || (href === "/savings" && (pathname === "/recurring" || pathname === "/debts")) ? "text-ember-deep" : "text-ink-soft dark:text-[#cfc2af]"}`}
          >
            <span className="text-base">{label === "Overview" ? "◉" : label === "Expenses" ? "↗" : label === "Planning" ? "◎" : label === "Reports" ? "▥" : "▤"}</span>
            {label}
          </Link>
        ))}
        {showToolsMenu && (
          <div className="relative flex min-w-0 justify-center" ref={mobileToolsRef}>
            <button
              type="button"
              onClick={() => setMobileToolsOpen((prev) => !prev)}
              aria-expanded={mobileToolsOpen}
              className={`flex w-full min-w-0 flex-col items-center gap-1 py-2 text-[0.5rem] font-bold uppercase tracking-[0.08em] ${pathname.startsWith("/tools") ? "text-ember-deep" : "text-ink-soft dark:text-[#cfc2af]"}`}
            >
              <span className="text-base">⌘</span>
              Tools
            </button>
            {mobileToolsOpen && (
              <div className="absolute bottom-full right-0 z-50 mb-2 w-56 border border-ink/15 bg-paper p-2 shadow-xl dark:border-white/15 dark:bg-[#211b17]">
                <p className="px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                  Developer Tools
                </p>
                {access.canAccessAiTracker ? (
                  <Link
                    href="/tools/ai-usage"
                    onClick={() => setMobileToolsOpen(false)}
                    className={`mt-1 block px-2.5 py-2 text-xs font-semibold ${
                      pathname === "/tools/ai-usage"
                        ? "bg-ember-deep/10 text-ember-deep"
                        : "text-ink hover:bg-ink/5 dark:text-[#f7eddd] dark:hover:bg-white/5"
                    }`}
                  >
                    <span className="block font-bold">AI Usage Tracker</span>
                    <span className="mt-0.5 block text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                      Credit reset predictions
                    </span>
                  </Link>
                ) : (
                  <p className="mt-1 px-2.5 py-2 text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                    No tools enabled.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </nav>

      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Add transaction"
        className="mobile-bottom-nav fixed right-4 bottom-20 z-45 grid size-13 place-items-center rounded-full border-2 border-ink bg-ember-deep text-white shadow-[0_6px_18px_rgba(61,31,12,0.32)] transition-transform active:scale-95 lg:hidden dark:border-[#f7eddd]"
      >
        <Plus className="size-6" aria-hidden="true" />
      </button>

      {quickAddOpen && (
        <QuickAddTransactionModal
          open={quickAddOpen}
          onClose={() => setQuickAddOpen(false)}
        />
      )}

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        sessionUser={sessionUser}
        loggingOut={loggingOut}
        onLogout={handleLogout}
        onTutorial={() => {
          setSettingsOpen(false);
          triggerTutorialReplay();
        }}
        onExportCsv={handleExportCsv}
      />

      <BudgetTutorial />
    </div>
  );
}
