import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDashboardLayout,
  normalizeDashboardOrder,
} from "./dashboardLayout.js";

test("keeps a known order and appends cards that are missing", () => {
  assert.deepEqual(normalizeDashboardOrder(["numbers", "users", "nope"]), [
    "numbers",
    "users",
    "drivers",
    "automation",
    "messages",
    "expenses",
    "ads",
    "facebook",
    "menu",
  ]);
});

test("an older save does not replace the stored layout", () => {
  const stored = {
    ws: {
      order: [
        "expenses",
        "numbers",
        "drivers",
        "automation",
        "messages",
        "users",
      ],
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
  };
  const result = applyDashboardLayout({
    layouts: stored,
    workspaceId: "ws",
    order: ["numbers"],
    updatedAt: "2026-12-01T00:00:00.000Z",
  });
  assert.equal(result.applied, false);
  assert.equal(result.layout.updatedAt, stored.ws.updatedAt);
  assert.equal(result.layouts, stored);
});

test("a newer save replaces only that workspace", () => {
  const result = applyDashboardLayout({
    layouts: {
      other: {
        order: ["numbers"],
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    },
    workspaceId: "ws",
    order: ["users", "numbers"],
    updatedAt: "2026-12-02T00:00:00.000Z",
  });
  assert.equal(result.applied, true);
  assert.deepEqual(result.layout.order[0], "users");
  assert.deepEqual(result.layouts.other.order, ["numbers"]);
});
