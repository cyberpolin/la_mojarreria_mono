import {
  migrateAuthState,
  useMultiFileAuthState,
  useSqliteAuthState,
  type AuthenticationState,
} from "@whiskeysockets/baileys";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";

// WhatsApp session keys live in one SQLite file per connection. Baileys says
// the file-per-key store must never be used in production: it is slow and a
// crash mid-write can leave keys corrupt ("Bad MAC"). SQLite writes each
// update in one transaction.
export const SESSION_DB_FILE = "session.sqlite";
const LEGACY_CREDS_FILE = "creds.json";
const LEGACY_DIR_PREFIX = "legacy-multifile-";

export type SessionAuthState = {
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  close: () => void;
  store: "sqlite" | "multi-file";
};

export function sessionDbPath(authDir: string): string {
  return join(authDir, SESSION_DB_FILE);
}

function isLegacySessionFile(name: string): boolean {
  return name.endsWith(".json") || name.endsWith(".json.bak");
}

// Keeps the old files next to the database instead of deleting them, so a
// rollback to the file store is possible by moving them back.
async function archiveLegacyFiles(authDir: string): Promise<string> {
  const archiveDir = join(
    authDir,
    `${LEGACY_DIR_PREFIX}${new Date().toISOString().replace(/[:.]/g, "-")}`,
  );
  await mkdir(archiveDir, { recursive: true });
  for (const entry of await readdir(authDir, { withFileTypes: true })) {
    if (entry.isFile() && isLegacySessionFile(entry.name)) {
      await rename(join(authDir, entry.name), join(archiveDir, entry.name));
    }
  }
  return archiveDir;
}

async function removeSessionDb(authDir: string): Promise<void> {
  const path = sessionDbPath(authDir);
  await Promise.all(
    [path, `${path}-wal`, `${path}-shm`].map((file) =>
      rm(file, { force: true }),
    ),
  );
}

export async function openSessionAuthState(
  authDir: string,
  logger: Logger,
): Promise<SessionAuthState> {
  await mkdir(authDir, { recursive: true });
  const sqlite = await useSqliteAuthState({ dbPath: sessionDbPath(authDir) });

  if (!existsSync(join(authDir, LEGACY_CREDS_FILE))) {
    return { ...sqlite, store: "sqlite" };
  }

  // A session saved by the old file store: copy it into SQLite once so the
  // number stays linked (no new QR needed).
  try {
    const legacy = await useMultiFileAuthState(authDir);
    const result = await migrateAuthState({
      from: legacy.state,
      to: sqlite.state,
      logger,
    });
    if (!result.verified) {
      throw new Error(
        `session migration could not be verified: ${result.warnings.join("; ")}`,
      );
    }
    // Baileys copies creds in memory only; they must be saved before use.
    await sqlite.saveCreds();
    const archiveDir = await archiveLegacyFiles(authDir);
    logger.info(
      { counts: result.counts, archiveDir },
      "migrated WhatsApp session from files to SQLite",
    );
    return { ...sqlite, store: "sqlite" };
  } catch (error) {
    // Keep the number working on the old files rather than forcing a new QR.
    logger.error(
      { err: error, authDir },
      "WhatsApp session migration to SQLite failed; using the file store",
    );
    sqlite.close();
    await removeSessionDb(authDir);
    const legacy = await useMultiFileAuthState(authDir);
    return { ...legacy, close: () => undefined, store: "multi-file" };
  }
}
