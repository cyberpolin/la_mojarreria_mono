import type { DeliveryOrder } from "./pendingOrders";

function stampOf(order: DeliveryOrder) {
  return order.updatedAt ?? order.createdAt;
}

// Merges orders pulled from the server into local storage. Last write wins on
// updatedAt, so a newer local change still waiting in the outbox is kept.
// Orders new to this device are marked as not created here.
export function mergeServerOrders(
  local: readonly DeliveryOrder[],
  server: readonly DeliveryOrder[],
): { orders: DeliveryOrder[]; changed: boolean } {
  const byId = new Map(local.map((order) => [order.id, order]));
  let changed = false;
  for (const incoming of server) {
    const current = byId.get(incoming.id);
    if (!current) {
      byId.set(incoming.id, { ...incoming, createdHere: false });
      changed = true;
      continue;
    }
    if (stampOf(incoming) <= stampOf(current)) continue;
    byId.set(incoming.id, { ...incoming, createdHere: current.createdHere });
    changed = true;
  }
  const orders = [...byId.values()].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
  return { orders, changed };
}
