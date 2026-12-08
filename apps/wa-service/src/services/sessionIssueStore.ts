import { recordDebugLog } from "./debugLogStore.js";

export type SessionIssue = {
  detected: boolean;
  reason: string | null;
  count: number;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  lastMessage: string | null;
};

const SESSION_ISSUE_PATTERNS = [
  "bad mac",
  "failed to decrypt",
  "no session found to decrypt",
  "session error",
];

let currentIssue: SessionIssue = {
  detected: false,
  reason: null,
  count: 0,
  firstSeenAt: null,
  lastSeenAt: null,
  lastMessage: null,
};

export function isSessionIssueMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return SESSION_ISSUE_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export function recordSessionIssue(params: {
  reason: string;
  message: string;
}): SessionIssue {
  const now = new Date().toISOString();
  currentIssue = {
    detected: true,
    reason: params.reason,
    count: currentIssue.count + 1,
    firstSeenAt: currentIssue.firstSeenAt ?? now,
    lastSeenAt: now,
    lastMessage:
      params.message.length > 500
        ? `${params.message.slice(0, 500)}...`
        : params.message,
  };

  recordDebugLog({
    level: "error",
    event: "whatsapp_session_issue_detected",
    data: currentIssue,
  });

  return currentIssue;
}

export function getSessionIssue(): SessionIssue {
  return { ...currentIssue };
}

export function resetSessionIssue(): void {
  currentIssue = {
    detected: false,
    reason: null,
    count: 0,
    firstSeenAt: null,
    lastSeenAt: null,
    lastMessage: null,
  };
}

// Per-connection decrypt failures, counted in one-minute buckets so a number
// whose Signal session is broken can be told apart from a slow service.
const SESSION_ISSUE_WINDOW_MINUTES = 10;

type ConnectionIssueState = {
  buckets: Map<number, number>;
  total: number;
  lastSeenAt: string | null;
  lastMessage: string | null;
};

export type ConnectionSessionIssue = {
  recentFailures: number;
  windowMinutes: number;
  totalFailures: number;
  lastSeenAt: string | null;
  lastMessage: string | null;
};

const issuesByConnection = new Map<string, ConnectionIssueState>();

function pruneBuckets(state: ConnectionIssueState, nowMs: number): void {
  const oldestMinute =
    Math.floor(nowMs / 60_000) - SESSION_ISSUE_WINDOW_MINUTES + 1;
  for (const minute of state.buckets.keys()) {
    if (minute < oldestMinute) state.buckets.delete(minute);
  }
}

export function recordConnectionSessionIssue(
  connectionId: string,
  message: string,
  nowMs = Date.now(),
): void {
  const state = issuesByConnection.get(connectionId) ?? {
    buckets: new Map<number, number>(),
    total: 0,
    lastSeenAt: null,
    lastMessage: null,
  };
  const minute = Math.floor(nowMs / 60_000);
  state.buckets.set(minute, (state.buckets.get(minute) ?? 0) + 1);
  pruneBuckets(state, nowMs);
  state.total += 1;
  state.lastSeenAt = new Date(nowMs).toISOString();
  state.lastMessage =
    message.length > 300 ? `${message.slice(0, 300)}...` : message;
  issuesByConnection.set(connectionId, state);
}

export function getConnectionSessionIssue(
  connectionId: string,
  nowMs = Date.now(),
): ConnectionSessionIssue {
  const state = issuesByConnection.get(connectionId);
  if (!state) {
    return {
      recentFailures: 0,
      windowMinutes: SESSION_ISSUE_WINDOW_MINUTES,
      totalFailures: 0,
      lastSeenAt: null,
      lastMessage: null,
    };
  }
  pruneBuckets(state, nowMs);
  let recentFailures = 0;
  for (const count of state.buckets.values()) recentFailures += count;
  return {
    recentFailures,
    windowMinutes: SESSION_ISSUE_WINDOW_MINUTES,
    totalFailures: state.total,
    lastSeenAt: state.lastSeenAt,
    lastMessage: state.lastMessage,
  };
}

export function resetConnectionSessionIssue(connectionId: string): void {
  issuesByConnection.delete(connectionId);
}
