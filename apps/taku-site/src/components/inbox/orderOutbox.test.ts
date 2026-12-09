import assert from "node:assert/strict";
import test from "node:test";
import {
  backoffMs,
  dueEntries,
  enqueueEntry,
  markEntryFailed,
  markEntrySent,
} from "./orderOutbox";

test("a queued order is due now and leaves once sent", () => {
  const queued = enqueueEntry([], "order_1", "m1", 1_000);
  assert.deepEqual(
    dueEntries(queued, 1_000).map((e) => e.orderId),
    ["order_1"],
  );
  assert.deepEqual(
    markEntrySent(queued, { orderId: "order_1", mutationId: "m1" }),
    [],
  );
});

test("a failed send backs off exponentially and is never dropped", () => {
  let entries = enqueueEntry([], "order_1", "m1", 0);
  const ref = { orderId: "order_1", mutationId: "m1" };
  entries = markEntryFailed(entries, ref, 0, "offline");
  assert.equal(entries[0]?.attempts, 1);
  assert.equal(entries[0]?.nextAttemptAt, 2_000);
  assert.deepEqual(dueEntries(entries, 1_999), []);
  entries = markEntryFailed(entries, ref, 2_000, "offline");
  assert.equal(entries[0]?.nextAttemptAt, 6_000);
  assert.equal(entries[0]?.lastError, "offline");
  assert.equal(backoffMs(30), 5 * 60_000);
  assert.equal(entries.length, 1);
});

test("a newer change replaces the queued one, and a late ack of the old one keeps it", () => {
  let entries = enqueueEntry([], "order_1", "m1", 0);
  entries = markEntryFailed(
    entries,
    { orderId: "order_1", mutationId: "m1" },
    0,
    "x",
  );
  entries = enqueueEntry(entries, "order_1", "m2", 10);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.mutationId, "m2");
  assert.equal(entries[0]?.attempts, 0);
  entries = markEntrySent(entries, { orderId: "order_1", mutationId: "m1" });
  assert.equal(entries.length, 1);
});
