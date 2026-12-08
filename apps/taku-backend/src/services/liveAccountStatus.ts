import type { WhatsAppStatus } from "../types.js";

// The saved status can say "connected" long after the WhatsApp session died
// (for example when WhatsApp Service hangs and stops reporting). When the
// live check gets no answer we cannot vouch for that, so screens must not
// show the number as connected.
export function liveAccountStatus<T extends { status: WhatsAppStatus }>(
  view: T,
  liveCheckFailed: boolean,
): T & { statusUnconfirmed: boolean } {
  if (liveCheckFailed && view.status === "connected") {
    return { ...view, status: "disconnected", statusUnconfirmed: true };
  }
  return { ...view, statusUnconfirmed: liveCheckFailed };
}
