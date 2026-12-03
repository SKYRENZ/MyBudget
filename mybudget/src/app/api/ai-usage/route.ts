import {
  AI_TIMELINE_RANGE_OPTIONS,
  addDaysToDateKey,
  computePredictedResetDate,
  getTodayDateKey,
  isValidDateKey,
} from "@/lib/ai-usage";
import { getUserAccessContext } from "@/lib/rbac-server";
import { getRequestUser, jsonError } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const access = await getUserAccessContext(auth.supabase, auth.user);
  if (!access.canAccessAiTracker) {
    return Response.json(
      { error: "Access denied. AI Credit Tracker is restricted to administrators." },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const paginated = url.searchParams.get("paginated") === "1";

  if (!paginated) {
    const { data, error } = await auth.supabase
      .from("ai_credit_accounts")
      .select("*")
      .eq("user_id", auth.user.id)
      .order("predicted_reset_date", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) return jsonError(error, 500);
    return Response.json(data ?? []);
  }

  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("pageSize") || 10) || 10));
  const provider = (url.searchParams.get("provider") || "all").trim();
  const range = (url.searchParams.get("range") || "30d").trim();
  const rawToday = (url.searchParams.get("today") || "").trim();
  const todayKey = isValidDateKey(rawToday) ? rawToday : getTodayDateKey();

  let query = auth.supabase
    .from("ai_credit_accounts")
    .select("*", { count: "exact" })
    .eq("user_id", auth.user.id);

  if (provider && provider.toLowerCase() !== "all") {
    query = query.ilike("provider_name", provider);
  }

  const rangeOption = AI_TIMELINE_RANGE_OPTIONS.find((opt) => opt.value === range);
  if (rangeOption && rangeOption.days !== null) {
    const endDateKey = addDaysToDateKey(todayKey, rangeOption.days);
    query = query.lte("predicted_reset_date", endDateKey);
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await query
    .order("predicted_reset_date", { ascending: true })
    .order("account_email", { ascending: true })
    .range(from, to);

  if (error) return jsonError(error, 500);

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return Response.json({
    items: data ?? [],
    total,
    page,
    pageSize,
    totalPages,
  });
}

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const access = await getUserAccessContext(auth.supabase, auth.user);
  if (!access.canAccessAiTracker) {
    return Response.json(
      { error: "Access denied. AI Credit Tracker is restricted to administrators." },
      { status: 403 },
    );
  }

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
