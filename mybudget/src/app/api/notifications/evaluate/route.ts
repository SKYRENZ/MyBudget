import { addDaysToDateKey, getDaysRemaining, getTodayDateKey } from "@/lib/ai-usage";
import { computeNextDueDate } from "@/lib/debts";
import { getUserAccessContext } from "@/lib/rbac-server";
import { getRequestUser } from "@/lib/supabase-server";

type CandidateNotification = {
  title: string;
  message: string;
  type: "success" | "info" | "warning" | "error";
  related_entity_type: string;
  related_entity_id: string | null;
  event_key: string;
};

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const todayKey = getTodayDateKey();
  const [yearStr, monthStr] = todayKey.split("-");
  const monthPrefix = `${yearStr}-${monthStr}`;
  const monthStart = `${monthPrefix}-01`;
  const nextMonthDate = new Date(Date.UTC(Number(yearStr), Number(monthStr), 1));
  const nextMonthStart = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const soonDateKey = addDaysToDateKey(todayKey, 3);

  try {
    const access = await getUserAccessContext(auth.supabase, auth.user);
    const [
      categoriesRes,
      budgetsRes,
      expensesRes,
      savingsRes,
      goalsRes,
      recurringRes,
      skippedLogsRes,
      aiAccountsRes,
      debtsRes,
      existingKeysRes,
    ] = await Promise.all([
      auth.supabase.from("categories").select("id,name,monthly_budget").eq("user_id", auth.user.id),
      auth.supabase
        .from("budgets")
        .select("category_id,limit_amount")
        .eq("user_id", auth.user.id)
        .eq("month", Number(monthStr))
        .eq("year", Number(yearStr)),
      auth.supabase
        .from("transactions")
        .select("category_id,amount")
        .eq("user_id", auth.user.id)
        .eq("type", "expense")
        .gte("transaction_date", monthStart)
        .lt("transaction_date", nextMonthStart),
      auth.supabase
        .from("savings_goals")
        .select("id,name,current_amount,target_amount,status")
        .eq("user_id", auth.user.id),
      auth.supabase
        .from("financial_goals")
        .select("id,name,current_amount,target_amount,status")
        .eq("user_id", auth.user.id),
      auth.supabase
        .from("recurring_transactions")
        .select("id,name,type,next_occurrence,status")
        .eq("user_id", auth.user.id)
        .eq("status", "active")
        .eq("type", "expense")
        .gte("next_occurrence", todayKey)
        .lte("next_occurrence", soonDateKey),
      auth.supabase
        .from("recurring_transaction_logs")
        .select("id,message,recurring_transaction_id")
        .eq("user_id", auth.user.id)
        .eq("status", "skipped")
        .eq("acknowledged", false),
      access.canAccessAiTracker
        ? auth.supabase
            .from("ai_credit_accounts")
            .select("id,provider_name,account_email,predicted_reset_date")
            .eq("user_id", auth.user.id)
        : Promise.resolve({ data: [], error: null }),
      auth.supabase
        .from("debts")
        .select("id,name,provider,due_day,start_date,current_balance,is_active")
        .eq("user_id", auth.user.id)
        .eq("is_active", true),
      auth.supabase
        .from("notifications")
        .select("event_key")
        .eq("user_id", auth.user.id)
        .not("event_key", "is", null),
    ]);

    if (existingKeysRes.error) {
      // notifications table may not be migrated yet
      return Response.json({ created: 0 });
    }

    const existingKeys = new Set(
      (existingKeysRes.data ?? [])
        .map((row) => row.event_key as string | null)
        .filter((k): k is string => Boolean(k)),
    );

    const candidates: CandidateNotification[] = [];

    // 1. Budget alerts (80% and exceeded)
    const spentByCategory = new Map<string, number>();
    for (const tx of expensesRes.data ?? []) {
      if (!tx.category_id) continue;
      spentByCategory.set(
        tx.category_id,
        (spentByCategory.get(tx.category_id) ?? 0) + Number(tx.amount || 0),
      );
    }

    const budgetLimitMap = new Map<string, number>();
    for (const b of budgetsRes.data ?? []) {
      if (b.category_id && Number(b.limit_amount) > 0) {
        budgetLimitMap.set(b.category_id, Number(b.limit_amount));
      }
    }

    for (const cat of categoriesRes.data ?? []) {
      const limit = budgetLimitMap.get(cat.id) ?? Number(cat.monthly_budget || 0);
      if (limit <= 0) continue;
      const spent = spentByCategory.get(cat.id) ?? 0;
      const ratio = spent / limit;
      if (ratio >= 1) {
        candidates.push({
          title: "Budget Exceeded",
          message: `${cat.name} spending has exceeded its ${monthPrefix} monthly budget.`,
          type: "error",
          related_entity_type: "budget",
          related_entity_id: cat.id,
          event_key: `budget_100:${cat.id}:${monthPrefix}`,
        });
      } else if (ratio >= 0.8) {
        candidates.push({
          title: "Budget Reached 80%",
          message: `${cat.name} has reached ${Math.round(ratio * 100)}% of its ${monthPrefix} budget.`,
          type: "warning",
          related_entity_type: "budget",
          related_entity_id: cat.id,
          event_key: `budget_80:${cat.id}:${monthPrefix}`,
        });
      }
    }

    // 2. Goal milestones (25%, 50%, completed)
    const allGoals = [
      ...(savingsRes.data ?? []).map((g) => ({ ...g, entityType: "savings_goal" })),
      ...(goalsRes.data ?? []).map((g) => ({ ...g, entityType: "financial_goal" })),
    ];

    for (const goal of allGoals) {
      const target = Number(goal.target_amount || 0);
      const current = Number(goal.current_amount || 0);
      if (target <= 0 || goal.status === "archived") continue;
      const pct = (current / target) * 100;
      if (pct >= 100) {
        candidates.push({
          title: "Goal Completed",
          message: `You reached 100% of "${goal.name}".`,
          type: "success",
          related_entity_type: goal.entityType,
          related_entity_id: goal.id,
          event_key: `goal_100:${goal.entityType}:${goal.id}`,
        });
      } else if (pct >= 50) {
        candidates.push({
          title: "Goal Reached 50%",
          message: `"${goal.name}" is halfway funded (${Math.round(pct)}%).`,
          type: "info",
          related_entity_type: goal.entityType,
          related_entity_id: goal.id,
          event_key: `goal_50:${goal.entityType}:${goal.id}`,
        });
      } else if (pct >= 25) {
        candidates.push({
          title: "Goal Reached 25%",
          message: `"${goal.name}" has reached ${Math.round(pct)}% of its target.`,
          type: "info",
          related_entity_type: goal.entityType,
          related_entity_id: goal.id,
          event_key: `goal_25:${goal.entityType}:${goal.id}`,
        });
      }
    }

    // 3. Upcoming recurring expenses / debts due soon
    for (const rt of recurringRes.data ?? []) {
      if (!rt.next_occurrence) continue;
      const days = getDaysRemaining(rt.next_occurrence, todayKey);
      candidates.push({
        title: "Debt / Bill Due Soon",
        message: `"${rt.name}" is scheduled ${days === 0 ? "today" : `in ${days} ${days === 1 ? "day" : "days"}`}.`,
        type: "warning",
        related_entity_type: "recurring_transaction",
        related_entity_id: rt.id,
        event_key: `recurring_due:${rt.id}:${rt.next_occurrence}`,
      });
    }

    // 4. Recurring transactions skipped due to insufficient funds
    for (const log of skippedLogsRes.data ?? []) {
      candidates.push({
        title: "Recurring Transaction Skipped",
        message: log.message || "A recurring transaction was skipped due to insufficient funds.",
        type: "warning",
        related_entity_type: "recurring_transaction",
        related_entity_id: log.recurring_transaction_id ?? null,
        event_key: `recurring_skipped:${log.id}`,
      });
    }

    // 5. AI Credit Reset approaching (1-3 days)
    if (!aiAccountsRes.error) {
      for (const acc of aiAccountsRes.data ?? []) {
        const days = getDaysRemaining(acc.predicted_reset_date, todayKey);
        if (days > 0 && days <= 3) {
          candidates.push({
            title: "AI Credit Reset Approaching",
            message: `${acc.account_email} (${acc.provider_name}) resets in ${days} ${days === 1 ? "day" : "days"}.`,
            type: "info",
            related_entity_type: "ai_credit_account",
            related_entity_id: acc.id,
            event_key: `ai_reset_soon:${acc.id}:${acc.predicted_reset_date}`,
          });
        }
      }
    }

    // 6. Debt due notifications (7 days, 3 days, tomorrow)
    if (!debtsRes.error) {
      for (const debt of debtsRes.data ?? []) {
        if (Number(debt.current_balance) <= 0) continue;
        const nextDue = computeNextDueDate(Number(debt.due_day), debt.start_date, todayKey);
        const days = getDaysRemaining(nextDue, todayKey);
        if (days === 1) {
          candidates.push({
            title: "Debt Due Tomorrow",
            message: `${debt.name} (${debt.provider}) payment is due tomorrow.`,
            type: "warning",
            related_entity_type: "debt",
            related_entity_id: debt.id,
            event_key: `debt_due_1:${debt.id}:${nextDue}`,
          });
        } else if (days === 3) {
          candidates.push({
            title: "Debt Due in 3 Days",
            message: `${debt.name} (${debt.provider}) payment is due in 3 days.`,
            type: "warning",
            related_entity_type: "debt",
            related_entity_id: debt.id,
            event_key: `debt_due_3:${debt.id}:${nextDue}`,
          });
        } else if (days === 7) {
          candidates.push({
            title: "Debt Due in 7 Days",
            message: `${debt.name} (${debt.provider}) payment is due in 7 days.`,
            type: "info",
            related_entity_type: "debt",
            related_entity_id: debt.id,
            event_key: `debt_due_7:${debt.id}:${nextDue}`,
          });
        }
      }
    }

    const toInsert = candidates
      .filter((c) => !existingKeys.has(c.event_key))
      .map((c) => ({
        user_id: auth.user.id,
        title: c.title,
        message: c.message,
        type: c.type,
        is_read: false,
        related_entity_type: c.related_entity_type,
        related_entity_id: c.related_entity_id,
        event_key: c.event_key,
      }));

    if (toInsert.length > 0) {
      await auth.supabase.from("notifications").insert(toInsert);
    }

    return Response.json({ created: toInsert.length });
  } catch {
    return Response.json({ created: 0 });
  }
}
