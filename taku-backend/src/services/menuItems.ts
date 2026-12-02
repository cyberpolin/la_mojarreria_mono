import type { MenuItem } from "../types.js";

export const MENU_NAME_MAX = 80;
export const MENU_DESCRIPTION_MAX = 500;
export const MENU_CATEGORY_MAX = 40;
export const MENU_IMAGE_MAX_BYTES = 1_500_000;

export type MenuImageMime = "image/jpeg" | "image/png" | "image/webp";

export type DecodedMenuImage =
  | { ok: true; bytes: Buffer; mime: MenuImageMime }
  | { ok: false; reason: "invalid" | "too_large" | "unsupported" };

export function parseMenuPriceCents(input: {
  amount?: unknown;
  priceCents?: unknown;
}) {
  if (input.priceCents != null && input.priceCents !== "") {
    const cents = Number(input.priceCents);
    if (!Number.isFinite(cents) || cents < 0 || !Number.isInteger(cents)) {
      return null;
    }
    return cents;
  }
  if (input.amount == null || input.amount === "") return null;
  const amount = Number(
    typeof input.amount === "string"
      ? input.amount.trim().replace(",", ".")
      : input.amount,
  );
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100);
}

export function nextMenuCopyName(names: string[], sourceName: string) {
  const taken = new Set(
    names.map((name) => name.trim().toLocaleLowerCase("es")),
  );
  const base = sourceName.trim().replace(/\s+/g, " ");
  for (let copy = 1; copy < 100; copy += 1) {
    const suffix = copy === 1 ? " (copia)" : ` (copia ${copy})`;
    const room = MENU_NAME_MAX - suffix.length;
    if (room < 1) return null;
    const stem = (base.length > room ? base.slice(0, room) : base).trimEnd();
    if (!stem) continue;
    const candidate = `${stem}${suffix}`;
    if (!taken.has(candidate.toLocaleLowerCase("es"))) return candidate;
  }
  return null;
}

export function normalizeMenuName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > MENU_NAME_MAX) return null;
  return name;
}

export function readMenuOptionalText(value: unknown, max: number) {
  if (value == null) return { ok: true as const, value: null };
  if (typeof value !== "string") return { ok: false as const };
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) return { ok: true as const, value: null };
  if (text.length > max) return { ok: false as const };
  return { ok: true as const, value: text };
}

export function decodeMenuImage(value: unknown): DecodedMenuImage {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, reason: "invalid" };
  }
  const raw = value.trim();
  const payload =
    raw.startsWith("data:") && raw.includes(",")
      ? raw.slice(raw.indexOf(",") + 1)
      : raw;
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) return { ok: false, reason: "invalid" };
  if (bytes.length > MENU_IMAGE_MAX_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  const mime = sniffMenuImage(bytes);
  if (!mime) return { ok: false, reason: "unsupported" };
  return { ok: true, bytes, mime };
}

export function sortMenuItems(items: MenuItem[]) {
  return [...items].sort((left, right) => {
    const byOrder = left.sortOrder - right.sortOrder;
    if (byOrder !== 0) return byOrder;
    return left.name.localeCompare(right.name, "es");
  });
}

export function menuCatalogPrompt(items: MenuItem[]) {
  const available = sortMenuItems(
    items.filter((item) => item.available && !item.archivedAt),
  );
  if (available.length === 0) {
    return "Menu del negocio: no hay platillos disponibles. No inventes platillos ni precios.";
  }
  const money = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  });
  const lines = available.map((item) => {
    const parts = [
      item.id,
      item.name,
      item.category ?? "Sin categoria",
      money.format(item.priceCents / 100),
    ];
    if (item.description) parts.push(item.description);
    return `- ${parts.join(" | ")}`;
  });
  return [
    "Menu del negocio. Ofrece solo estos platillos y estos precios.",
    "No inventes platillos. No le muestres el id al cliente.",
    ...lines,
  ].join("\n");
}

export function menuItemView(item: MenuItem) {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    priceCents: item.priceCents,
    amount: item.priceCents / 100,
    available: item.available,
    sortOrder: item.sortOrder,
    imageUrl: item.imageUrl,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function sniffMenuImage(bytes: Buffer): MenuImageMime | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}
