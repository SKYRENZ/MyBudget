export function clearLegacyAuthStorage() {
  if (typeof window === "undefined") return;
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

let pendingSessionRefresh: Promise<boolean> | null = null;

async function refreshSessionOnce(): Promise<boolean> {
  if (!pendingSessionRefresh) {
    pendingSessionRefresh = fetch("/api/auth/session", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json().catch(() => null)) as { authenticated?: boolean } | null;
        return Boolean(data?.authenticated);
      })
      .catch(() => false)
      .finally(() => {
        pendingSessionRefresh = null;
      });
  }
  return pendingSessionRefresh;
}

async function authorizedFetch(path: string, init?: RequestInit, hasRetried = false) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 401) {
      if (!hasRetried && path !== "/api/auth/session") {
        const refreshed = await refreshSessionOnce();
        if (refreshed) {
          return authorizedFetch(path, init, true);
        }
      }
      if (
        typeof window !== "undefined" &&
        window.location.pathname !== "/auth" &&
        window.location.pathname !== "/"
      ) {
        window.location.replace("/auth");
      }
      throw new Error(body?.error ?? "Please sign in to access your budget");
    }
    throw new Error(body?.error ?? `Request failed with status ${response.status}`);
  }

  return response.status === 204 ? null : response.json();
}

