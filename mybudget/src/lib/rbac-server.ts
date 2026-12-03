import type { SupabaseClient, User } from "@supabase/supabase-js";

export type UserRole = "admin" | "user";

export type UserAccessContext = {
  role: UserRole;
  isAdmin: boolean;
  ai_tracker_enabled: boolean;
  developer_tools_enabled: boolean;
  beta_features_enabled: boolean;
  canAccessAiTracker: boolean;
  canAccessDeveloperTools: boolean;
  canAccessBetaFeatures: boolean;
};

function parseRole(raw: unknown): UserRole {
  return raw === "admin" ? "admin" : "user";
}

export async function getUserAccessContext(
  supabase: SupabaseClient,
  user: User,
): Promise<UserAccessContext> {
  const { data } = await supabase
    .from("profiles")
    .select("role,ai_tracker_enabled,developer_tools_enabled,beta_features_enabled")
    .eq("id", user.id)
    .maybeSingle();

  const metaRole = parseRole(user.app_metadata?.role ?? user.user_metadata?.role);
  const role: UserRole = data && typeof data.role === "string" ? parseRole(data.role) : metaRole;
  const isAdmin = role === "admin";

  const metaToggles = (user.user_metadata?.developer_features ?? {}) as Record<string, unknown>;

  const aiTrackerEnabled =
    typeof data?.ai_tracker_enabled === "boolean"
      ? data.ai_tracker_enabled
      : typeof metaToggles.ai_tracker_enabled === "boolean"
        ? metaToggles.ai_tracker_enabled
        : false;

  const developerToolsEnabled =
    typeof data?.developer_tools_enabled === "boolean"
      ? data.developer_tools_enabled
      : typeof metaToggles.developer_tools_enabled === "boolean"
        ? metaToggles.developer_tools_enabled
        : false;

  const betaFeaturesEnabled =
    typeof data?.beta_features_enabled === "boolean"
      ? data.beta_features_enabled
      : typeof metaToggles.beta_features_enabled === "boolean"
        ? metaToggles.beta_features_enabled
        : false;

  return {
    role,
    isAdmin,
    ai_tracker_enabled: aiTrackerEnabled,
    developer_tools_enabled: developerToolsEnabled,
    beta_features_enabled: betaFeaturesEnabled,
    canAccessAiTracker: isAdmin && aiTrackerEnabled,
    canAccessDeveloperTools: isAdmin && developerToolsEnabled,
    canAccessBetaFeatures: isAdmin && betaFeaturesEnabled,
  };
}
