import assert from "node:assert/strict";
import test from "node:test";
import type { DeliveryOrder } from "../inbox/pendingOrders";
import { deliveryIndicators } from "./deliveryIndicators";

function delivered(params: {
  id: string;
  phone: string;
  createdAt: string;
  minutes: number | null;
  reason?: string;
}): DeliveryOrder {
  const assignedAt = params.createdAt;
  return {
    id: params.id,
    createdAt: params.createdAt,
    kilometers: 1,
    extraKilometers: 0,
    mojarras: 1,
    empanadas: 0,
    delivery: 40,
    mojarraTotal: 150,
    empanadaTotal: 0,
    total: 190,
    payment: "efectivo",
    customerPhone: params.phone,
    status: params.minutes == null ? "open" : "closed",
    assignedDriver: { phone: "5219930000000", name: null, assignedAt },
    assignmentReason: params.reason ?? null,
    closedAt:
      params.minutes == null
        ? null
        : new Date(
            Date.parse(assignedAt) + params.minutes * 60_000,
          ).toISOString(),
  };
}

// Noon in Mexico City, so the day key does not shift.
const day = (d: string) => `2026-12-${d}T18:00:00.000Z`;
const range = { start: "2026-12-03", end: "2026-12-09" };

test("on-time share, average time, repeat customers and double assignments", () => {
  const orders = [
    delivered({
      id: "old",
      phone: "5219931110001",
      createdAt: day("01"),
      minutes: 30,
    }),
    delivered({
      id: "a",
      phone: "5219931110001",
      createdAt: day("05"),
      minutes: 30,
    }),
    delivered({
      id: "b",
      phone: "9931110002",
      createdAt: day("06"),
      minutes: 50,
    }),
    delivered({
      id: "c",
      phone: "5219931110002",
      createdAt: day("07"),
      minutes: 40,
    }),
    delivered({
      id: "d",
      phone: "5219931110003",
      createdAt: day("08"),
      minutes: null,
      reason: "misma ruta",
    }),
    // Closed before sync existed: no closedAt, so it is not counted.
    {
      ...delivered({
        id: "e",
        phone: "5219931110004",
        createdAt: day("08"),
        minutes: null,
      }),
      status: "closed" as const,
    },
  ];
  const result = deliveryIndicators(orders, range);
  assert.equal(result.delivered, 3);
  assert.equal(result.onTimePercent, 67);
  assert.equal(result.averageMinutes, 40);
  assert.equal(result.customers, 4);
  assert.equal(result.repeatPercent, 50);
  assert.equal(result.doubleAssignments, 1);
});

test("no data reads as empty, not zero", () => {
  const result = deliveryIndicators([], range);
  assert.equal(result.onTimePercent, null);
  assert.equal(result.averageMinutes, null);
  assert.equal(result.repeatPercent, null);
});
