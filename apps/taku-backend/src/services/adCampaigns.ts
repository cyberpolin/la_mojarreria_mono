import type { AdCampaign, DailyExpense } from "../types.js";
import { parseAmountCents } from "./dailyExpenses.js";
import { isDateKey } from "./weekClose.js";

// A Facebook promotion is billed as one total. It is recorded as one daily
// expense per day it ran, so the spend lands in the days it was used.

export const MAX_CAMPAIGN_DAYS = 366;
const MAX_NAME = 120;

function dayNumber(dateKey: string) {
  return Math.round(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
}

function dateKeyFromDay(day: number) {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

// Inclusive of both ends.
export function dateKeysBetween(startDate: string, endDate: string) {
  const first = dayNumber(startDate);
  const last = dayNumber(endDate);
  const keys: string[] = [];
  for (let day = first; day <= last; day += 1) keys.push(dateKeyFromDay(day));
  return keys;
}

// Even split in cents. The leftover cents go to the first days, so the
// parts always add up to the total.
export function splitCampaignCents(
  totalCents: number,
  startDate: string,
  endDate: string,
) {
  const dates = dateKeysBetween(startDate, endDate);
  if (dates.length === 0) return [];
  const base = Math.floor(totalCents / dates.length);
  const extra = totalCents - base * dates.length;
  return dates.map((date, index) => ({
    date,
    amountCents: base + (index < extra ? 1 : 0),
  }));
}

export type AdCampaignInput = {
  name: string;
  totalCents: number;
  startDate: string;
  endDate: string;
};

export function readAdCampaignInput(
  body: unknown,
): { ok: true; input: AdCampaignInput } | { ok: false; message: string } {
  const source =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (!name) return { ok: false, message: "El nombre es requerido." };
  if (name.length > MAX_NAME) {
    return { ok: false, message: "El nombre es demasiado largo." };
  }
  const totalCents = parseAmountCents({
    amount: source.amount,
    amountCents: source.totalCents,
  });
  if (totalCents == null) {
    return { ok: false, message: "El total debe ser mayor a 0." };
  }
  const startDate =
    typeof source.startDate === "string" ? source.startDate : "";
  const endDate = typeof source.endDate === "string" ? source.endDate : "";
  if (!isDateKey(startDate) || !isDateKey(endDate)) {
    return { ok: false, message: "Las fechas son invalidas." };
  }
  if (endDate < startDate) {
    return {
      ok: false,
      message: "La fecha final no puede ser antes de la inicial.",
    };
  }
  if (dateKeysBetween(startDate, endDate).length > MAX_CAMPAIGN_DAYS) {
    return { ok: false, message: "La campana no puede durar mas de un ano." };
  }
  return { ok: true, input: { name, totalCents, startDate, endDate } };
}

export function campaignExpenseConcept(name: string) {
  return `Publicidad: ${name}`;
}

export function campaignExpenses(
  campaign: AdCampaign,
  helpers: { id: (prefix: string) => string; now: string },
): DailyExpense[] {
  return splitCampaignCents(
    campaign.totalCents,
    campaign.startDate,
    campaign.endDate,
  ).map((part) => ({
    id: helpers.id("expense"),
    workspaceId: campaign.workspaceId,
    date: part.date,
    concept: campaignExpenseConcept(campaign.name),
    amountCents: part.amountCents,
    createdByUserId: campaign.createdByUserId,
    adCampaignId: campaign.id,
    createdAt: helpers.now,
    updatedAt: helpers.now,
  }));
}

export function adCampaignView(campaign: AdCampaign) {
  const parts = splitCampaignCents(
    campaign.totalCents,
    campaign.startDate,
    campaign.endDate,
  );
  return {
    id: campaign.id,
    name: campaign.name,
    totalCents: campaign.totalCents,
    total: campaign.totalCents / 100,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    days: parts.length,
    // The smallest share; the first days may carry one extra cent.
    dailyCents: parts[parts.length - 1]?.amountCents ?? 0,
    source: campaign.source,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
  };
}
