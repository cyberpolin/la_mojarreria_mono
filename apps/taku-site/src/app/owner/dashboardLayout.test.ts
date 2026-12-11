import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeDashboardOrder,
  placeCard,
  reorderCards,
  slotIndex,
  splitIntoColumns,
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
      "ads",
      "facebook",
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
    "ads",
    "facebook",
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
    "ads",
    "facebook",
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

test("splits the order into columns left to right", () => {
  assert.deepEqual(splitIntoColumns(["a", "b", "c", "d", "e"], 3), [
    ["a", "d"],
    ["b", "e"],
    ["c"],
  ]);
  assert.deepEqual(splitIntoColumns(["a", "b"], 1), [["a", "b"]]);
});

test("maps a column and row back to an order index", () => {
  assert.equal(slotIndex(1, 1, 3, 7), 4);
  assert.equal(slotIndex(0, 2, 3, 7), 6);
  // A slot past the last card falls back to the last position.
  assert.equal(slotIndex(1, 2, 3, 7), 6);
  assert.equal(slotIndex(5, 0, 3, 7), 2);
  assert.equal(slotIndex(0, 0, 3, 0), 0);
});

test("a card dropped on a slot ends up in that column and row", () => {
  const visible = ["drivers", "automation", "messages", "users", "expenses"];
  const index = slotIndex(1, 1, 3, visible.length);
  const next = placeCard(visible, visible, "drivers", index);
  const columns = splitIntoColumns(
    next.filter((id) => visible.includes(id)),
    3,
  );
  assert.equal(columns[1]?.[1], "drivers");
});
