import { useMultiFileAuthState } from "@whiskeysockets/baileys";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import pino from "pino";
import { getAuthHealth } from "../services/authHealth.js";
import { openSessionAuthState, SESSION_DB_FILE } from "./authState.js";

const logger = pino({ level: "silent" });
const PAIRED_JID = "5219931234567:12@s.whatsapp.net";

function withTempDir(run: (dir: string) => Promise<void>) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "wa-auth-"));
    try {
      await run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test(
  "a new connection starts on SQLite",
  withTempDir(async (dir) => {
    const auth = await openSessionAuthState(join(dir, "conn"), logger);
    assert.equal(auth.store, "sqlite");
    assert.ok(existsSync(join(dir, "conn", SESSION_DB_FILE)));
    auth.close();
  }),
);

test(
  "a file-store session is migrated once, keeping creds and keys",
  withTempDir(async (dir) => {
    const legacy = await useMultiFileAuthState(dir);
    legacy.state.creds.me = { id: PAIRED_JID, name: "La mojarreria" };
    await legacy.saveCreds();
    await legacy.state.keys.set({
      "pre-key": {
        "7": {
          public: new Uint8Array([1, 2, 3]),
          private: new Uint8Array([4, 5, 6]),
        },
      },
    });
    const registrationId = legacy.state.creds.registrationId;

    const migrated = await openSessionAuthState(dir, logger);
    assert.equal(migrated.store, "sqlite");
    assert.equal(migrated.state.creds.me?.id, PAIRED_JID);
    assert.equal(migrated.state.creds.registrationId, registrationId);
    const keys = await migrated.state.keys.get("pre-key", ["7"]);
    assert.deepEqual(
      Buffer.from(keys["7"]?.private ?? []),
      Buffer.from([4, 5, 6]),
    );
    migrated.close();

    // Old files are archived, not deleted, and no longer at the top level.
    assert.equal(existsSync(join(dir, "creds.json")), false);
    const archive = readdirSync(dir).find((name) =>
      name.startsWith("legacy-multifile-"),
    );
    assert.ok(archive);
    assert.ok(existsSync(join(dir, archive, "creds.json")));

    // Reopening uses the database directly.
    const reopened = await openSessionAuthState(dir, logger);
    assert.equal(reopened.state.creds.me?.id, PAIRED_JID);
    reopened.close();

    const health = await getAuthHealth(dir);
    assert.equal(health.store, "sqlite");
    assert.equal(health.hasPairedAccount, true);
    assert.equal(health.pairedAccount, PAIRED_JID);
  }),
);
