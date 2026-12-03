import { getRequestUser, jsonError } from "@/lib/supabase-server";

const VALID_TYPES = new Set(["success", "info", "warning", "error"]);

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("notifications"))
  );
}

export async function GET(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.supabase
    .from("notifications")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    if (isMissingTableError(error)) {
      return Response.json({ notifications: [], unreadCount: 0, tableMissing: true });
    }
    return jsonError(error, 500);
  }

  const notifications = data ?? [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  return Response.json({ notifications, unreadCount });
}

export async function POST(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const rawType = typeof body.type === "string" ? body.type.trim().toLowerCase() : "info";
  const type = VALID_TYPES.has(rawType) ? rawType : "info";

  if (!title || !message) {
    return Response.json({ error: "Title and message are required." }, { status: 400 });
  }

  const relatedEntityType =
    typeof body.related_entity_type === "string" && body.related_entity_type.trim()
      ? body.related_entity_type.trim()
      : null;
  const relatedEntityId =
    typeof body.related_entity_id === "string" && body.related_entity_id.trim()
      ? body.related_entity_id.trim()
      : null;
  const eventKey =
    typeof body.event_key === "string" && body.event_key.trim()
      ? body.event_key.trim()
      : null;

  if (eventKey) {
    const { data: existing } = await auth.supabase
      .from("notifications")
      .select("*")
      .eq("user_id", auth.user.id)
      .eq("event_key", eventKey)
      .maybeSingle();

    if (existing) {
      return Response.json(existing, { status: 200 });
    }
  }

  const { data, error } = await auth.supabase
    .from("notifications")
    .insert({
      user_id: auth.user.id,
      title,
      message,
      type,
      is_read: false,
      related_entity_type: relatedEntityType,
      related_entity_id: relatedEntityId,
      event_key: eventKey,
    })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return Response.json({ skipped: true, tableMissing: true }, { status: 200 });
    }
    return jsonError(error, 500);
  }

  return Response.json(data, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => null)) as {
    ids?: string[];
    all?: boolean;
  } | null;

  if (!body) return Response.json({ error: "Invalid request payload" }, { status: 400 });

  let query = auth.supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", auth.user.id);

  if (Array.isArray(body.ids) && body.ids.length > 0) {
    query = query.in("id", body.ids);
  } else if (!body.all) {
    return Response.json({ ok: true });
  }

  const { error } = await query;
  if (error) {
    if (isMissingTableError(error)) return Response.json({ ok: true });
    return jsonError(error, 500);
  }

  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await getRequestUser(request);
  if (!("supabase" in auth)) return Response.json({ error: auth.error }, { status: auth.status });

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const readOnly = url.searchParams.get("readOnly") === "1";

  let query = auth.supabase.from("notifications").delete().eq("user_id", auth.user.id);

  if (id) {
    query = query.eq("id", id);
  } else if (readOnly) {
    query = query.eq("is_read", true);
  }

  const { error } = await query;
  if (error) {
    if (isMissingTableError(error)) return Response.json({ ok: true });
    return jsonError(error, 500);
  }

  return Response.json({ ok: true });
}
