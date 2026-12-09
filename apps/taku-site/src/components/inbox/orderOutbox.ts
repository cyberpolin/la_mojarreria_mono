// Outbox of delivery orders waiting to reach the backend. Each entry points at
// an order id; the order's latest local snapshot is what gets sent, so a
// replay is always safe. Entries are only removed once the server accepts
// the exact mutation they carry.

export const ORDERS_OUTBOX_KEY = "MOJARRERIA_TAKU_ORDERS_OUTBOX";
export const ORDERS_OUTBOX_VERSION = 1;
const MAX_BACKOFF_MS = 5 * 60_000;
const BASE_BACKOFF_MS = 2_000;

export type OrderOutboxEntry = {
  orderId: string;
  mutationId: string;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
};

export function backoffMs(attempts: number) {
  if (attempts <= 0) return 0;
  return Math.min(BASE_BACKOFF_MS * 2 ** (attempts - 1), MAX_BACKOFF_MS);
}

// A newer change to the same order replaces the queued one and is due now.
export function enqueueEntry(
  entries: readonly OrderOutboxEntry[],
  orderId: string,
  mutationId: string,
  now: number,
): OrderOutboxEntry[] {
  return [
    ...entries.filter((entry) => entry.orderId !== orderId),
    { orderId, mutationId, attempts: 0, nextAttemptAt: now, lastError: null },
  ];
}

export function dueEntries(entries: readonly OrderOutboxEntry[], now: number) {
  return entries.filter((entry) => entry.nextAttemptAt <= now);
}

export function markEntrySent(
  entries: readonly OrderOutboxEntry[],
  sent: Pick<OrderOutboxEntry, "orderId" | "mutationId">,
) {
  return entries.filter(
    (entry) =>
      entry.orderId !== sent.orderId || entry.mutationId !== sent.mutationId,
  );
}

export function markEntryFailed(
  entries: readonly OrderOutboxEntry[],
  failed: Pick<OrderOutboxEntry, "orderId" | "mutationId">,
  now: number,
  error: string,
) {
  return entries.map((entry) => {
    if (
      entry.orderId !== failed.orderId ||
      entry.mutationId !== failed.mutationId
    ) {
      return entry;
    }
    const attempts = entry.attempts + 1;
    return {
      ...entry,
      attempts,
      nextAttemptAt: now + backoffMs(attempts),
      lastError: error,
    };
  });
}

function canUseStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function readOutbox(): OrderOutboxEntry[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(ORDERS_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items?: unknown };
    return Array.isArray(parsed.items)
      ? (parsed.items as OrderOutboxEntry[]).filter(
          (entry) =>
            typeof entry?.orderId === "string" &&
            typeof entry?.mutationId === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function writeOutbox(entries: OrderOutboxEntry[]) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(
    ORDERS_OUTBOX_KEY,
    JSON.stringify({ version: ORDERS_OUTBOX_VERSION, items: entries }),
  );
}

function newMutationId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `mutation:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

export function enqueueOrderSync(orderIds: readonly string[]) {
  if (!orderIds.length || !canUseStorage()) return;
  const now = Date.now();
  let entries = readOutbox();
  for (const orderId of orderIds) {
    entries = enqueueEntry(entries, orderId, newMutationId(), now);
  }
  writeOutbox(entries);
}
