export const DASHBOARD_CARD_IDS = [
  "drivers",
  "automation",
  "messages",
  "users",
  "expenses",
  "ads",
  "facebook",
  "numbers",
  "menu",
] as const;

export type DashboardLayoutRecord = {
  order: string[];
  updatedAt: string;
};

export function normalizeDashboardOrder(value: unknown) {
  const allowed = new Set<string>(DASHBOARD_CARD_IDS);
  const seen = new Set<string>();
  const order: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== "string" || !allowed.has(item) || seen.has(item)) {
        continue;
      }
      seen.add(item);
      order.push(item);
    }
  }
  for (const id of DASHBOARD_CARD_IDS) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

export function layoutForWorkspace(
  layouts: Record<string, DashboardLayoutRecord> | undefined,
  workspaceId: string,
): DashboardLayoutRecord | null {
  const item = layouts?.[workspaceId];
  if (!item || typeof item.updatedAt !== "string") return null;
  return {
    order: normalizeDashboardOrder(item.order),
    updatedAt: item.updatedAt,
  };
}

export function applyDashboardLayout(params: {
  layouts: Record<string, DashboardLayoutRecord> | undefined;
  workspaceId: string;
  order: unknown;
  updatedAt: string;
}): {
  layouts: Record<string, DashboardLayoutRecord>;
  layout: DashboardLayoutRecord;
  applied: boolean;
} {
  const next: DashboardLayoutRecord = {
    order: normalizeDashboardOrder(params.order),
    updatedAt: params.updatedAt,
  };
  const current = layoutForWorkspace(params.layouts, params.workspaceId);
  if (current && current.updatedAt >= next.updatedAt) {
    return {
      layouts: params.layouts ?? {},
      layout: current,
      applied: false,
    };
  }
  return {
    layouts: {
      ...(params.layouts ?? {}),
      [params.workspaceId]: next,
    },
    layout: next,
    applied: true,
  };
}
