import assert from "node:assert/strict";
import test from "node:test";
import {
  missingDestinationLabel,
  orderDestinationsFor,
  resolveOrderDestinations,
  type OrderDestinationLookup,
} from "./orderDestinations";

type Chat = { id: string };

// Chats keyed by "destination|accountId".
function fakeLookup(chats: Record<string, string>) {
  const created: string[] = [];
  const lookup: OrderDestinationLookup<Chat> = {
    async find(destination, accountId) {
      if (accountId) {
        const id = chats[`${destination}|${accountId}`];
        return id ? { id } : null;
      }
      const key = Object.keys(chats).find((item) =>
        item.startsWith(`${destination}|`),
      );
      return key ? { id: chats[key] as string } : null;
    },
    async createDirect(phone, accountId) {
      created.push(`${phone}|${accountId}`);
      return { id: `new:${phone}` };
    },
  };
  return { lookup, created };
}

test("production sends to every destination, test mode to the test one", () => {
  const prefs = {
    prodDestinations: ["1@g.us", "5219931234567"],
    testPhone: "9@g.us",
  };
  assert.deepEqual(orderDestinationsFor({ ...prefs, mode: "prod" }), [
    "1@g.us",
    "5219931234567",
  ]);
  assert.deepEqual(orderDestinationsFor({ ...prefs, mode: "test" }), [
    "9@g.us",
  ]);
  assert.deepEqual(
    orderDestinationsFor({ ...prefs, mode: "test", testPhone: "" }),
    [],
  );
});

test("a single destination is used as configured, not swapped for another group", async () => {
  const { lookup } = fakeLookup({ "2@g.us|acc_a": "chat2" });
  const result = await resolveOrderDestinations(["1@g.us"], "acc_a", lookup);
  assert.deepEqual(result, { conversations: [], missing: ["1@g.us"] });
});

test("finds a group that lives on another WhatsApp number", async () => {
  const { lookup } = fakeLookup({
    "1@g.us|acc_a": "chat1",
    "2@g.us|acc_b": "chat2",
  });
  const result = await resolveOrderDestinations(
    ["1@g.us", "2@g.us"],
    "acc_a",
    lookup,
  );
  assert.deepEqual(result.conversations, [{ id: "chat1" }, { id: "chat2" }]);
  assert.deepEqual(result.missing, []);
});

test("creates a chat for a driver phone on the order's number", async () => {
  const { lookup, created } = fakeLookup({});
  const result = await resolveOrderDestinations(
    ["5219931234567"],
    "acc_a",
    lookup,
  );
  assert.deepEqual(result.conversations, [{ id: "new:5219931234567" }]);
  assert.deepEqual(created, ["5219931234567|acc_a"]);
});

test("reports unknown groups and lookup errors as missing", async () => {
  const { lookup } = fakeLookup({ "1@g.us|acc_a": "chat1" });
  const failing: OrderDestinationLookup<Chat> = {
    ...lookup,
    async find(destination, accountId) {
      if (destination === "3@g.us") throw new Error("offline");
      return lookup.find(destination, accountId);
    },
  };
  const result = await resolveOrderDestinations(
    ["1@g.us", "2@g.us", "3@g.us"],
    "acc_a",
    failing,
  );
  assert.deepEqual(result.conversations, [{ id: "chat1" }]);
  assert.deepEqual(result.missing, ["2@g.us", "3@g.us"]);
});

test("does not send twice to the same chat", async () => {
  const { lookup } = fakeLookup({ "1@g.us|acc_a": "chat1" });
  const result = await resolveOrderDestinations(
    ["1@g.us", "1@g.us"],
    "acc_a",
    lookup,
  );
  assert.deepEqual(result.conversations, [{ id: "chat1" }]);
});

test("without an order number, phones are searched but not created", async () => {
  const { lookup, created } = fakeLookup({});
  const result = await resolveOrderDestinations(
    ["5219931234567"],
    "all",
    lookup,
  );
  assert.deepEqual(result.missing, ["5219931234567"]);
  assert.deepEqual(created, []);
});

test("labels a missing group by the end of its id", () => {
  assert.equal(
    missingDestinationLabel("120363000000123456@g.us"),
    "grupo 123456",
  );
  assert.equal(missingDestinationLabel("5219931234567"), "5219931234567");
});
