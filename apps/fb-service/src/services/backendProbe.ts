import { lookup } from "node:dns/promises";

// Walks error.cause so a bare "fetch failed" shows the real network reason
// (ECONNREFUSED, ENOTFOUND, certificate errors, timeouts...).
export function describeErrorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (!(current instanceof Error)) {
      parts.push(String(current));
      break;
    }
    const code = (current as { code?: unknown }).code;
    parts.push(
      typeof code === "string" ? `${code} ${current.message}` : current.message,
    );
    current = current.cause;
  }
  return parts.length ? parts.join(" <- ").slice(0, 500) : "unknown_error";
}

export type ProbeStep = {
  step: string;
  ok: boolean;
  detail: string;
  ms: number;
};

type ProbeDeps = {
  fetchImpl?: typeof fetch;
  lookupImpl?: (
    host: string,
  ) => Promise<Array<{ address: string; family: number }>>;
  timeoutMs?: number;
};

async function timed(
  step: string,
  run: () => Promise<{ ok: boolean; detail: string }>,
): Promise<ProbeStep> {
  const started = Date.now();
  try {
    const result = await run();
    return { step, ...result, ms: Date.now() - started };
  } catch (error) {
    return {
      step,
      ok: false,
      detail: describeErrorChain(error),
      ms: Date.now() - started,
    };
  }
}

async function readSnippet(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text.replace(/\s+/g, " ").slice(0, 200);
}

// Checks, from wherever fb-service runs, each hop to taku-backend: DNS,
// the health endpoint, and the real webhook path (an unsigned POST must be
// answered with 401 by the backend itself).
export async function probeBackend(
  baseUrl: string,
  webhookPath: string,
  deps: ProbeDeps = {},
): Promise<{ baseUrl: string; steps: ProbeStep[] }> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupImpl =
    deps.lookupImpl ?? ((host: string) => lookup(host, { all: true }));
  const timeoutMs = deps.timeoutMs ?? 8000;
  const steps: ProbeStep[] = [];

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch (error) {
    steps.push({
      step: "parse_url",
      ok: false,
      detail: describeErrorChain(error),
      ms: 0,
    });
    return { baseUrl, steps };
  }

  steps.push(
    await timed("dns_lookup", async () => {
      const addresses = await lookupImpl(url.hostname);
      return {
        ok: addresses.length > 0,
        detail: `${url.hostname} -> ${addresses.map((a) => a.address).join(", ") || "none"}`,
      };
    }),
  );

  steps.push(
    await timed("get_health", async () => {
      const response = await fetchImpl(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      return {
        ok: response.ok,
        detail: `HTTP ${response.status} ${await readSnippet(response)}`,
      };
    }),
  );

  steps.push(
    await timed("post_webhook_unsigned", async () => {
      const response = await fetchImpl(`${baseUrl}${webhookPath}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(timeoutMs),
      });
      return {
        ok: response.status === 401,
        detail: `HTTP ${response.status} (401 expected) ${await readSnippet(response)}`,
      };
    }),
  );

  return { baseUrl, steps };
}
