"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { takuApi, takuList } from "@/lib/taku-api";
import { Button, Field, Input } from "@/components/inbox/ui";
import { CardDragHandle } from "./cardDrag";
import { campaignPreview } from "./adCampaignPreview";

// Facebook bills a promotion as one total. Each campaign saved here is
// spread over its days as daily expenses, so it still counts in Gastos and
// in the indicators.

export type AdCampaign = {
  id: string;
  name: string;
  totalCents: number;
  total: number;
  startDate: string;
  endDate: string;
  days: number;
  dailyCents: number;
};

type Draft = {
  id: string | null;
  name: string;
  amount: string;
  startDate: string;
  endDate: string;
};

function todayDateKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function moneyText(cents: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  }).format(cents / 100);
}

function dateLabel(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day));
}

function statusLabel(campaign: AdCampaign, today: string) {
  if (today < campaign.startDate) return "Programada";
  if (today > campaign.endDate) return "Terminada";
  return "En curso";
}

export function AdsCard() {
  const [items, setItems] = useState<AdCampaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const today = todayDateKey();

  const todayCents = useMemo(
    () =>
      items
        .filter((item) => item.startDate <= today && today <= item.endDate)
        .reduce((sum, item) => sum + item.dailyCents, 0),
    [items, today],
  );

  const preview = draft ? campaignPreview(draft) : null;

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setItems(await takuList<AdCampaign>("/ad-campaigns"));
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cargar la publicidad.",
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
    setDraft({
      id: null,
      name: "",
      amount: "",
      startDate: today,
      endDate: today,
    });
  }

  function openEdit(campaign: AdCampaign) {
    setFormError(null);
    setDraft({
      id: campaign.id,
      name: campaign.name,
      amount: String(campaign.total),
      startDate: campaign.startDate,
      endDate: campaign.endDate,
    });
  }

  function patch(next: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  async function save() {
    if (!draft || saving) return;
    if (!draft.name.trim()) {
      setFormError("Ponle un nombre, por ejemplo el post que promocionaste.");
      return;
    }
    if (!preview?.ok) {
      setFormError(preview?.message ?? "Revisa los datos.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await takuApi<AdCampaign>(
        draft.id ? `/ad-campaigns/${draft.id}` : "/ad-campaigns",
        {
          method: draft.id ? "PUT" : "POST",
          body: JSON.stringify({
            name: draft.name.trim(),
            amount: draft.amount,
            startDate: draft.startDate,
            endDate: draft.endDate,
          }),
        },
      );
      setDraft(null);
      await load();
    } catch (caught) {
      setFormError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar la campana.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove(campaign: AdCampaign) {
    if (deletingId) return;
    const confirmed = window.confirm(
      `Eliminar "${campaign.name}"? Tambien se quitan sus ${campaign.days} gastos diarios.`,
    );
    if (!confirmed) return;
    setDeletingId(campaign.id);
    setError(null);
    try {
      await takuApi(`/ad-campaigns/${campaign.id}`, { method: "DELETE" });
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo eliminar la campana.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <CardDragHandle />
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            Publicidad
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          <span aria-hidden="true">+</span>
          Agregar campana
        </button>
      </div>

      <p className="mt-2 text-sm text-slate-500">
        El total de cada campana se reparte por dia en Gastos.
      </p>

      {isLoading ? (
        <div className="mt-5 flex min-h-24 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
          <span
            role="status"
            aria-label="Cargando publicidad"
            className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950"
          />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
          Aun no hay campanas. Agrega el total que te cobro Facebook por un post
          y los dias que estuvo activo.
        </div>
      ) : (
        <div className="mt-5 grid gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">
                    {item.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dateLabel(item.startDate)} – {dateLabel(item.endDate)} ·{" "}
                    {statusLabel(item, today)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums text-slate-950">
                    {moneyText(item.totalCents)}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-slate-500">
                    {item.days} {item.days === 1 ? "dia" : "dias"} ·{" "}
                    {moneyText(item.dailyCents)} por dia
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => openEdit(item)}>
                  Editar
                </Button>
                <Button
                  variant="secondary"
                  disabled={deletingId === item.id}
                  busy={deletingId === item.id}
                  onClick={() => void remove(item)}
                >
                  {deletingId === item.id ? "Eliminando..." : "Eliminar"}
                </Button>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between px-1 text-sm">
            <span className="font-medium text-slate-500">
              Publicidad de hoy
            </span>
            <span className="font-semibold tabular-nums text-slate-950">
              {moneyText(todayCents)}
            </span>
          </div>
        </div>
      )}

      {error ? <p className="mt-4 text-sm text-slate-700">{error}</p> : null}

      {draft ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-950">
              {draft.id ? "Editar campana" : "Agregar campana"}
            </h2>
            <div className="mt-5 grid gap-4">
              <Field label="Nombre">
                <Input
                  placeholder="Post mojarra 2x1"
                  value={draft.name}
                  maxLength={120}
                  onChange={(name) => patch({ name })}
                />
              </Field>
              <Field
                label="Total cobrado"
                hint="El gasto total que muestra Facebook para este post."
              >
                <Input
                  placeholder="0.00"
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(amount) => patch({ amount })}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Desde">
                  <Input
                    type="date"
                    placeholder="YYYY-MM-DD"
                    value={draft.startDate}
                    onChange={(startDate) => patch({ startDate })}
                  />
                </Field>
                <Field label="Hasta">
                  <Input
                    type="date"
                    placeholder="YYYY-MM-DD"
                    value={draft.endDate}
                    onChange={(endDate) => patch({ endDate })}
                  />
                </Field>
              </div>
              <p
                aria-live="polite"
                className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"
              >
                {preview?.ok
                  ? `${preview.days} ${preview.days === 1 ? "dia" : "dias"} · ${moneyText(preview.dailyCents)} por dia${
                      preview.firstDayCents !== preview.dailyCents
                        ? ` (los primeros dias ${moneyText(preview.firstDayCents)})`
                        : ""
                    }`
                  : (preview?.message ?? "")}
              </p>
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
