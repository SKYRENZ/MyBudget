"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ActionButton } from "@/components/ui/ActionButton";
import {
  AI_PROVIDER_PRESETS,
  RESET_TYPE_DAYS,
  addDaysToDateKey,
  computePredictedResetDate,
  formatAiDate,
  formatDaysRemaining,
  getAiUsageStatus,
  getAiUsageStatusLabel,
  getDaysRemaining,
  getResetTypeFromDays,
  type AiResetType,
} from "@/lib/ai-usage";
import { api } from "@/lib/api";
import type { AiCreditAccount } from "@/lib/database-types";
import { notifyEvent, toast } from "@/lib/notifications";

type AiUsageFormModalProps = {
  open: boolean;
  editing: AiCreditAccount | null;
  defaultProvider?: string;
  todayKey: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

const QUICK_DATE_OFFSETS = [
  { label: "Today", offset: 0 },
  { label: "Yesterday", offset: -1 },
  { label: "2d ago", offset: -2 },
  { label: "3d ago", offset: -3 },
  { label: "7d ago", offset: -7 },
] as const;

const CUSTOM_DAY_PRESETS = [14, 15, 45, 60] as const;

export function AiUsageFormModal({
  open,
  editing,
  defaultProvider,
  todayKey,
  onClose,
  onSaved,
}: AiUsageFormModalProps) {
  const initialProvider = editing?.provider_name ?? defaultProvider ?? "GitHub Copilot";
  const matchingPreset = AI_PROVIDER_PRESETS.find(
    (p) => p.name.toLowerCase() === initialProvider.toLowerCase(),
  );
  const initialResetDays = editing
    ? Number(editing.reset_cycle_days)
    : (matchingPreset?.defaultCycleDays ?? 30);
  const initialResetType = getResetTypeFromDays(initialResetDays);

  const [selectedPreset, setSelectedPreset] = useState<string>(
    matchingPreset ? matchingPreset.name : "Custom Provider",
  );
  const [providerName, setProviderName] = useState<string>(initialProvider);
  const [accountEmail, setAccountEmail] = useState<string>(editing?.account_email ?? "");
  const [exhaustedDate, setExhaustedDate] = useState<string>(
    editing?.exhausted_date ?? todayKey,
  );
  const [resetType, setResetType] = useState<AiResetType>(initialResetType);
  const [customDays, setCustomDays] = useState<string>(String(initialResetDays));
  const [notes, setNotes] = useState<string>(editing?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const effectiveCycleDays =
    resetType === "custom"
      ? Math.max(1, Math.min(3650, Math.round(Number(customDays) || 0)))
      : RESET_TYPE_DAYS[resetType];

  const predictedResetDate = exhaustedDate
    ? computePredictedResetDate(exhaustedDate, effectiveCycleDays)
    : "";
  const daysRemaining = predictedResetDate
    ? getDaysRemaining(predictedResetDate, todayKey)
    : 0;
  const status = getAiUsageStatus(daysRemaining);

  function handleSelectPreset(name: string) {
    setSelectedPreset(name);
    if (name === "Custom Provider") {
      if (AI_PROVIDER_PRESETS.some((p) => p.name === providerName)) {
        setProviderName("");
      }
      return;
    }
    setProviderName(name);
    if (!editing) {
      const preset = AI_PROVIDER_PRESETS.find((p) => p.name === name);
      if (preset) {
        setResetType(preset.defaultResetType);
        setCustomDays(String(preset.defaultCycleDays));
      }
    }
  }

  function handleSelectResetType(next: AiResetType) {
    setResetType(next);
    if (next !== "custom") {
      setCustomDays(String(RESET_TYPE_DAYS[next]));
    } else if (Number(customDays) === 7 || Number(customDays) === 30) {
      setCustomDays("14");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedProvider = providerName.trim();
    if (!trimmedProvider) {
      setError("Select or enter an AI provider name.");
      return;
    }
    const trimmedEmail = accountEmail.trim();
    if (!trimmedEmail) {
      setError("Enter the account email.");
      return;
    }
    if (!exhaustedDate) {
      setError("Select the date credits were exhausted.");
      return;
    }
    const parsedDays = Number(effectiveCycleDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      setError("Custom reset days must be a whole number between 1 and 3650.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const payload = {
        provider_name: trimmedProvider,
        account_email: trimmedEmail,
        exhausted_date: exhaustedDate,
        reset_cycle_days: parsedDays,
        notes: notes.trim() || null,
      };
      if (editing) {
        await api.aiUsage.update(editing.id, payload);
        void notifyEvent({
          title: "AI Account Updated",
          message: `${trimmedEmail} (${trimmedProvider}) updated.`,
          type: "success",
          related_entity_type: "ai_credit_account",
          related_entity_id: editing.id,
        });
      } else {
        const created = await api.aiUsage.create(payload);
        void notifyEvent({
          title: "AI Account Added",
          message: `${trimmedEmail} (${trimmedProvider}) tracked.`,
          type: "success",
          related_entity_type: "ai_credit_account",
          related_entity_id: created?.id ?? null,
        });
      }
      await onSaved();
      onClose();
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : "Could not save AI credit account.";
      setError(msg);
      toast.error("Unable to Save Changes", msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mobile-modal-backdrop fixed inset-x-0 z-50 flex items-end justify-center bg-ink/45 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-usage-modal-title"
    >
      <div className="mobile-modal-panel w-full max-w-xl border border-ink/20 bg-paper p-5 shadow-2xl sm:p-6 dark:border-white/15 dark:bg-[#211b17]">
        <div className="flex items-start justify-between gap-4 border-b border-ink/10 pb-4 dark:border-white/10">
          <div>
            <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-ember-deep">
              Developer Tools
            </p>
            <h2 id="ai-usage-modal-title" className="mt-1 font-display text-2xl font-bold">
              {editing ? "Edit AI Credit Account" : "Add AI Credit Account"}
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Account Email (Primary Identifier) */}
          <div>
            <label
              htmlFor="ai-account-email"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Account Email
            </label>
            <input
              id="ai-account-email"
              type="email"
              value={accountEmail}
              onChange={(e) => setAccountEmail(e.target.value)}
              placeholder="e.g. listangco21@gmail.com"
              autoFocus
              className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

          {/* One-tap Provider Selection (Category) */}
          <div>
            <label className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
              Provider
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AI_PROVIDER_PRESETS.map((preset) => {
                const active = selectedPreset === preset.name;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => handleSelectPreset(preset.name)}
                    className={`border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-ember-deep bg-ember-deep text-white"
                        : "border-ink/15 bg-cream/60 text-ink hover:border-ink/40 dark:border-white/15 dark:bg-[#17120f] dark:text-[#f7eddd]"
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleSelectPreset("Custom Provider")}
                className={`border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedPreset === "Custom Provider"
                    ? "border-ember-deep bg-ember-deep text-white"
                    : "border-ink/15 bg-cream/60 text-ink hover:border-ink/40 dark:border-white/15 dark:bg-[#17120f] dark:text-[#f7eddd]"
                }`}
              >
                Custom Provider
              </button>
            </div>
            {selectedPreset === "Custom Provider" && (
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="e.g. Cursor Free, Windsurf, Perplexity..."
                className="mt-2.5 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
              />
            )}
          </div>

          {/* Quick Date Picker */}
          <div>
            <label
              htmlFor="ai-exhausted-date"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Credits Exhausted Date
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_DATE_OFFSETS.map((item) => {
                const targetKey = addDaysToDateKey(todayKey, item.offset);
                const active = exhaustedDate === targetKey;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => setExhaustedDate(targetKey)}
                    className={`border px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-[0.08em] transition-colors ${
                      active
                        ? "border-ember-deep bg-ember-deep/15 text-ember-deep"
                        : "border-ink/15 text-ink-soft hover:border-ink/35 dark:border-white/15 dark:text-[#cfc2af]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <input
              id="ai-exhausted-date"
              type="date"
              value={exhaustedDate}
              onChange={(e) => setExhaustedDate(e.target.value)}
              className="mt-2 w-full border border-ink/20 bg-cream px-3 py-2.5 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

          {/* Reset Type */}
          <div>
            <label className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]">
              Reset Type
            </label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(
                [
                  ["weekly", "Weekly (7d)"],
                  ["monthly", "Monthly (30d)"],
                  ["custom", "Custom"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleSelectResetType(value)}
                  className={`border px-3 py-2 text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                    resetType === value
                      ? "border-ember-deep bg-ember-deep text-white"
                      : "border-ink/15 bg-cream/60 text-ink hover:border-ink/40 dark:border-white/15 dark:bg-[#17120f] dark:text-[#f7eddd]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {resetType === "custom" && (
              <div className="mt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="ai-custom-days"
                    className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
                  >
                    Custom Reset Days
                  </label>
                  <div className="flex gap-1.5">
                    {CUSTOM_DAY_PRESETS.map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setCustomDays(String(days))}
                        className={`border px-2 py-0.5 text-[0.65rem] font-bold ${
                          Number(customDays) === days
                            ? "border-ember-deep bg-ember-deep/15 text-ember-deep"
                            : "border-ink/15 text-ink-soft dark:border-white/15 dark:text-[#cfc2af]"
                        }`}
                      >
                        {days}d
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="ai-custom-days"
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2 text-sm tabular-nums outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
                />
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="ai-usage-notes"
              className="block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-soft dark:text-[#cfc2af]"
            >
              Notes (Optional)
            </label>
            <textarea
              id="ai-usage-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Primary personal account, backup free tier..."
              className="mt-1.5 w-full border border-ink/20 bg-cream px-3 py-2 text-sm outline-none focus:border-ember-deep dark:border-white/15 dark:bg-[#17120f]"
            />
          </div>

          {/* Live Prediction Preview */}
          {predictedResetDate && (
            <div className="border border-ink/15 bg-cream/70 p-3.5 dark:border-white/10 dark:bg-[#17120f]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ink-soft dark:text-[#cfc2af]">
                  Automatic Reset Prediction
                </span>
                <span
                  className={`px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] ${
                    status === "available"
                      ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                      : status === "reset_soon"
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                        : "bg-ember-deep/15 text-ember-deep"
                  }`}
                >
                  {getAiUsageStatusLabel(status)}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                <div>
                  <span className="block text-[0.6rem] uppercase tracking-[0.1em] text-ink-soft dark:text-[#cfc2af]">
                    Reset Cycle
                  </span>
                  <strong className="font-semibold tabular-nums">
                    {effectiveCycleDays} {effectiveCycleDays === 1 ? "Day" : "Days"}
                  </strong>
                </div>
                <div>
                  <span className="block text-[0.6rem] uppercase tracking-[0.1em] text-ink-soft dark:text-[#cfc2af]">
                    Predicted Reset
                  </span>
                  <strong className="font-semibold">{formatAiDate(predictedResetDate)}</strong>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="block text-[0.6rem] uppercase tracking-[0.1em] text-ink-soft dark:text-[#cfc2af]">
                    Countdown
                  </span>
                  <strong className="font-semibold tabular-nums">
                    {formatDaysRemaining(daysRemaining)}
                  </strong>
                </div>
              </div>
            </div>
          )}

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
              {saving ? "Saving..." : editing ? "Save Changes" : "Save Account"}
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
}
