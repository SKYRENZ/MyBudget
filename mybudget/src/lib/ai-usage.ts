export type AiResetType = "weekly" | "monthly" | "custom";

export type AiUsageStatus = "available" | "reset_soon" | "exhausted";

export type AiTimelineRange = "7d" | "30d" | "90d" | "180d" | "all";

export const AI_TIMELINE_RANGE_OPTIONS: ReadonlyArray<{
  value: AiTimelineRange;
  label: string;
  days: number | null;
}> = [
  { value: "7d", label: "Next 7 Days", days: 7 },
  { value: "30d", label: "Next 30 Days", days: 30 },
  { value: "90d", label: "Next 90 Days", days: 90 },
  { value: "180d", label: "Next 6 Months", days: 180 },
  { value: "all", label: "All Upcoming", days: null },
] as const;

export type AiProviderPreset = {
  name: string;
  shortName: string;
  defaultResetType: AiResetType;
  defaultCycleDays: number;
  accentColor: string;
};

export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    name: "GitHub Copilot",
    shortName: "Copilot",
    defaultResetType: "monthly",
    defaultCycleDays: 30,
    accentColor: "#2563eb",
  },
  {
    name: "AntiGravity",
    shortName: "AntiGravity",
    defaultResetType: "weekly",
    defaultCycleDays: 7,
    accentColor: "#de7b33",
  },
  {
    name: "Claude",
    shortName: "Claude",
    defaultResetType: "weekly",
    defaultCycleDays: 7,
    accentColor: "#b85f24",
  },
  {
    name: "ChatGPT",
    shortName: "ChatGPT",
    defaultResetType: "weekly",
    defaultCycleDays: 7,
    accentColor: "#15803d",
  },
  {
    name: "Gemini",
    shortName: "Gemini",
    defaultResetType: "monthly",
    defaultCycleDays: 30,
    accentColor: "#7c3aed",
  },
] as const;

export const RESET_TYPE_DAYS: Record<Exclude<AiResetType, "custom">, number> = {
  weekly: 7,
  monthly: 30,
};

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } | null {
  const match = DATE_KEY_PATTERN.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(dateKey: string): boolean {
  return parseDateKeyParts(dateKey) !== null;
}

export function getTodayDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return dateKey;
  const target = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, "0");
  const day = String(target.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computePredictedResetDate(exhaustedDate: string, resetCycleDays: number): string {
  const safeDays = Math.max(1, Math.round(resetCycleDays));
  return addDaysToDateKey(exhaustedDate, safeDays);
}

export function diffDateKeys(fromDateKey: string, toDateKey: string): number {
  const from = parseDateKeyParts(fromDateKey);
  const to = parseDateKeyParts(toDateKey);
  if (!from || !to) return 0;
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function getDaysRemaining(predictedResetDate: string, todayKey: string = getTodayDateKey()): number {
  return Math.max(0, diffDateKeys(todayKey, predictedResetDate));
}

export function getAiUsageStatus(daysRemaining: number): AiUsageStatus {
  if (daysRemaining <= 0) return "available";
  if (daysRemaining <= 3) return "reset_soon";
  return "exhausted";
}

export function getAiUsageStatusLabel(status: AiUsageStatus): string {
  if (status === "available") return "Available";
  if (status === "reset_soon") return "Reset Soon";
  return "Exhausted";
}

export function getResetTypeFromDays(days: number): AiResetType {
  if (days === 7) return "weekly";
  if (days === 30) return "monthly";
  return "custom";
}

export function getResetCycleLabel(days: number): string {
  const resetType = getResetTypeFromDays(days);
  const typeLabel =
    resetType === "weekly" ? "Weekly" : resetType === "monthly" ? "Monthly" : "Custom";
  return `${days} ${days === 1 ? "Day" : "Days"} · ${typeLabel}`;
}

export function formatAiDate(dateKey: string): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return dateKey;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortAiDate(dateKey: string): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return dateKey;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function getMonthKeyFromDateKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function formatMonthYearFromDateKey(dateKey: string): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return dateKey;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, 1));
  return date.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDaysRemaining(daysRemaining: number): string {
  if (daysRemaining <= 0) return "Available Now";
  return `${daysRemaining} ${daysRemaining === 1 ? "Day" : "Days"} Remaining`;
}

export function getCycleProgressPercent(
  exhaustedDate: string,
  resetCycleDays: number,
  todayKey: string = getTodayDateKey(),
): number {
  const total = Math.max(1, resetCycleDays);
  const elapsed = diffDateKeys(exhaustedDate, todayKey);
  if (elapsed <= 0) return 0;
  if (elapsed >= total) return 100;
  return Math.round((elapsed / total) * 100);
}

export function getProviderAccentColor(providerName: string): string {
  const normalized = providerName.trim().toLowerCase();
  const preset = AI_PROVIDER_PRESETS.find((item) => item.name.toLowerCase() === normalized);
  return preset?.accentColor ?? "#6b4a2c";
}
