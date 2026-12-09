import { ESTIMATED_DELIVERY_MINUTES } from "../inbox/raiseOrder";
import type { DeliveryOrder } from "../inbox/pendingOrders";
import { todayDateKey, type DateRange } from "./aggregate";

export type DeliveryIndicators = {
  // Orders closed in the range that have both an assignment and a close time.
  delivered: number;
  onTimePercent: number | null;
  averageMinutes: number | null;
  // Customers who ordered in the range, and how many of them had ordered
  // at least once before (in the range or earlier).
  customers: number;
  repeatPercent: number | null;
  // Orders in the range given to a driver who already had one in progress.
  doubleAssignments: number;
};

function dayKeyOf(iso: string | null | undefined) {
  if (!iso) return null;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : todayDateKey(new Date(time));
}

function within(iso: string | null | undefined, range: DateRange) {
  const key = dayKeyOf(iso);
  return key != null && key >= range.start && key <= range.end;
}

function customerKey(order: DeliveryOrder) {
  const key = (order.customerPhone ?? "").replace(/\D/g, "").slice(-10);
  return key.length === 10 ? key : null;
}

function percent(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export function deliveryIndicators(
  orders: readonly DeliveryOrder[],
  range: DateRange,
  onTimeMinutes = ESTIMATED_DELIVERY_MINUTES,
): DeliveryIndicators {
  const durations: number[] = [];
  for (const order of orders) {
    const assignedAt = order.assignedDriver?.assignedAt;
    if (!assignedAt || !order.closedAt || !within(order.closedAt, range)) {
      continue;
    }
    const minutes =
      (Date.parse(order.closedAt) - Date.parse(assignedAt)) / 60_000;
    if (Number.isFinite(minutes) && minutes >= 0) durations.push(minutes);
  }
  const onTime = durations.filter((minutes) => minutes <= onTimeMinutes).length;

  const firstOrderAt = new Map<string, string>();
  const ordersInRange = new Map<string, number>();
  for (const order of orders) {
    const key = customerKey(order);
    if (!key) continue;
    const first = firstOrderAt.get(key);
    if (!first || order.createdAt < first)
      firstOrderAt.set(key, order.createdAt);
    if (within(order.createdAt, range)) {
      ordersInRange.set(key, (ordersInRange.get(key) ?? 0) + 1);
    }
  }
  let repeat = 0;
  for (const [key, count] of ordersInRange) {
    const before = !within(firstOrderAt.get(key), range);
    if (count > 1 || before) repeat += 1;
  }

  return {
    delivered: durations.length,
    onTimePercent: percent(onTime, durations.length),
    averageMinutes: durations.length
      ? Math.round(
          durations.reduce((sum, minutes) => sum + minutes, 0) /
            durations.length,
        )
      : null,
    customers: ordersInRange.size,
    repeatPercent: percent(repeat, ordersInRange.size),
    doubleAssignments: orders.filter(
      (order) =>
        Boolean(order.assignmentReason) &&
        within(order.assignedDriver?.assignedAt, range),
    ).length,
  };
}
