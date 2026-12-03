import { computePredictedResetDate, isValidDateKey } from "@/lib/ai-usage";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.supabase
    .from("ai_credit_accounts")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("predicted_reset_date", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) return jsonError(error, 500);
  return Response.json(data ?? []);
}

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const providerName = typeof body.provider_name === "string" ? body.provider_name.trim() : "";
  if (!providerName) {
    return Response.json({ error: "Provider name is required." }, { status: 400 });
  }

  const accountEmail = typeof body.account_email === "string" ? body.account_email.trim() : "";
  if (!accountEmail) {
    return Response.json({ error: "Account email is required." }, { status: 400 });
  }

  const exhaustedDate = typeof body.exhausted_date === "string" ? body.exhausted_date.trim() : "";
  if (!isValidDateKey(exhaustedDate)) {
    return Response.json({ error: "Valid exhausted date (YYYY-MM-DD) is required." }, { status: 400 });
  }

  const resetCycleDays = Number(body.reset_cycle_days);
  if (!Number.isInteger(resetCycleDays) || resetCycleDays < 1 || resetCycleDays > 3650) {
    return Response.json({ error: "Reset cycle days must be a whole number between 1 and 3650." }, { status: 400 });
  }

  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
  const predictedResetDate = computePredictedResetDate(exhaustedDate, resetCycleDays);

  const { data, error } = await auth.supabase
    .from("ai_credit_accounts")
    .insert({
      user_id: auth.user.id,
      provider_name: providerName,
      account_email: accountEmail,
      exhausted_date: exhaustedDate,
      reset_cycle_days: resetCycleDays,
      predicted_reset_date: predictedResetDate,
      notes,
    })
    .select()
    .single();

  if (error) return jsonError(error, 500);
  return Response.json(data, { status: 201 });
}
