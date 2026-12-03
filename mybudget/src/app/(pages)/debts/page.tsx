"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, CreditCard, Plus } from "lucide-react";
import { DebtDetailModal } from "@/components/debts/DebtDetailModal";
import { DebtFormModal } from "@/components/debts/DebtFormModal";
import { EditDebtPaymentModal } from "@/components/debts/EditDebtPaymentModal";
import { ManageDebtPaymentsModal } from "@/components/debts/ManageDebtPaymentsModal";
import { ActionButton } from "@/components/ui/ActionButton";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatAiDate, formatShortAiDate, getTodayDateKey } from "@/lib/ai-usage";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import type { Account, Debt, DebtPayment } from "@/lib/database-types";
import {
  computeDebtProgress,
  computeNextDueDate,
  computeRemainingMonths,
  formatRemainingPayments,
  generateUpcomingDebtSchedule,
  isDueThisMonth,
} from "@/lib/debts";
import { notifyEvent, toast } from "@/lib/notifications";
import { useHideAmounts, usePrivacyConfig } from "@/lib/privacy-preferences";

export default function DebtsPage() {
  useHideAmounts();
  usePrivacyConfig();

  const [debts, setDebts] = useState<Debt[]>([]);
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [todayKey, setTodayKey] = useState("");
  const [filterTab, setFilterTab] = useState<"active" | "archived">("active");

  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [detailDebtId, setDetailDebtId] = useState<string | null>(null);
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null);
  const [editingPaymentTarget, setEditingPaymentTarget] = useState<{
    debt: Debt;
    payment: DebtPayment;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadDebtsData() {
    const [debtsRes, accountRows] = await Promise.all([
      api.debts.list(),
      api.accounts.list().catch(() => []),
    ]);
    setDebts(debtsRes.debts ?? []);
    setPayments(debtsRes.payments ?? []);
    setAccounts(accountRows);
  }

  useEffect(() => {
    Promise.all([api.debts.list(), api.accounts.list().catch(() => [])])
      .then(([debtsRes, accountRows]) => {
        setTodayKey(getTodayDateKey());
        setDebts(debtsRes.debts ?? []);
        setPayments(debtsRes.payments ?? []);
        setAccounts(accountRows);
      })
      .catch((reason) => {
        setTodayKey(getTodayDateKey());
        setError(reason instanceof Error ? reason.message : "Could not load debts");
      })
      .finally(() => setLoading(false));
  }, []);

  const activeDebts = useMemo(
    () => debts.filter((d) => d.is_active && Number(d.current_balance) > 0),
    [debts],
  );

  const summary = useMemo(() => {
    const totalOutstanding = activeDebts.reduce((sum, d) => sum + Number(d.current_balance), 0);
    const totalMonthlyDue = activeDebts.reduce((sum, d) => sum + Number(d.monthly_due), 0);
    const dueThisMonth = todayKey
      ? activeDebts.filter((d) =>
          isDueThisMonth(
            computeNextDueDate(
              Number(d.due_day),
              d.start_date,
              todayKey,
              payments.filter((p) => p.debt_id === d.id),
            ),
            todayKey,
          ),
        ).length
      : 0;
    return {
      totalOutstanding,
      totalMonthlyDue,
      activeCount: activeDebts.length,
      dueThisMonth,
    };
  }, [activeDebts, payments, todayKey]);

  const upcomingPayments = useMemo(() => {
    if (!todayKey) return [];
    return generateUpcomingDebtSchedule(activeDebts, todayKey, 6, payments).slice(0, 15);
  }, [activeDebts, payments, todayKey]);

  const visibleDebts = useMemo(() => {
    if (filterTab === "active") return activeDebts;
    return debts.filter((d) => !d.is_active || Number(d.current_balance) <= 0);
  }, [debts, activeDebts, filterTab]);

  const detailDebt = useMemo(
    () => debts.find((d) => d.id === detailDebtId) ?? null,
    [debts, detailDebtId],
  );

  async function handleToggleArchive(debt: Debt) {
    setBusy(true);
    try {
      const nextActive = !debt.is_active;
      await api.debts.update(debt.id, { is_active: nextActive });
      void notifyEvent({
        title: nextActive ? "Debt Restored" : "Debt Archived",
        message: `"${debt.name}" ${nextActive ? "restored to active debts" : "archived"}.`,
        type: "info",
        related_entity_type: "debt",
        related_entity_id: debt.id,
      });
      setDetailDebtId(null);
      await loadDebtsData();
    } catch (reason) {
      toast.error(
        "Unable to Save Changes",
        reason instanceof Error ? reason.message : "Could not update debt.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      await api.debts.delete(id);
      setDetailDebtId(null);
      toast.info("Debt Deleted", "Obligation removed.");
      await loadDebtsData();
    } catch (reason) {
      toast.error(
        "Unable to Save Changes",
        reason instanceof Error ? reason.message : "Could not delete debt.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePayment(debt: Debt, payment: DebtPayment) {
    setBusy(true);
    try {
      await api.debts.deletePayment(debt.id, payment.id);
      toast.info("Payment Deleted", `Reversed payment for ${debt.name}.`);
      window.dispatchEvent(new Event("mybudget-transactions-changed"));
      await loadDebtsData();
    } catch (reason) {
      toast.error(
        "Unable to Save Changes",
        reason instanceof Error ? reason.message : "Could not delete payment.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Container>
      <PageHeader
        eyebrow="Future planning"
        title="Planning"
        description="Track outstanding debts, installment plans, and upcoming obligations separately from account balances."
        actions={
          <ActionButton
            primary
            onClick={() => {
              setEditingDebt(null);
              setFormOpen(true);
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus className="size-3.5" />
              Add debt
            </span>
          </ActionButton>
        }
      />

      {/* Planning Sub-Navigation Tabs */}
      <div className="mt-5 flex overflow-x-auto border-b border-ink/12 dark:border-white/10">
        <Link
          href="/savings"
          className="shrink-0 border-b-2 border-transparent px-4 py-2.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-ink dark:text-[#cfc2af]"
        >
          Savings
        </Link>
        <Link
          href="/savings#goals"
          className="shrink-0 border-b-2 border-transparent px-4 py-2.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-ink dark:text-[#cfc2af]"
        >
          Goals
        </Link>
        <Link
          href="/recurring"
          className="shrink-0 border-b-2 border-transparent px-4 py-2.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-ink dark:text-[#cfc2af]"
        >
          Recurring
        </Link>
        <Link
          href="/debts"
          className="shrink-0 border-b-2 border-ember-deep px-4 py-2.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ember-deep"
        >
          Debts
        </Link>
      </div>

      {error && (
        <p className="mt-5 border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-64" />
        </div>
      ) : (
        <>
          {/* Debts Dashboard Summary Cards */}
          <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
                Outstanding
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl">
                {formatCurrency(summary.totalOutstanding, "goals_savings")}
              </p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                Monthly Due
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl">
                {formatCurrency(summary.totalMonthlyDue, "goals_savings")}
              </p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                Active Debts
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl">
                {summary.activeCount}
              </p>
            </div>
            <div className="border border-ink/15 bg-paper p-4 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-400">
                Due This Month
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl">
                {summary.dueThisMonth}
              </p>
            </div>
          </section>

          {/* Active / Archived Tabs */}
          <div className="mt-6 flex gap-1.5">
            {(
              [
                ["active", `Active (${activeDebts.length})`],
                ["archived", `Archived / Paid (${debts.length - activeDebts.length})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilterTab(val)}
                className={`border px-3 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.12em] transition-colors ${
                  filterTab === val
                    ? "border-ember-deep bg-ember-deep text-white"
                    : "border-ink/15 bg-paper text-ink-soft hover:text-ink dark:border-white/15 dark:bg-[#211b17] dark:text-[#cfc2af]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-3">
            {/* Debt Cards */}
            <div className="lg:col-span-2">
              {visibleDebts.length === 0 ? (
                <section className="border border-ink/15 bg-paper p-6 text-center dark:border-white/10 dark:bg-[#211b17]">
                  <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-ember-deep">
                    {filterTab === "active" ? "No active debts" : "No archived debts"}
                  </p>
                  <h2 className="mt-2 font-display text-xl font-bold">
                    {filterTab === "active"
                      ? "You have no tracked obligations"
                      : "Completed or archived debts will appear here"}
                  </h2>
                  {filterTab === "active" && (
                    <div className="mt-4 flex justify-center">
                      <ActionButton
                        primary
                        onClick={() => {
                          setEditingDebt(null);
                          setFormOpen(true);
                        }}
                      >
                        + Add debt
                      </ActionButton>
                    </div>
                  )}
                </section>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleDebts.map((debt) => {
                    const original = Number(debt.original_amount) || 0;
                    const current = Number(debt.current_balance) || 0;
                    const monthly = Number(debt.monthly_due) || 0;
                    const progress = computeDebtProgress(original, current);
                    const remainingMonths = computeRemainingMonths(current, monthly);
                    const nextDue = computeNextDueDate(
                      Number(debt.due_day),
                      debt.start_date,
                      todayKey,
                      payments.filter((p) => p.debt_id === debt.id),
                    );

                    return (
                      <article
                        key={debt.id}
                        className="flex flex-col justify-between border border-ink/15 bg-paper p-4 transition-colors hover:border-ember-deep/50 sm:p-5 dark:border-white/10 dark:bg-[#211b17]"
                      >
                        <button
                          type="button"
                          onClick={() => setDetailDebtId(debt.id)}
                          className="w-full text-left"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
                                {debt.provider}
                              </p>
                              <h3 className="mt-0.5 truncate font-display text-lg font-bold">
                                {debt.name}
                              </h3>
                            </div>
                            <ChevronRight className="mt-1 size-4 shrink-0 text-ink-soft/70" />
                          </div>

                          <div className="mt-3 flex items-baseline justify-between gap-2">
                            <div>
                              <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ink-soft dark:text-[#cfc2af]">
                                Outstanding
                              </p>
                              <p className="font-display text-2xl font-bold tabular-nums">
                                {formatCurrency(current, "goals_savings")}
                              </p>
                            </div>
                            <div className="text-right text-xs">
                              <p className="text-[0.58rem] font-bold uppercase tracking-[0.12em] text-ember-deep">
                                {current > 0 ? "Next Due" : "Status"}
                              </p>
                              <p className="font-semibold">
                                {current > 0 ? formatAiDate(nextDue) : "Paid Off"}
                              </p>
                              {current > 0 && (
                                <p className="font-bold tabular-nums text-ink dark:text-[#f7eddd]">
                                  {formatCurrency(
                                    monthly > 0 && current < monthly - 1e-4 ? current : monthly,
                                    "goals_savings",
                                  )}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between text-[0.68rem] text-ink-soft dark:text-[#cfc2af]">
                            <span>{formatRemainingPayments(remainingMonths)}</span>
                            <span>{progress}% paid</span>
                          </div>

                          <div className="mt-2 h-1.5 w-full bg-ink/10 dark:bg-white/10">
                            <div
                              className="h-full bg-ember-deep transition-all"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </button>

                        {current > 0 && (
                          <div className="mt-4 border-t border-ink/10 pt-3 dark:border-white/10">
                            <button
                              type="button"
                              onClick={() => setPayingDebt(debt)}
                              className="inline-flex w-full items-center justify-center gap-1.5 bg-ember-deep px-3 py-2 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-ember"
                            >
                              <CreditCard className="size-3.5" />
                              Manage Payments
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Upcoming Payments Timeline */}
            <section className="border border-ink/15 bg-paper p-5 dark:border-white/10 dark:bg-[#211b17]">
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
                Due Schedule
              </p>
              <h2 className="mt-1 font-display text-xl font-bold">Upcoming</h2>

              {upcomingPayments.length === 0 ? (
                <p className="mt-4 text-sm text-ink-soft dark:text-[#cfc2af]">
                  No upcoming debt payments.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-ink/10 dark:divide-white/10">
                  {upcomingPayments.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => setDetailDebtId(entry.debt.id)}
                        className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-ink/5 dark:hover:bg-white/5"
                      >
                        <div className="min-w-0">
                          <p className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-ember-deep">
                            {formatShortAiDate(entry.dueDate)}
                            {entry.isFinalPayment ? " · Final Payment" : ""}
                          </p>
                          <p className="mt-0.5 truncate text-sm font-bold">{entry.debt.name}</p>
                          <p className="text-xs text-ink-soft dark:text-[#cfc2af]">
                            {entry.debt.provider}
                          </p>
                        </div>
                        <p className="shrink-0 font-bold tabular-nums">
                          {formatCurrency(entry.amount, "goals_savings")}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* Modals */}
      <DebtDetailModal
        key={detailDebt?.id ?? "debt-detail-closed"}
        debt={detailDebt}
        payments={payments}
        todayKey={todayKey}
        busy={busy}
        onClose={() => setDetailDebtId(null)}
        onRecordPayment={(debt) => {
          setDetailDebtId(null);
          setPayingDebt(debt);
        }}
        onEditPayment={(debt, payment) => {
          setDetailDebtId(null);
          setEditingPaymentTarget({ debt, payment });
        }}
        onDeletePayment={handleDeletePayment}
        onEdit={(debt) => {
          setDetailDebtId(null);
          setEditingDebt(debt);
          setFormOpen(true);
        }}
        onToggleArchive={handleToggleArchive}
        onDelete={handleDelete}
      />

      {editingPaymentTarget && (
        <EditDebtPaymentModal
          key={editingPaymentTarget.payment.id}
          debt={editingPaymentTarget.debt}
          payment={editingPaymentTarget.payment}
          accounts={accounts}
          onClose={() => setEditingPaymentTarget(null)}
          onSaved={loadDebtsData}
        />
      )}

      {formOpen && (
        <DebtFormModal
          key={editingDebt?.id ?? "debt-new"}
          open={formOpen}
          editing={editingDebt}
          accounts={accounts}
          onClose={() => setFormOpen(false)}
          onSaved={loadDebtsData}
        />
      )}

      {payingDebt && (
        <ManageDebtPaymentsModal
          key={payingDebt.id}
          debt={payingDebt}
          payments={payments}
          accounts={accounts}
          todayKey={todayKey}
          onClose={() => setPayingDebt(null)}
          onRecorded={loadDebtsData}
        />
      )}
    </Container>
  );
}
