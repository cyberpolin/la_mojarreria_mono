import { TakuApiError, takuApi, takuList, takuPaginated } from "@/lib/taku-api";
import {
  DEFAULT_CUSTOMER_ASSIGNMENT_MESSAGE,
  DEFAULT_DRIVER_ASSIGNMENT_MESSAGE,
  DEFAULT_OWNER_ALERT_MESSAGE,
} from "./orderMessages";
import {
  buildConversationQuery,
  normalizeDriversGroupMode,
  isTestDriversGroupConversation,
  type DriversGroupMode,
} from "./helpers";
import type {
  ConversationFilterId,
  InboxBlockedContact,
  InboxConversation,
  InboxMessage,
  InboxWhatsAppAccount,
} from "./types";
import type { WeAreOpenResult } from "./WeAreOpenResultSheet";

const MESSAGE_PAGE_SIZE = 50;

export async function fetchConversations(params: {
  filter: ConversationFilterId;
  search: string;
  accountId: string;
}) {
  const query = buildConversationQuery(params);
  const result = await takuPaginated<InboxConversation>(
    `/conversations?${query}`,
  );
  return result.items;
}

type DriversPreferences = {
  driversGroupMode?: string;
  driversProdPhone?: string | null;
  driversProdDestinations?: string[] | null;
  driversTestPhone?: string | null;
  driversOrderMessage?: string | null;
  driversCustomerMessage?: string | null;
  driversDriverMessage?: string | null;
  driversAlertMessage?: string | null;
  driversAlertPhones?: string[] | null;
};

const DEFAULT_ALERT_PHONES = ["9931175435"];

const DEFAULT_DRIVERS_ORDER_MESSAGE = "Pedido por favor";

// Backends deployed before multi-destination support only send driversProdPhone.
function prodDestinationsOf(preferences: DriversPreferences | null) {
  if (Array.isArray(preferences?.driversProdDestinations)) {
    return preferences.driversProdDestinations
      .map((item) => item.trim())
      .filter(Boolean);
  }
  const single = preferences?.driversProdPhone?.trim();
  return single ? [single] : [];
}

export async function updateDriversProdDestinations(destinations: string[]) {
  const saved = await takuApi<{
    message: string;
    preferences: DriversPreferences;
  }>("/preferences", {
    method: "PATCH",
    body: JSON.stringify({ driversProdDestinations: destinations }),
  });
  if (!Array.isArray(saved.preferences.driversProdDestinations)) {
    throw new Error(
      "El servidor no guardo los destinos. Actualiza el backend y vuelve a intentar.",
    );
  }
  return prodDestinationsOf(saved.preferences);
}

export async function fetchDriversPreferences() {
  const preferences = await takuApi<DriversPreferences | null>("/preferences");
  return {
    mode: normalizeDriversGroupMode(preferences?.driversGroupMode),
    prodPhone: preferences?.driversProdPhone?.trim() ?? "",
    prodDestinations: prodDestinationsOf(preferences),
    testPhone: preferences?.driversTestPhone?.trim() ?? "",
    orderMessage:
      preferences?.driversOrderMessage?.trim() || DEFAULT_DRIVERS_ORDER_MESSAGE,
    customerMessage:
      preferences?.driversCustomerMessage?.trim() ||
      DEFAULT_CUSTOMER_ASSIGNMENT_MESSAGE,
    driverMessage:
      preferences?.driversDriverMessage?.trim() ||
      DEFAULT_DRIVER_ASSIGNMENT_MESSAGE,
    alertMessage:
      preferences?.driversAlertMessage?.trim() || DEFAULT_OWNER_ALERT_MESSAGE,
    alertPhones: preferences?.driversAlertPhones ?? [...DEFAULT_ALERT_PHONES],
  };
}

export async function fetchDriversGroupMode(): Promise<DriversGroupMode> {
  const preferences = await fetchDriversPreferences();
  return preferences.mode;
}

export async function updateDriversPhone(
  mode: DriversGroupMode,
  phone: string,
) {
  return takuApi<{
    message: string;
    preferences: DriversPreferences;
  }>("/preferences", {
    method: "PATCH",
    body: JSON.stringify(
      mode === "test"
        ? { driversTestPhone: phone }
        : { driversProdPhone: phone },
    ),
  });
}

