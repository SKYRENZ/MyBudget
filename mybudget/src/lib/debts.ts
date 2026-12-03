import type {
  Account,
  Debt,
  DebtPayment,
  DebtPaymentStatus,
  DebtType,
} from "@/lib/database-types";
import { getTodayDateKey } from "@/lib/ai-usage";

export type DebtCategoryConfig = {
  type: DebtType;
  label: string;
  providers: readonly string[];
};

export const DEBT_CATEGORIES: readonly DebtCategoryConfig[] = [
  {
    type: "bnpl",
    label: "Buy Now Pay Later",
    providers: ["SPayLater", "GCredit", "Maya Credit", "Atome", "BillEase", "LazPayLater"],
  },
  {
    type: "credit_account",
    label: "Credit Accounts",
    providers: ["Credit Card", "Store Credit"],
  },
  {
    type: "loan",
    label: "Loans",
    providers: ["Personal Loan", "Friend/Family Loan", "Company Loan"],
  },
  {
    type: "major_financing",
    label: "Major Financing",
    providers: ["Car Loan", "Motorcycle Loan", "Housing Loan", "Mortgage"],
  },
  {
    type: "custom",
    label: "Custom Debt",
    providers: [],
  },
] as const;

export function getDebtTypeLabel(type: DebtType): string {
  return DEBT_CATEGORIES.find((c) => c.type === type)?.label ?? "Custom Debt";
}

export function computeRemainingPayments(currentBalance: number, monthlyDue: number): number | null {
  if (currentBalance <= 1e-4) return 0;
  if (monthlyDue <= 0) return null;
  const ratio = currentBalance / monthlyDue;
  // Tolerance (1e-3) prevents currency-conversion rounding (e.g. 3.00004) from inflating ceil() by 1
  return Math.max(1, Math.ceil(ratio - 1e-3));
}

export const computeRemainingMonths = computeRemainingPayments;

export function formatRemainingPayments(count: number | null): string {
  if (count === null) return "Flexible";
  if (count <= 0) return "Paid Off";
  return `${count} ${count === 1 ? "Payment" : "Payments"} Remaining`;
}

export function computeDebtProgress(originalAmount: number, currentBalance: number): number {
  if (originalAmount <= 0) return currentBalance <= 0 ? 100 : 0;
  const paid = Math.max(0, originalAmount - Math.max(0, currentBalance));
  return Math.min(100, Math.round((paid / originalAmount) * 100));
}

function clampDayForMonth(year: number, monthIndex0: number, dueDay: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  return Math.min(Math.max(1, dueDay), lastDay);
}

