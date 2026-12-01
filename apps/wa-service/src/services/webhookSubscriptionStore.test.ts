import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  collapseDuplicateSubscriptions,
  createWebhookSubscription,
  listWebhookSubscriptions,
  type WebhookSubscription,
} from "./webhookSubscriptionStore.js";

function subscription(
  id: string,
  url = "https://api.taku.lat/webhooks/whatsapp",
): WebhookSubscription {
  return {
    id,
    accountId: null,
    connectionIds: null,
    url,
    events: ["message.received"],
    secret: "secret",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

test("repeated connects collapse to one subscription for the same url", () => {
  const collapsed = collapseDuplicateSubscriptions([
    subscription("a"),
    subscription("b"),
    subscription("c"),
    subscription("other", "https://example.test/hook"),
  ]);
  assert.deepEqual(
    collapsed.map((item) => item.id),
    ["a", "other"],
  );
});

test("creating the same webhook twice reuses the first subscription", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "wa-hooks-"));
  const filePath = path.join(directory, "webhooks.json");
  try {
    const first = await createWebhookSubscription({
      filePath,
      url: "https://api.taku.lat/webhooks/whatsapp",
      events: ["message.received"],
      secret: "secret",
    });
    const second = await createWebhookSubscription({
      filePath,
      url: "https://api.taku.lat/webhooks/whatsapp",
      events: ["message.received"],
      secret: "secret",
    });
    const stored = await listWebhookSubscriptions(filePath);
    assert.equal(second.id, first.id);
    assert.equal(stored.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