export async function updateMessageSettings(input: {
  orderMessage: string;
  customerMessage: string;
  driverMessage: string;
  alertMessage: string;
  alertPhones: string[];
}) {
  return takuApi<{
    message: string;
    preferences: DriversPreferences;
  }>("/preferences", {
    method: "PATCH",
    body: JSON.stringify({
      driversOrderMessage: input.orderMessage,
      driversCustomerMessage: input.customerMessage,
      driversDriverMessage: input.driverMessage,
      driversAlertMessage: input.alertMessage,
      driversAlertPhones: input.alertPhones,
    }),
  });
}

export type CustomerLocation = {
  id: string;
  customerPhone: string;
  name: string;
  latitude: number;
  longitude: number;
};

export async function resolveGoogleMapsLink(url: string) {
  return takuApi<{
    name: string;
    address: string;
    latitude: number;
    longitude: number;
    kilometers?: number;
  }>("/maps-link", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function fetchCustomerLocations(phone: string) {
  const query = new URLSearchParams({ phone });
  return takuList<CustomerLocation>(`/customer-locations?${query.toString()}`);
}

export async function saveCustomerLocation(input: {
  customerPhone: string;
  name: string;
  latitude: number;
  longitude: number;
}) {
  return takuApi<CustomerLocation>("/customer-locations", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateDriversGroupMode(mode: DriversGroupMode) {
  return takuApi<{
    message: string;
    preferences: { driversGroupMode?: string };
  }>("/preferences", {
    method: "PATCH",
    body: JSON.stringify({ driversGroupMode: mode }),
  });
}

export async function fetchPinnedGroupConversation(accountId?: string) {
  const preferences = await fetchDriversPreferences();
  const destination =
    preferences.mode === "test" ? preferences.testPhone : preferences.prodPhone;
  if (destination.toLowerCase().endsWith("@g.us")) {
    const group = await fetchConversationByPhone(destination, accountId);
    if (group) return group;
  } else if (destination) {
    const existing = await fetchConversationByPhone(destination, accountId);
    if (existing) return existing;
    if (accountId && accountId !== "all") {
      return createConversation({
        phoneNumber: destination,
        whatsappAccountId: accountId,
      });
    }
  }
  const mode = preferences.mode;
  const scoped = await fetchConversations({
    filter: "all",
    search: "",
    accountId: accountId ?? "all",
  });
  const pinned = scoped.filter(
    (item) => item.pinned && (item.isGroup || item.contact?.kind === "group"),
  );
  const pick = (rows: InboxConversation[]) =>
    mode === "prod"
      ? (rows.find((item) => !isTestDriversGroupConversation(item)) ?? null)
      : (rows.find((item) => isTestDriversGroupConversation(item)) ?? null);
  const selected = pick(pinned);
  if (selected || !accountId || accountId === "all") return selected;
  const all = await fetchConversations({
    filter: "all",
    search: "",
    accountId: "all",
  });
  return pick(
    all.filter(
      (item) => item.pinned && (item.isGroup || item.contact?.kind === "group"),
    ),
  );
}

// Every conversation that should receive a new order. In production that is
// each configured group and driver; in test mode, the single test destination.
export async function fetchOrderDestinationConversations(accountId?: string) {
  const preferences = await fetchDriversPreferences();
  if (preferences.mode !== "prod" || preferences.prodDestinations.length < 2) {
    const single = await fetchPinnedGroupConversation(accountId);
    return single ? [single] : [];
  }
  const conversations: InboxConversation[] = [];
  for (const destination of preferences.prodDestinations) {
    const isGroup = destination.toLowerCase().endsWith("@g.us");
    const existing = await fetchConversationByPhone(destination, accountId);
    if (existing) {
      conversations.push(existing);
    } else if (!isGroup && accountId && accountId !== "all") {
      conversations.push(
        await createConversation({
          phoneNumber: destination,
          whatsappAccountId: accountId,
        }),
      );
    }
  }
  return conversations;
}

export async function fetchConversation(conversationId: string) {
  return takuApi<InboxConversation>(`/conversations/${conversationId}`);
}

export async function fetchWhatsAppAccounts() {
  const result = await takuPaginated<InboxWhatsAppAccount>(
    "/whatsapp-accounts?pageSize=100",
  );
  return result.items.filter(
    (account) => account.status !== "disabled" && account.enabled !== false,
  );
}

export async function createConversation(params: {
  phoneNumber: string;
  name?: string;
  whatsappAccountId?: string;
}) {
  return takuApi<InboxConversation>("/conversations", {
    method: "POST",
    body: JSON.stringify({
      phoneNumber: params.phoneNumber,
      name: params.name,
      whatsappAccountId: params.whatsappAccountId,
    }),
  });
}

export type WhatsAppGroupOption = {
  id: string;
  subject: string;
  size: number;
  added: boolean;
  pinned?: boolean;
};

export async function pinConversation(conversationId: string, pinned: boolean) {
  return takuApi<InboxConversation>(`/conversations/${conversationId}/pin`, {
    method: "PATCH",
    body: JSON.stringify({ pinned }),
  });
}

export async function fetchAccountGroups(accountId: string) {
  return takuApi<WhatsAppGroupOption[]>(
    `/whatsapp-accounts/${accountId}/groups`,
  );
}

export async function addGroupConversation(params: {
  whatsappAccountId: string;
  groupJid?: string;
  phoneNumber?: string;
  name?: string;
  role?: "prod" | "test";
}) {
  return takuApi<InboxConversation>("/conversations/groups", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function fetchDriversGroupTargets() {
  const rows = await fetchConversations({
    filter: "all",
    search: "",
    accountId: "all",
  });
  const pinned = rows.filter(
    (item) => item.pinned && (item.isGroup || item.contact?.kind === "group"),
  );
  return {
    prod: pinned.find((item) => !isTestDriversGroupConversation(item)) ?? null,
    test: pinned.find((item) => isTestDriversGroupConversation(item)) ?? null,
  };
}

export async function updateContactPhone(
  contactId: string,
  phoneNumber: string,
) {
  return takuApi<InboxConversation["contact"]>(`/contacts/${contactId}`, {
    method: "PATCH",
    body: JSON.stringify({ phoneNumber }),
  });
}

export async function fetchConversationByPhone(
  phoneNumber: string,
  accountId?: string,
) {
  const query = new URLSearchParams({
    phone: phoneNumber,
    pageSize: "20",
  });
  if (accountId) query.set("whatsappAccountId", accountId);
  const result = await takuPaginated<InboxConversation>(
    `/conversations?${query.toString()}`,
  );
  return result.items[0] ?? null;
}

async function fetchMessagePage(params: {
  conversationId: string;
  page: number;
  before?: string;
}) {
  const query = new URLSearchParams();
  query.set("pageSize", String(MESSAGE_PAGE_SIZE));
  query.set("page", String(params.page));
  if (params.before) query.set("before", params.before);
  return takuPaginated<InboxMessage>(
    `/conversations/${params.conversationId}/messages?${query.toString()}`,
  );
}

export async function fetchNewestMessages(
  conversationId: string,
  before?: string,
) {
  const first = await fetchMessagePage({
    conversationId,
    page: 1,
    before,
  });
  const lastPage =
    first.pagination.totalPages > 1
      ? await fetchMessagePage({
          conversationId,
          page: first.pagination.totalPages,
          before,
        })
      : first;
  return {
    items: lastPage.items,
    hasMore:
      first.pagination.totalPages > 1 ||
      first.pagination.total > first.pagination.pageSize,
  };
}

export async function sendConversationMessage(
  conversationId: string,
  body: string,
) {
  return takuApi<InboxMessage>(`/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify({ type: "text", body }),
  });
}

export async function markConversationRead(conversationId: string) {
  return takuApi<{ id: string; unreadCount: number; updatedAt: string }>(
    `/conversations/${conversationId}/read`,
    { method: "POST" },
  );
}

export async function updateConversationAssignment(
  conversationId: string,
  assignedUserId: string | null,
) {
  return takuApi<{
    id: string;
    assignedUser: { id: string; name: string } | null;
    updatedAt: string;
  }>(`/conversations/${conversationId}/assignment`, {
    method: "PATCH",
    body: JSON.stringify({ assignedUserId }),
  });
}

export async function updateConversationStatus(
  conversationId: string,
  status: "open" | "pending" | "closed" | "archived",
) {
  return takuApi<{ id: string; status: string; updatedAt: string }>(
    `/conversations/${conversationId}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export async function updateContact(
  contactId: string,
  values: { name: string; notes: string },
) {
  return takuApi<InboxConversation["contact"]>(`/contacts/${contactId}`, {
    method: "PATCH",
    body: JSON.stringify(values),
  });
}

export async function fetchBlockedContacts() {
  const result = await takuPaginated<InboxBlockedContact>(
    "/automation-blocked-contacts?pageSize=100",
  );
  return result.items.filter((item) => item.enabled);
}

export async function createAutomationBlock(params: {
  phoneNumber: string;
  label: string;
  enabled: boolean;
}) {
  return takuApi<InboxBlockedContact>("/automation-blocked-contacts", {
    method: "POST",
    body: JSON.stringify({
      phoneNumber: params.phoneNumber,
      label: params.label,
      reason: "Bloqueado desde conversaciones",
      enabled: params.enabled,
    }),
  });
}

export async function updateAutomationBlock(blockId: string, enabled: boolean) {
  return takuApi<InboxBlockedContact>(
    `/automation-blocked-contacts/${blockId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    },
  );
}

export type WeekCloseRecord = {
  id: string;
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
  updatedAt: string;
};

export type WeekClosePayload = {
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
};

export async function fetchWeekCloses() {
  return takuApi<WeekCloseRecord[]>("/week-closes");
}

export async function fetchWeekClose(weekStart: string) {
  try {
    return await takuApi<WeekCloseRecord>(`/week-closes/${weekStart}`);
  } catch (error) {
    if (error instanceof TakuApiError && error.status === 404) return null;
    throw error;
  }
}

export async function saveWeekClose(
  weekStart: string,
  payload: WeekClosePayload,
) {
  return takuApi<WeekCloseRecord>(`/week-closes/${weekStart}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export type DayCloseRecord = {
  id: string;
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
  updatedAt: string;
};

export type DayClosePayload = {
  expectedEfectivo: number;
  expectedBanco: number;
  expectedTotal: number;
  countedEfectivo: number;
  countedBanco: number;
  extraGastos: number;
  orderCount: number;
  mojarras: number;
  empanadas: number;
};

export async function fetchDayCloses() {
  return takuApi<DayCloseRecord[]>("/day-closes");
}

export async function fetchDayClose(dayKey: string) {
  try {
    return await takuApi<DayCloseRecord>(`/day-closes/${dayKey}`);
  } catch (error) {
    if (error instanceof TakuApiError && error.status === 404) return null;
    throw error;
  }
}

export async function saveDayClose(dayKey: string, payload: DayClosePayload) {
  return takuApi<DayCloseRecord>(`/day-closes/${dayKey}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export type AttendancePunchRecord = {
  id: string;
  whatsappAccountId: string;
  employeeId: string;
  employeeName: string;
  phoneNumber: string;
  type: "entrada" | "salida";
  dayKey: string;
  createdAt: string;
};

export async function fetchAttendancePunches(whatsappAccountId: string) {
  const query = new URLSearchParams({ whatsappAccountId });
  return takuApi<AttendancePunchRecord[]>(`/attendance/punches?${query}`);
}

export async function punchAttendance(params: {
  whatsappAccountId: string;
  phoneNumber: string;
  pin: string;
}) {
  return takuApi<AttendancePunchRecord>("/attendance/punches", {
    method: "POST",
    body: JSON.stringify({
      whatsappAccountId: params.whatsappAccountId,
      phoneNumber: params.phoneNumber,
      pin: params.pin,
    }),
  });
}

export async function sendWeAreOpenNotice(whatsappAccountId?: string) {
  return takuApi<WeAreOpenResult>("/conversations/we-are-open", {
    method: "POST",
    body: JSON.stringify(whatsappAccountId ? { whatsappAccountId } : {}),
  });
}

export async function setWhatsAppTimeClock(
  accountId: string,
  timeClockEnabled: boolean,
) {
  return takuApi<InboxWhatsAppAccount>(`/whatsapp-accounts/${accountId}`, {
    method: "PATCH",
    body: JSON.stringify({ timeClockEnabled }),
  });
}
