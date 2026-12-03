import { computePredictedResetDate, isValidDateKey } from "@/lib/ai-usage";
import { getUserAccessContext } from "@/lib/rbac-server";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const access = await getUserAccessContext(auth.supabase, auth.user);
  if (!access.canAccessAiTracker) {
    return Response.json({ error: "Access denied." }, { status: 403 });
  }

  const resolved = context?.params ? await context.params : null;
  const id = resolved?.id;
  if (!id) return Response.json({ error: "Missing ID" }, { status: 400 });

  const { data, error } = await auth.supabase
    .from("ai_credit_accounts")
    .select("*")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (error) return jsonError(error, 404);
  if (!data) return Response.json({ error: "AI credit account not found" }, { status: 404 });
  return Response.json(data);
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const access = await getUserAccessContext(auth.supabase, auth.user);
  if (!access.canAccessAiTracker) {
    return Response.json({ error: "Access denied." }, { status: 403 });
  }

  const resolved = context?.params ? await context.params : null;
  const id = resolved?.id;
  if (!id) return Response.json({ error: "Missing ID" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const { data: existing, error: fetchError } = await auth.supabase
    .from("ai_credit_accounts")
    .select("*")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (fetchError) return jsonError(fetchError, 500);
  if (!existing) {
    return Response.json({ error: "AI credit account not found or permission denied" }, { status: 404 });
  }

  const providerName =
    body.provider_name !== undefined
      ? typeof body.provider_name === "string"
        ? body.provider_name.trim()
        : ""
      : existing.provider_name;

  if (!providerName) {
    return Response.json({ error: "Provider name is required." }, { status: 400 });
  }

  const accountEmail =
    body.account_email !== undefined
      ? typeof body.account_email === "string"
        ? body.account_email.trim()
        : ""
      : existing.account_email;

  if (!accountEmail) {
    return Response.json({ error: "Account email is required." }, { status: 400 });
  }

  const exhaustedDate =
    body.exhausted_date !== undefined
      ? typeof body.exhausted_date === "string"
        ? body.exhausted_date.trim()
        : ""
      : existing.exhausted_date;

  if (!isValidDateKey(exhaustedDate)) {
    return Response.json({ error: "Valid exhausted date (YYYY-MM-DD) is required." }, { status: 400 });
  }

  const resetCycleDays =
    body.reset_cycle_days !== undefined
      ? Number(body.reset_cycle_days)
      : Number(existing.reset_cycle_days);

  if (!Number.isInteger(resetCycleDays) || resetCycleDays < 1 || resetCycleDays > 3650) {
    return Response.json({ error: "Reset cycle days must be a whole number between 1 and 3650." }, { status: 400 });
  }

  const notes =
    body.notes !== undefined
      ? typeof body.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : null
      : existing.notes;

  const predictedResetDate = computePredictedResetDate(exhaustedDate, resetCycleDays);

  const { data, error } = await auth.supabase
    .from("ai_credit_accounts")
    .update({
      provider_name: providerName,
      account_email: accountEmail,
      exhausted_date: exhaustedDate,
      reset_cycle_days: resetCycleDays,
      predicted_reset_date: predictedResetDate,
      notes,
    })
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select();

  if (error) return jsonError(error, 500);
  if (!data || data.length === 0) {
    return Response.json({ error: "AI credit account not found or permission denied" }, { status: 404 });
  }

  return Response.json(data[0]);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const access = await getUserAccessContext(auth.supabase, auth.user);
  if (!access.canAccessAiTracker) {
    return Response.json({ error: "Access denied." }, { status: 403 });
  }

  const resolved = context?.params ? await context.params : null;
  const id = resolved?.id;
  if (!id) return Response.json({ error: "Missing ID" }, { status: 400 });

  const { error } = await auth.supabase
    .from("ai_credit_accounts")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);

  if (error) return jsonError(error, 500);
  return Response.json({ ok: true });
}
