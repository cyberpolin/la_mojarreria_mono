import assert from "node:assert/strict";
import test from "node:test";
import { isDriversTestChat, sameLocalPhone, dedupeMessages } from "./helpers";
import type { InboxConversation, InboxMessage } from "./types";

function chat(phone: string, group = false): InboxConversation {
  return {
    id: "conversation",
    status: "open",
    unreadCount: 0,
    isGroup: group,
    contact: {
      id: "contact",
      phoneNumber: phone,
      name: group ? "Pruebas" : "Carlos",
      kind: group ? "group" : "direct",
    },
  } as InboxConversation;
}

test("matches the test phone with or without the country code", () => {
  assert.equal(sameLocalPhone("5219931175435", "9931175435"), true);
  assert.equal(sameLocalPhone("5219931175435", "5219930000000"), false);
});

test("the test destination chat is a direct conversation", () => {
  assert.equal(isDriversTestChat(chat("5219931175435"), "9931175435"), true);
  assert.equal(
    isDriversTestChat(chat("5219931175435@g.us", true), "5219931175435"),
    false,
  );
  assert.equal(
    isDriversTestChat(chat("5219930000000"), "5219931175435"),
    false,
  );
});

function message(id: string, externalMessageId: string): InboxMessage {
  return {
    id,
    externalMessageId,
    direction: "inbound",
    body: "quiero 2 mojarras",
    status: "received",
    createdAt: "2026-12-01T20:51:36.188Z",
  };
}

test("repeated webhook copies of one WhatsApp message stay a single bubble", () => {
  const copies = Array.from({ length: 11 }, (_, index) =>
    message(`message_${index}`, "3EB05A64875ACF26D09CDC"),
  );
  const visible = dedupeMessages(copies);
  assert.equal(visible.length, 1);
  assert.equal(visible[0]?.body, "quiero 2 mojarras");
});
