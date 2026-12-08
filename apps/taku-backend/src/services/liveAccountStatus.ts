import type { WhatsAppStatus } from "../types.js";

export type RemoteSessionIssue = {
  recentFailures?: number;
  windowMinutes?: number;
  lastSeenAt?: string | null;
};

// Why a number may not be working, so the owner knows what to fix:
// - service_unreachable: WhatsApp Service (our server) did not answer.
//   The phone and the session may be fine; restart the service.
// - session_failing: the service answers but messages for this number keep
//   failing to decrypt. The session is damaged; link the number again by QR.
// - ok: nothing wrong detected.
export type ConnectionHealth = "ok" | "service_unreachable" | "session_failing";

// A handful of failures happen normally (a contact reinstalls WhatsApp) and
// Baileys recovers by itself; a broken session fails on most messages.
export const SESSION_FAILING_THRESHOLD = 30;

export type LiveCheck =
  | { answered: false }
  | { answered: true; sessionIssue?: RemoteSessionIssue | null };

export function liveAccountStatus<T extends { status: WhatsAppStatus }>(
  view: T,
  check: LiveCheck | undefined,
): T & {
  statusUnconfirmed: boolean;
  connectionHealth: ConnectionHealth;
  recentDecryptFailures: number;
} {
  if (!check) {
    return {
      ...view,
      statusUnconfirmed: false,
      connectionHealth: "ok",
      recentDecryptFailures: 0,
    };
  }
  if (!check.answered) {
    // The saved status can say "connected" long after the session died, and
    // we cannot vouch for it, so screens must not show it as connected.
    return {
      ...view,
      status: view.status === "connected" ? "disconnected" : view.status,
      statusUnconfirmed: true,
      connectionHealth: "service_unreachable",
      recentDecryptFailures: 0,
    };
  }
  const failures = check.sessionIssue?.recentFailures ?? 0;
  return {
    ...view,
    statusUnconfirmed: false,
    connectionHealth:
      failures >= SESSION_FAILING_THRESHOLD ? "session_failing" : "ok",
    recentDecryptFailures: failures,
  };
}
