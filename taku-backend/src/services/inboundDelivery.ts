const claimedAt = new Map<string, number>();
const WINDOW_MS = 60_000;

export function claimInboundDelivery(
  externalMessageId: string,
  now = Date.now(),
) {
  const previous = claimedAt.get(externalMessageId);
  if (previous != null && now - previous < WINDOW_MS) return false;
  claimedAt.set(externalMessageId, now);
  if (claimedAt.size > 500) {
    for (const [id, at] of claimedAt) {
      if (now - at >= WINDOW_MS) claimedAt.delete(id);
    }
  }
  return true;
}

export function releaseInboundDelivery(externalMessageId: string) {
  claimedAt.delete(externalMessageId);
}
