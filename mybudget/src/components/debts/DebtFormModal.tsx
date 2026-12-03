"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ActionButton } from "@/components/ui/ActionButton";
import { getTodayDateKey } from "@/lib/ai-usage";
import { api } from "@/lib/api";
import { getCurrencySymbol, toDisplayAmount, toStoredUsd } from "@/lib/currency";
import type { Account, Debt, DebtType } from "@/lib/database-types";
import { DEBT_CATEGORIES } from "@/lib/debts";
import { notifyEvent, toast } from "@/lib/notifications";

export type DebtFormPrefill = {
  name?: string;
  debt_type?: DebtType;
  provider?: string;
  original_amount?: number; // stored USD
  start_date?: string;
};

type DebtFormModalProps = {
  open: boolean;
  editing: Debt | null;
  prefill?: DebtFormPrefill | null;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

export function DebtFormModal({
  open,
  editing,
  prefill,
  accounts,
  onClose,
  onSaved,
}: DebtFormModalProps) {
  const initialType: DebtType = editing?.debt_type ?? prefill?.debt_type ?? "bnpl";
  const initialProviders =
    DEBT_CATEGORIES.find((c) => c.type === initialType)?.providers ?? [];
  const initialProvider =
    editing?.provider ?? prefill?.provider ?? initialProviders[0] ?? "";

  const [name, setName] = useState(editing?.name ?? prefill?.name ?? "");
  const [debtType, setDebtType] = useState<DebtType>(initialType);
  const [provider, setProvider] = useState(initialProvider);
  const [originalAmount, setOriginalAmount] = useState(
    editing
      ? toDisplayAmount(Number(editing.original_amount)).toFixed(2)
      : prefill?.original_amount
        ? toDisplayAmount(prefill.original_amount).toFixed(2)
        : "",
  );
  const [currentBalance, setCurrentBalance] = useState(
    editing
      ? toDisplayAmount(Number(editing.current_balance)).toFixed(2)
      : prefill?.original_amount
        ? toDisplayAmount(prefill.original_amount).toFixed(2)
        : "",
  );
  const [interestRate, setInterestRate] = useState(
    editing?.interest_rate != null ? String(editing.interest_rate) : "",
  );
  const [monthlyDue, setMonthlyDue] = useState(
    editing ? toDisplayAmount(Number(editing.monthly_due)).toFixed(2) : "",
  );
  const [dueDay, setDueDay] = useState(String(editing?.due_day ?? 15));
  const [startDate, setStartDate] = useState(
    editing?.start_date ?? prefill?.start_date ?? getTodayDateKey(),
  );
  const [endDate, setEndDate] = useState(editing?.end_date ?? "");
  const [paymentAccountId, setPaymentAccountId] = useState(editing?.payment_account_id ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const activeCategory = DEBT_CATEGORIES.find((c) => c.type === debtType) ?? DEBT_CATEGORIES[0];

  function handleSelectType(nextType: DebtType) {
    setDebtType(nextType);
    const cat = DEBT_CATEGORIES.find((c) => c.type === nextType);
    if (!editing && cat) {
      setProvider(cat.providers[0] ?? "");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanProvider = provider.trim();
    const origNum = Number(originalAmount);
    const curNum = currentBalance.trim() === "" ? origNum : Number(currentBalance);
    const monthlyNum = Number(monthlyDue) || 0;
    const dueDayNum = Number(dueDay);

    if (!cleanName) {
      setError("Enter a debt name.");
      return;
    }
    if (!cleanProvider) {
      setError("Select or enter a provider.");
      return;
    }
    if (!Number.isFinite(origNum) || origNum < 0) {
      setError("Enter a valid original amount.");
      return;
    }
    if (!Number.isFinite(curNum) || curNum < 0) {
      setError("Enter a valid current balance.");
      return;
    }
    if (!Number.isInteger(dueDayNum) || dueDayNum < 1 || dueDayNum > 31) {
      setError("Due day must be between 1 and 31.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const payload = {
        name: cleanName,
        debt_type: debtType,
        provider: cleanProvider,
        original_amount: toStoredUsd(origNum),
        current_balance: toStoredUsd(curNum),
        interest_rate: interestRate.trim() !== "" ? Number(interestRate) : null,
        monthly_due: toStoredUsd(monthlyNum),
        due_day: dueDayNum,
        start_date: startDate || getTodayDateKey(),
        end_date: endDate.trim() || null,
        payment_account_id: paymentAccountId || null,
        notes: notes.trim() || null,
      };

      if (editing) {
        await api.debts.update(editing.id, payload);
        void notifyEvent({
          title: "Debt Updated",
          message: `"${cleanName}" (${cleanProvider}) updated.`,
          type: "success",
          related_entity_type: "debt",
          related_entity_id: editing.id,
        });
      } else {
        const created = await api.debts.create(payload);
        void notifyEvent({
          title: "Debt Added",
          message: `"${cleanName}" (${cleanProvider}) tracked.`,
          type: "success",
          related_entity_type: "debt",
          related_entity_id: created?.id ?? null,
        });
      }
      await onSaved();
      onClose();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not save debt.";
      setError(msg);
      toast.error("Unable to Save Changes", msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-70 flex items-end justify-center bg-ink/45 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mobile-modal-panel w-full max-w-xl border border-ink/20 bg-paper p-5 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-ember-deep">
              Planning · Obligations
            </p>
            <h2 id="debt-modal-title" className="mt-1 font-display text-2xl font-bold">
              {editing ? "Edit Debt" : "Add Debt / Obligation"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid size-8 place-items-center border border-ink/15 text-ink-soft hover:border-ink/40 hover:text-ink dark:border-white/15 dark:text-[#cfc2af]"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="debt-name"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Debt Name
              </label>
              <input
                id="debt-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Phone Installment, SPayLater"
                autoFocus
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-type"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Debt Type
              </label>
              <select
                id="debt-type"
                value={debtType}
                onChange={(e) => handleSelectType(e.target.value as DebtType)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              >
                {DEBT_CATEGORIES.map((cat) => (
                  <option key={cat.type} value={cat.type}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Provider */}
          <div>
            <label
              htmlFor="debt-provider"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Provider
            </label>
            {activeCategory.providers.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeCategory.providers.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProvider(p)}
                    className={`border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      provider === p
                        ? "border-ember-deep bg-ember-deep text-white"
                        : "border-ink/15 bg-cream/60 text-ink hover:border-ink/40 dark:border-white/15 dark:bg-[#17120f] dark:text-[#f7eddd]"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
            <input
              id="debt-provider"
              type="text"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Enter provider name"
              className="mt-2 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="debt-original"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Original Amount ({getCurrencySymbol()})
              </label>
              <input
                id="debt-original"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={originalAmount}
                onChange={(e) => {
                  setOriginalAmount(e.target.value);
                  if (!editing && currentBalance === originalAmount) {
                    setCurrentBalance(e.target.value);
                  }
                }}
                placeholder="0.00"
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-balance"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Current Balance ({getCurrencySymbol()})
              </label>
              <input
                id="debt-balance"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={currentBalance}
                onChange={(e) => setCurrentBalance(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="debt-monthly"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Monthly Due ({getCurrencySymbol()})
              </label>
              <input
                id="debt-monthly"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={monthlyDue}
                onChange={(e) => setMonthlyDue(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-due-day"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Due Day
              </label>
              <input
                id="debt-due-day"
                type="number"
                min="1"
                max="31"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-rate"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Interest %
              </label>
              <input
                id="debt-rate"
                type="number"
                step="0.01"
                min="0"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="debt-start"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Start Date
              </label>
              <input
                id="debt-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-end"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                End Date
              </label>
              <input
                id="debt-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            </div>

            <div>
              <label
                htmlFor="debt-account"
                className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
              >
                Payment Account
              </label>
              <select
                id="debt-account"
                value={paymentAccountId}
                onChange={(e) => setPaymentAccountId(e.target.value)}
                className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              >
                <option value="">None / Manual</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="debt-notes"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Notes (Optional)
            </label>
            <textarea
              id="debt-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional installment terms or reminders..."
              className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

          {error && (
            <p className="border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
            <ActionButton type="button" onClick={onClose}>
              Cancel
            </ActionButton>
            <ActionButton type="submit" primary disabled={saving}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Debt"}
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
}
