import assert from "node:assert/strict";
import { test } from "node:test";
import {
  liveAccountStatus,
  SESSION_FAILING_THRESHOLD,
} from "./liveAccountStatus.js";

test("no answer from the service: connected is not trusted", () => {
  const view = liveAccountStatus({ status: "connected" }, { answered: false });
  assert.equal(view.status, "disconnected");
  assert.equal(view.statusUnconfirmed, true);
  assert.equal(view.connectionHealth, "service_unreachable");
});

test("no answer keeps a status that is already not connected", () => {
  const view = liveAccountStatus(
    { status: "qr_required" },
    { answered: false },
  );
  assert.equal(view.status, "qr_required");
  assert.equal(view.connectionHealth, "service_unreachable");
});

test("many recent decrypt failures mean the session is failing", () => {
  const view = liveAccountStatus(
    { status: "connected" },
    {
      answered: true,
      sessionIssue: { recentFailures: SESSION_FAILING_THRESHOLD },
    },
  );
  assert.equal(view.status, "connected");
  assert.equal(view.connectionHealth, "session_failing");
  assert.equal(view.recentDecryptFailures, SESSION_FAILING_THRESHOLD);
});

test("a few failures or an older service without the field are ok", () => {
  assert.equal(
    liveAccountStatus(
      { status: "connected" },
      { answered: true, sessionIssue: { recentFailures: 3 } },
    ).connectionHealth,
    "ok",
  );
  assert.equal(
    liveAccountStatus({ status: "connected" }, { answered: true })
      .connectionHealth,
    "ok",
  );
});

test("accounts that were not checked (disabled) pass through", () => {
  const view = liveAccountStatus({ status: "disabled" }, undefined);
  assert.equal(view.status, "disabled");
  assert.equal(view.connectionHealth, "ok");
});
