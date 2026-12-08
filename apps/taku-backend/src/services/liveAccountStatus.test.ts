import assert from "node:assert/strict";
import { test } from "node:test";
import { liveAccountStatus } from "./liveAccountStatus.js";

test("a saved connected status is not trusted when the live check failed", () => {
  assert.deepEqual(liveAccountStatus({ status: "connected" }, true), {
    status: "disconnected",
    statusUnconfirmed: true,
  });
});

test("a confirmed status passes through", () => {
  assert.deepEqual(liveAccountStatus({ status: "connected" }, false), {
    status: "connected",
    statusUnconfirmed: false,
  });
});

test("a status that is already not connected is kept and flagged", () => {
  assert.deepEqual(liveAccountStatus({ status: "qr_required" }, true), {
    status: "qr_required",
    statusUnconfirmed: true,
  });
});
