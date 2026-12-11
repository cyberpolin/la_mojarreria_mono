import type { DeliveryOrderRecord } from "../types.js";
import { mergeAlertSteps } from "./overdueOwnerAlerts.js";

// Orders are created in the browser (local-first) and synced here as full
// snapshots. The client's updatedAt decides which copy wins.

const ID_PATTERN = /^[A-Za-z0-9:_-]{1,80}$/;
const MAX_TEXT = 300;

type ReadResult =
  | { ok: true; order: DeliveryOrderRecord }
  | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isoOrNull(value: unknown): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    return undefined;
  }
  return new Date(value).toISOString();
}

function finiteOrNull(value: unknown): number | null | undefined {
  if (value == null) return null;
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function textOrNull(value: unknown, max = MAX_TEXT): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text) return null;
  return text.length > max ? undefined : text;
}

function amount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

export function isDeliveryOrderId(value: string) {
  return ID_PATTERN.test(value);
}

export function readDeliveryOrderInput(
  body: unknown,
  params: { id: string; workspaceId: string; serverNow: string },
): ReadResult {
  if (!isDeliveryOrderId(params.id)) {
    return { ok: false, message: "El id del pedido no es valido." };
  }
  if (!isRecord(body)) {
    return { ok: false, message: "El pedido debe ser un objeto." };
  }
  const createdAt = isoOrNull(body.createdAt);
  const updatedAt = isoOrNull(body.updatedAt);
  if (!createdAt || !updatedAt) {
    return { ok: false, message: "El pedido necesita createdAt y updatedAt." };
  }
  if (body.payment !== "efectivo" && body.payment !== "transferencia") {
    return { ok: false, message: "El pago debe ser efectivo o transferencia." };
  }
  const numbers = {
    kilometers: amount(body.kilometers),
    mojarras: amount(body.mojarras),
    empanadas: amount(body.empanadas),
    extraKilometers: amount(body.extraKilometers),
    delivery: amount(body.delivery),
    mojarraTotal: amount(body.mojarraTotal),
    empanadaTotal: amount(body.empanadaTotal),
    total: amount(body.total),
  };
  for (const [key, value] of Object.entries(numbers)) {
    if (value === undefined) {
      return { ok: false, message: `El campo ${key} no es valido.` };
    }
  }

  let assignedDriver: DeliveryOrderRecord["assignedDriver"] = null;
  if (body.assignedDriver != null) {
    const driver = body.assignedDriver;
    const phone = isRecord(driver) ? textOrNull(driver.phone, 40) : undefined;
    const name = isRecord(driver) ? textOrNull(driver.name, 120) : undefined;
    const assignedAt = isRecord(driver) ? isoOrNull(driver.assignedAt) : null;
    if (!phone || name === undefined || !assignedAt) {
      return { ok: false, message: "El repartidor asignado no es valido." };
    }
    assignedDriver = { phone, name, assignedAt };
  }

  const optional = {
    latitude: finiteOrNull(body.latitude),
    longitude: finiteOrNull(body.longitude),
    customerPhone: textOrNull(body.customerPhone, 40),
    customerConversationId: textOrNull(body.customerConversationId, 120),
    whatsappAccountId: textOrNull(body.whatsappAccountId, 120),
    dailyListedAt: isoOrNull(body.dailyListedAt),
    dayKey: textOrNull(body.dayKey, 10),
    closedAt: isoOrNull(body.closedAt),
    assignmentReason: textOrNull(body.assignmentReason),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value === undefined) {
      return { ok: false, message: `El campo ${key} no es valido.` };
    }
  }
  const status = body.status === "closed" ? "closed" : "open";
  const alertSteps = Array.isArray(body.ownerAlertStepsSent)
    ? body.ownerAlertStepsSent.filter(
        (step): step is number =>
          typeof step === "number" && Number.isInteger(step) && step >= 0,
      )
    : [];

  return {
    ok: true,
    order: {
      id: params.id,
      workspaceId: params.workspaceId,
      payment: body.payment,
      kilometers: numbers.kilometers as number,
      mojarras: numbers.mojarras as number,
      empanadas: numbers.empanadas as number,
      extraKilometers: numbers.extraKilometers as number,
      delivery: numbers.delivery as number,
      mojarraTotal: numbers.mojarraTotal as number,
      empanadaTotal: numbers.empanadaTotal as number,
      total: numbers.total as number,
      latitude: optional.latitude as number | null,
      longitude: optional.longitude as number | null,
      customerPhone: optional.customerPhone as string | null,
      customerConversationId: optional.customerConversationId as string | null,
      whatsappAccountId: optional.whatsappAccountId as string | null,
      status,
      dailyListedAt: optional.dailyListedAt as string | null,
      dayKey: optional.dayKey as string | null,
      assignedDriver,
      assignmentReason: optional.assignmentReason as string | null,
      // Orders closed before closedAt existed stay null; indicators skip them.
      closedAt: optional.closedAt as string | null,
      ownerAlertStepsSent: [...new Set(alertSteps)].sort((a, b) => a - b),
      createdAt,
      updatedAt,
      serverUpdatedAt: params.serverNow,
    },
  };
}

// Last write wins on the client's updatedAt. A replay of the same snapshot,
// or an older one, leaves the stored order untouched. Alert steps are sent
// by the server, so a client copy can add to them but never erase them.
export function mergeDeliveryOrder(
  existing: DeliveryOrderRecord | null,
  incoming: DeliveryOrderRecord,
): { order: DeliveryOrderRecord; applied: boolean } {
  if (!existing) return { order: incoming, applied: true };
  if (incoming.updatedAt <= existing.updatedAt) {
    return { order: existing, applied: false };
  }
  return {
    order: {
      ...incoming,
      createdAt: existing.createdAt,
      ownerAlertStepsSent: mergeAlertSteps(
        existing.ownerAlertStepsSent,
        incoming.ownerAlertStepsSent,
      ),
    },
    applied: true,
  };
}

export function deliveryOrderView(order: DeliveryOrderRecord) {
  const { workspaceId: _workspaceId, ...view } = order;
  return view;
}
