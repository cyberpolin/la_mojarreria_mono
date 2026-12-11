// Checks the "Facebook e Instagram" form before it is sent, with the same
// rules taku-backend applies (PUT /facebook-pages/:pageId).

export type FacebookPageDraft = {
  // True when editing a Page that is already connected.
  existing: boolean;
  pageId: string;
  label: string;
  accessToken: string;
  instagramAccountId: string;
};

export type FacebookPageRequest = {
  pageId: string;
  body: {
    label: string;
    accessToken?: string;
    instagramAccountId: string | null;
  };
};

const NUMERIC_ID = /^[0-9]{1,40}$/;

export function readFacebookPageDraft(
  draft: FacebookPageDraft,
): { ok: true; request: FacebookPageRequest } | { ok: false; message: string } {
  const pageId = draft.pageId.trim();
  if (!NUMERIC_ID.test(pageId)) {
    return {
      ok: false,
      message: "El ID de la pagina son solo numeros.",
    };
  }
  const accessToken = draft.accessToken.trim();
  if (!draft.existing && !accessToken) {
    return { ok: false, message: "Pega el token de la pagina." };
  }
  const instagramAccountId = draft.instagramAccountId.trim();
  if (instagramAccountId && !NUMERIC_ID.test(instagramAccountId)) {
    return {
      ok: false,
      message: "El ID de Instagram son solo numeros, o dejalo vacio.",
    };
  }
  return {
    ok: true,
    request: {
      pageId,
      body: {
        label: draft.label.trim().slice(0, 80) || "Facebook",
        // Editing without a new token keeps the one fb-service already has.
        ...(accessToken ? { accessToken } : {}),
        instagramAccountId: instagramAccountId || null,
      },
    },
  };
}
