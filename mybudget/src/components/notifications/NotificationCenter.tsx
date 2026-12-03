"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, Check, CheckCircle2, Info, Trash2, XCircle } from "lucide-react";
import {
  clearReadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  refreshNotifications,
  useNotificationStore,
} from "@/lib/notifications";
import type { AppNotification, NotificationType } from "@/lib/database-types";

const TYPE_META: Record<
  NotificationType,
  { badge: string; iconColor: string; Icon: typeof Info }
> = {
  success: {
    badge: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
    iconColor: "text-green-700 dark:text-green-400",
    Icon: CheckCircle2,
  },
  info: {
    badge: "bg-ember-deep/15 text-ember-deep",
    iconColor: "text-ember-deep",
    Icon: Info,
  },
  warning: {
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
    iconColor: "text-amber-700 dark:text-amber-400",
    Icon: AlertTriangle,
  },
  error: {
    badge: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
    iconColor: "text-red-700 dark:text-red-400",
    Icon: XCircle,
  },
};

function getEntityHref(entityType: string | null): string | null {
  switch (entityType) {
    case "transaction":
    case "category":
    case "budget":
      return "/expenses";
    case "savings_goal":
    case "financial_goal":
      return "/savings";
    case "recurring_transaction":
      return "/recurring";
    case "account":
      return "/accounts";
    case "ai_credit_account":
      return "/tools/ai-usage";
    case "debt":
      return "/debts";
    default:
      return null;
  }
}

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoDate).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function NotificationCenter() {
  const router = useRouter();
  const { notifications, unreadCount } = useNotificationStore();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void refreshNotifications();
    }
  }

  async function handleNotificationClick(item: AppNotification) {
    if (!item.is_read) {
      await markNotificationRead(item.id);
    }
    const href = getEntityHref(item.related_entity_type);
    if (href) {
      setOpen(false);
      router.push(href);
    }
  }

  const visible = filter === "unread" ? notifications.filter((n) => !n.is_read) : notifications;
  const hasRead = notifications.some((n) => n.is_read);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        title="Notifications"
        aria-expanded={open}
        className={`relative grid size-9 place-items-center border transition-colors ${
          open
            ? "border-ember-deep bg-ember-deep/10 text-ember-deep"
            : "border-ink/15 hover:border-ink/40 dark:border-white/15 dark:hover:border-white/35"
        }`}
      >
        <Bell className="size-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center bg-ember-deep px-1 text-[0.55rem] font-bold leading-4 text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="fixed inset-x-3 top-18 z-50 border border-ink/20 bg-paper shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 dark:border-white/15 dark:bg-[#211b17]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ink/10 px-4 py-3 dark:border-white/10">
            <div>
              <p className="text-[0.58rem] font-bold uppercase tracking-[0.16em] text-ember-deep">
                Activity & Alerts
              </p>
              <h2 className="font-display text-lg font-bold leading-tight">Notifications</h2>
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllNotificationsRead()}
                  className="inline-flex items-center gap-1 border border-ink/15 px-2 py-1 text-[0.58rem] font-bold uppercase tracking-[0.1em] text-ink-soft hover:border-ember-deep hover:text-ember-deep dark:border-white/15 dark:text-[#cfc2af]"
                >
                  <Check className="size-3" />
                  Mark read
                </button>
              )}
              {hasRead && (
                <button
                  type="button"
                  onClick={() => void clearReadNotifications()}
                  title="Clear read notifications"
                  className="inline-flex items-center gap-1 border border-ink/15 px-2 py-1 text-[0.58rem] font-bold uppercase tracking-[0.1em] text-ink-soft hover:border-red-500/40 hover:text-red-600 dark:border-white/15 dark:text-[#cfc2af]"
                >
                  <Trash2 className="size-3" />
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex border-b border-ink/10 px-4 py-2 text-[0.62rem] font-bold uppercase tracking-[0.12em] dark:border-white/10">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`mr-4 pb-1 ${
                filter === "all"
                  ? "border-b-2 border-ember-deep text-ink dark:text-white"
                  : "text-ink-soft dark:text-[#cfc2af]"
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={`pb-1 ${
                filter === "unread"
                  ? "border-b-2 border-ember-deep text-ink dark:text-white"
                  : "text-ink-soft dark:text-[#cfc2af]"
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-ink/10 dark:divide-white/10">
            {visible.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs font-semibold text-ink-soft dark:text-[#cfc2af]">
                  {filter === "unread" ? "No unread notifications." : "You're all caught up."}
                </p>
              </div>
            ) : (
              visible.map((item) => {
                const meta = TYPE_META[item.type] ?? TYPE_META.info;
                const Icon = meta.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleNotificationClick(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/5 dark:hover:bg-white/5 ${
                      item.is_read ? "opacity-75" : "bg-cream/60 dark:bg-[#17120f]/70"
                    }`}
                  >
                    <Icon className={`mt-0.5 size-4 shrink-0 ${meta.iconColor}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold">{item.title}</p>
                        <span className="shrink-0 text-[0.6rem] text-ink-soft dark:text-[#cfc2af]">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-soft dark:text-[#cfc2af]">
                        {item.message}
                      </p>
                    </div>
                    {!item.is_read && (
                      <span
                        className="mt-1.5 size-2 shrink-0 rounded-full bg-ember-deep"
                        aria-label="Unread"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
