import assert from "node:assert/strict";
import test from "node:test";
import { describeErrorChain, probeBackend } from "./backendProbe.js";

test("describes nested fetch causes", () => {
  const inner = Object.assign(new Error("self-signed certificate"), {
    code: "DEPTH_ZERO_SELF_SIGNED_CERT",
  });
  assert.equal(
    describeErrorChain(new TypeError("fetch failed", { cause: inner })),
    "fetch failed <- DEPTH_ZERO_SELF_SIGNED_CERT self-signed certificate",
  );
});

test("reports each hop to the backend", async () => {
  const seen: string[] = [];
  const fetchImpl = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    seen.push(`${init?.method ?? "GET"} ${String(input)}`);
    if (String(input).endsWith("/api/health")) {
      return new Response('{"ok":true}', { status: 200 });
    }
    return new Response('{"ok":false}', { status: 401 });
  }) as typeof fetch;
  const result = await probeBackend(
    "https://api.example.test",
    "/api/webhooks/facebook",
    {
      fetchImpl,
      lookupImpl: async () => [{ address: "10.0.0.5", family: 4 }],
    },
  );
  assert.deepEqual(
    result.steps.map((s) => [s.step, s.ok]),
    [
      ["dns_lookup", true],
      ["get_health", true],
      ["post_webhook_unsigned", true],
    ],
  );
  assert.match(result.steps[0]?.detail ?? "", /10\.0\.0\.5/);
  assert.deepEqual(seen, [
    "GET https://api.example.test/api/health",
    "POST https://api.example.test/api/webhooks/facebook",
  ]);
});

test("keeps going and reports the failing hop", async () => {
  const fetchImpl = (async () => {
    throw new TypeError("fetch failed", {
      cause: Object.assign(new Error("connect ECONNREFUSED 1.2.3.4:443"), {
        code: "ECONNREFUSED",
      }),
    });
  }) as typeof fetch;
  const result = await probeBackend(
    "https://api.example.test",
    "/api/webhooks/facebook",
    {
      fetchImpl,
      lookupImpl: async () => {
        throw Object.assign(
          new Error("getaddrinfo ENOTFOUND api.example.test"),
          {
            code: "ENOTFOUND",
          },
        );
      },
    },
  );
  assert.deepEqual(
    result.steps.map((s) => s.ok),
    [false, false, false],
  );
  assert.match(result.steps[0]?.detail ?? "", /ENOTFOUND/);
  assert.match(result.steps[1]?.detail ?? "", /ECONNREFUSED/);
});
