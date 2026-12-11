import {
  canonicalDirectPhone,
  directPhonesMatch,
} from "../services/contactPhones.js";
import {
  mergeAlertSteps,
  ownerOverdueMessage,
  pendingOwnerAlertSteps,
  withoutAlertSteps,
} from "../services/overdueOwnerAlerts.js";
import { whatsappClient } from "../services/whatsappClient.js";
import { driversAlertMessageOf, driversAlertPhonesOf } from "../routes.js";
import { conversationView, messageView } from "../serializers.js";
import type { Realtime } from "../realtime.js";
import { id, type JsonStore } from "../store/jsonStore.js";
import type { Database, DeliveryOrderRecord, Message } from "../types.js";

// Tells the owner on WhatsApp when an assigned order runs past its delivery
// time. It runs on the server so alerts go out even with every inbox closed.

const now = () => new Date().toISOString();

type Claim = {
  order: DeliveryOrderRecord;
  steps: number[];
  accountId: string;
  connectionId: string;
  phones: string[];
  template: string;
};

function alertAccount(database: Database, order: DeliveryOrderRecord) {
  const usable = database.whatsappAccounts.filter(
    (item) =>
      item.workspaceId === order.workspaceId &&
      item.enabled &&
      item.status === "connected",
  );
  return (
    usable.find((item) => item.id === order.whatsappAccountId) ?? usable[0]
  );
}

function ensureConversation(
  database: Database,
  workspaceId: string,
  accountId: string,
  phone: string,
) {
  let contact = database.contacts.find(
    (item) =>
      item.workspaceId === workspaceId &&
      directPhonesMatch(item.phoneNumber, phone),
  );
  if (!contact) {
    contact = {
      id: id("contact"),
      workspaceId,
      phoneNumber: phone,
      name: null,
      profilePictureUrl: null,
      notes: null,
      createdAt: now(),
      updatedAt: now(),
    };
    database.contacts.push(contact);
  }
  const contactId = contact.id;
  let conversation = database.conversations.find(
    (item) =>
      item.workspaceId === workspaceId &&
      item.contactId === contactId &&
      item.whatsappAccountId === accountId,
  );
  if (!conversation) {
    conversation = {
      id: id("conversation"),
      workspaceId,
      whatsappAccountId: accountId,
      contactId,
      status: "open",
      lastMessageBody: null,
      lastMessageAt: now(),
      assignedUserId: null,
      unreadCount: 0,
      createdAt: now(),
      updatedAt: now(),
    };
    database.conversations.push(conversation);
  }
  return { contact, conversation };
}

export function createOverdueOwnerAlertJob(params: {
  store: JsonStore;
  realtime: Realtime;
}) {
  const { store, realtime } = params;
  let running: Promise<number> | null = null;

  // Marks the due steps as sent before sending, so a second sweep (or a
  // client snapshot) cannot send them again. Released if nothing went out.
  async function claim(orderId: string, nowMs: number) {
    return store.update((database): Claim | null => {
      const order = database.deliveryOrders.find((item) => item.id === orderId);
      if (!order) return null;
      const steps = pendingOwnerAlertSteps(order, nowMs);
      if (steps.length === 0) return null;
      const preferences =
        database.preferences.find(
          (item) => item.workspaceId === order.workspaceId,
        ) ?? null;
      const phones = driversAlertPhonesOf(preferences)
        .map((phone) => canonicalDirectPhone(phone) ?? "")
        .filter((phone) => phone.length >= 8);
      const account = alertAccount(database, order);
      if (phones.length === 0 || !account) return null;
      order.ownerAlertStepsSent = mergeAlertSteps(
        order.ownerAlertStepsSent,
        steps,
      );
      // Not updatedAt: that is the client's clock and decides which copy
      // wins, so bumping it could reject a close made at the same moment.
      order.serverUpdatedAt = now();
      return {
        order: structuredClone(order),
        steps,
        accountId: account.id,
        connectionId: account.externalInstanceId,
        phones,
        template: driversAlertMessageOf(preferences),
      };
    });
  }

  async function release(orderId: string, steps: number[]) {
    await store.update((database) => {
      const order = database.deliveryOrders.find((item) => item.id === orderId);
      if (!order) return;
      order.ownerAlertStepsSent = withoutAlertSteps(
        order.ownerAlertStepsSent,
        steps,
      );
      order.serverUpdatedAt = now();
    });
  }

  async function send(claimed: Claim, phone: string, body: string) {
    let externalMessageId: string | null = null;
    try {
      const sent = await whatsappClient.sendTextMessage(
        claimed.connectionId,
        phone,
        body,
      );
      if (sent.status === "failed") return false;
      externalMessageId = sent.messageId ?? null;
    } catch {
      return false;
    }
    const workspaceId = claimed.order.workspaceId;
    const result = await store.update((database) => {
      const { contact, conversation } = ensureConversation(
        database,
        workspaceId,
        claimed.accountId,
        phone,
      );
      const message: Message = {
        id: id("message"),
        workspaceId,
        conversationId: conversation.id,
        whatsappAccountId: claimed.accountId,
        contactId: contact.id,
        externalMessageId,
        direction: "bot",
        type: "text",
        body,
        mediaUrl: null,
        mediaMimeType: null,
        mediaFilename: null,
        status: "sent",
        sentByUserId: null,
        createdAt: now(),
        updatedAt: now(),
      };
      database.messages.push(message);
      conversation.lastMessageBody = body;
      conversation.lastMessageAt = message.createdAt;
      conversation.updatedAt = now();
      return {
        message: messageView(message, database),
        conversation: conversationView(conversation, database),
      };
    });
    realtime.emitToWorkspace(workspaceId, "message.created", {
      conversationId: result.conversation.id,
      message: result.message,
      conversation: result.conversation,
    });
    realtime.emitToWorkspace(
      workspaceId,
      "conversation.updated",
      result.conversation,
    );
    return true;
  }

  async function sweepOnce(nowMs: number) {
    const database = await store.read();
    const dueIds = database.deliveryOrders
      .filter((order) => pendingOwnerAlertSteps(order, nowMs).length > 0)
      .map((order) => order.id);
    let alerted = 0;
    for (const orderId of dueIds) {
      const claimed = await claim(orderId, nowMs);
      if (!claimed) continue;
      // Catching up on several steps sends one message, for the latest.
      const latest = claimed.steps[claimed.steps.length - 1] ?? 0;
      const body = ownerOverdueMessage(claimed.order, latest, claimed.template);
      let delivered = 0;
      for (const phone of claimed.phones) {
        if (await send(claimed, phone, body)) delivered += 1;
      }
      if (delivered === 0) {
        await release(orderId, claimed.steps);
      } else {
        alerted += 1;
      }
    }
    return alerted;
  }

  function sweep(nowMs = Date.now()) {
    if (!running) {
      running = sweepOnce(nowMs).finally(() => {
        running = null;
      });
    }
    return running;
  }

  function start(intervalMs: number) {
    const timer = setInterval(() => {
      sweep().catch((error: unknown) => {
        console.error("overdue owner alerts failed", error);
      });
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }

  return { sweep, start };
}
