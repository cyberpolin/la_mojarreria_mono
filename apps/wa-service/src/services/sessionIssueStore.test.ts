import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getConnectionSessionIssue,
  recordConnectionSessionIssue,
  resetConnectionSessionIssue,
} from "./sessionIssueStore.js";

const start = Date.UTC(2026, 11, 8, 12, 0, 0);

test("decrypt failures are counted per connection", () => {
  recordConnectionSessionIssue("a", "failed to decrypt message", start);
  recordConnectionSessionIssue("a", "Bad MAC", start + 1_000);
  recordConnectionSessionIssue("b", "failed to decrypt message", start);
  assert.equal(getConnectionSessionIssue("a", start + 2_000).recentFailures, 2);
  assert.equal(getConnectionSessionIssue("b", start + 2_000).recentFailures, 1);
  assert.equal(getConnectionSessionIssue("c", start).recentFailures, 0);
  resetConnectionSessionIssue("a");
  resetConnectionSessionIssue("b");
});

test("failures older than the window stop counting but stay in the total", () => {
  recordConnectionSessionIssue("old", "Bad MAC", start);
  const later = getConnectionSessionIssue("old", start + 11 * 60_000);
  assert.equal(later.recentFailures, 0);
  assert.equal(later.totalFailures, 1);
  resetConnectionSessionIssue("old");
});

test("reset clears a connection", () => {
  recordConnectionSessionIssue("r", "Bad MAC", start);
  resetConnectionSessionIssue("r");
  assert.equal(getConnectionSessionIssue("r", start).totalFailures, 0);
});
