"use client";

import { useSyncExternalStore } from "react";

export type UserRole = "admin" | "user";

export type AccessControlState = {
  role: UserRole;
  isAdmin: boolean;
  aiTrackerEnabled: boolean;
  developerToolsEnabled: boolean;
  betaFeaturesEnabled: boolean;
  canAccessAiTracker: boolean;
  canAccessDeveloperTools: boolean;
  canAccessBetaFeatures: boolean;
  hydrated: boolean;
};

const DEFAULT_STATE: AccessControlState = {
  role: "user",
  isAdmin: false,
  aiTrackerEnabled: false,
  developerToolsEnabled: false,
  betaFeaturesEnabled: false,
  canAccessAiTracker: false,
  canAccessDeveloperTools: false,
  canAccessBetaFeatures: false,
  hydrated: false,
};

let state: AccessControlState = DEFAULT_STATE;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeAccessControl(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAccessControlSnapshot(): AccessControlState {
  return state;
}

export function getServerAccessControlSnapshot(): AccessControlState {
  return DEFAULT_STATE;
}

export function updateAccessControl(patch: {
  role?: UserRole | string | null;
  ai_tracker_enabled?: boolean;
  developer_tools_enabled?: boolean;
  beta_features_enabled?: boolean;
  hydrated?: boolean;
}) {
  const role: UserRole =
    patch.role === "admin"
      ? "admin"
      : patch.role === "user"
        ? "user"
        : state.role;
  const isAdmin = role === "admin";
  const aiTrackerEnabled =
    typeof patch.ai_tracker_enabled === "boolean"
      ? patch.ai_tracker_enabled
      : state.aiTrackerEnabled;
  const developerToolsEnabled =
    typeof patch.developer_tools_enabled === "boolean"
      ? patch.developer_tools_enabled
      : state.developerToolsEnabled;
  const betaFeaturesEnabled =
    typeof patch.beta_features_enabled === "boolean"
      ? patch.beta_features_enabled
      : state.betaFeaturesEnabled;

  state = {
    role,
    isAdmin,
    aiTrackerEnabled,
    developerToolsEnabled,
    betaFeaturesEnabled,
    canAccessAiTracker: isAdmin && aiTrackerEnabled,
    canAccessDeveloperTools: isAdmin && developerToolsEnabled,
    canAccessBetaFeatures: isAdmin && betaFeaturesEnabled,
    hydrated: patch.hydrated ?? state.hydrated,
  };
  emit();
}

export function resetAccessControl() {
  state = DEFAULT_STATE;
  emit();
}

export function useAccessControl(): AccessControlState {
  return useSyncExternalStore(
    subscribeAccessControl,
    getAccessControlSnapshot,
    getServerAccessControlSnapshot,
  );
}
