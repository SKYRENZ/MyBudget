import { shouldBlockOverspending, transactionBalanceDelta } from "@/lib/account-balance";
import type { RecurringFrequency } from "@/lib/database-types";
import { getUserOverspendingProtection } from "@/lib/overspending-server";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

function computeNextOccurrence(
  frequency: RecurringFrequency,
  customDays: number | null,
  fromDate: string,
): string {
  const date = new Date(`${fromDate}T00:00:00Z`);
  switch (frequency) {
    case "daily":
      date.setUTCDate(date.getUTCDate() + 1);
      break;
    case "weekly":
      date.setUTCDate(date.getUTCDate() + 7);
      break;
    case "biweekly":
      date.setUTCDate(date.getUTCDate() + 14);
      break;
    case "monthly":
      date.setUTCMonth(date.getUTCMonth() + 1);
      break;
    case "quarterly":
      date.setUTCMonth(date.getUTCMonth() + 3);
      break;
    case "yearly":
      date.setUTCFullYear(date.getUTCFullYear() + 1);
      break;
    case "custom":
      date.setUTCDate(date.getUTCDate() + Math.max(1, customDays ?? 30));
      break;
  }
  return date.toISOString().slice(0, 10);
}

const MAX_OCCURRENCES_PER_ITEM = 12;

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) {
    return Response.json({ error: auth.error }, { status: auth.status });
  }

  const today = new Date().toISOString().slice(0, 10);

  const { data: dueItems, error: dueError } = await auth.supabase
    .from("recurring_transactions")
    .select("*")
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .eq("auto_create", true)
    .not("next_occurrence", "is", null)
    .lte("next_occurrence", today);

  if (dueError) {
    // Graceful fallback if table hasn't been migrated yet
    if (dueError.message?.includes("relation") || dueError.message?.includes("does not exist")) {
      return Response.json({ generated: 0, skipped: 0, skippedLogs: [] });
    }
    return jsonError(dueError, 500);
  }

  if (!dueItems || dueItems.length === 0) {
    return Response.json({ generated: 0, skipped: 0, skippedLogs: [] });
  }

  const overspendingProtection = await getUserOverspendingProtection(auth.supabase, auth.user);
  let generated = 0;
  let skipped = 0;
  const skippedLogs: unknown[] = [];

  for (const item of dueItems) {
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    let currentOccurrence: string = item.next_occurrence;
    let currentStatus: string = item.status;
    let lastGeneratedAt: string | null = item.last_generated_at;
    let iterations = 0;

    while (
      currentOccurrence &&
      currentOccurrence <= today &&
      currentStatus === "active" &&
      iterations < MAX_OCCURRENCES_PER_ITEM
    ) {
      iterations += 1;

      if (item.end_date && currentOccurrence > item.end_date) {
        currentStatus = "completed";
        break;
      }

      const delta = transactionBalanceDelta(item.type, amount);
      let shouldSkip = false;
      let skipReason: string | null = null;
      let skipMessage = "";
      let accountName = "Selected Account";
      let accountBalance: number | null = null;

      if (item.account_id && delta !== 0) {
        const { data: account, error: accountError } = await auth.supabase
          .from("accounts")
          .select("id,name,type,balance")
          .eq("id", item.account_id)
          .eq("user_id", auth.user.id)
          .maybeSingle();

        if (accountError || !account) {
          shouldSkip = true;
          skipReason = "account_not_found";
          skipMessage = `${item.name} could not be generated because its account no longer exists.`;
        } else {
          accountName = account.name;
          accountBalance = Number(account.balance);
          const nextBalance = accountBalance + delta;

          if (
            item.type === "expense" &&
            nextBalance < 0 &&
            shouldBlockOverspending(account.type, overspendingProtection)
          ) {
            shouldSkip = true;
            skipReason = "insufficient_funds";
            skipMessage = `${item.name} could not be generated due to insufficient funds in ${account.name}.`;
          }
        }
      }

      if (shouldSkip) {
        skipped += 1;
        const { data: logRow } = await auth.supabase
          .from("recurring_transaction_logs")
          .insert({
            user_id: auth.user.id,
            recurring_transaction_id: item.id,
            account_id: item.account_id ?? null,
            occurrence_date: currentOccurrence,
            amount,
            status: "skipped",
            reason: skipReason,
            message: skipMessage,
            acknowledged: false,
          })
          .select("*, recurring_transactions(name,type), accounts(name,type)")
          .maybeSingle();

        if (logRow) {
          skippedLogs.push(logRow);
        }
      } else {
        if (item.account_id && delta !== 0 && accountBalance !== null) {
          const nextBalance = accountBalance + delta;
          const { error: balanceUpdateError } = await auth.supabase
            .from("accounts")
            .update({ balance: nextBalance })
            .eq("id", item.account_id)
            .eq("user_id", auth.user.id);

          if (balanceUpdateError) {
            break;
          }
        }

        const { error: txInsertError } = await auth.supabase.from("transactions").insert({
          user_id: auth.user.id,
          account_id: item.account_id ?? null,
          category_id: item.category_id ?? null,
          type: item.type,
          amount,
          description: item.description || item.name,
          transaction_date: currentOccurrence,
          recurring_transaction_id: item.id,
          is_auto_generated: true,
        });

        if (txInsertError) {
          if (item.account_id && delta !== 0 && accountBalance !== null) {
            await auth.supabase
              .from("accounts")
              .update({ balance: accountBalance })
              .eq("id", item.account_id)
              .eq("user_id", auth.user.id);
          }
          break;
        }

        generated += 1;
        lastGeneratedAt = new Date().toISOString();

        await auth.supabase.from("recurring_transaction_logs").insert({
          user_id: auth.user.id,
          recurring_transaction_id: item.id,
          account_id: item.account_id ?? null,
          occurrence_date: currentOccurrence,
          amount,
          status: "generated",
          reason: null,
          message: `${item.name} was automatically generated${item.account_id ? ` in ${accountName}` : ""}.`,
          acknowledged: true,
        });
      }

      const nextOccurrence = computeNextOccurrence(
        item.frequency as RecurringFrequency,
        item.custom_days ?? null,
        currentOccurrence,
      );

      if (item.end_date && nextOccurrence > item.end_date) {
        currentStatus = "completed";
        currentOccurrence = nextOccurrence;
        break;
      }

      currentOccurrence = nextOccurrence;
    }

    await auth.supabase
      .from("recurring_transactions")
      .update({
        next_occurrence: currentOccurrence,
        last_generated_at: lastGeneratedAt,
        status: currentStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id)
      .eq("user_id", auth.user.id);
  }

  return Response.json({ generated, skipped, skippedLogs });
}
