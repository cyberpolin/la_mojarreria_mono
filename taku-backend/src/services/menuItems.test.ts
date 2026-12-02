import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MENU_IMAGE_MAX_BYTES,
  decodeMenuImage,
  menuCatalogPrompt,
  menuPhotosForReply,
  nextMenuCopyName,
  normalizeMenuName,
  parseMenuPriceCents,
  readMenuOptionalText,
} from "./menuItems.js";

test("parses a menu price and allows zero", () => {
  assert.equal(parseMenuPriceCents({ amount: "0" }), 0);
  assert.equal(parseMenuPriceCents({ amount: "18,5" }), 1850);
  assert.equal(parseMenuPriceCents({ priceCents: 18000 }), 18000);
});

test("rejects a negative or invalid menu price", () => {
  assert.equal(parseMenuPriceCents({ amount: -1 }), null);
  assert.equal(parseMenuPriceCents({ amount: "abc" }), null);
  assert.equal(parseMenuPriceCents({ priceCents: 1.5 }), null);
  assert.equal(parseMenuPriceCents({}), null);
});

test("trims a menu name and rejects an empty or long one", () => {
  assert.equal(normalizeMenuName("  Mojarra  frita "), "Mojarra frita");
  assert.equal(normalizeMenuName("   "), null);
  assert.equal(normalizeMenuName("a".repeat(81)), null);
});

test("keeps optional text empty and rejects text past the limit", () => {
  assert.deepEqual(readMenuOptionalText("  ", 40), { ok: true, value: null });
  assert.deepEqual(readMenuOptionalText("Bebidas", 40), {
    ok: true,
    value: "Bebidas",
  });
  assert.deepEqual(readMenuOptionalText("a".repeat(41), 40), { ok: false });
});

test("lists only available dishes for the bot", () => {
  const prompt = menuCatalogPrompt([
    {
      id: "menu_item_a",
      workspaceId: "ws",
      name: "Mojarra",
      description: "Frita",
      category: "Platillos",
      priceCents: 18000,
      available: true,
      sortOrder: 0,
      imagePublicId: null,
      imageUrl: "https://example.com/a.jpg",
      archivedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
    {
      id: "menu_item_b",
      workspaceId: "ws",
      name: "Agua",
      description: null,
      category: null,
      priceCents: 0,
      available: false,
      sortOrder: 1,
      imagePublicId: null,
      imageUrl: null,
      archivedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
  ]);
  assert.match(prompt, /Mojarra/);
  assert.match(prompt, /\$180\.00/);
  assert.equal(prompt.includes("Agua"), false);
  assert.equal(prompt.includes("https://"), false);
});

test("picks photos for dishes named in the reply", () => {
  const items = [
    {
      id: "menu_item_a",
      workspaceId: "ws",
      name: "Mojarra",
      description: null,
      category: null,
      priceCents: 10000,
      available: true,
      sortOrder: 0,
      imagePublicId: "a",
      imageUrl: "https://cdn.example/a.jpg",
      archivedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
    {
      id: "menu_item_b",
      workspaceId: "ws",
      name: "Mojarra frita",
      description: null,
      category: null,
      priceCents: 18000,
      available: true,
      sortOrder: 1,
      imagePublicId: "b",
      imageUrl: "https://cdn.example/b.jpg",
      archivedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
    {
      id: "menu_item_c",
      workspaceId: "ws",
      name: "Agua",
      description: null,
      category: null,
      priceCents: 2000,
      available: true,
      sortOrder: 2,
      imagePublicId: null,
      imageUrl: null,
      archivedAt: null,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
  ];
  const photos = menuPhotosForReply(
    items,
    "Te recomiendo la Mojarra frita. El agua no lleva foto.",
  );
  assert.deepEqual(
    photos.map((photo) => photo.name),
    ["Mojarra frita"],
  );
  assert.equal(photos[0]?.imageUrl, "https://cdn.example/b.jpg");
});

test("names a copy without colliding with an existing dish", () => {
  assert.equal(nextMenuCopyName(["Mojarra"], "Mojarra"), "Mojarra (copia)");
  assert.equal(
    nextMenuCopyName(["Mojarra", "Mojarra (copia)"], "Mojarra"),
    "Mojarra (copia 2)",
  );
  assert.equal(
    nextMenuCopyName(["a".repeat(80)], "a".repeat(80))?.endsWith(" (copia)"),
    true,
  );
  assert.equal(nextMenuCopyName(["a".repeat(80)], "a".repeat(80))?.length, 80);
});

test("accepts a jpeg and rejects a file over 1.5 MB or an unknown type", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const decoded = decodeMenuImage(jpeg.toString("base64"));
  assert.equal(decoded.ok, true);
  if (decoded.ok) assert.equal(decoded.mime, "image/jpeg");

  const huge = Buffer.alloc(MENU_IMAGE_MAX_BYTES + 1, 0);
  huge[0] = 0xff;
  huge[1] = 0xd8;
  huge[2] = 0xff;
  assert.deepEqual(decodeMenuImage(huge.toString("base64")), {
    ok: false,
    reason: "too_large",
  });
  assert.deepEqual(decodeMenuImage(Buffer.from("hello").toString("base64")), {
    ok: false,
    reason: "unsupported",
  });
});
