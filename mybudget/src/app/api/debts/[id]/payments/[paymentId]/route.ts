import { shouldBlockOverspending } from "@/lib/account-balance";
import { isValidDateKey } from "@/lib/ai-usage";
import { getUserOverspendingProtection } from "@/lib/overspending-server";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; paymentId: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const resolved = context?.params ? await context.params : null;
  const debtId = resolved?.id;
  const paymentId = resolved?.paymentId;
  if (!debtId || !paymentId) {
    return Response.json({ error: "Missing debt or payment ID" }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const [{ data: debt, error: debtErr }, { data: existingPayment, error: payErr }] =
    await Promise.all([
      auth.supabase
        .from("debts")
        .select("*")
        .eq("id", debtId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
      auth.supabase
        .from("debt_payments")
        .select("*")
        .eq("id", paymentId)
        .eq("debt_id", debtId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
    ]);

  if (debtErr || payErr) return jsonError(debtErr ?? payErr, 500);
  if (!debt || !existingPayment) {
    return Response.json({ error: "Debt payment not found." }, { status: 404 });
  }

  const oldAmount = Number(existingPayment.amount) || 0;
  const newAmount = body.amount !== undefined ? Number(body.amount) : oldAmount;
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return Response.json({ error: "Payment amount must be greater than zero." }, { status: 400 });
  }

  const newDate =
    typeof body.payment_date === "string" && isValidDateKey(body.payment_date.trim())
      ? body.payment_date.trim()
      : existingPayment.payment_date;

  const oldAccountId: string | null = existingPayment.account_id ?? null;
  const newAccountId: string | null =
    body.account_id !== undefined
      ? typeof body.account_id === "string" && body.account_id.trim()
        ? body.account_id.trim()
        : null
      : oldAccountId;

  const newNotes =
    body.notes !== undefined
      ? typeof body.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null
      : existingPayment.notes;

  // Validate overspending on newAccountId
  if (newAccountId) {
    const [{ data: acc }, overspendingProtection] = await Promise.all([
      auth.supabase
        .from("accounts")
        .select("balance,type")
        .eq("id", newAccountId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
      getUserOverspendingProtection(auth.supabase, auth.user),
    ]);

    if (acc) {
      const effectiveCurrent =
        newAccountId === oldAccountId ? Number(acc.balance) + oldAmount : Number(acc.balance);
      if (
        effectiveCurrent - newAmount < 0 &&
        shouldBlockOverspending(acc.type, overspendingProtection)
      ) {
        return Response.json(
          { error: "Insufficient Funds. Select another account or reduce the payment amount." },
          { status: 400 },
        );
      }
    }
  }

  const { data: updatedPayment, error: updPayErr } = await auth.supabase
    .from("debt_payments")
    .update({
      amount: newAmount,
      payment_date: newDate,
      account_id: newAccountId,
      notes: newNotes,
    })
    .eq("id", paymentId)
    .eq("user_id", auth.user.id)
    .select()
    .single();

  if (updPayErr) return jsonError(updPayErr, 500);

  // Update debt balance by delta
  const delta = newAmount - oldAmount;
  const nextDebtBalance = Math.max(0, Number((Number(debt.current_balance) - delta).toFixed(4)));
  const completed = nextDebtBalance <= 0;

  const { data: updatedDebt, error: updDebtErr } = await auth.supabase
    .from("debts")
    .update({
      current_balance: nextDebtBalance,
      is_active: !completed,
    })
    .eq("id", debtId)
    .eq("user_id", auth.user.id)
    .select()
    .single();

  if (updDebtErr) return jsonError(updDebtErr, 500);

  // Adjust account balances
  if (oldAccountId && oldAccountId === newAccountId) {
    const { data: acc } = await auth.supabase
      .from("accounts")
      .select("balance")
      .eq("id", oldAccountId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (acc) {
      await auth.supabase
        .from("accounts")
        .update({ balance: Number(acc.balance) - delta })
        .eq("id", oldAccountId)
        .eq("user_id", auth.user.id);
    }
  } else {
    if (oldAccountId) {
      const { data: oldAcc } = await auth.supabase
        .from("accounts")
        .select("balance")
        .eq("id", oldAccountId)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (oldAcc) {
        await auth.supabase
          .from("accounts")
          .update({ balance: Number(oldAcc.balance) + oldAmount })
          .eq("id", oldAccountId)
          .eq("user_id", auth.user.id);
      }
    }
    if (newAccountId) {
      const { data: newAcc } = await auth.supabase
        .from("accounts")
        .select("balance")
        .eq("id", newAccountId)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (newAcc) {
        await auth.supabase
          .from("accounts")
          .update({ balance: Number(newAcc.balance) - newAmount })
          .eq("id", newAccountId)
          .eq("user_id", auth.user.id);
      }
    }
  }

  // Best-effort sync of matching Expense transaction
  const { data: matchingTx } = await auth.supabase
    .from("transactions")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("type", "expense")
    .eq("transaction_date", existingPayment.payment_date)
    .eq("amount", oldAmount)
    .ilike("description", `Debt Payment – ${debt.name}%`)
    .limit(1)
    .maybeSingle();

  if (matchingTx?.id) {
    await auth.supabase
      .from("transactions")
      .update({
        amount: newAmount,
        transaction_date: newDate,
        account_id: newAccountId,
        notes: newNotes,
      })
      .eq("id", matchingTx.id)
      .eq("user_id", auth.user.id);
  }

  return Response.json({
    debt: updatedDebt,
    payment: updatedPayment,
    completed,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; paymentId: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const resolved = context?.params ? await context.params : null;
  const debtId = resolved?.id;
  const paymentId = resolved?.paymentId;
  if (!debtId || !paymentId) {
    return Response.json({ error: "Missing debt or payment ID" }, { status: 400 });
  }

  const [{ data: debt, error: debtErr }, { data: existingPayment, error: payErr }] =
    await Promise.all([
      auth.supabase
        .from("debts")
        .select("*")
        .eq("id", debtId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
      auth.supabase
        .from("debt_payments")
        .select("*")
        .eq("id", paymentId)
        .eq("debt_id", debtId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
    ]);

  if (debtErr || payErr) return jsonError(debtErr ?? payErr, 500);
  if (!debt || !existingPayment) {
    return Response.json({ error: "Debt payment not found." }, { status: 404 });
  }

  const oldAmount = Number(existingPayment.amount) || 0;
  const oldAccountId: string | null = existingPayment.account_id ?? null;

  const { error: delErr } = await auth.supabase
    .from("debt_payments")
    .delete()
    .eq("id", paymentId)
    .eq("user_id", auth.user.id);

  if (delErr) return jsonError(delErr, 500);

  const nextDebtBalance = Number((Number(debt.current_balance) + oldAmount).toFixed(4));
  await auth.supabase
    .from("debts")
    .update({
      current_balance: nextDebtBalance,
      is_active: nextDebtBalance > 0,
    })
    .eq("id", debtId)
    .eq("user_id", auth.user.id);

  if (oldAccountId) {
    const { data: oldAcc } = await auth.supabase
      .from("accounts")
      .select("balance")
      .eq("id", oldAccountId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (oldAcc) {
      await auth.supabase
        .from("accounts")
        .update({ balance: Number(oldAcc.balance) + oldAmount })
        .eq("id", oldAccountId)
        .eq("user_id", auth.user.id);
    }
  }

  const { data: matchingTx } = await auth.supabase
    .from("transactions")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("type", "expense")
    .eq("transaction_date", existingPayment.payment_date)
    .eq("amount", oldAmount)
    .ilike("description", `Debt Payment – ${debt.name}%`)
    .limit(1)
    .maybeSingle();

  if (matchingTx?.id) {
    await auth.supabase
      .from("transactions")
      .delete()
      .eq("id", matchingTx.id)
      .eq("user_id", auth.user.id);
  }

  return Response.json({ ok: true });
}
