import type { Preferences } from "../types.js";
import { canonicalDirectPhone } from "./contactPhones.js";

// Production orders go to every destination in this list: WhatsApp groups
// (JIDs ending in @g.us) and individual drivers (canonical phones).
export const MAX_DRIVERS_DESTINATIONS = 20;

export type DestinationError =
  | { kind: "not_a_list" }
  | { kind: "invalid"; value: string }
  | { kind: "too_many" };

export function isGroupDestination(value: string) {
  return value.trim().toLowerCase().endsWith("@g.us");
}

export function normalizeDriversDestination(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isGroupDestination(trimmed)) return trimmed;
  return canonicalDirectPhone(trimmed);
}

export function parseDriversDestinations(
  value: unknown,
):
  | { ok: true; destinations: string[] }
  | { ok: false; error: DestinationError } {
  if (!Array.isArray(value))
    return { ok: false, error: { kind: "not_a_list" } };
  const destinations: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      return { ok: false, error: { kind: "invalid", value: String(item) } };
    }
    if (!item.trim()) continue;
    const normalized = normalizeDriversDestination(item);
    if (!normalized) {
      return { ok: false, error: { kind: "invalid", value: item } };
    }
    if (!destinations.includes(normalized)) destinations.push(normalized);
  }
  if (destinations.length > MAX_DRIVERS_DESTINATIONS) {
    return { ok: false, error: { kind: "too_many" } };
  }
  return { ok: true, destinations };
}

// Older data only has the single driversProdPhone; treat it as a one-item list.
export function driversProdDestinationsOf(
  preferences?: Preferences | null,
): string[] {
  if (Array.isArray(preferences?.driversProdDestinations)) {
    return preferences.driversProdDestinations.filter(
      (item): item is string =>
        typeof item === "string" && Boolean(item.trim()),
    );
  }
  const single = preferences?.driversProdPhone?.trim();
  return single ? [single] : [];
}
