"use client";

import { useCallback, useEffect, useState } from "react";
import { takuApi, takuList } from "@/lib/taku-api";
import { Button, Field, Input } from "@/components/inbox/ui";
import { CardDragHandle } from "./cardDrag";
import {
  readFacebookPageDraft,
  type FacebookPageDraft,
} from "./facebookPageForm";

// Connects a Facebook Page (and the Instagram account linked to it) so their
// messages reach the inbox. The token goes to fb-service; it is never shown
// again or kept by taku-backend.

export type FacebookPageLink = {
  id: string;
  pageId: string;
  label: string;
  instagramAccountId?: string | null;
  createdAt: string;
  updatedAt: string;
};

const EMPTY_DRAFT: FacebookPageDraft = {
  existing: false,
  pageId: "",
  label: "",
  accessToken: "",
  instagramAccountId: "",
};

export function FacebookPagesCard() {
  const [pages, setPages] = useState<FacebookPageLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<FacebookPageDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setPages(await takuList<FacebookPageLink>("/facebook-pages"));
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudieron cargar las paginas.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setFormError(null);
    setDraft(EMPTY_DRAFT);
  }

  function openEdit(page: FacebookPageLink) {
    setFormError(null);
    setDraft({
      existing: true,
      pageId: page.pageId,
      label: page.label,
      accessToken: "",
      instagramAccountId: page.instagramAccountId ?? "",
    });
  }

  function patch(next: Partial<FacebookPageDraft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  async function save() {
    if (!draft || saving) return;
    const parsed = readFacebookPageDraft(draft);
    if (!parsed.ok) {
      setFormError(parsed.message);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await takuApi<FacebookPageLink>(
        `/facebook-pages/${parsed.request.pageId}`,
        { method: "PUT", body: JSON.stringify(parsed.request.body) },
      );
      setDraft(null);
      await load();
    } catch (caught) {
      setFormError(
        caught instanceof Error
          ? caught.message
          : "No se pudo conectar la pagina.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove(page: FacebookPageLink) {
    if (removingId) return;
    const confirmed = window.confirm(
      `Desconectar "${page.label}"? Dejaran de llegar sus mensajes de Messenger e Instagram. Los chats que ya tienes se quedan en el inbox.`,
    );
    if (!confirmed) return;
    setRemovingId(page.pageId);
    setError(null);
    try {
      await takuApi(`/facebook-pages/${page.pageId}`, { method: "DELETE" });
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo desconectar la pagina.",
      );
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <CardDragHandle />
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            Facebook e Instagram
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          <span aria-hidden="true">+</span>
          Conectar pagina
        </button>
      </div>

      <p className="mt-2 text-sm text-slate-500">
        Los mensajes de Messenger y de Instagram llegan al inbox y se contestan
        desde ahi.
      </p>

      {isLoading ? (
        <div className="mt-5 flex min-h-24 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
          <span
            role="status"
            aria-label="Cargando paginas"
            className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950"
          />
        </div>
      ) : pages.length === 0 ? (
        <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
          No hay paginas conectadas. Necesitas el ID de la pagina y su token de
          Meta; Instagram es opcional.
        </div>
      ) : (
        <div className="mt-5 grid gap-3">
          {pages.map((page) => (
            <div
              key={page.id}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-950">
                  {page.label}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Messenger · pagina {page.pageId}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {page.instagramAccountId
                    ? `Instagram · cuenta ${page.instagramAccountId}`
                    : "Instagram sin conectar"}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => openEdit(page)}>
                  Editar
                </Button>
                <Button
                  variant="secondary"
                  disabled={removingId === page.pageId}
                  busy={removingId === page.pageId}
                  onClick={() => void remove(page)}
                >
                  {removingId === page.pageId
                    ? "Desconectando..."
                    : "Desconectar"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {error ? <p className="mt-4 text-sm text-slate-700">{error}</p> : null}

      {draft ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-950">
              {draft.existing ? "Editar pagina" : "Conectar pagina"}
            </h2>
            <div className="mt-5 grid gap-4">
              <Field label="Nombre">
                <Input
                  placeholder="La Mojarreria"
                  value={draft.label}
                  maxLength={80}
                  onChange={(label) => patch({ label })}
                />
              </Field>
              <Field
                label="ID de la pagina"
                hint={
                  draft.existing
                    ? "Para usar otra pagina, desconecta esta y conecta la nueva."
                    : "Numero que aparece en la configuracion de la pagina en Meta."
                }
              >
                <Input
                  placeholder="100200300400500"
                  inputMode="numeric"
                  readOnly={draft.existing}
                  value={draft.pageId}
                  onChange={(pageId) => patch({ pageId })}
                />
              </Field>
              <Field
                label="Token de la pagina"
                hint={
                  draft.existing
                    ? "Dejalo vacio para seguir usando el token actual."
                    : "Token de larga duracion con permisos de mensajes."
                }
              >
                <Input
                  type="password"
                  autoComplete="off"
                  placeholder={draft.existing ? "Sin cambios" : "EAAB..."}
                  value={draft.accessToken}
                  onChange={(accessToken) => patch({ accessToken })}
                />
              </Field>
              <Field
                label="ID de la cuenta de Instagram (opcional)"
                hint="La cuenta profesional ligada a esta pagina. Vacio = sin Instagram."
              >
                <Input
                  placeholder="17841400000000000"
                  inputMode="numeric"
                  value={draft.instagramAccountId}
                  onChange={(instagramAccountId) =>
                    patch({ instagramAccountId })
                  }
                />
              </Field>
            </div>
            {formError ? (
              <p className="mt-4 text-sm text-slate-700">{formError}</p>
            ) : null}
            <div className="mt-5 flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft(null);
                  setFormError(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                disabled={saving}
                busy={saving}
                onClick={() => void save()}
              >
                {saving ? "Guardando..." : "Guardar"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
