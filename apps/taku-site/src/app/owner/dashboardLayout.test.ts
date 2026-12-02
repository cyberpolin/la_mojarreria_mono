import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeDashboardOrder,
  placeCard,
  reorderCards,
} from "./dashboardLayout";

test("drops unknown cards and keeps the rest in place", () => {
  assert.deepEqual(
    normalizeDashboardOrder(["expenses", "users", "expenses", "nope"]),
    [
      "expenses",
      "users",
      "drivers",
      "automation",
      "messages",
      "numbers",
      "menu",
    ],
  );
});

test("places a card at the drop index without moving hidden cards", () => {
  const order = [
    "drivers",
    "automation",
    "messages",
    "users",
    "expenses",
    "numbers",
  ];
  assert.deepEqual(placeCard(order, order, "numbers", 0)[0], "numbers");
  assert.equal(placeCard(order, ["numbers"], "numbers", 0).at(-2), "numbers");
  assert.equal(placeCard(order, ["numbers"], "numbers", 0).at(-1), "menu");
});

test("reorders only the cards that are on screen", () => {
  const order = [
    "drivers",
    "automation",
    "messages",
    "users",
    "expenses",
    "numbers",
  ];
  assert.equal(
    reorderCards(order, ["numbers"], "numbers", "numbers").at(-2),
    "numbers",
  );
  assert.equal(
    reorderCards(order, ["numbers"], "numbers", "numbers").at(-1),
    "menu",
  );
  assert.deepEqual(
    reorderCards(order, order, "numbers", "drivers")[0],
    "numbers",
  );
  assert.deepEqual(
    reorderCards(
      order,
      ["drivers", "automation", "messages", "users", "expenses"],
      "expenses",
      "drivers",
    ).slice(0, 2),
    ["expenses", "drivers"],
  );
});
