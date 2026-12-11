export type Role = "owner" | "admin" | "agent";
export type AdminRole =
  | "super_owner"
  | "super_admin"
  | "support_admin"
  | "billing_admin"
  | "readonly_admin";
export type WorkspaceStatus = "trial" | "active" | "suspended" | "cancelled";
export type WorkspacePlan = "free" | "starter" | "business" | "enterprise";
export type UserStatus = "active" | "disabled" | "invited";
export type AdminUserStatus = "active" | "disabled" | "invited";
export type WhatsAppStatus =
  | "pending"
  | "qr_required"
  | "connecting"
  | "connected"
  | "disconnected"
  | "failed"
  | "disabled";
export type ConversationStatus = "open" | "pending" | "closed" | "archived";
export type MessageDirection = "inbound" | "outbound" | "bot" | "system";
export type MessageType =
  | "text"
  | "image"
  | "audio"
  | "video"
  | "document"
  | "location"
  | "sticker"
  | "unknown";
export type MessageStatus =
  | "created"
  | "queued"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "received";
export type MatchType = "exact" | "contains" | "starts_with";
export type TakuBotStatus = "draft" | "active" | "paused";
export type BotAssignmentMode =
  | "disabled"
  | "always"
  | "business_hours"
  | "outside_business_hours";
export type AfterHoursResponder = "static_message" | "assigned_bot" | "none";
export type AutomationDecision =
  | "ignored"
  | "static_reply"
  | "bot_reply"
  | "blocked"
  | "error";

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  status: WorkspaceStatus;
  plan: WorkspacePlan;
  timezone: string;
  unreadWeekStart?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type User = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  status: UserStatus;
  lastLoginAt: string | null;
  dashboardLayouts?: Record<
    string,
    {
      order: string[];
      updatedAt: string;
    }
  >;
  createdAt: string;
  updatedAt: string;
};

