import assert from "node:assert/strict";
import test from "node:test";
import { mergeServerOrders } from "./orderMerge";
import { driverOpenOrders, type DeliveryOrder } from "./pendingOrders";

function order(overrides: Partial<DeliveryOrder>): DeliveryOrder {
  return {
    id: "order_1",
    createdAt: "2026-12-09T18:00:00.000Z",
    updatedAt: "2026-12-09T18:00:00.000Z",
    kilometers: 1,
    extraKilometers: 0,
    mojarras: 1,
    empanadas: 0,
    delivery: 40,
    mojarraTotal: 150,
    empanadaTotal: 0,
    total: 190,
    payment: "efectivo",
    status: "open",
    ...overrides,
  };
}

test("orders from another device are added and marked as not created here", () => {
  const merged = mergeServerOrders([], [order({ id: "remote" })]);
  assert.equal(merged.changed, true);
  assert.equal(merged.orders[0]?.createdHere, false);
});

test("last write wins: a newer local change survives an older server copy", () => {
  const local = order({
    status: "closed",
    updatedAt: "2026-12-09T18:30:00.000Z",
    createdHere: true,
  });
  const stale = mergeServerOrders([local], [order({})]);
  assert.equal(stale.changed, false);
  assert.equal(stale.orders[0]?.status, "closed");

  const newer = mergeServerOrders(
    [local],
    [
      order({
        status: "closed",
        updatedAt: "2026-12-09T18:45:00.000Z",
        assignmentReason: "x",
      }),
    ],
  );
  assert.equal(newer.changed, true);
  assert.equal(newer.orders[0]?.assignmentReason, "x");
  assert.equal(newer.orders[0]?.createdHere, true);
});

test("a driver's open orders match with or without the country code", () => {
  const orders = [
    order({
      id: "a",
      assignedDriver: {
        phone: "5219931234567",
        name: null,
        assignedAt: "2026-12-09T18:00:00.000Z",
      },
    }),
    order({
      id: "b",
      status: "closed",
      assignedDriver: {
        phone: "9931234567",
        name: null,
        assignedAt: "2026-12-09T17:00:00.000Z",
      },
    }),
    order({
      id: "c",
      assignedDriver: {
        phone: "5219930000000",
        name: null,
        assignedAt: "2026-12-09T18:00:00.000Z",
      },
    }),
  ];
  assert.deepEqual(
    driverOpenOrders(orders, "+52 993 123 4567").map((o) => o.id),
    ["a"],
  );
  assert.deepEqual(driverOpenOrders(orders, "123"), []);
});
