import assert from "node:assert/strict";
import test from "node:test";
import { destinationsSummary, isGroupDestination } from "./prodDestinations";

test("tells groups from driver phones", () => {
  assert.equal(isGroupDestination("120363000000000001@g.us"), true);
  assert.equal(isGroupDestination("5219931234567"), false);
});

test("summarizes one destination by name and several by count", () => {
  const names = { "120363000000000001@g.us": "Repartidores centro" };
  assert.equal(
    destinationsSummary(["120363000000000001@g.us"], names),
    "Repartidores centro",
  );
  assert.equal(destinationsSummary(["5219931234567"], {}), "5219931234567");
  assert.equal(
    destinationsSummary(["1@g.us", "2@g.us", "5219931234567"], {}),
    "2 grupos · 1 repartidor",
  );
  assert.equal(
    destinationsSummary(["5219931234567", "5219937654321"], {}),
    "2 repartidores",
  );
});