export type Membership = {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  status: UserStatus;
  invitationSentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WhatsAppAccount = {
  id: string;
  workspaceId: string;
  externalInstanceId: string;
  phoneNumber: string | null;
  displayName: string;
  description: string | null;
  timezone: string;
  status: WhatsAppStatus;
  qrCode: string | null;
  enabled: boolean;
  timeClockEnabled: boolean;
  useWorkspaceBusinessHours: boolean;
  useWorkspaceBotSettings: boolean;
  lastConnectedAt: string | null;
  lastDisconnectedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Contact = {
  id: string;
  workspaceId: string;
  phoneNumber: string;
  name: string | null;
  profilePictureUrl: string | null;
  notes: string | null;
  kind?: "direct" | "group" | "messenger" | "instagram";
  // Messenger or Instagram scoped user id; phoneNumber stays empty for these.
  externalId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Conversation = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string;
  contactId: string;
  status: ConversationStatus;
  lastMessageBody: string | null;
  lastMessageAt: string | null;
  assignedUserId: string | null;
  unreadCount: number;
  pinned?: boolean;
  // Absent means WhatsApp. Messenger chats store "facebook:<pageId>" and
  // Instagram chats "instagram:<pageId>" in whatsappAccountId, which matches
  // no WhatsApp account.
  channel?: "whatsapp" | "messenger" | "instagram";
  facebookPageId?: string | null;
  createdAt: string;
  updatedAt: string;
};

// Links a Facebook Page to a workspace. The Page token lives in fb-service.
export type FacebookPageLink = {
  id: string;
  workspaceId: string;
  pageId: string;
  label: string;
  // Instagram professional account linked to the Page, if any.
  instagramAccountId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Message = {
  id: string;
  workspaceId: string;
  conversationId: string;
  whatsappAccountId: string;
  contactId: string;
  externalMessageId: string | null;
  direction: MessageDirection;
  type: MessageType;
  body: string | null;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaFilename: string | null;
  latitude?: number | null;
  longitude?: number | null;
  status: MessageStatus;
  sentByUserId: string | null;
  senderPhone?: string | null;
  senderName?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BusinessHour = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string | null;
  dayOfWeek: number;
  opensAt: string | null;
  closesAt: string | null;
  isClosed: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BotSettings = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string | null;
  enabled: boolean;
  afterHoursEnabled: boolean;
  afterHoursResponder: AfterHoursResponder;
  afterHoursMessage: string | null;
  rulesEnabled: boolean;
  aiEnabled: boolean;
  externalBotId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TakuBot = {
  id: string;
  workspaceId: string;
  name: string;
  instructions: string;
  includeMenu: boolean;
  status: TakuBotStatus;
  externalAssistantId: string | null;
  clientId: string | null;
  clientToken: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BotAssignment = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string;
  botId: string;
  enabled: boolean;
  mode: BotAssignmentMode;
  createdAt: string;
  updatedAt: string;
};

export type FaqAutoReply = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string | null;
  intent: string;
  title: string;
  phrases: string[];
  responseText: string;
  enabled: boolean;
  threshold: number;
  createdAt: string;
  updatedAt: string;
};

export type AutomationRule = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string | null;
  keyword: string;
  matchType: MatchType;
  responseText: string;
  enabled: boolean;
  avoidIfAgentResponded: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AutomationBlockedContact = {
  id: string;
  workspaceId: string;
  phoneNumber: string;
  label: string | null;
  reason: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AutomationDecisionLog = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string;
  conversationId: string;
  messageId: string;
  botId: string | null;
  assignmentId: string | null;
  decision: AutomationDecision;
  reason: string;
  responseText: string | null;
  createdAt: string;
};

export type DriversGroupMode = "prod" | "test";

export type Preferences = {
  id: string;
  workspaceId: string;
  defaultConversationStatus: ConversationStatus;
  autoCloseEnabled: boolean;
  autoCloseAfterHours: number | null;
  showBotMessages: boolean;
  agentsCanCloseConversations: boolean;
  agentsCanReassignConversations: boolean;
  driversGroupMode?: DriversGroupMode;
  driversProdPhone?: string | null;
  // Groups (@g.us) and driver phones that receive production orders.
  // driversProdPhone mirrors the first item for older clients.
  driversProdDestinations?: string[] | null;
  driversTestPhone?: string | null;
  driversOrderMessage?: string | null;
  driversCustomerMessage?: string | null;
  driversDriverMessage?: string | null;
  driversAlertMessage?: string | null;
  driversAlertPhones?: string[] | null;
  createdAt: string;
  updatedAt: string;
};

export type CustomerLocation = {
  id: string;
  workspaceId: string;
  customerPhone: string;
  name: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  updatedAt: string;
};

export type AuditLog = {
  id: string;
  workspaceId: string | null;
  userId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type PaymentIntent = {
  id: string;
  workspaceId: string | null;
  email: string;
  plan: WorkspacePlan;
  status: "pending" | "paid" | "attached";
  amountUsd: number;
  provider: "mercadopago";
  providerPaymentId: string | null;
  paidAt: string | null;
  attachedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  status: AdminUserStatus;
  requires2fa: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminAuditLog = {
  id: string;
  adminUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  workspaceId: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type AttendancePunch = {
  id: string;
  workspaceId: string;
  whatsappAccountId: string;
  employeeId: string;
  employeeName: string;
  phoneNumber: string;
  type: "entrada" | "salida";
  dayKey: string;
  createdAt: string;
};

export type MenuItem = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  category: string | null;
  priceCents: number;
  available: boolean;
  sortOrder: number;
  imagePublicId: string | null;
  imageUrl: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

// Synced from the owner's browser; see services/deliveryOrders.ts.
export type DeliveryOrderRecord = {
  id: string;
  workspaceId: string;
  payment: "efectivo" | "transferencia";
  kilometers: number;
  mojarras: number;
  empanadas: number;
  extraKilometers: number;
  delivery: number;
  mojarraTotal: number;
  empanadaTotal: number;
  total: number;
  latitude: number | null;
  longitude: number | null;
  customerPhone: string | null;
  customerConversationId: string | null;
  whatsappAccountId: string | null;
  status: "open" | "closed";
  dailyListedAt: string | null;
  dayKey: string | null;
  assignedDriver: {
    phone: string;
    name: string | null;
    assignedAt: string;
  } | null;
  // Why the driver was given this order while already carrying another.
  assignmentReason: string | null;
  closedAt: string | null;
  ownerAlertStepsSent: number[];
  createdAt: string;
  // Client clock; decides last-write-wins.
  updatedAt: string;
  serverUpdatedAt: string;
};

export type DailyExpense = {
  id: string;
  workspaceId: string;
  date: string;
  concept: string;
  amountCents: number;
  createdByUserId: string;
  // Set on the daily shares of an ad campaign; those are managed from the
  // campaign, not one by one.
  adCampaignId?: string | null;
  createdAt: string;
  updatedAt: string;
};

// A paid Facebook promotion: one total spread evenly over the days it ran.
export type AdCampaign = {
  id: string;
  workspaceId: string;
  name: string;
  totalCents: number;
  startDate: string;
  endDate: string;
  // "manual" today; a later Facebook sync can store real daily spend.
  source: "manual";
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type DayClose = {
  id: string;
  workspaceId: string;
  dayKey: string;
  expectedEfectivo: number;
  expectedBanco: number;
  expectedTotal: number;
  countedEfectivo: number;
  countedBanco: number;
  extraGastos: number;
  diferencia: number;
  orderCount: number;
  mojarras: number;
  empanadas: number;
  closedByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type WeekClose = {
  id: string;
  workspaceId: string;
  weekStart: string;
  weekEnd: string;
  mojarrasBought: number;
  mojarraKg: number;
  kgCost: number;
  platosPerMojarra: number;
  gasPerMojarra: number;
  aceite: number;
  raya: number;
  publi: number;
  comidaVerduras: number;
  otros: number;
  ingresos: number;
  mojarrasVendidas: number;
  mojarraCost: number;
  platos: number;
  gas: number;
  gastos: number;
  neto: number;
  closedByUserId: string;
  createdAt: string;
  updatedAt: string;
};

export type Database = {
  adminUsers: AdminUser[];
  adminAuditLogs: AdminAuditLog[];
  adminRefreshTokens: Array<{
    id: string;
    adminUserId: string;
    tokenHash: string;
    expiresAt: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
  workspaces: Workspace[];
  users: User[];
  memberships: Membership[];
  whatsappAccounts: WhatsAppAccount[];
  contacts: Contact[];
  conversations: Conversation[];
  messages: Message[];
  businessHours: BusinessHour[];
  botSettings: BotSettings[];
  bots: TakuBot[];
  botAssignments: BotAssignment[];
  automationRules: AutomationRule[];
  faqAutoReplies: FaqAutoReply[];
  automationBlockedContacts: AutomationBlockedContact[];
  automationDecisionLogs: AutomationDecisionLog[];
  paymentIntents: PaymentIntent[];
  preferences: Preferences[];
  customerLocations: CustomerLocation[];
  weekCloses: WeekClose[];
  dayCloses: DayClose[];
  dailyExpenses: DailyExpense[];
  adCampaigns: AdCampaign[];
  menuItems: MenuItem[];
  deliveryOrders: DeliveryOrderRecord[];
  facebookPages: FacebookPageLink[];
  attendancePunches: AttendancePunch[];
  auditLogs: AuditLog[];
  refreshTokens: Array<{
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
};

export type AuthContext = {
  user: User;
};

export type AdminAuthContext = {
  adminUser: AdminUser;
};

export type WorkspaceContext = {
  workspace: Workspace;
  membership: Membership;
  role: Role;
};
