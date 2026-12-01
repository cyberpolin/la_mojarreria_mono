import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type WebhookEventName = "message.received";

export type WebhookSubscription = {
  id: string;
  accountId: string | null;
  connectionIds: string[] | null;
  url: string;
  events: WebhookEventName[];
  secret: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

type WebhookSubscriptionData = {
  subscriptions: WebhookSubscription[];
};

let writeQueue = Promise.resolve();

function emptyData(): WebhookSubscriptionData {
  return { subscriptions: [] };
}

async function readData(filePath: string): Promise<WebhookSubscriptionData> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as Partial<WebhookSubscriptionData>;

    if (!Array.isArray(parsed.subscriptions)) {
      return emptyData();
    }

    return { subscriptions: parsed.subscriptions };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return emptyData();
    }

    throw error;
  }
}

async function writeData(
  filePath: string,
  data: WebhookSubscriptionData,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );

  return next;
}

export function webhookSubscriptionIdentity(subscription: {
  url: string;
  events: readonly string[];
  accountId: string | null;
  connectionIds: string[] | null;
}) {
  return [
    subscription.url.trim(),
    [...subscription.events].sort().join(","),
    subscription.accountId ?? "",
    subscription.connectionIds
      ? [...subscription.connectionIds].sort().join(",")
      : "",
  ].join("\n");
}

export function collapseDuplicateSubscriptions(
  subscriptions: WebhookSubscription[],
) {
  const indexByKey = new Map<string, number>();
  const next: WebhookSubscription[] = [];
  for (const subscription of subscriptions) {
    const key = webhookSubscriptionIdentity(subscription);
    const existingIndex = indexByKey.get(key);
    if (existingIndex == null) {
      indexByKey.set(key, next.length);
      next.push(subscription);
      continue;
    }
    const current = next[existingIndex];
    if (current && !current.active && subscription.active) {
      next[existingIndex] = subscription;
    }
  }
  return next;
}

export async function ensureUniqueWebhookSubscriptions(
  filePath: string,
): Promise<void> {
  return enqueueWrite(async () => {
    const data = await readData(filePath);
    const collapsed = collapseDuplicateSubscriptions(data.subscriptions);
    const unchanged =
      collapsed.length === data.subscriptions.length &&
      collapsed.every(
        (subscription, index) =>
          subscription.id === data.subscriptions[index]?.id,
      );
    if (unchanged) return;
    data.subscriptions = collapsed;
    await writeData(filePath, data);
  });
}

export async function listWebhookSubscriptions(
  filePath: string,
  params?: {
    accountId?: string;
  },
): Promise<WebhookSubscription[]> {
  const data = await readData(filePath);
  const subscriptions = data.subscriptions.map((subscription) => ({
    ...subscription,
    accountId: subscription.accountId ?? null,
    connectionIds: subscription.connectionIds ?? null,
  }));

  if (!params?.accountId) {
    return subscriptions;
  }

  return subscriptions.filter(
    (subscription) => subscription.accountId === params.accountId,
  );
}

export async function createWebhookSubscription(params: {
  filePath: string;
  url: string;
  events: WebhookEventName[];
  secret: string | null;
  accountId?: string | null;
  connectionIds?: string[] | null;
}): Promise<WebhookSubscription> {
  return enqueueWrite(async () => {
    const now = new Date().toISOString();
    const data = await readData(params.filePath);
    const collapsed = collapseDuplicateSubscriptions(data.subscriptions);
    const identity = webhookSubscriptionIdentity({
      url: params.url,
      events: params.events,
      accountId: params.accountId ?? null,
      connectionIds: params.connectionIds ?? null,
    });
    const existing = collapsed.find(
      (subscription) => webhookSubscriptionIdentity(subscription) === identity,
    );
    if (existing) {
      existing.active = true;
      existing.secret = params.secret;
      existing.events = params.events;
      existing.updatedAt = now;
      data.subscriptions = collapsed;
      await writeData(params.filePath, data);
      return existing;
    }

    const subscription: WebhookSubscription = {
      id: randomUUID(),
      accountId: params.accountId ?? null,
      connectionIds: params.connectionIds ?? null,
      url: params.url,
      events: params.events,
      secret: params.secret,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    data.subscriptions = [...collapsed, subscription];
    await writeData(params.filePath, data);
    return subscription;
  });
}

export async function deleteWebhookSubscription(
  filePath: string,
  id: string,
): Promise<boolean> {
  return enqueueWrite(async () => {
    const data = await readData(filePath);
    const before = data.subscriptions.length;
    data.subscriptions = data.subscriptions.filter(
      (subscription) => subscription.id !== id,
    );

    if (data.subscriptions.length === before) {
      return false;
    }

    await writeData(filePath, data);
    return true;
  });
}

export async function deleteWebhookSubscriptionForAccount(params: {
  filePath: string;
  id: string;
  accountId: string;
}): Promise<boolean> {
  return enqueueWrite(async () => {
    const data = await readData(params.filePath);
    const before = data.subscriptions.length;
    data.subscriptions = data.subscriptions.filter(
      (subscription) =>
        subscription.id !== params.id ||
        subscription.accountId !== params.accountId,
    );

    if (data.subscriptions.length === before) {
      return false;
    }

    await writeData(params.filePath, data);
    return true;
  });
}
