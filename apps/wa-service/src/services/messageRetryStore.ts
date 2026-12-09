import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// When a recipient's phone cannot decrypt a message ("Esperando el mensaje"),
// it asks the sender to encrypt it again and Baileys looks the original up
// through getMessage(). Keeping those messages only in memory meant that any
// restart or deploy (or more than 500 messages) left recipients waiting
// forever, so they are kept on disk for a retention window.
export const MESSAGE_RETENTION_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const PRUNE_EVERY_WRITES = 500;

export type MessageRetryStore = {
  save(messageId: string, message: Uint8Array, nowMs?: number): void;
  get(messageId: string): Uint8Array | undefined;
  prune(nowMs?: number): number;
  count(): number;
  close(): void;
};

export function openMessageRetryStore(dbPath: string): MessageRetryStore {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS retry_messages (
      id TEXT PRIMARY KEY,
      message BLOB NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS retry_messages_created_at
      ON retry_messages (created_at);
  `);

  const insert = db.prepare(
    `INSERT INTO retry_messages (id, message, created_at) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET message = excluded.message`,
  );
  const select = db.prepare(`SELECT message FROM retry_messages WHERE id = ?`);
  const deleteOld = db.prepare(
    `DELETE FROM retry_messages WHERE created_at < ?`,
  );
  const countAll = db.prepare(`SELECT COUNT(*) AS total FROM retry_messages`);
  let writesSincePrune = 0;

  function prune(nowMs = Date.now()): number {
    writesSincePrune = 0;
    return deleteOld.run(nowMs - MESSAGE_RETENTION_DAYS * DAY_MS).changes;
  }

  return {
    save(messageId, message, nowMs = Date.now()) {
      insert.run(messageId, Buffer.from(message), nowMs);
      writesSincePrune += 1;
      if (writesSincePrune >= PRUNE_EVERY_WRITES) prune(nowMs);
    },
    get(messageId) {
      const row = select.get(messageId) as { message: Buffer } | undefined;
      return row ? new Uint8Array(row.message) : undefined;
    },
    prune,
    count() {
      return (countAll.get() as { total: number }).total;
    },
    close() {
      if (db.open) db.close();
    },
  };
}
