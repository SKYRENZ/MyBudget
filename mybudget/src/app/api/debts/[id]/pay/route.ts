import { shouldBlockOverspending } from "@/lib/account-balance";
import { isValidDateKey, getTodayDateKey } from "@/lib/ai-usage";
import { getUserOverspendingProtection } from "@/lib/overspending-server";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

const VALID_STATUSES = new Set(["paid", "partial", "overpaid", "skipped"]);
const VALID_EXTRA_MODES = new Set(["reduce_future", "reduce_final", "apply_principal"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const resolved = context?.params ? await context.params : null;
  const id = resolved?.id;
  if (!id) return Response.json({ error: "Missing debt ID" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const requestedStatus = typeof body.status === "string" ? body.status.trim() : "";
  const isSkipped = requestedStatus === "skipped";

  const amount = isSkipped ? 0 : Number(body.amount);
  if (!isSkipped && (!Number.isFinite(amount) || amount <= 0)) {
    return Response.json({ error: "Payment amount must be greater than zero." }, { status: 400 });
  }

  const rawDate = typeof body.payment_date === "string" ? body.payment_date.trim() : "";
  const paymentDate = isValidDateKey(rawDate) ? rawDate : getTodayDateKey();
  const rawDueDate = typeof body.due_date === "string" ? body.due_date.trim() : "";
  const dueDate = isValidDateKey(rawDueDate) ? rawDueDate : null;
  const extraMode =
    typeof body.extra_payment_mode === "string" &&
    VALID_EXTRA_MODES.has(body.extra_payment_mode.trim())
      ? body.extra_payment_mode.trim()
      : null;

  const accountId =
    !isSkipped && typeof body.account_id === "string" && body.account_id.trim()
      ? body.account_id.trim()
      : null;
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

  const { data: debt, error: debtErr } = await auth.supabase
    .from("debts")
    .select("*")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (debtErr) return jsonError(debtErr, 500);
  if (!debt) return Response.json({ error: "Debt not found." }, { status: 404 });

  let paymentAccountBalance: number | null = null;
  if (accountId) {
    const [{ data: acc }, overspendingProtection] = await Promise.all([
      auth.supabase
        .from("accounts")
        .select("balance,type")
        .eq("id", accountId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
      getUserOverspendingProtection(auth.supabase, auth.user),
    ]);

    if (acc) {
      paymentAccountBalance = Number(acc.balance) || 0;
      if (
        paymentAccountBalance - amount < 0 &&
        shouldBlockOverspending(acc.type, overspendingProtection)
      ) {
        return Response.json(
          { error: "Insufficient Funds. Please select another account or reduce the payment amount." },
          { status: 400 },
        );
      }
    }
  }

  const monthlyDue = Number(debt.monthly_due) || 0;
  let resolvedStatus = VALID_STATUSES.has(requestedStatus) ? requestedStatus : "paid";
  if (!isSkipped && !VALID_STATUSES.has(requestedStatus)) {
    if (monthlyDue > 0 && amount < monthlyDue - 1e-3) resolvedStatus = "partial";
    else if (monthlyDue > 0 && amount > monthlyDue + 1e-3) resolvedStatus = "overpaid";
    else resolvedStatus = "paid";
  }

  const currentBalance = Number(debt.current_balance) || 0;
  const nextBalance = isSkipped
    ? currentBalance
    : Math.max(0, Number((currentBalance - amount).toFixed(4)));
  const completed = !isSkipped && nextBalance <= 0;

  const insertPayload: Record<string, unknown> = {
    user_id: auth.user.id,
    debt_id: id,
    amount,
    payment_date: paymentDate,
    due_date: dueDate,
    status: resolvedStatus,
    extra_payment_mode: extraMode,
    account_id: accountId,
    notes,
  };

  let { data: payment, error: payErr } = await auth.supabase
    .from("debt_payments")
    .insert(insertPayload)
    .select()
    .single();

  // Graceful fallback if installment columns have not been migrated yet
  if (payErr && payErr.message?.includes("column")) {
    const fallback = await auth.supabase
      .from("debt_payments")
      .insert({
        user_id: auth.user.id,
        debt_id: id,
        amount: isSkipped ? 0.0001 : amount,
        payment_date: paymentDate,
        account_id: accountId,
        notes,
      })
      .select()
      .single();
    payment = fallback.data;
    payErr = fallback.error;
  }

  if (payErr) return jsonError(payErr, 500);

  if (isSkipped) {
    return Response.json({
      debt,
      payment,
      transaction: null,
      completed: false,
    });
  }

  const { data: updatedDebt, error: updErr } = await auth.supabase
    .from("debts")
    .update({
      current_balance: nextBalance,
      is_active: completed ? false : debt.is_active,
    })
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select()
    .single();

  if (updErr) return jsonError(updErr, 500);

  if (accountId && paymentAccountBalance !== null) {
    await auth.supabase
      .from("accounts")
      .update({ balance: paymentAccountBalance - amount })
      .eq("id", accountId)
      .eq("user_id", auth.user.id);
  }

  // Ensure "Debt Payment" category exists and record an Expense transaction
  let debtCategoryId: string | null = null;
  const { data: existingCat } = await auth.supabase
    .from("categories")
    .select("id")
    .eq("user_id", auth.user.id)
    .ilike("name", "Debt Payment")
    .maybeSingle();

  if (existingCat?.id) {
    debtCategoryId = existingCat.id;
  } else {
    const { data: createdCat } = await auth.supabase
      .from("categories")
      .insert({
        user_id: auth.user.id,
        name: "Debt Payment",
        color: "#b85f24",
        monthly_budget: 0,
      })
      .select("id")
      .single();
    debtCategoryId = createdCat?.id ?? null;
  }

  const { data: expenseTransaction } = await auth.supabase
    .from("transactions")
    .insert({
      user_id: auth.user.id,
      account_id: accountId,
      category_id: debtCategoryId,
      type: "expense",
      amount,
      description: `Debt Payment – ${debt.name} (${debt.provider})`,
      notes,
      transaction_date: paymentDate,
    })
    .select()
    .single();

  return Response.json({
    debt: updatedDebt,
    payment,
    transaction: expenseTransaction ?? null,
    completed,
  });
}
