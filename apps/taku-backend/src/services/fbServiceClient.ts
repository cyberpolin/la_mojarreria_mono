import { config } from "../config.js";
import { ApiError } from "../http.js";

// Talks to apps/fb-service, which holds the Page tokens and calls the Graph API.

async function request(path: string, init: RequestInit, timeoutMs = 10_000) {
  if (!config.takuFbApiKey) {
    throw new ApiError({
      status: 503,
      code: "FACEBOOK_SERVICE_UNAVAILABLE",
      message: "TAKU_FB_API_KEY no esta configurado.",
    });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${config.takuFbBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": config.takuFbApiKey,
      },
    });
  } catch {
    throw new ApiError({
      status: 502,
      code: "FACEBOOK_SERVICE_UNAVAILABLE",
      message: "No se pudo contactar el servicio de Facebook.",
    });
  } finally {
    clearTimeout(timeout);
  }
  const payload = (await response.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  if (!response.ok) {
    const detail =
      typeof payload?.error === "string" ? `: ${payload.error}` : "";
    throw new ApiError({
      status: response.status >= 500 ? 502 : 400,
      code: "FACEBOOK_SERVICE_ERROR",
      message: `Facebook rechazo la solicitud${detail}`,
    });
  }
  return payload;
}

export const fbServiceClient = {
  // messengerEnabled stays false: in backend mode fb-service forwards every
  // message here instead of answering on its own.
  async upsertPage(
    pageId: string,
    input: {
      label: string;
      accessToken?: string;
      instagramAccountId?: string | null;
    },
  ) {
    await request(`/v1/pages/${encodeURIComponent(pageId)}`, {
      method: "PUT",
      body: JSON.stringify({
        label: input.label,
        ...(input.accessToken ? { accessToken: input.accessToken } : {}),
        ...(input.instagramAccountId !== undefined
          ? { instagramAccountId: input.instagramAccountId }
          : {}),
        messengerEnabled: false,
      }),
    });
  },

  async deletePage(pageId: string) {
    await request(`/v1/pages/${encodeURIComponent(pageId)}`, {
      method: "DELETE",
    });
  },

  async sendPageMessage(
    channel: "messenger" | "instagram",
    pageId: string,
    recipientId: string,
    text: string,
  ) {
    const path =
      channel === "instagram"
        ? "/v1/instagram/messages"
        : "/v1/messenger/messages";
    await request(path, {
      method: "POST",
      body: JSON.stringify({ pageId, recipientId, text }),
    });
  },
};
