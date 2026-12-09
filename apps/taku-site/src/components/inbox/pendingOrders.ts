import { getWorkspaceSession } from "../../lib/auth";
import { digitsPhone } from "./helpers";
import { enqueueOrderSync } from "./orderOutbox";
import type { RaiseOrderTotals } from "./raiseOrder";

export const ORDERS_STORAGE_KEY = "MOJARRERIA_TAKU_DELIVERY_ORDERS";
// v4 adds workspaceId, updatedAt, closedAt, assignmentReason, createdHere.
// Older items stay readable; the sync layer fills those fields in.
export const ORDERS_STORAGE_VERSION = 4;
export const ORDER_TIME_ZONE = "America/Mexico_City";
export const ORDERS_CHANGED_EVENT = "mojarreria-orders-changed";

export type DeliveryPayment = "efectivo" | "transferencia";
export type DeliveryOrderStatus = "open" | "closed";

export type DeliveryOrder = RaiseOrderTotals & {
  id: string;
  createdAt: string;
  payment: DeliveryPayment;
  latitude?: number | null;
  longitude?: number | null;
  customerPhone?: string | null;
  customerConversationId?: string | null;
  whatsappAccountId?: string | null;
  status?: DeliveryOrderStatus | null;
  dailyListedAt?: string | null;
  dayKey?: string | null;
  assignedDriver?: {
    phone: string;
    name: string | null;
    assignedAt: string;
  } | null;
  ownerAlertStepsSent?: number[] | null;
  workspaceId?: string | null;
  // Client clock of the last local change; last write wins on sync.
  updatedAt?: string | null;
  closedAt?: string | null;
  // Why this driver got the order while already carrying another one.
  assignmentReason?: string | null;
  // Local only. False for orders that came from another device, so only the
  // device that raised an order sends its overdue alerts.
  createdHere?: boolean;
};

type OrdersPayload = {
  version: number;
  items: DeliveryOrder[];
};

function canUseStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function currentOrdersWorkspaceId() {
  return getWorkspaceSession()?.currentWorkspace.id ?? null;
}

export function todayOrderKey(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ORDER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function readPayload(): OrdersPayload {
  if (!canUseStorage()) return { version: ORDERS_STORAGE_VERSION, items: [] };
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return { version: ORDERS_STORAGE_VERSION, items: [] };
    const parsed = JSON.parse(raw) as Partial<OrdersPayload>;
    if (!Array.isArray(parsed.items)) {
      return { version: ORDERS_STORAGE_VERSION, items: [] };
    }
    return {
      version: ORDERS_STORAGE_VERSION,
      items: parsed.items,
    };
  } catch {
    return { version: ORDERS_STORAGE_VERSION, items: [] };
  }
}

function writePayload(items: DeliveryOrder[]) {
  if (!canUseStorage()) return;
  const payload: OrdersPayload = {
    version: ORDERS_STORAGE_VERSION,
    items,
  };
  window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(payload));
  window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));
}

// Every stored order, any workspace. Writes go through this so switching
// workspace never drops another workspace's orders.
export function readAllDeliveryOrders() {
  return readPayload().items;
}

// Replaces the stored list without queueing a sync (used by the sync layer).
export function writeAllDeliveryOrders(items: DeliveryOrder[]) {
  writePayload(items);
}

// Stamps the changed orders, saves them locally, then queues them for sync.
function commitOrders(changed: DeliveryOrder[]) {
  const stamp = new Date().toISOString();
  const workspaceId = currentOrdersWorkspaceId();
  const stamped = changed.map((order) => ({
    ...order,
    workspaceId: order.workspaceId ?? workspaceId,
    updatedAt: stamp,
  }));
  const byId = new Map(stamped.map((order) => [order.id, order]));
  const existing = readAllDeliveryOrders();
  const kept = existing.map((order) => byId.get(order.id) ?? order);
  const added = stamped.filter(
    (order) => !existing.some((item) => item.id === order.id),
  );
  writePayload([...added, ...kept]);
  enqueueOrderSync(stamped.map((order) => order.id));
  return stamped;
}

export function isOrderInWorkspace(
  order: DeliveryOrder,
  workspaceId: string | null,
) {
  return (
    !workspaceId || !order.workspaceId || order.workspaceId === workspaceId
  );
}

export function listDeliveryOrders() {
  const workspaceId = currentOrdersWorkspaceId();
  return readAllDeliveryOrders().filter((order) =>
    isOrderInWorkspace(order, workspaceId),
  );
}

export function listTodayOrders(now = new Date()) {
  const dayKey = todayOrderKey(now);
  return listDeliveryOrders().filter(
    (item) => item.dailyListedAt && item.dayKey === dayKey,
  );
}

export function latestUnassignedOrder() {
  return listDeliveryOrders().find((item) => !item.assignedDriver) ?? null;
}

