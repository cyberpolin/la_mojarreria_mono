import type { DeliveryOrderRecord } from "../types.js";

// Mirrors the countdown the inbox shows: an assigned order is due after
// DELIVERY_MINUTES, then the owner hears about it every ALERT_EVERY_MINUTES.
export const DELIVERY_MINUTES = 40;
export const ALERT_EVERY_MINUTES = 10;
// An order still open this long after it was due was forgotten, not late.
export const MAX_OVERDUE_MINUTES = 12 * 60;

const TEMPLATE_TOKEN = /[{<]\s*([a-zA-Z0-9_]+)\s*[}>]/g;

export function dueOwnerAlertSteps(overdueMs: number) {
  if (overdueMs < 0) return [];
  const latest =
    Math.floor(overdueMs / (ALERT_EVERY_MINUTES * 60_000)) *
    ALERT_EVERY_MINUTES;
  const steps: number[] = [];
  for (let step = 0; step <= latest; step += ALERT_EVERY_MINUTES) {
    steps.push(step);
  }
  return steps;
}

// Steps of this order that are due and not yet sent, oldest first.
export function pendingOwnerAlertSteps(
  order: DeliveryOrderRecord,
  nowMs: number,
) {
  if (order.status !== "open") return [];
  // Seeded demo orders are not real deliveries; never alert on them.
  if (order.id.startsWith("demo_order_")) return [];
  if (!order.customerPhone?.replace(/\D/g, "")) return [];
  const assignedAt = Date.parse(order.assignedDriver?.assignedAt ?? "");
  if (Number.isNaN(assignedAt)) return [];
  const overdueMs = nowMs - (assignedAt + DELIVERY_MINUTES * 60_000);
  if (overdueMs > MAX_OVERDUE_MINUTES * 60_000) return [];
  const sent = new Set(order.ownerAlertStepsSent);
  return dueOwnerAlertSteps(overdueMs).filter((step) => !sent.has(step));
}

export function mergeAlertSteps(left: number[], right: number[]) {
  return [...new Set([...left, ...right])].sort((a, b) => a - b);
}

export function withoutAlertSteps(steps: number[], remove: number[]) {
  const drop = new Set(remove);
  return steps.filter((step) => !drop.has(step));
}

function formatMxn(amount: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 2,
  }).format(amount);
}

function orderNumber(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length < 4 ? digits : digits.slice(-4);
}

// Same tokens the inbox offers in its message settings.
export function ownerOverdueMessage(
  order: DeliveryOrderRecord,
  stepMinutes: number,
  template: string,
) {
  const transfer = order.payment === "transferencia";
  const food = order.mojarraTotal + order.empanadaTotal;
  const values: Record<string, string> = {
    cliente: order.customerPhone?.trim() || "-",
    nopedido: orderNumber(order.customerPhone) || "-",
    repartidor: order.assignedDriver?.phone?.trim() || "-",
    nombre: order.assignedDriver?.name?.trim() || "",
    a_pagar: formatMxn(transfer ? 0 : food),
    a_cobrar: formatMxn(transfer ? order.delivery : order.total),
    envio: formatMxn(order.delivery),
    total: formatMxn(order.total),
    tiempo: String(DELIVERY_MINUTES),
    pago: transfer ? "Transferencia" : "Efectivo",
    mojarras: String(order.mojarras),
    empanadas: String(order.empanadas),
    minutos: String(Math.max(0, stepMinutes)),
  };
  return template.replace(TEMPLATE_TOKEN, (token, name: string) => {
    const key = name.toLowerCase();
    return key in values ? (values[key] ?? "") : token;
  });
}
