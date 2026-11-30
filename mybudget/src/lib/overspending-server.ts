import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Reads the user's overspending_protection preference from profiles,
 * falling back to auth user_metadata or true (Prevent Overspending by default).
 */
export async function getUserOverspendingProtection(
  supabase: SupabaseClient,
  user: User,
): Promise<boolean> {
  const metaValue =
    typeof user.user_metadata?.overspending_protection === "boolean"
      ? user.user_metadata.overspending_protection
      : true;

  const { data, error } = await supabase
    .from("profiles")
    .select("overspending_protection")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) {
    return metaValue;
  }

  return typeof data.overspending_protection === "boolean"
    ? data.overspending_protection
    : metaValue;
}
