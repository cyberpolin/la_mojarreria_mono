import type {
  Contact,
  Conversation,
  Database,
  FacebookPageLink,
  Message,
} from "../types.js";

// Turns events forwarded by fb-service (POST /webhooks/facebook) into the
// same contacts, conversations and messages the inbox shows for WhatsApp.

export type MessengerEvent = {
  pageId: string;
  eventId: string;
  senderId: string;
  messageId: string;
  text: string;
  timestamp: string;
};

export type FacebookEvent =
  | { kind: "messenger.message"; event: MessengerEvent }
  | { kind: "publication.comment"; pageId: string }
  | { kind: "invalid"; message: string };

const PAGE_ID = /^[0-9]{1,40}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

export function isFacebookPageId(value: string) {
  return PAGE_ID.test(value);
}

export function messengerAccountId(pageId: string) {
  return `facebook:${pageId}`;
}

export function readFacebookEvent(body: unknown): FacebookEvent {
  if (!isRecord(body) || body.service !== "fb-service") {
    return { kind: "invalid", message: "El evento no viene de fb-service." };
  }
  const pageId = text(body.pageId, 40);
  if (!pageId || !isFacebookPageId(pageId)) {
    return { kind: "invalid", message: "pageId no es valido." };
  }
  if (body.event === "publication.comment") {
    return { kind: "publication.comment", pageId };
  }
  if (body.event !== "messenger.message" || !isRecord(body.data)) {
    return { kind: "invalid", message: "Evento de Facebook no soportado." };
  }
  const eventId = text(body.eventId, 200);
  const senderId = text(body.data.senderId, 80);
  const messageId = text(body.data.messageId, 200);
  const messageText = text(body.data.text, 4000);
  const rawTimestamp = text(body.data.timestamp, 40);
  if (!eventId || !senderId || !messageId || !messageText) {
    return { kind: "invalid", message: "Mensaje de Messenger incompleto." };
  }
  const parsed = rawTimestamp ? Date.parse(rawTimestamp) : Number.NaN;
  return {
    kind: "messenger.message",
    event: {
      pageId,
      eventId,
      senderId,
      messageId,
      text: messageText,
      timestamp: Number.isNaN(parsed)
        ? new Date().toISOString()
        : new Date(parsed).toISOString(),
    },
  };
}

// Messenger does not send the person's name; this keeps the inbox readable
// until someone renames the contact.
export function messengerContactName(senderId: string) {
  return `Messenger ${senderId.slice(-4)}`;
}

export function applyMessengerMessage(
  database: Database,
  link: FacebookPageLink,
  event: MessengerEvent,
  helpers: { id: (prefix: string) => string; now: string },
):
  | { duplicate: true }
  | {
      duplicate: false;
      contact: Contact;
      conversation: Conversation;
      message: Message;
    } {
  const workspaceId = link.workspaceId;
  const accountId = messengerAccountId(link.pageId);
  if (
    database.messages.some(
      (item) =>
        item.workspaceId === workspaceId &&
        item.direction === "inbound" &&
        item.externalMessageId === event.messageId,
    )
  ) {
    return { duplicate: true };
  }

  let contact = database.contacts.find(
    (item) =>
      item.workspaceId === workspaceId &&
      item.kind === "messenger" &&
      item.externalId === event.senderId,
  );
  if (!contact) {
    contact = {
      id: helpers.id("contact"),
      workspaceId,
      phoneNumber: "",
      name: messengerContactName(event.senderId),
      profilePictureUrl: null,
      notes: null,
      kind: "messenger",
      externalId: event.senderId,
      createdAt: helpers.now,
      updatedAt: helpers.now,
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
      id: helpers.id("conversation"),
      workspaceId,
      whatsappAccountId: accountId,
      contactId,
      status: "open",
      lastMessageBody: null,
      lastMessageAt: null,
      assignedUserId: null,
      unreadCount: 0,
      channel: "messenger",
      facebookPageId: link.pageId,
      createdAt: helpers.now,
      updatedAt: helpers.now,
    };
    database.conversations.push(conversation);
  }

  const message: Message = {
    id: helpers.id("message"),
    workspaceId,
    conversationId: conversation.id,
    whatsappAccountId: accountId,
    contactId,
    externalMessageId: event.messageId,
    direction: "inbound",
    type: "text",
    body: event.text,
    mediaUrl: null,
    mediaMimeType: null,
    mediaFilename: null,
    status: "received",
    sentByUserId: null,
    createdAt: helpers.now,
    updatedAt: helpers.now,
  };
  database.messages.push(message);
  conversation.lastMessageBody = event.text;
  conversation.lastMessageAt = message.createdAt;
  conversation.unreadCount += 1;
  conversation.updatedAt = helpers.now;
  return { duplicate: false, contact, conversation, message };
}
