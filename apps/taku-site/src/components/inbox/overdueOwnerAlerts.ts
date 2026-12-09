import { getWorkspaceSession } from "@/lib/taku-api";
import {
  createConversation,
  fetchDriversPreferences,
  sendConversationMessage,
} from "./api";
import {
  assignmentRemainingMs,
  dueOwnerAlertSteps,
} from "./assignmentCountdown";
import { digitsPhone, isGroupConversation } from "./helpers";
import {
  DEFAULT_OWNER_ALERT_MESSAGE,
  ownerOverdueMessage,
} from "./orderMessages";
import {
  clearOwnerAlertSteps,
  listDeliveryOrders,
  orderStatus,
  recordOwnerAlertSteps,
  type DeliveryOrder,
} from "./pendingOrders";

export const OWNER_ALERT_PHONE = "9931175435";

const inFlight = new Set<string>();
const ALERT_PREFERENCES_TTL_MS = 60_000;

type AlertPreferences = {
  phones: string[];
  template: string;
};

let cachedAlertPreferences: {
  value: AlertPreferences;
  expiresAt: number;
} | null = null;
let alertPreferencesRequest: Promise<AlertPreferences> | null = null;

// Synced orders show up on every device; only the one that raised the order
// alerts the owner, so each alert goes out once.
function alertableOrders() {
  return listDeliveryOrders().filter((order) => order.createdHere !== false);
}

function hasDueOwnerAlert(now: number) {
  return alertableOrders().some((order) => {
    if (orderStatus(order) !== "open") return false;
    const assignedAt = order.assignedDriver?.assignedAt;
    if (!assignedAt) return false;
    if (!digitsPhone(order.customerPhone ?? "")) return false;
    const remainingMs = assignmentRemainingMs(assignedAt, now);
    if (remainingMs == null) return false;
    const sent = new Set(order.ownerAlertStepsSent ?? []);
    return dueOwnerAlertSteps(remainingMs).some((step) => !sent.has(step));
  });
}

function loadAlertPreferences() {
  const now = Date.now();
  if (cachedAlertPreferences && cachedAlertPreferences.expiresAt > now) {
    return Promise.resolve(cachedAlertPreferences.value);
  }
  if (!alertPreferencesRequest) {
    alertPreferencesRequest = fetchDriversPreferences()
      .then(
        (preferences): AlertPreferences => ({
          phones: preferences.alertPhones,
          template: preferences.alertMessage,
        }),
      )
      .catch(
        (): AlertPreferences => ({
          phones: [OWNER_ALERT_PHONE],
          template: DEFAULT_OWNER_ALERT_MESSAGE,
        }),
      )
      .then((value) => {
        cachedAlertPreferences = {
          value,
          expiresAt: Date.now() + ALERT_PREFERENCES_TTL_MS,
        };
        return value;
      })
      .finally(() => {
        alertPreferencesRequest = null;
      });
  }
  return alertPreferencesRequest;
}

function flightKey(orderId: string, step: number) {
  return `${orderId}:${step}`;
}

async function sendOwnerAlert(
  phone: string,
  order: DeliveryOrder,
  body: string,
) {
  const conversation = await createConversation({
    phoneNumber: phone,
    whatsappAccountId: order.whatsappAccountId ?? undefined,
  });
  if (isGroupConversation(conversation)) {
    throw new Error("No se pudo abrir el chat del dueno.");
  }
  const message = await sendConversationMessage(conversation.id, body);
  if (message.status === "failed") {
    throw new Error("WhatsApp no pudo entregar la alerta.");
  }
}

export async function flushOverdueOwnerAlerts(now = Date.now()) {
  if (typeof window === "undefined") return;
  if (!getWorkspaceSession()) return;
  if (!hasDueOwnerAlert(now)) return;

  const preferences = await loadAlertPreferences();
  const phones = preferences.phones;
  const template = preferences.template;
  if (phones.length === 0) return;

  for (const order of alertableOrders()) {
    if (orderStatus(order) !== "open") continue;
    const assignedAt = order.assignedDriver?.assignedAt;
    if (!assignedAt) continue;
    if (!digitsPhone(order.customerPhone ?? "")) continue;

    const remainingMs = assignmentRemainingMs(assignedAt, now);
    if (remainingMs == null) continue;

    const due = dueOwnerAlertSteps(remainingMs);
    if (due.length === 0) continue;

    const sent = new Set(order.ownerAlertStepsSent ?? []);
    const missing = due.filter((step) => !sent.has(step));
    if (missing.length === 0) continue;

    const locked = missing.filter((step) => {
      const key = flightKey(order.id, step);
      if (inFlight.has(key)) return false;
      inFlight.add(key);
      return true;
    });
    if (locked.length === 0) continue;

    recordOwnerAlertSteps(order.id, locked);
    const latest = locked[locked.length - 1];
    try {
      const body = ownerOverdueMessage(order, latest, template);
      for (const phone of phones) {
        await sendOwnerAlert(phone, order, body);
      }
    } catch {
      clearOwnerAlertSteps(order.id, locked);
    } finally {
      for (const step of locked) {
        inFlight.delete(flightKey(order.id, step));
      }
    }
  }
}
