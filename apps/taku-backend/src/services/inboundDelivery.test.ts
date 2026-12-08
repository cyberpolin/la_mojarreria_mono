import assert from "node:assert/strict";
import test from "node:test";
import {
  claimInboundDelivery,
  releaseInboundDelivery,
} from "./inboundDelivery.js";

test("the same WhatsApp message is claimed once inside the burst window", () => {
  const id = "wa-message-once";
  const now = 1_700_000_000_000;
  assert.equal(claimInboundDelivery(id, now), true);
  assert.equal(claimInboundDelivery(id, now + 1_000), false);
  releaseInboundDelivery(id);
  assert.equal(claimInboundDelivery(id, now + 2_000), true);
  releaseInboundDelivery(id);
});

test("a later delivery of the same id is allowed after the window", () => {
  const id = "wa-message-later";
  const now = 1_700_000_000_000;
  assert.equal(claimInboundDelivery(id, now), true);
  assert.equal(claimInboundDelivery(id, now + 60_000), true);
  releaseInboundDelivery(id);
});