export function savePendingOrder(input: {
  totals: RaiseOrderTotals;
  payment: DeliveryPayment;
  latitude?: number | null;
  longitude?: number | null;
  customerPhone?: string | null;
  customerConversationId?: string | null;
  whatsappAccountId?: string | null;
}) {
  const order: DeliveryOrder = {
    ...input.totals,
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `order:${Date.now()}`,
    createdAt: new Date().toISOString(),
    payment: input.payment,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    customerPhone: digitsPhone(input.customerPhone ?? "") || null,
    customerConversationId: input.customerConversationId ?? null,
    whatsappAccountId: input.whatsappAccountId ?? null,
    status: "open",
    dailyListedAt: null,
    dayKey: null,
    assignedDriver: null,
    createdHere: true,
  };
  return commitOrders([order])[0] as DeliveryOrder;
}

function replaceOrder(order: DeliveryOrder) {
  return commitOrders([order])[0] as DeliveryOrder;
}

// Open orders already assigned to this driver (phones compared by their last
// 10 digits, so country code and the mobile "1" do not matter).
export function driverOpenOrders(
  orders: readonly DeliveryOrder[],
  driverPhone: string,
) {
  const key = digitsPhone(driverPhone).slice(-10);
  if (key.length < 10) return [];
  return orders.filter(
    (order) =>
      orderStatus(order) === "open" &&
      digitsPhone(order.assignedDriver?.phone ?? "").slice(-10) === key,
  );
}

export function assignLatestOrder(
  driver: {
    phone: string;
    name?: string | null;
  },
  reason?: string | null,
) {
  const target = listDeliveryOrders().find((item) => !item.assignedDriver);
  if (!target) return null;
  return replaceOrder({
    ...target,
    assignedDriver: {
      phone: driver.phone,
      name: driver.name?.trim() || null,
      assignedAt: new Date().toISOString(),
    },
    assignmentReason: reason?.trim() || null,
  });
}

export function orderStatus(order: DeliveryOrder): DeliveryOrderStatus {
  return order.status === "closed" ? "closed" : "open";
}

export function activeOrderCustomerKeys(orders: DeliveryOrder[]) {
  const keys = new Set<string>();
  for (const order of orders) {
    if (orderStatus(order) !== "open") continue;
    const key = digitsPhone(order.customerPhone ?? "").slice(-10);
    if (key.length === 10) keys.add(key);
  }
  return keys;
}

export function phoneHasActiveOrder(
  phone: string | null | undefined,
  keys: Set<string>,
) {
  const key = digitsPhone(phone ?? "").slice(-10);
  return key.length === 10 && keys.has(key);
}

export function listOrdersByStatus() {
  return [...listDeliveryOrders()].sort((left, right) => {
    const status =
      Number(orderStatus(left) === "closed") -
      Number(orderStatus(right) === "closed");
    if (status !== 0) return status;
    const leftStamp =
      left.dailyListedAt ?? left.assignedDriver?.assignedAt ?? left.createdAt;
    const rightStamp =
      right.dailyListedAt ??
      right.assignedDriver?.assignedAt ??
      right.createdAt;
    return rightStamp.localeCompare(leftStamp);
  });
}

export function closeDeliveryOrder(orderId: string) {
  const current = listDeliveryOrders().find((item) => item.id === orderId);
  if (!current) return null;
  return replaceOrder({
    ...current,
    status: "closed",
    closedAt: current.closedAt ?? new Date().toISOString(),
  });
}

export function orderNumber(phone?: string | null) {
  const digits = digitsPhone(phone ?? "");
  if (digits.length < 4) return digits || null;
  return digits.slice(-4);
}

export function recordOwnerAlertSteps(orderId: string, steps: number[]) {
  const current = listDeliveryOrders().find((item) => item.id === orderId);
  if (!current || steps.length === 0) return current ?? null;
  const sent = new Set(current.ownerAlertStepsSent ?? []);
  let changed = false;
  for (const step of steps) {
    if (!sent.has(step)) {
      sent.add(step);
      changed = true;
    }
  }
  if (!changed) return current;
  return replaceOrder({
    ...current,
    ownerAlertStepsSent: [...sent].sort((left, right) => left - right),
  });
}

export function clearOwnerAlertSteps(orderId: string, steps: number[]) {
  const current = listDeliveryOrders().find((item) => item.id === orderId);
  if (!current || steps.length === 0) return current ?? null;
  const remove = new Set(steps);
  const next = (current.ownerAlertStepsSent ?? []).filter(
    (step) => !remove.has(step),
  );
  return replaceOrder({
    ...current,
    ownerAlertStepsSent: next,
  });
}

export function addOrderToToday(orderId: string, now = new Date()) {
  const current = listDeliveryOrders().find((item) => item.id === orderId);
  if (!current) return null;
  return replaceOrder({
    ...current,
    dailyListedAt: now.toISOString(),
    dayKey: todayOrderKey(now),
  });
}
