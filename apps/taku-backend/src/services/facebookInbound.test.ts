import assert from "node:assert/strict";
import test from "node:test";
import { createEmptyDatabase } from "../store/jsonStore.js";
import type { FacebookPageLink } from "../types.js";
import {
  applyPageMessage,
  readFacebookEvent,
  type PageMessageEvent,
} from "./facebookInbound.js";

const link: FacebookPageLink = {
  id: "facebook_page_1",
  workspaceId: "ws_1",
  pageId: "123456",
  label: "La Mojarreria",
  createdAt: "2026-12-11T18:00:00.000Z",
  updatedAt: "2026-12-11T18:00:00.000Z",
};

function forwarded(data: Record<string, unknown>) {
  return {
    service: "fb-service",
    event: "messenger.message",
    pageId: "123456",
    eventId: "evt_1",
    receivedAt: "2026-12-11T18:00:00.000Z",
    data: {
      senderId: "7300000000004821",
      messageId: "m_1",
      text: "Hola",
      timestamp: "2026-12-11T18:00:00.000Z",
      ...data,
    },
  };
}

function helpers() {
  let next = 0;
  return {
    id: (prefix: string) => `${prefix}_${++next}`,
    now: "2026-12-11T18:00:01.000Z",
  };
}

test("reads a Messenger message forwarded by fb-service", () => {
  const parsed = readFacebookEvent(forwarded({}));
  assert.equal(parsed.kind, "page.message");
  if (parsed.kind !== "page.message") return;
  assert.equal(parsed.event.channel, "messenger");
  assert.equal(parsed.event.senderId, "7300000000004821");
  assert.equal(parsed.event.text, "Hola");
});

test("rejects events that are incomplete or not from fb-service", () => {
  assert.equal(
    readFacebookEvent({ ...forwarded({}), service: "x" }).kind,
    "invalid",
  );
  assert.equal(readFacebookEvent(forwarded({ text: "  " })).kind, "invalid");
  assert.equal(
    readFacebookEvent({ ...forwarded({}), pageId: "../pages" }).kind,
    "invalid",
  );
  assert.equal(
    readFacebookEvent({ ...forwarded({}), event: "publication.comment" }).kind,
    "publication.comment",
  );
});

test("one Messenger sender gets one contact and one conversation", () => {
  const database = createEmptyDatabase();
  const make = helpers();
  const parsed = readFacebookEvent(forwarded({}));
  assert.equal(parsed.kind, "page.message");
  const event = (parsed as { event: PageMessageEvent }).event;

  const first = applyPageMessage(database, link, event, make);
  assert.equal(first.duplicate, false);
  if (first.duplicate) return;
  assert.equal(first.contact.kind, "messenger");
  assert.equal(first.contact.phoneNumber, "");
  assert.equal(first.contact.name, "Messenger 4821");
  assert.equal(first.conversation.channel, "messenger");
  assert.equal(first.conversation.whatsappAccountId, "facebook:123456");
  assert.equal(first.conversation.unreadCount, 1);

  const second = applyPageMessage(
    database,
    link,
    { ...event, messageId: "m_2", text: "Tienen mojarra?" },
    make,
  );
  assert.equal(second.duplicate, false);
  if (second.duplicate) return;
  assert.equal(second.conversation.id, first.conversation.id);
  assert.equal(second.conversation.unreadCount, 2);
  assert.equal(database.contacts.length, 1);
  assert.equal(database.conversations.length, 1);

  const replay = applyPageMessage(database, link, event, make);
  assert.equal(replay.duplicate, true);
  assert.equal(database.messages.length, 2);
});

test("Instagram messages get their own contact and chat", () => {
  const database = createEmptyDatabase();
  const parsed = readFacebookEvent({
    ...forwarded({ instagramAccountId: "178400", senderId: "5550001111" }),
    event: "instagram.message",
  });
  assert.equal(parsed.kind, "page.message");
  const event = (parsed as { event: PageMessageEvent }).event;
  assert.equal(event.channel, "instagram");
  assert.equal(event.instagramAccountId, "178400");

  const applied = applyPageMessage(database, link, event, helpers());
  assert.equal(applied.duplicate, false);
  if (applied.duplicate) return;
  assert.equal(applied.contact.kind, "instagram");
  assert.equal(applied.contact.name, "Instagram 1111");
  assert.equal(applied.conversation.channel, "instagram");
  assert.equal(applied.conversation.whatsappAccountId, "instagram:123456");
});

test("Instagram events need the Instagram account id", () => {
  assert.equal(
    readFacebookEvent({ ...forwarded({}), event: "instagram.message" }).kind,
    "invalid",
  );
});
