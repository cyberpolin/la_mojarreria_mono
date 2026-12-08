import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { JsonStore } from "./jsonStore.js";

test("read keeps the database in memory after the file changes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "taku-store-"));
  const filePath = join(dir, "taku-backend.json");
  try {
    const store = new JsonStore(filePath);
    await store.update((database) => {
      database.auditLogs.push({
        id: "audit_cache_test",
        workspaceId: null,
        userId: null,
        action: "cache.test",
        entityType: null,
        entityId: null,
        metadata: null,
        createdAt: "2026-11-29T00:00:00.000Z",
      });
    });

    const reloaded = await new JsonStore(filePath).read();
    assert.equal(
      reloaded.auditLogs.some((item) => item.id === "audit_cache_test"),
      true,
    );

    await writeFile(filePath, "{", "utf8");
    const cached = await store.read();
    assert.equal(
      cached.auditLogs.some((item) => item.id === "audit_cache_test"),
      true,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
