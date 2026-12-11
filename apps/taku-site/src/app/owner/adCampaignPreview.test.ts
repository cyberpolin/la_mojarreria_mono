import assert from "node:assert/strict";
import test from "node:test";
import { campaignDays, campaignPreview } from "./adCampaignPreview";

test("counts both ends of the date range", () => {
  assert.equal(campaignDays("2026-12-01", "2026-12-07"), 7);
  assert.equal(campaignDays("2026-12-09", "2026-12-09"), 1);
  assert.equal(campaignDays("2026-12-09", "2026-12-08"), 0);
  assert.equal(campaignDays("", "2026-12-08"), 0);
});

test("previews the daily share like the backend splits it", () => {
  assert.deepEqual(
    campaignPreview({
      amount: "1000",
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    }),
    { ok: true, days: 7, dailyCents: 14_285, firstDayCents: 14_286 },
  );
  assert.deepEqual(
    campaignPreview({
      amount: "700",
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    }),
    { ok: true, days: 7, dailyCents: 10_000, firstDayCents: 10_000 },
  );
});

test("explains what is missing", () => {
  assert.equal(
    campaignPreview({
      amount: "",
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    }).ok,
    false,
  );
  assert.equal(
    campaignPreview({
      amount: "100",
      startDate: "2026-12-07",
      endDate: "2026-12-01",
    }).ok,
    false,
  );
});
