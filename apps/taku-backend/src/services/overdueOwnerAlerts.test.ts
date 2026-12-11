import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createOverdueOwnerAlertJob } from "../jobs/overdueOwnerAlerts.js";
import type { Realtime } from "../realtime.js";
import { JsonStore } from "../store/jsonStore.js";
import type { DeliveryOrderRecord } from "../types.js";
import { mergeDeliveryOrder } from "./deliveryOrders.js";
import {
  ownerOverdueMessage,
  pendingOwnerAlertSteps,
} from "./overdueOwnerAlerts.js";
import { whatsappClient } from "./whatsappClient.js";

const assignedAt = "2026-12-09T18:00:00.000Z";
const minutes = (count: number) => Date.parse(assignedAt) + count * 60_000;

function order(patch: Partial<DeliveryOrderRecord> = {}): DeliveryOrderRecord {
  return {
    id: "order_1",
    workspaceId: "ws_1",
    payment: "efectivo",
    kilometers: 3,
    mojarras: 2,
    empanadas: 0,
    extraKilometers: 0,
    delivery: 40,
    mojarraTotal: 300,
    empanadaTotal: 0,
    total: 340,
    latitude: null,
    longitude: null,
    customerPhone: "5219931234567",
    customerConversationId: null,
    whatsappAccountId: "acc_1",
    status: "open",
    dailyListedAt: assignedAt,
    dayKey: "2026-12-09",
    assignedDriver: { phone: "5219930000000", name: "Juan", assignedAt },
    assignmentReason: null,
    closedAt: null,
    ownerAlertStepsSent: [],
    createdAt: assignedAt,
    updatedAt: assignedAt,
    serverUpdatedAt: assignedAt,
    ...patch,
  };
}

test("alerts at the delivery time, then every 10 minutes", () => {
  assert.deepEqual(pendingOwnerAlertSteps(order(), minutes(39)), []);
  assert.deepEqual(pendingOwnerAlertSteps(order(), minutes(40)), [0]);
  assert.deepEqual(pendingOwnerAlertSteps(order(), minutes(61)), [0, 10, 20]);
  assert.deepEqual(
    pendingOwnerAlertSteps(
      order({ ownerAlertStepsSent: [0, 10] }),
      minutes(61),
    ),
    [20],
  );
});

test("skips closed, unassigned, demo and long-forgotten orders", () => {
  const late = minutes(70);
  assert.deepEqual(
    pendingOwnerAlertSteps(order({ status: "closed" }), late),
    [],
  );
  assert.deepEqual(
    pendingOwnerAlertSteps(order({ assignedDriver: null }), late),
    [],
  );
  assert.deepEqual(
    pendingOwnerAlertSteps(order({ id: "demo_order_4" }), late),
    [],
  );
  assert.deepEqual(pendingOwnerAlertSteps(order(), minutes(40 + 13 * 60)), []);
});

test("fills the owner message template", () => {
  assert.equal(
    ownerOverdueMessage(
      order(),
      20,
      "Pedido {noPedido} lleva {minutos} min, {nombre}",
    ),
    "Pedido 4567 lleva 20 min, Juan",
  );
});

test("a client snapshot cannot erase alert steps the server sent", () => {
  const stored = order({ ownerAlertStepsSent: [0, 10] });
  const incoming = order({
    status: "closed",
    updatedAt: "2026-12-09T19:00:00.000Z",
  });
  const merged = mergeDeliveryOrder(stored, incoming);
  assert.equal(merged.applied, true);
  assert.equal(merged.order.status, "closed");
  assert.deepEqual(merged.order.ownerAlertStepsSent, [0, 10]);
});

async function withJob(
  send: typeof whatsappClient.sendTextMessage,
  run: (store: JsonStore, sent: string[]) => Promise<void>,
) {
  const dir = await mkdtemp(join(tmpdir(), "taku-alerts-"));
  const original = whatsappClient.sendTextMessage;
  const sent: string[] = [];
  whatsappClient.sendTextMessage = async (connectionId, to, text) => {
    sent.push(`${to}: ${text}`);
    return send(connectionId, to, text);
  };
  try {
    const store = new JsonStore(join(dir, "db.json"));
    await store.update((database) => {
      database.whatsappAccounts.push({
        id: "acc_1",
        workspaceId: "ws_1",
        externalInstanceId: "conn_1",
        phoneNumber: null,
        displayName: "Principal",
        description: null,
        timezone: "America/Mexico_City",
        status: "connected",
        qrCode: null,
        enabled: true,
        timeClockEnabled: false,
        useWorkspaceBusinessHours: true,
        useWorkspaceBotSettings: true,
        lastConnectedAt: null,
        lastDisconnectedAt: null,
        createdAt: assignedAt,
        updatedAt: assignedAt,
      });
      database.deliveryOrders.push(order());
    });
    await run(store, sent);
  } finally {
    whatsappClient.sendTextMessage = original;
    await rm(dir, { recursive: true, force: true });
  }
}

const realtime = { emitToWorkspace() {} } as unknown as Realtime;

test("job sends one alert per step and records it on the order", async () => {
  await withJob(
    async () => ({ messageId: "wa_1", status: "sent" }),
    async (store, sent) => {
      const job = createOverdueOwnerAlertJob({ store, realtime });
      assert.equal(await job.sweep(minutes(61)), 1);
      assert.equal(sent.length, 1);
      assert.match(sent[0] ?? "", /lleva 20 minutos/);
      assert.equal(await job.sweep(minutes(62)), 0);
      assert.equal(sent.length, 1);

      const database = await store.read();
      assert.deepEqual(
        database.deliveryOrders[0]?.ownerAlertStepsSent,
        [0, 10, 20],
      );
      assert.equal(
        database.deliveryOrders[0]?.updatedAt,
        assignedAt,
        "the client's clock is left alone",
      );
      assert.equal(database.messages.length, 1);
    },
  );
});

test("job retries a step when WhatsApp could not send it", async () => {
  await withJob(
    async () => {
      throw new Error("wa-service down");
    },
    async (store, sent) => {
      const job = createOverdueOwnerAlertJob({ store, realtime });
      assert.equal(await job.sweep(minutes(41)), 0);
      const database = await store.read();
      assert.deepEqual(database.deliveryOrders[0]?.ownerAlertStepsSent, []);
      assert.equal(database.messages.length, 0);
      assert.equal(await job.sweep(minutes(42)), 0);
      assert.equal(sent.length, 2);
    },
  );
});
