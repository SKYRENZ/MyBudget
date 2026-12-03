"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import type { AppNotification, NotificationType } from "@/lib/database-types";

export type ToastItem = {
  id: string;
  title: string;
  message?: string;
  type: NotificationType;
  createdAt: number;
};

type NotificationStoreState = {
  toasts: ToastItem[];
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
};

let state: NotificationStoreState = {
  toasts: [],
  notifications: [],
  unreadCount: 0,
  loading: false,
};

const SERVER_SNAPSHOT: NotificationStoreState = {
  toasts: [],
  notifications: [],
  unreadCount: 0,
  loading: false,
};

const listeners = new Set<() => void>();
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(updater: (prev: NotificationStoreState) => NotificationStoreState) {
  state = updater(state);
  emit();
}

export function subscribeNotifications(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNotificationsSnapshot(): NotificationStoreState {
  return state;
}

export function getServerNotificationsSnapshot(): NotificationStoreState {
  return SERVER_SNAPSHOT;
}

export function useNotificationStore() {
  return useSyncExternalStore(
    subscribeNotifications,
    getNotificationsSnapshot,
    getServerNotificationsSnapshot,
  );
}

export function dismissToast(id: string) {
  const timer = toastTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
  setState((prev) => ({
    ...prev,
    toasts: prev.toasts.filter((t) => t.id !== id),
  }));
}

export function pushToast(
  type: NotificationType,
  title: string,
  message?: string,
  durationMs?: number,
) {
  const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const duration = durationMs ?? (type === "error" ? 6000 : 4000);

  setState((prev) => ({
    ...prev,
    toasts: [...prev.toasts.slice(-3), { id, title, message, type, createdAt: Date.now() }],
  }));

  if (typeof window !== "undefined" && duration > 0) {
    const timer = setTimeout(() => {
      dismissToast(id);
    }, duration);
    toastTimers.set(id, timer);
  }

  return id;
}

export const toast = {
  success: (title: string, message?: string) => pushToast("success", title, message),
  error: (title: string, message?: string) => pushToast("error", title, message),
  warning: (title: string, message?: string) => pushToast("warning", title, message),
  info: (title: string, message?: string) => pushToast("info", title, message),
};

export async function refreshNotifications() {
  setState((prev) => ({ ...prev, loading: true }));
  try {
    const res = await api.notifications.list();
    setState((prev) => ({
      ...prev,
      notifications: res.notifications ?? [],
      unreadCount: res.unreadCount ?? 0,
      loading: false,
    }));
  } catch {
    setState((prev) => ({ ...prev, loading: false }));
  }
}

export async function evaluateAndRefreshNotifications() {
  try {
    await api.notifications.evaluate();
  } catch {
    // Ignore evaluation errors silently
  }
  await refreshNotifications();
}

export async function notifyEvent(options: {
  title: string;
  message: string;
  type: NotificationType;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  event_key?: string | null;
  persist?: boolean;
  showToast?: boolean;
}) {
  const {
    title,
    message,
    type,
    related_entity_type = null,
    related_entity_id = null,
    event_key = null,
    persist = true,
    showToast = true,
  } = options;

  if (showToast) {
    pushToast(type, title, message);
  }

  if (!persist) return;

  try {
    const created = (await api.notifications.create({
      title,
      message,
      type,
      related_entity_type,
      related_entity_id,
      event_key,
    })) as AppNotification & { skipped?: boolean };

    if (created && !created.skipped && created.id) {
      setState((prev) => {
        if (prev.notifications.some((n) => n.id === created.id)) return prev;
        const nextList = [created, ...prev.notifications].slice(0, 50);
        return {
          ...prev,
          notifications: nextList,
          unreadCount: nextList.filter((n) => !n.is_read).length,
        };
      });
    }
  } catch {
    // Never block user flow if persistent notification storage fails
  }
}

export async function markNotificationRead(id: string) {
  setState((prev) => {
    const nextList = prev.notifications.map((n) =>
      n.id === id ? { ...n, is_read: true } : n,
    );
    return {
      ...prev,
      notifications: nextList,
      unreadCount: nextList.filter((n) => !n.is_read).length,
    };
  });
  try {
    await api.notifications.markRead([id]);
  } catch {
    // Ignore network error
  }
}

export async function markAllNotificationsRead() {
  setState((prev) => ({
    ...prev,
    notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
    unreadCount: 0,
  }));
  try {
    await api.notifications.markRead();
  } catch {
    // Ignore network error
  }
}

export async function clearReadNotifications() {
  setState((prev) => {
    const nextList = prev.notifications.filter((n) => !n.is_read);
    return {
      ...prev,
      notifications: nextList,
      unreadCount: nextList.length,
    };
  });
  try {
    await api.notifications.clear({ readOnly: true });
  } catch {
    // Ignore network error
  }
}
