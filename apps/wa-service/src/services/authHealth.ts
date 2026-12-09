import Database from "better-sqlite3";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { SESSION_DB_FILE } from "../baileys/authState.js";

// Creds row written by Baileys' useSqliteAuthState.
const SQLITE_CREDS_KEY = "__creds__";

function readSqliteCreds(dbPath: string): string | null {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const row = db
      .prepare("SELECT value FROM creds WHERE key = ?")
      .get(SQLITE_CREDS_KEY) as { value: string } | undefined;
    return row?.value ?? null;
  } finally {
    db.close();
  }
}

function getCredsMeId(value: unknown): string | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const me = "me" in value ? value.me : null;
  if (!me || typeof me !== "object") {
    return null;
  }

  const id = "id" in me ? me.id : null;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export type AuthHealth = Awaited<ReturnType<typeof getAuthHealth>>;

export async function getAuthHealth(authDir: string) {
  const credsPath = join(authDir, "creds.json");

  try {
    const [authDirStat, files] = await Promise.all([
      stat(authDir).catch(() => null),
      readdir(authDir).catch(() => [] as string[]),
    ]);
    const sessionDbStat = await stat(join(authDir, SESSION_DB_FILE)).catch(
      () => null,
    );
    const credsFileStat = sessionDbStat
      ? null
      : await stat(credsPath).catch(() => null);
    const rawCreds = sessionDbStat
      ? readSqliteCreds(join(authDir, SESSION_DB_FILE))
      : credsFileStat
        ? await readFile(credsPath, "utf8")
        : null;
    const creds = rawCreds ? (JSON.parse(rawCreds) as unknown) : null;
    const pairedJid = getCredsMeId(creds);

    return {
      authDir,
      authDirExists: authDirStat?.isDirectory() ?? false,
      authFileCount: files.length,
      store: sessionDbStat ? "sqlite" : credsFileStat ? "multi-file" : "none",
      // Kept for existing callers: true when saved creds exist in either store.
      credsFileExists: rawCreds !== null,
      credsFileBytes: rawCreds?.length ?? 0,
      hasPairedAccount: pairedJid !== null,
      pairedAccount: pairedJid,
    };
  } catch (error) {
    return {
      authDir,
      authDirExists: false,
      authFileCount: 0,
      store: "none",
      credsFileExists: false,
      credsFileBytes: 0,
      hasPairedAccount: false,
      pairedAccount: null,
      error: error instanceof Error ? error.message : "Failed to inspect auth",
    };
  }
}

export function isAuthSessionMissing(auth: AuthHealth): boolean {
  return !auth.authDirExists || !auth.credsFileExists || !auth.hasPairedAccount;
}
