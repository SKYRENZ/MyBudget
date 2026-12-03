import { isValidDateKey } from "@/lib/ai-usage";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

const VALID_DEBT_TYPES = new Set([
  "bnpl",
  "credit_account",
  "loan",
  "major_financing",
  "custom",
]);

function isMissingDebtsTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("debts"))
  );
}

export async function GET(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const [debtsRes, paymentsRes] = await Promise.all([
    auth.supabase
      .from("debts")
      .select("*")
      .eq("user_id", auth.user.id)
      .order("is_active", { ascending: false })
      .order("due_day", { ascending: true }),
    auth.supabase
      .from("debt_payments")
      .select("*")
      .eq("user_id", auth.user.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (debtsRes.error) {
    if (isMissingDebtsTable(debtsRes.error)) {
      return Response.json({ debts: [], payments: [], tableMissing: true });
    }
    return jsonError(debtsRes.error, 500);
  }

  return Response.json({
    debts: debtsRes.data ?? [],
    payments: paymentsRes.error ? [] : (paymentsRes.data ?? []),
  });
}

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return Response.json({ error: "Debt name is required." }, { status: 400 });

  const debtType = typeof body.debt_type === "string" ? body.debt_type.trim() : "custom";
  if (!VALID_DEBT_TYPES.has(debtType)) {
    return Response.json({ error: "Invalid debt type." }, { status: 400 });
  }

  const provider = typeof body.provider === "string" ? body.provider.trim() : "";
  if (!provider) return Response.json({ error: "Provider is required." }, { status: 400 });

  const originalAmount = Number(body.original_amount);
  const currentBalance =
    body.current_balance !== undefined ? Number(body.current_balance) : originalAmount;
  const monthlyDue = body.monthly_due !== undefined ? Number(body.monthly_due) : 0;
  const dueDay = Number(body.due_day);
  const interestRate =
    body.interest_rate !== undefined && body.interest_rate !== null && body.interest_rate !== ""
      ? Number(body.interest_rate)
      : null;

  if (!Number.isFinite(originalAmount) || originalAmount < 0) {
    return Response.json({ error: "Original amount must be zero or greater." }, { status: 400 });
  }
  if (!Number.isFinite(currentBalance) || currentBalance < 0) {
    return Response.json({ error: "Current balance must be zero or greater." }, { status: 400 });
  }
  if (!Number.isFinite(monthlyDue) || monthlyDue < 0) {
    return Response.json({ error: "Monthly due must be zero or greater." }, { status: 400 });
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    return Response.json({ error: "Due day must be between 1 and 31." }, { status: 400 });
  }

  const startDate = typeof body.start_date === "string" ? body.start_date.trim() : "";
  if (!isValidDateKey(startDate)) {
    return Response.json({ error: "Valid start date (YYYY-MM-DD) is required." }, { status: 400 });
  }

  const endDate =
    typeof body.end_date === "string" && body.end_date.trim()
      ? body.end_date.trim()
      : null;
  if (endDate && !isValidDateKey(endDate)) {
    return Response.json({ error: "Invalid end date." }, { status: 400 });
  }

  const paymentAccountId =
    typeof body.payment_account_id === "string" && body.payment_account_id.trim()
      ? body.payment_account_id.trim()
      : null;
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

  const { data, error } = await auth.supabase
    .from("debts")
    .insert({
      user_id: auth.user.id,
      name,
      debt_type: debtType,
      provider,
      original_amount: originalAmount,
      current_balance: currentBalance,
      interest_rate: interestRate,
      monthly_due: monthlyDue,
      due_day: dueDay,
      start_date: startDate,
      end_date: endDate,
      payment_account_id: paymentAccountId,
      notes,
      is_active: currentBalance > 0,
    })
    .select()
    .single();

  if (error) return jsonError(error, 500);
  return Response.json(data, { status: 201 });
}
