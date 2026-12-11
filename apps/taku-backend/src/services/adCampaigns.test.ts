import assert from "node:assert/strict";
import test from "node:test";
import {
  adCampaignView,
  campaignExpenses,
  dateKeysBetween,
  readAdCampaignInput,
  splitCampaignCents,
} from "./adCampaigns.js";
import type { AdCampaign } from "../types.js";

test("splits a total evenly and the parts add up exactly", () => {
  const parts = splitCampaignCents(100_000, "2026-12-01", "2026-12-07");
  assert.equal(parts.length, 7);
  assert.deepEqual(
    parts.map((part) => part.amountCents),
    [14_286, 14_286, 14_286, 14_286, 14_286, 14_285, 14_285],
  );
  assert.equal(
    parts.reduce((sum, part) => sum + part.amountCents, 0),
    100_000,
  );
  assert.equal(parts[0]?.date, "2026-12-01");
  assert.equal(parts[6]?.date, "2026-12-07");
});

test("a one-day campaign keeps the whole total", () => {
  assert.deepEqual(splitCampaignCents(5_000, "2026-12-09", "2026-12-09"), [
    { date: "2026-12-09", amountCents: 5_000 },
  ]);
});

test("date ranges cross months and leap days", () => {
  assert.deepEqual(dateKeysBetween("2028-02-28", "2028-03-01"), [
    "2028-02-28",
    "2028-02-29",
    "2028-03-01",
  ]);
});

test("validates the campaign form", () => {
  const good = {
    name: " Post 2x1 ",
    amount: "1,000.50".replace(",", ""),
    startDate: "2026-12-01",
    endDate: "2026-12-07",
  };
  const parsed = readAdCampaignInput(good);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.input.name, "Post 2x1");
    assert.equal(parsed.input.totalCents, 100_050);
  }
  assert.equal(readAdCampaignInput({ ...good, name: " " }).ok, false);
  assert.equal(readAdCampaignInput({ ...good, amount: "0" }).ok, false);
  assert.equal(
    readAdCampaignInput({ ...good, endDate: "2026-11-30" }).ok,
    false,
  );
  assert.equal(
    readAdCampaignInput({ ...good, endDate: "2028-12-01" }).ok,
    false,
  );
});

test("campaign expenses are tagged and named after the campaign", () => {
  const campaign: AdCampaign = {
    id: "ad_1",
    workspaceId: "ws_1",
    name: "Post 2x1",
    totalCents: 1_000,
    startDate: "2026-12-01",
    endDate: "2026-12-03",
    source: "manual",
    createdByUserId: "user_1",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
  let next = 0;
  const rows = campaignExpenses(campaign, {
    id: () => `expense_${++next}`,
    now: "2026-12-01T00:00:00.000Z",
  });
  assert.deepEqual(
    rows.map((row) => [row.date, row.amountCents, row.adCampaignId]),
    [
      ["2026-12-01", 334, "ad_1"],
      ["2026-12-02", 333, "ad_1"],
      ["2026-12-03", 333, "ad_1"],
    ],
  );
  assert.equal(rows[0]?.concept, "Publicidad: Post 2x1");
  assert.equal(adCampaignView(campaign).days, 3);
  assert.equal(adCampaignView(campaign).dailyCents, 333);
});
