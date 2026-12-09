import { isGroupDestination } from "../../app/owner/prodDestinations";

export type OrderDestinationLookup<C extends { id: string }> = {
  // accountId undefined searches every WhatsApp number.
  find(destination: string, accountId?: string): Promise<C | null>;
  createDirect(phone: string, accountId: string): Promise<C>;
};

export type ResolvedOrderDestinations<C> = {
  conversations: C[];
  // Configured destinations that could not be reached, in config order.
  missing: string[];
};

// Production sends to every configured destination; test mode to the single
// test destination.
export function orderDestinationsFor(preferences: {
  mode: "prod" | "test";
  prodDestinations: readonly string[];
  testPhone: string;
}): string[] {
  if (preferences.mode === "test") {
    return preferences.testPhone ? [preferences.testPhone] : [];
  }
  return [...preferences.prodDestinations];
}

// Finds the chat for each destination. The chat on the order's own number is
// preferred; a group may live on another number, so that is tried next. A
// driver phone with no chat gets one on the order's number. Anything not found
// is reported in `missing` instead of being skipped.
export async function resolveOrderDestinations<C extends { id: string }>(
  destinations: readonly string[],
  accountId: string | undefined,
  lookup: OrderDestinationLookup<C>,
): Promise<ResolvedOrderDestinations<C>> {
  const scoped = accountId && accountId !== "all" ? accountId : undefined;
  const results = await Promise.all(
    destinations.map(async (destination) => {
      try {
        const own = await lookup.find(destination, scoped);
        if (own) return own;
        if (!isGroupDestination(destination) && scoped) {
          return await lookup.createDirect(destination, scoped);
        }
        return scoped ? await lookup.find(destination) : null;
      } catch {
        return null;
      }
    }),
  );
  const conversations: C[] = [];
  const missing: string[] = [];
  results.forEach((conversation, index) => {
    if (!conversation) {
      missing.push(destinations[index] ?? "");
      return;
    }
    if (!conversations.some((item) => item.id === conversation.id)) {
      conversations.push(conversation);
    }
  });
  return { conversations, missing };
}

export function missingDestinationLabel(destination: string) {
  return isGroupDestination(destination)
    ? `grupo ${destination.replace(/@g\.us$/i, "").slice(-6)}`
    : destination;
}
