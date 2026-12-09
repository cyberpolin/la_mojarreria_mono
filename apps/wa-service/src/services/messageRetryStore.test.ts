import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  MESSAGE_RETENTION_DAYS,
  openMessageRetryStore,
} from "./messageRetryStore.js";

const DAY_MS = 24 * 60 * 60 * 1000;

test("a saved message survives closing and reopening the store", () => {
  const dir = mkdtempSync(join(tmpdir(), "retry-store-"));
  const path = join(dir, "nested", "messages.sqlite");
  try {
    const first = openMessageRetryStore(path);
    first.save("ABC", new Uint8Array([1, 2, 3]));
    first.close();

    const reopened = openMessageRetryStore(path);
    assert.deepEqual(reopened.get("ABC"), new Uint8Array([1, 2, 3]));
    assert.equal(reopened.get("missing"), undefined);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("saving the same id again replaces the message", () => {
  const store = openMessageRetryStore(":memory:");
  store.save("A", new Uint8Array([1]));
  store.save("A", new Uint8Array([2]));
  assert.deepEqual(store.get("A"), new Uint8Array([2]));
  assert.equal(store.count(), 1);
  store.close();
});

test("messages older than the retention window are pruned", () => {
  const store = openMessageRetryStore(":memory:");
  const now = Date.UTC(2026, 11, 8);
  store.save(
    "old",
    new Uint8Array([1]),
    now - (MESSAGE_RETENTION_DAYS + 1) * DAY_MS,
  );
  store.save("new", new Uint8Array([2]), now - DAY_MS);
  assert.equal(store.prune(now), 1);
  assert.equal(store.get("old"), undefined);
  assert.deepEqual(store.get("new"), new Uint8Array([2]));
  store.close();
});