export const api = {
  auth: {
    session: () =>
      authorizedFetch("/api/auth/session") as Promise<{
        authenticated: boolean;
        user: { id: string; username: string } | null;
      }>,
    logout: () => authorizedFetch("/api/auth/logout", { method: "POST" }),
  },
  account: {
    update: (body: { username?: string; full_name?: string }) =>
      authorizedFetch("/api/account", { method: "PUT", body: JSON.stringify(body) }) as Promise<{
        id: string;
        username: string;
        full_name: string | null;
      }>,
    changePassword: (body: {
      currentPassword: string;
      newPassword: string;
      confirmPassword: string;
    }) =>
      authorizedFetch("/api/account/password", {
        method: "POST",
        body: JSON.stringify(body),
      }) as Promise<{ ok: boolean; message: string }>,
  },
  profile: {
    get: () =>
      authorizedFetch("/api/profile") as Promise<{
        id: string;
        full_name: string | null;
        username: string | null;
        is_new_user?: number | boolean | null;
        hide_amounts?: boolean;
        overspending_protection?: boolean;
        hide_dashboard?: boolean;
        hide_category_budgets?: boolean;
        hide_transactions?: boolean;
        hide_accounts?: boolean;
        hide_goals_savings?: boolean;
        hide_reports?: boolean;
        role?: "admin" | "user";
        ai_tracker_enabled?: boolean;
        developer_tools_enabled?: boolean;
        beta_features_enabled?: boolean;
      }>,
    update: (body: {
      full_name?: string;
      is_new_user?: number;
      hide_amounts?: boolean;
      overspending_protection?: boolean;
      hide_dashboard?: boolean;
      hide_category_budgets?: boolean;
      hide_transactions?: boolean;
      hide_accounts?: boolean;
      hide_goals_savings?: boolean;
      hide_reports?: boolean;
      ai_tracker_enabled?: boolean;
      developer_tools_enabled?: boolean;
      beta_features_enabled?: boolean;
    }) =>
      authorizedFetch("/api/profile", { method: "PUT", body: JSON.stringify(body) }),
  },
  preferences: {
    get: () =>
      authorizedFetch("/api/preferences") as Promise<{
        preferences: {
          expenseLayout?: "transactions_first" | "categories_first";
          transactionDisplay?: "pagination" | "infinite";
          categoryIndicatorStyle?: "bar_dot" | "bar" | "dot" | "minimal";
          dateFormat?: "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD" | "MMM D";
          budgetBehavior?: "carry_forward" | "manual";
          pageSize?: 10 | 25 | 50 | 100;
          defaultSort?: "date_desc" | "date_asc" | "amount_desc" | "amount_asc";
          defaultCategorySort?:
            | "manual"
            | "spent_desc"
            | "spent_asc"
            | "remaining_desc"
            | "remaining_asc"
            | "name_asc"
            | "name_desc";
          defaultAmountVisibility?: "show" | "hide";
          autoHideOnStartup?: boolean;
          transactionInteraction?: "floating" | "inline";
          lastSeenVersion?: string;
        };
      }>,
    update: (body: {
      expenseLayout?: "transactions_first" | "categories_first";
      transactionDisplay?: "pagination" | "infinite";
      categoryIndicatorStyle?: "bar_dot" | "bar" | "dot" | "minimal";
      dateFormat?: "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD" | "MMM D";
      budgetBehavior?: "carry_forward" | "manual";
      pageSize?: 10 | 25 | 50 | 100;
      defaultSort?: "date_desc" | "date_asc" | "amount_desc" | "amount_asc";
      defaultCategorySort?:
        | "manual"
        | "spent_desc"
        | "spent_asc"
        | "remaining_desc"
        | "remaining_asc"
        | "name_asc"
        | "name_desc";
      defaultAmountVisibility?: "show" | "hide";
      autoHideOnStartup?: boolean;
      transactionInteraction?: "floating" | "inline";
      lastSeenVersion?: string;
    }) =>
      authorizedFetch("/api/preferences", { method: "PUT", body: JSON.stringify(body) }),
  },
  dashboard: (month?: number, year?: number) => {
    const params = new URLSearchParams();
    if (month) params.set("month", String(month));
    if (year) params.set("year", String(year));
    return authorizedFetch(`/api/dashboard${params.size ? `?${params}` : ""}`);
  },
  accounts: {
    list: () => authorizedFetch("/api/accounts"),
    create: (body: unknown) => authorizedFetch("/api/accounts", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: unknown) => authorizedFetch(`/api/accounts/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    delete: (id: string) => authorizedFetch(`/api/accounts/${id}`, { method: "DELETE" }),
    transfer: (body: unknown) => authorizedFetch("/api/transfers", { method: "POST", body: JSON.stringify(body) }),
  },
  categories: {
    list: () => authorizedFetch("/api/categories"),
    create: (body: unknown) => authorizedFetch("/api/categories", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: unknown) => authorizedFetch(`/api/categories/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    reorder: (items: Array<{ id: string; sort_order: number; is_pinned: boolean }>) =>
      authorizedFetch("/api/categories/reorder", {
        method: "PUT",
        body: JSON.stringify({ items }),
      }) as Promise<{ updated: number }>,
  },
  transactions: {
    list: () => authorizedFetch("/api/transactions"),
    query: (params: {
      page?: number;
      pageSize?: number;
      search?: string;
      startDate?: string;
      endDate?: string;
      categoryId?: string;
      accountId?: string;
      type?: string;
      sort?: string;
    }) => {
      const searchParams = new URLSearchParams({ paginated: "1" });
      if (params.page) searchParams.set("page", String(params.page));
      if (params.pageSize) searchParams.set("pageSize", String(params.pageSize));
      if (params.search) searchParams.set("search", params.search);
      if (params.startDate) searchParams.set("startDate", params.startDate);
      if (params.endDate) searchParams.set("endDate", params.endDate);
      if (params.categoryId) searchParams.set("categoryId", params.categoryId);
      if (params.accountId) searchParams.set("accountId", params.accountId);
      if (params.type) searchParams.set("type", params.type);
      if (params.sort) searchParams.set("sort", params.sort);
      return authorizedFetch(`/api/transactions?${searchParams}`) as Promise<{
        items: import("@/lib/database-types").Transaction[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>;
    },
    create: (body: unknown) => authorizedFetch("/api/transactions", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: unknown) => authorizedFetch(`/api/transactions/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    delete: (id: string) => authorizedFetch(`/api/transactions/${id}`, { method: "DELETE" }),
  },
  recurringTransactions: {
    list: (status?: string) => {
      const params = status ? `?status=${status}` : "";
      return authorizedFetch(`/api/recurring-transactions${params}`) as Promise<import("@/lib/database-types").RecurringTransaction[]>;
    },
    get: (id: string) => authorizedFetch(`/api/recurring-transactions/${id}`) as Promise<import("@/lib/database-types").RecurringTransaction>,
    create: (body: unknown) => authorizedFetch("/api/recurring-transactions", { method: "POST", body: JSON.stringify(body) }) as Promise<import("@/lib/database-types").RecurringTransaction>,
    update: (id: string, body: unknown) => authorizedFetch(`/api/recurring-transactions/${id}`, { method: "PUT", body: JSON.stringify(body) }) as Promise<import("@/lib/database-types").RecurringTransaction>,
    delete: (id: string) => authorizedFetch(`/api/recurring-transactions/${id}`, { method: "DELETE" }),
    pause: (id: string) => authorizedFetch(`/api/recurring-transactions/${id}`, { method: "PUT", body: JSON.stringify({ status: "paused" }) }),
    resume: (id: string) => authorizedFetch(`/api/recurring-transactions/${id}`, { method: "PUT", body: JSON.stringify({ status: "active" }) }),
    process: () =>
      authorizedFetch("/api/recurring-transactions/process", { method: "POST" }) as Promise<{
        generated: number;
        skipped: number;
        skippedLogs: import("@/lib/database-types").RecurringTransactionLog[];
      }>,
    logs: (unreadOnly = false) =>
      authorizedFetch(`/api/recurring-transactions/logs${unreadOnly ? "?unread=1" : ""}`) as Promise<
        import("@/lib/database-types").RecurringTransactionLog[]
      >,
    acknowledgeLogs: (ids?: string[]) =>
      authorizedFetch("/api/recurring-transactions/logs", {
        method: "PATCH",
        body: JSON.stringify(ids ? { ids } : { all: true }),
      }) as Promise<{ ok: boolean }>,
  },
  savingsGoals: {
    list: () => authorizedFetch("/api/savings-goals"),
    create: (body: unknown) => authorizedFetch("/api/savings-goals", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: unknown) => authorizedFetch(`/api/savings-goals/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    delete: (id: string) => authorizedFetch(`/api/savings-goals/${id}`, { method: "DELETE" }),
  },
  savingsContributions: {
    create: (body: unknown) => authorizedFetch("/api/savings-contributions", { method: "POST", body: JSON.stringify(body) }),
  },
  financialGoals: {
    list: () => authorizedFetch("/api/financial-goals"),
    create: (body: unknown) => authorizedFetch("/api/financial-goals", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: unknown) => authorizedFetch(`/api/financial-goals/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    contribute: (id: string, body: unknown) => authorizedFetch(`/api/financial-goals/${id}/contribute`, { method: "POST", body: JSON.stringify(body) }),
    delete: (id: string) => authorizedFetch(`/api/financial-goals/${id}`, { method: "DELETE" }),
  },
  budgets: {
    create: (body: unknown) => authorizedFetch("/api/budgets", { method: "POST", body: JSON.stringify(body) }),
    list: (month?: number, year?: number) => {
      const params = new URLSearchParams();
      if (month) params.set("month", String(month));
      if (year) params.set("year", String(year));
      return authorizedFetch(`/api/budgets${params.size ? `?${params}` : ""}`);
    },
  },
  aiUsage: {
    list: () =>
      authorizedFetch("/api/ai-usage") as Promise<
        import("@/lib/database-types").AiCreditAccount[]
      >,
    query: (params: {
      page?: number;
      pageSize?: number;
      provider?: string;
      range?: import("@/lib/ai-usage").AiTimelineRange;
      today?: string;
    }) => {
      const qs = new URLSearchParams({ paginated: "1" });
      if (params.page) qs.set("page", String(params.page));
      if (params.pageSize) qs.set("pageSize", String(params.pageSize));
      if (params.provider) qs.set("provider", params.provider);
      if (params.range) qs.set("range", params.range);
      if (params.today) qs.set("today", params.today);
      return authorizedFetch(`/api/ai-usage?${qs.toString()}`) as Promise<{
        items: import("@/lib/database-types").AiCreditAccount[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>;
    },
    create: (body: {
      provider_name: string;
      account_email: string;
      exhausted_date: string;
      reset_cycle_days: number;
      notes?: string | null;
    }) =>
      authorizedFetch("/api/ai-usage", {
        method: "POST",
        body: JSON.stringify(body),
      }) as Promise<import("@/lib/database-types").AiCreditAccount>,
    update: (
      id: string,
      body: Partial<{
        provider_name: string;
        account_email: string;
        exhausted_date: string;
        reset_cycle_days: number;
        notes: string | null;
      }>,
    ) =>
      authorizedFetch(`/api/ai-usage/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }) as Promise<import("@/lib/database-types").AiCreditAccount>,
    delete: (id: string) =>
      authorizedFetch(`/api/ai-usage/${id}`, { method: "DELETE" }) as Promise<{ ok: boolean }>,
  },
  notifications: {
    list: () =>
      authorizedFetch("/api/notifications") as Promise<{
        notifications: import("@/lib/database-types").AppNotification[];
        unreadCount: number;
        tableMissing?: boolean;
      }>,
    create: (body: {
      title: string;
      message: string;
      type?: import("@/lib/database-types").NotificationType;
      related_entity_type?: string | null;
      related_entity_id?: string | null;
      event_key?: string | null;
    }) =>
      authorizedFetch("/api/notifications", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    markRead: (ids?: string[]) =>
      authorizedFetch("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify(ids ? { ids } : { all: true }),
      }) as Promise<{ ok: boolean }>,
    clear: (opts?: { id?: string; readOnly?: boolean }) => {
      const params = new URLSearchParams();
      if (opts?.id) params.set("id", opts.id);
      if (opts?.readOnly) params.set("readOnly", "1");
      return authorizedFetch(`/api/notifications${params.size ? `?${params}` : ""}`, {
        method: "DELETE",
      }) as Promise<{ ok: boolean }>;
    },
    evaluate: () =>
      authorizedFetch("/api/notifications/evaluate", { method: "POST" }) as Promise<{
        created: number;
      }>,
    updatePayment: (
      debtId: string,
      paymentId: string,
      body: {
        amount?: number;
        payment_date?: string;
        account_id?: string | null;
        notes?: string | null;
      },
    ) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }) as Promise<{
        debt: import("@/lib/database-types").Debt;
        payment: import("@/lib/database-types").DebtPayment;
        completed: boolean;
      }>,
    deletePayment: (debtId: string, paymentId: string) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "DELETE",
      }) as Promise<{ ok: boolean }>,
  },
  debts: {
    list: () =>
      authorizedFetch("/api/debts") as Promise<{
        debts: import("@/lib/database-types").Debt[];
        payments: import("@/lib/database-types").DebtPayment[];
        tableMissing?: boolean;
      }>,
    create: (body: {
      name: string;
      debt_type: import("@/lib/database-types").DebtType;
      provider: string;
      original_amount: number;
      current_balance?: number;
      interest_rate?: number | null;
      monthly_due: number;
      due_day: number;
      start_date: string;
      end_date?: string | null;
      payment_account_id?: string | null;
      notes?: string | null;
    }) =>
      authorizedFetch("/api/debts", {
        method: "POST",
        body: JSON.stringify(body),
      }) as Promise<import("@/lib/database-types").Debt>,
    update: (
      id: string,
      body: Partial<{
        name: string;
        debt_type: import("@/lib/database-types").DebtType;
        provider: string;
        original_amount: number;
        current_balance: number;
        interest_rate: number | null;
        monthly_due: number;
        due_day: number;
        start_date: string;
        end_date: string | null;
        payment_account_id: string | null;
        notes: string | null;
        is_active: boolean;
      }>,
    ) =>
      authorizedFetch(`/api/debts/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }) as Promise<import("@/lib/database-types").Debt>,
    delete: (id: string) =>
      authorizedFetch(`/api/debts/${id}`, { method: "DELETE" }) as Promise<{ ok: boolean }>,
    recordPayment: (
      id: string,
      body: {
        amount: number;
        payment_date: string;
        due_date?: string | null;
        status?: Exclude<import("@/lib/database-types").DebtPaymentStatus, "pending">;
        extra_payment_mode?: import("@/lib/database-types").ExtraPaymentMode | null;
        account_id?: string | null;
        notes?: string | null;
      },
    ) =>
      authorizedFetch(`/api/debts/${id}/pay`, {
        method: "POST",
        body: JSON.stringify(body),
      }) as Promise<{
        debt: import("@/lib/database-types").Debt;
        payment: import("@/lib/database-types").DebtPayment;
        completed: boolean;
      }>,
    updatePayment: (
      debtId: string,
      paymentId: string,
      body: {
        amount?: number;
        payment_date?: string;
        account_id?: string | null;
        notes?: string | null;
      },
    ) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }) as Promise<{
        debt: import("@/lib/database-types").Debt;
        payment: import("@/lib/database-types").DebtPayment;
        completed: boolean;
      }>,
    deletePayment: (debtId: string, paymentId: string) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "DELETE",
      }) as Promise<{ ok: boolean }>,
  },
  backup: {
    download: async (localSettings?: Record<string, unknown>) => {
      const response = await fetch("/api/backup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ local_settings: localSettings }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => null);
        throw new Error(err?.error || "Failed to create backup.");
      }
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `mybudget-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = await response.blob();
      return { blob, filename };
    },
    restore: (body: {
      backup: unknown;
      mode: "merge" | "replace";
      conflictStrategy?: "skip" | "merge" | "rename";
      confirmation?: string;
    }) =>
      authorizedFetch("/api/backup/restore", {
        method: "POST",
        body: JSON.stringify(body),
      }) as Promise<{
        ok: boolean;
        mode: "merge" | "replace";
        restored: Record<string, number>;
        skipped: Record<string, number>;
        settings?: {
          preferences?: Record<string, unknown>;
          privacy?: Record<string, boolean>;
          local_settings?: Record<string, unknown> | null;
        };
      }>,
    updatePayment: (
      debtId: string,
      paymentId: string,
      body: {
        amount?: number;
        payment_date?: string;
        account_id?: string | null;
        notes?: string | null;
      },
    ) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }) as Promise<{
        debt: import("@/lib/database-types").Debt;
        payment: import("@/lib/database-types").DebtPayment;
        completed: boolean;
      }>,
    deletePayment: (debtId: string, paymentId: string) =>
      authorizedFetch(`/api/debts/${debtId}/payments/${paymentId}`, {
        method: "DELETE",
      }) as Promise<{ ok: boolean }>,
  },
};
