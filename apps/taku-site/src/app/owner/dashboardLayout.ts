import { takuApi } from "@/lib/taku-api";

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

export type DashboardCardId = (typeof DASHBOARD_CARD_IDS)[number];

export type DashboardLayout = {
  order: DashboardCardId[];
  updatedAt: string;
};

const STORAGE_KEY = "MOJARRERIA_OWNER_DASHBOARD";
const STORAGE_VERSION = 1;

type Stored = {
  version: number;
  byUser: Record<string, Record<string, DashboardLayout>>;
};

function emptyStore(): Stored {
  return { version: STORAGE_VERSION, byUser: {} };
}

export function normalizeDashboardOrder(value: unknown): DashboardCardId[] {
  const allowed = new Set<string>(DASHBOARD_CARD_IDS);
  const seen = new Set<string>();
  const order: DashboardCardId[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== "string" || !allowed.has(item) || seen.has(item)) {
        continue;
      }
      seen.add(item);
      order.push(item as DashboardCardId);
    }
  }
  for (const id of DASHBOARD_CARD_IDS) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

export function placeCard(
  order: readonly string[],
  visible: readonly string[],
  id: string,
  index: number,
) {
  if (!visible.includes(id)) return normalizeDashboardOrder(order);
  const rest = visible.filter((item) => item !== id);
  const at = Math.max(0, Math.min(index, rest.length));
  const nextVisible = [...rest.slice(0, at), id, ...rest.slice(at)];
  let cursor = 0;
  return normalizeDashboardOrder(
    order.map((item) => {
      if (!visible.includes(item)) return item;
      const next = nextVisible[cursor];
      cursor += 1;
      return next ?? item;
    }),
  );
}

export function reorderCards(
  order: readonly string[],
  visible: readonly string[],
  fromId: string,
  toId: string,
) {
  const from = visible.indexOf(fromId);
  const to = visible.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return normalizeDashboardOrder(order);
  const nextVisible = visible.slice();
  const [item] = nextVisible.splice(from, 1);
  if (item) nextVisible.splice(to, 0, item);
  let cursor = 0;
  return normalizeDashboardOrder(
    order.map((id) => {
      if (!visible.includes(id)) return id;
      const next = nextVisible[cursor];
      cursor += 1;
      return next ?? id;
    }),
  );
}

// Cards fill columns left to right, so card i sits in column i % columns and
// row floor(i / columns). Each column then stacks its cards with no gaps, and
// the saved layout stays a plain order.
export function splitIntoColumns<T>(ids: readonly T[], columns: number): T[][] {
  const count = Math.max(1, Math.floor(columns));
  const result: T[][] = Array.from({ length: count }, () => []);
  ids.forEach((id, index) => {
    result[index % count]?.push(id);
  });
  return result;
}

export function slotIndex(
  column: number,
  row: number,
  columns: number,
  total: number,
) {
  if (total <= 0) return 0;
  const count = Math.max(1, Math.floor(columns));
  const col = Math.max(0, Math.min(column, count - 1));
  return Math.max(0, Math.min(Math.max(0, row) * count + col, total - 1));
}

function readStore(): Stored {
  if (typeof window === "undefined") return emptyStore();
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "",
    ) as Stored;
    if (parsed?.version !== STORAGE_VERSION || !parsed.byUser)
      return emptyStore();
    return parsed;
  } catch {
    return emptyStore();
  }
}

export function readDashboardLayout(userId: string, workspaceId: string) {
  const item = readStore().byUser[userId]?.[workspaceId];
  if (!item || typeof item.updatedAt !== "string") return null;
  return {
    order: normalizeDashboardOrder(item.order),
    updatedAt: item.updatedAt,
  };
}

export function writeDashboardLayout(
  userId: string,
  workspaceId: string,
  layout: DashboardLayout,
) {
  if (typeof window === "undefined") return;
  const store = readStore();
  const byWorkspace = store.byUser[userId] ?? {};
  byWorkspace[workspaceId] = layout;
  store.byUser[userId] = byWorkspace;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

type RemoteLayout = {
  order: string[] | null;
  updatedAt: string | null;
};

export async function fetchDashboardLayout() {
  const remote = await takuApi<RemoteLayout>("/dashboard-layout");
  if (!remote?.order || !remote.updatedAt) return null;
  return {
    order: normalizeDashboardOrder(remote.order),
    updatedAt: remote.updatedAt,
  };
}

export async function saveDashboardLayout(layout: DashboardLayout) {
  const saved = await takuApi<DashboardLayout>("/dashboard-layout", {
    method: "PUT",
    body: JSON.stringify(layout),
  });
  return {
    order: normalizeDashboardOrder(saved.order),
    updatedAt: saved.updatedAt,
  };
}
