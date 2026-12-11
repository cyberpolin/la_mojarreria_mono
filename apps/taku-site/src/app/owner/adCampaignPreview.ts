// Preview of how the backend splits a promotion's total across its days
// (see taku-backend services/adCampaigns.ts). Shown before saving.

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function campaignDays(startDate: string, endDate: string) {
  if (!DATE_KEY.test(startDate) || !DATE_KEY.test(endDate)) return 0;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
}

export function parseAmountCents(value: string) {
  const amount = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
}

export type CampaignPreview =
  | { ok: true; days: number; dailyCents: number; firstDayCents: number }
  | { ok: false; message: string };

export function campaignPreview(input: {
  amount: string;
  startDate: string;
  endDate: string;
}): CampaignPreview {
  const totalCents = parseAmountCents(input.amount);
  if (totalCents == null) {
    return { ok: false, message: "Escribe el total que cobro Facebook." };
  }
  const days = campaignDays(input.startDate, input.endDate);
  if (days === 0) {
    return {
      ok: false,
      message: "La fecha final no puede ser antes de la inicial.",
    };
  }
  if (days > 366) {
    return { ok: false, message: "La campana no puede durar mas de un ano." };
  }
  const dailyCents = Math.floor(totalCents / days);
  const firstDayCents = dailyCents + (totalCents % days > 0 ? 1 : 0);
  return { ok: true, days, dailyCents, firstDayCents };
}
