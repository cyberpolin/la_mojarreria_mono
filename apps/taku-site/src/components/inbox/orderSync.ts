"use client";

import { useEffect } from "react";
import { takuApi } from "@/lib/taku-api";
import {
  dueEntries,
  enqueueOrderSync,
  markEntryFailed,
  markEntrySent,
  readOutbox,
  writeOutbox,
} from "./orderOutbox";
import { mergeServerOrders } from "./orderMerge";
import {
  currentOrdersWorkspaceId,
  ORDERS_CHANGED_EVENT,
  readAllDeliveryOrders,
  writeAllDeliveryOrders,
  type DeliveryOrder,
} from "./pendingOrders";

const SYNC_EVERY_MS = 15_000;
const CHANGE_DEBOUNCE_MS = 500;
const CURSOR_OVERLAP_MS = 60_000;
const CURSOR_KEY_PREFIX = "MOJARRERIA_TAKU_ORDERS_CURSOR_";
const UPLOADED_KEY_PREFIX = "MOJARRERIA_TAKU_ORDERS_UPLOADED_";

type ServerOrder = Omit<DeliveryOrder, "createdHere"> & {
  serverUpdatedAt?: string;
};

let running: Promise<void> | null = null;

// Orders saved before sync existed: tag them with this workspace and queue
// them once, so the backend gets this browser's history.
function uploadLegacyOrders(workspaceId: string) {
  const flag = `${UPLOADED_KEY_PREFIX}${workspaceId}`;
  if (window.localStorage.getItem(flag)) return;
  const all = readAllDeliveryOrders();
  const legacy = all.filter((order) => !order.workspaceId);
  if (legacy.length) {
    const ids = new Set(legacy.map((order) => order.id));
    writeAllDeliveryOrders(
      all.map((order) =>
        ids.has(order.id)
          ? {
              ...order,
              workspaceId,
              updatedAt: order.updatedAt ?? order.createdAt,
            }
          : order,
      ),
    );
    enqueueOrderSync([...ids]);
  }
  window.localStorage.setItem(flag, new Date().toISOString());
}

function snapshotFor(order: DeliveryOrder) {
  const {
    createdHere: _createdHere,
    workspaceId: _workspaceId,
    ...body
  } = order;
  return { ...body, updatedAt: order.updatedAt ?? order.createdAt };
}

async function pushOutbox(workspaceId: string) {
  const orders = readAllDeliveryOrders();
  for (const entry of dueEntries(readOutbox(), Date.now())) {
    const order = orders.find((item) => item.id === entry.orderId);
    if (!order) {
      // The order is gone locally; nothing left to send.
      writeOutbox(markEntrySent(readOutbox(), entry));
      continue;
    }
    // Another workspace's change waits until that workspace is open.
    if (order.workspaceId && order.workspaceId !== workspaceId) continue;
    try {
      await takuApi(`/delivery-orders/${encodeURIComponent(order.id)}`, {
        method: "PUT",
        headers: { "x-mutation-id": entry.mutationId },
        body: JSON.stringify(snapshotFor(order)),
      });
      writeOutbox(markEntrySent(readOutbox(), entry));
    } catch (caught) {
      writeOutbox(
        markEntryFailed(
          readOutbox(),
          entry,
          Date.now(),
          caught instanceof Error ? caught.message : String(caught),
        ),
      );
    }
  }
}

async function pullServerOrders(workspaceId: string) {
  const cursorKey = `${CURSOR_KEY_PREFIX}${workspaceId}`;
  const since = window.localStorage.getItem(cursorKey);
  const query = since ? `?since=${encodeURIComponent(since)}` : "";
  const result = await takuApi<{ items: ServerOrder[]; serverTime: string }>(
    `/delivery-orders${query}`,
  );
  if (result.items.length) {
    const merged = mergeServerOrders(
      readAllDeliveryOrders(),
      result.items.map((item) => ({ ...item, workspaceId })),
    );
    if (merged.changed) writeAllDeliveryOrders(merged.orders);
  }
  // Overlap the next pull a little: an order saved while this read ran can
  // carry a slightly earlier server time. Re-reading it is harmless.
  const cursor = Date.parse(result.serverTime) - CURSOR_OVERLAP_MS;
  if (Number.isFinite(cursor)) {
    window.localStorage.setItem(cursorKey, new Date(cursor).toISOString());
  }
}

// Push first so a pull never overwrites a change still waiting to go out.
export function syncDeliveryOrders() {
  if (running) return running;
  const workspaceId = currentOrdersWorkspaceId();
  if (!workspaceId || typeof window === "undefined") return Promise.resolve();
  running = (async () => {
    try {
      uploadLegacyOrders(workspaceId);
      await pushOutbox(workspaceId);
      await pullServerOrders(workspaceId);
    } catch {
      // Offline or signed out: the outbox keeps everything for the next run.
    } finally {
      running = null;
    }
  })();
  return running;
}

export function useDeliveryOrderSync() {
  useEffect(() => {
    let debounce: number | null = null;
    const run = () => void syncDeliveryOrders();
    const onChange = () => {
      if (debounce != null) window.clearTimeout(debounce);
      debounce = window.setTimeout(run, CHANGE_DEBOUNCE_MS);
    };
    run();
    const interval = window.setInterval(run, SYNC_EVERY_MS);
    window.addEventListener("online", run);
    window.addEventListener(ORDERS_CHANGED_EVENT, onChange);
    return () => {
      if (debounce != null) window.clearTimeout(debounce);
      window.clearInterval(interval);
      window.removeEventListener("online", run);
      window.removeEventListener(ORDERS_CHANGED_EVENT, onChange);
    };
  }, []);
}
