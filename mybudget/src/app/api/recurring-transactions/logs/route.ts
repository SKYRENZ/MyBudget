import { getRequestUser, jsonError } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) {
    return Response.json({ error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const unreadOnly = url.searchParams.get("unread") === "1";

  let query = auth.supabase
    .from("recurring_transaction_logs")
    .select("*, recurring_transactions(name,type), accounts(name,type)")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (unreadOnly) {
    query = query.eq("acknowledged", false);
  }

  const { data, error } = await query;
  if (error) {
    if (error.message?.includes("relation") || error.message?.includes("does not exist")) {
      return Response.json([]);
    }
    return jsonError(error, 500);
  }

  return Response.json(data ?? []);
}

export async function PATCH(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) {
    return Response.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json().catch(() => null)) as {
    ids?: string[];
    all?: boolean;
  } | null;

  let query = auth.supabase
    .from("recurring_transaction_logs")
    .update({ acknowledged: true })
    .eq("user_id", auth.user.id);

  if (body?.ids && Array.isArray(body.ids) && body.ids.length > 0) {
    query = query.in("id", body.ids);
  } else if (body?.all) {
    query = query.eq("acknowledged", false);
  } else {
    return Response.json({ error: "Provide ids or all: true." }, { status: 400 });
  }

  const { error } = await query;
  if (error) {
    if (error.message?.includes("relation") || error.message?.includes("does not exist")) {
      return Response.json({ ok: true });
    }
    return jsonError(error, 500);
  }

  return Response.json({ ok: true });
}
