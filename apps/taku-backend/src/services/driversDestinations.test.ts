import assert from "node:assert/strict";
import test from "node:test";
import type { Preferences } from "../types.js";
import {
  driversProdDestinationsOf,
  MAX_DRIVERS_DESTINATIONS,
  parseDriversDestinations,
} from "./driversDestinations.js";

test("keeps groups, canonicalizes phones and drops duplicates", () => {
  const parsed = parseDriversDestinations([
    "120363000000000001@g.us",
    "9931234567",
    "529931234567",
    " ",
    "120363000000000001@g.us",
  ]);
  assert.deepEqual(parsed, {
    ok: true,
    destinations: ["120363000000000001@g.us", "5219931234567"],
  });
});

test("rejects values that are not a phone or a group", () => {
  assert.deepEqual(parseDriversDestinations(["123"]), {
    ok: false,
    error: { kind: "invalid", value: "123" },
  });
  assert.deepEqual(parseDriversDestinations("9931234567"), {
    ok: false,
    error: { kind: "not_a_list" },
  });
});

test("caps the number of destinations", () => {
  const many = Array.from(
    { length: MAX_DRIVERS_DESTINATIONS + 1 },
    (_, index) => `9931${String(index).padStart(6, "0")}`,
  );
  assert.deepEqual(parseDriversDestinations(many), {
    ok: false,
    error: { kind: "too_many" },
  });
});

test("falls back to the single production phone from older data", () => {
  const base = { driversProdPhone: "120363000000000001@g.us" } as Preferences;
  assert.deepEqual(driversProdDestinationsOf(base), [
    "120363000000000001@g.us",
  ]);
  assert.deepEqual(
    driversProdDestinationsOf({
      ...base,
      driversProdDestinations: ["5219931234567"],
    }),
    ["5219931234567"],
  );
  assert.deepEqual(driversProdDestinationsOf(null), []);
});