function formatDateParts(year: number, monthIndex0: number, day: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function computeNextDueDate(
  dueDay: number,
  startDate?: string | null,
  todayKey: string = getTodayDateKey(),
  debtPayments: Pick<DebtPayment, "payment_date" | "due_date">[] = [],
): string {
  const [yStr, mStr, dStr] = todayKey.split("-");
  const todayYear = Number(yStr);
  const todayMonth0 = Number(mStr) - 1;
  const todayDay = Number(dStr);

  let year = todayYear;
  let month0 = todayMonth0;

  // If this month's due day has already passed, move to next month
  const thisMonthDueDay = clampDayForMonth(year, month0, dueDay);
  if (thisMonthDueDay < todayDay) {
    month0 += 1;
    if (month0 > 11) {
      month0 = 0;
      year += 1;
    }
  }

  let candidate = formatDateParts(year, month0, clampDayForMonth(year, month0, dueDay));

  if (startDate && candidate < startDate) {
    const [sy, sm] = startDate.split("-").map(Number);
    const startMonth0 = sm - 1;
    const startDueDay = clampDayForMonth(sy, startMonth0, dueDay);
    const startCandidate = formatDateParts(sy, startMonth0, startDueDay);
    if (startCandidate >= startDate) {
      candidate = startCandidate;
    } else {
      let nextM = startMonth0 + 1;
      let nextY = sy;
      if (nextM > 11) {
        nextM = 0;
        nextY += 1;
      }
      candidate = formatDateParts(nextY, nextM, clampDayForMonth(nextY, nextM, dueDay));
    }
  }

  // Skip any billing month that already has a recorded payment
  if (debtPayments.length > 0) {
    const paidMonths = new Set(
      debtPayments.map((p) => (p.due_date ? p.due_date.slice(0, 7) : p.payment_date.slice(0, 7))),
    );
    const [initY, candM] = candidate.split("-").map(Number);
    let candY = initY;
    let candM0 = candM - 1;
    for (let guard = 0; guard < 24; guard += 1) {
      const ym = `${candY}-${String(candM0 + 1).padStart(2, "0")}`;
      if (!paidMonths.has(ym)) break;
      candM0 += 1;
      if (candM0 > 11) {
        candM0 = 0;
        candY += 1;
      }
    }
    candidate = formatDateParts(candY, candM0, clampDayForMonth(candY, candM0, dueDay));
  }

  return candidate;
}

export function isDueThisMonth(nextDueDate: string, todayKey: string = getTodayDateKey()): boolean {
  return nextDueDate.slice(0, 7) === todayKey.slice(0, 7);
}

export type ScheduledDebtInstallment = {
  id: string;
  debt: Debt;
  dueDate: string;
  amount: number;
  installmentNumber: number;
  isFinalPayment: boolean;
};

export function generateUpcomingDebtSchedule(
  debts: Debt[],
  todayKey: string = getTodayDateKey(),
  maxPerDebt = 6,
  allPayments: DebtPayment[] = [],
): ScheduledDebtInstallment[] {
  const schedule: ScheduledDebtInstallment[] = [];

  for (const debt of debts) {
    if (!debt.is_active) continue;
    let remaining = Number(debt.current_balance) || 0;
    if (remaining <= 0) continue;

    const monthlyDue = Number(debt.monthly_due) || 0;
    const dueDay = Number(debt.due_day) || 1;
    const debtPayments = allPayments.filter((p) => p.debt_id === debt.id);
    const firstDue = computeNextDueDate(dueDay, debt.start_date, todayKey, debtPayments);
    const [startYear, startMonth1] = firstDue.split("-").map(Number);

    const totalRequired = computeRemainingPayments(remaining, monthlyDue);
    const steps = totalRequired === null ? 1 : Math.min(maxPerDebt, totalRequired);

    for (let i = 0; i < steps && remaining > 1e-4; i += 1) {
      const totalMonths = startYear * 12 + (startMonth1 - 1) + i;
      const year = Math.floor(totalMonths / 12);
      const month0 = totalMonths % 12;
      const day = clampDayForMonth(year, month0, dueDay);
      const dueDate = formatDateParts(year, month0, day);
      const isLastRequired = totalRequired !== null && i === totalRequired - 1;
      const installmentAmt =
        monthlyDue > 0
          ? isLastRequired
            ? remaining
            : Math.min(monthlyDue, remaining)
          : remaining;

      schedule.push({
        id: `${debt.id}:${dueDate}:${i}`,
        debt,
        dueDate,
        amount: installmentAmt,
        installmentNumber: i + 1,
        isFinalPayment: isLastRequired,
      });

      remaining = isLastRequired
        ? 0
        : Math.max(0, Number((remaining - installmentAmt).toFixed(4)));
    }
  }

  return schedule.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type DebtInstallmentTimelineItem = {
  id: string;
  dueDate: string;
  amountDue: number;
  paidAmount: number;
  status: DebtPaymentStatus;
  paymentDate: string | null;
  payment?: DebtPayment;
  isFinalPayment?: boolean;
};

export function inferPaymentStatus(
  paidAmount: number,
  monthlyDue: number,
  explicitStatus?: DebtPayment["status"],
): DebtPaymentStatus {
  if (explicitStatus) return explicitStatus;
  if (paidAmount <= 0) return "skipped";
  if (monthlyDue > 0 && paidAmount < monthlyDue - 1e-3) return "partial";
  if (monthlyDue > 0 && paidAmount > monthlyDue + 1e-3) return "overpaid";
  return "paid";
}

export function buildDebtInstallmentTimeline(
  debt: Debt,
  allPayments: DebtPayment[],
  todayKey: string = getTodayDateKey(),
): DebtInstallmentTimelineItem[] {
  const monthlyDue = Number(debt.monthly_due) || 0;
  const debtPayments = allPayments
    .filter((p) => p.debt_id === debt.id)
    .sort((a, b) =>
      (a.due_date ?? a.payment_date).localeCompare(b.due_date ?? b.payment_date),
    );

  const recorded: DebtInstallmentTimelineItem[] = debtPayments.map((p) => {
    const amt = Number(p.amount) || 0;
    const dueDate = p.due_date ?? p.payment_date;
    const status = inferPaymentStatus(amt, monthlyDue, p.status);
    return {
      id: `recorded:${p.id}`,
      dueDate,
      amountDue: monthlyDue > 0 ? monthlyDue : amt,
      paidAmount: amt,
      status,
      paymentDate: p.payment_date,
      payment: p,
    };
  });

  const upcoming = generateUpcomingDebtSchedule([debt], todayKey, 12, debtPayments).map(
    (entry): DebtInstallmentTimelineItem => ({
      id: `pending:${entry.id}`,
      dueDate: entry.dueDate,
      amountDue: entry.amount,
      paidAmount: 0,
      status: "pending",
      paymentDate: null,
      isFinalPayment: entry.isFinalPayment,
    }),
  );

  return [...recorded, ...upcoming];
}

export function computeNetWorthSummary(accounts: Account[], debts: Debt[]) {
  let assets = 0;
  let accountLiabilities = 0;

  for (const acc of accounts) {
    const bal = Number(acc.balance) || 0;
    if (acc.type === "credit_card" || acc.type === "loan") {
      if (bal < 0) accountLiabilities += Math.abs(bal);
      else assets += bal;
    } else {
      assets += bal;
    }
  }

  const debtLiabilities = debts
    .filter((d) => d.is_active && Number(d.current_balance) > 0)
    .reduce((sum, d) => sum + Number(d.current_balance), 0);

  const liabilities = accountLiabilities + debtLiabilities;
  const netWorth = assets - liabilities;

  return { assets, liabilities, netWorth, debtLiabilities };
}

const DEBT_ACCOUNT_KEYWORDS = [
  "spaylater",
  "gcredit",
  "maya credit",
  "atome",
  "billease",
  "lazpaylater",
  "credit card",
];

export function detectDebtFinancedAccount(account: Account | undefined): {
  detected: boolean;
  suggestedProvider: string;
  suggestedDebtType: DebtType;
} {
  if (!account) {
    return { detected: false, suggestedProvider: "", suggestedDebtType: "custom" };
  }

  const lowerName = account.name.trim().toLowerCase();
  for (const keyword of DEBT_ACCOUNT_KEYWORDS) {
    if (lowerName.includes(keyword)) {
      const isBnpl = keyword !== "credit card";
      return {
        detected: true,
        suggestedProvider: account.name.trim(),
        suggestedDebtType: isBnpl ? "bnpl" : "credit_account",
      };
    }
  }

  if (account.type === "credit_card") {
    return {
      detected: true,
      suggestedProvider: account.name.trim() || "Credit Card",
      suggestedDebtType: "credit_account",
    };
  }

  return { detected: false, suggestedProvider: "", suggestedDebtType: "custom" };
}
