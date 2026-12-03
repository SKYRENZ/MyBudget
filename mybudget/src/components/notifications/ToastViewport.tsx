"use client";

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { dismissToast, useNotificationStore } from "@/lib/notifications";
import type { NotificationType } from "@/lib/database-types";

const TYPE_STYLES: Record<
  NotificationType,
  { border: string; iconColor: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    border: "border-l-green-600 dark:border-l-green-400",
    iconColor: "text-green-700 dark:text-green-400",
    Icon: CheckCircle2,
  },
  info: {
    border: "border-l-ember-deep",
    iconColor: "text-ember-deep",
    Icon: Info,
  },
  warning: {
    border: "border-l-amber-600 dark:border-l-amber-400",
    iconColor: "text-amber-700 dark:text-amber-400",
    Icon: AlertTriangle,
  },
  error: {
    border: "border-l-red-600 dark:border-l-red-400",
    iconColor: "text-red-700 dark:text-red-400",
    Icon: XCircle,
  },
};

export function ToastViewport() {
  const { toasts } = useNotificationStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 bottom-20 z-[100] flex flex-col gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-96"
    >
      {toasts.map((item) => {
        const style = TYPE_STYLES[item.type] ?? TYPE_STYLES.info;
        const Icon = style.Icon;

        return (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex items-start gap-3 border border-l-4 border-ink/20 bg-paper px-3.5 py-3 text-ink shadow-xl dark:border-white/15 dark:bg-[#211b17] dark:text-[#f7eddd] ${style.border}`}
          >
            <Icon className={`mt-0.5 size-4 shrink-0 ${style.iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold leading-snug">{item.title}</p>
              {item.message && (
                <p className="mt-0.5 text-xs leading-relaxed text-ink-soft dark:text-[#cfc2af]">
                  {item.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Dismiss notification"
              className="grid size-6 shrink-0 place-items-center text-ink-soft hover:text-ink dark:text-[#cfc2af] dark:hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
