import assert from "node:assert/strict";
import test from "node:test";
import {
  deliveryOrderView,
  mergeDeliveryOrder,
  readDeliveryOrderInput,
} from "./deliveryOrders.js";

const base = {
  payment: "efectivo",
  kilometers: 5,
  mojarras: 2,
  empanadas: 1,
  extraKilometers: 1,
  delivery: 50,
  mojarraTotal: 300,
  empanadaTotal: 100,
  total: 450,
  customerPhone: "5219931234567",
  createdAt: "2026-12-09T18:00:00.000Z",
  updatedAt: "2026-12-09T18:00:00.000Z",
};

function read(body: unknown, id = "8f0c1c2e-0000-4000-8000-000000000001") {
  return readDeliveryOrderInput(body, {
    id,
    workspaceId: "ws_1",
    serverNow: "2026-12-09T18:00:01.000Z",
  });
}

test("accepts a browser order snapshot", () => {
  const result = read({
    ...base,
    assignedDriver: {
      phone: "5219930000000",
      name: "Juan",
      assignedAt: "2026-12-09T18:05:00.000Z",
    },
    assignmentReason: "  Va a la misma colonia  ",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.order.workspaceId, "ws_1");
  assert.equal(result.order.status, "open");
  assert.equal(result.order.assignmentReason, "Va a la misma colonia");
  assert.equal(result.order.assignedDriver?.name, "Juan");
  assert.equal("workspaceId" in deliveryOrderView(result.order), false);
});

test("rejects bad ids, payments, amounts and drivers", () => {
  assert.equal(read(base, "../etc").ok, false);
  assert.equal(read({ ...base, payment: "tarjeta" }).ok, false);
  assert.equal(read({ ...base, total: -1 }).ok, false);
  assert.equal(read({ ...base, updatedAt: "ayer" }).ok, false);
  assert.equal(read({ ...base, assignedDriver: { phone: "" } }).ok, false);
});

test("a closed order keeps closedAt only when the browser sent it", () => {
  const legacy = read({ ...base, status: "closed" });
  assert.equal(legacy.ok && legacy.order.closedAt, null);
  const closed = read({
    ...base,
    status: "closed",
    closedAt: "2026-12-09T18:40:00.000Z",
  });
  assert.equal(closed.ok && closed.order.closedAt, "2026-12-09T18:40:00.000Z");
});

test("last write wins and replays change nothing", () => {
  const first = read(base);
  const newer = read({
    ...base,
    status: "closed",
    updatedAt: "2026-12-09T18:30:00.000Z",
  });
  assert.ok(first.ok && newer.ok);
  if (!first.ok || !newer.ok) return;
  assert.equal(mergeDeliveryOrder(null, first.order).applied, true);
  const updated = mergeDeliveryOrder(first.order, newer.order);
  assert.equal(updated.applied, true);
  assert.equal(updated.order.status, "closed");
  const replay = mergeDeliveryOrder(updated.order, newer.order);
  assert.equal(replay.applied, false);
  const stale = mergeDeliveryOrder(updated.order, first.order);
  assert.equal(stale.applied, false);
  assert.equal(stale.order.status, "closed");
});
