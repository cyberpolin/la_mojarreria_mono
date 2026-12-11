export type ReplyMode = "local" | "backend";

export type PageRecord = {
  pageId: string;
  label: string;
  accessToken: string;
  // Instagram professional account linked to this Page. Its direct messages
  // arrive on the same webhook and are answered with the Page token.
  instagramAccountId: string | null;
  messengerEnabled: boolean;
  messengerReplyText: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicPage = {
  pageId: string;
  label: string;
  accessTokenConfigured: boolean;
  instagramAccountId: string | null;
  messengerEnabled: boolean;
  messengerReplyText: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicationRule = {
  id: string;
  pageId: string;
  enabled: boolean;
  matchAllPosts: boolean;
  postIds: string[];
  keywords: string[];
  replyText: string;
  topLevelOnly: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ParsedMessengerEvent = {
  kind: "messenger.message";
  pageId: string;
  eventId: string;
  senderId: string;
  messageId: string;
  text: string;
  timestamp: string;
};

export type ParsedCommentEvent = {
  kind: "publication.comment";
  pageId: string;
  eventId: string;
  commentId: string;
  postId: string;
  parentId: string | null;
  fromId: string | null;
  fromName: string | null;
  message: string;
  createdTime: string | null;
};

export type ParsedInstagramEvent = {
  kind: "instagram.message";
  instagramAccountId: string;
  eventId: string;
  senderId: string;
  messageId: string;
  text: string;
  timestamp: string;
};

export type ParsedFacebookEvent =
  | ParsedMessengerEvent
  | ParsedCommentEvent
  | ParsedInstagramEvent;

// The account the webhook entry was for: a Page, or an Instagram account.
export function eventSourceId(event: ParsedFacebookEvent): string {
  return event.kind === "instagram.message"
    ? event.instagramAccountId
    : event.pageId;
}

export type InboundOutcome =
  | "duplicate"
  | "ignored"
  | "no_rule"
  | "replied"
  | "forwarded"
  | "error";

export type InboundResult = {
  outcome: InboundOutcome;
  detail: string | null;
  retryable: boolean;
};
