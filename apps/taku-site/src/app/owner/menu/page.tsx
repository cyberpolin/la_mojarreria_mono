"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { takuApi, takuList } from "@/lib/taku-api";
import { Button, Field, Input, Switch, TextArea } from "@/components/inbox/ui";
import { OwnerShell } from "../OwnerShell";

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  amount: number;
  available: boolean;
  imageUrl: string | null;
};

type Draft = {
  id: string | null;
  name: string;
  category: string;
  description: string;
  amount: string;
  available: boolean;
  imageBase64: string | null;
  removeImage: boolean;
  previewUrl: string | null;
};

const emptyDraft = (): Draft => ({
  id: null,
  name: "",
  category: "",
  description: "",
  amount: "",
  available: true,
  imageBase64: null,
  removeImage: false,
  previewUrl: null,
});

function useDelayedFlag(active: boolean, delay = 200) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timeoutId = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timeoutId);
  }, [active, delay]);
  return visible;
}

function moneyText(amount: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  }).format(amount);
}

function imageSrc(imageUrl: string | null) {
  if (!imageUrl) return null;
  return imageUrl;
}

function groupsOf(items: MenuItem[]) {
  const grouped = new Map<string, MenuItem[]>();
  for (const item of items) {
    const key = item.category?.trim() || "";
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }
  return [...grouped.keys()]
    .sort((left, right) => {
      if (!left) return 1;
      if (!right) return -1;
      return left.localeCompare(right, "es");
    })
    .map((key) => ({
      category: key,
      items: grouped.get(key) ?? [],
    }));
}

async function resizeMenuPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const maxEdge = 1280;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo leer la foto.");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.82);
  });
  if (!blob) throw new Error("No se pudo preparar la foto.");
  if (blob.size > 1_500_000) {
    throw new Error("La foto debe pesar hasta 1.5 MB.");
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function MenuEditor({ workspaceId }: { workspaceId: string }) {
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const loaded = useRef(false);
  const showLoading = useDelayedFlag(items === null && !error);
  const showSaving = useDelayedFlag(saving || refreshing);
  const showDuplicating = useDelayedFlag(duplicatingId !== null);
  const rowBusy = busyId !== null || duplicatingId !== null;

  async function load() {
    if (loaded.current) setRefreshing(true);
    try {
      const rows = await takuList<MenuItem>("/menu-items");
      setItems(rows);
      setError(null);
      loaded.current = true;
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "No se pudo cargar el menu.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loaded.current = false;
    setItems(null);
    setDraft(null);
    void load();
  }, [workspaceId]);

  function startCreate() {
    setError(null);
    setDraft(emptyDraft());
  }

  function startEdit(item: MenuItem) {
    setError(null);
    setDraft({
      id: item.id,
      name: item.name,
      category: item.category ?? "",
      description: item.description ?? "",
      amount: String(item.amount),
      available: item.available,
      imageBase64: null,
      removeImage: false,
      previewUrl: imageSrc(item.imageUrl),
    });
  }

  async function onPhoto(file: File | null) {
    if (!file || !draft) return;
    try {
      const imageBase64 = await resizeMenuPhoto(file);
      setDraft({
        ...draft,
        imageBase64,
        removeImage: false,
        previewUrl: imageBase64,
      });
      setError(null);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo preparar la foto.",
      );
    }
  }

  async function save() {
    if (!draft || saving) return;
    const name = draft.name.trim();
    if (!name) {
      setError("El nombre es requerido.");
      return;
    }
    setSaving(true);
    setError(null);
    const body: Record<string, unknown> = {
      name,
      category: draft.category.trim(),
      description: draft.description.trim(),
      amount: draft.amount,
      available: draft.available,
    };
    if (draft.imageBase64) body.imageBase64 = draft.imageBase64;
    else if (draft.removeImage) body.imageBase64 = null;
    try {
      await takuApi(draft.id ? `/menu-items/${draft.id}` : "/menu-items", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      setDraft(null);
      await load();
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar el platillo.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function patchItem(item: MenuItem, body: Record<string, unknown>) {
    if (rowBusy) return;
    setBusyId(item.id);
    setError(null);
    try {
      await takuApi(`/menu-items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      await load();
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo actualizar el platillo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function move(item: MenuItem, direction: "up" | "down") {
    if (rowBusy) return;
    setBusyId(item.id);
    setError(null);
    try {
      await takuApi(`/menu-items/${item.id}/move`, {
        method: "POST",
        body: JSON.stringify({ direction }),
      });
      await load();
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo reordenar el platillo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(item: MenuItem) {
    if (rowBusy) return;
    setDuplicatingId(item.id);
    setError(null);
    try {
      await takuApi(`/menu-items/${item.id}/duplicate`, { method: "POST" });
      await load();
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo duplicar el platillo.",
      );
    } finally {
      setDuplicatingId(null);
    }
  }

  async function remove(item: MenuItem) {
    if (rowBusy) return;
    const confirmed = window.confirm(`Eliminar "${item.name}" del menu?`);
    if (!confirmed) return;
    setBusyId(item.id);
    setError(null);
    try {
      await takuApi(`/menu-items/${item.id}`, { method: "DELETE" });
      if (draft?.id === item.id) setDraft(null);
      await load();
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo eliminar el platillo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const groups = groupsOf(items ?? []);

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/owner"
            className="text-sm font-semibold text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          >
            Informacion general
          </Link>
          <h1 className="mt-2 text-xl font-semibold text-slate-950">Menu</h1>
        </div>
        <Button onClick={startCreate}>Agregar platillo</Button>
      </div>
      {refreshing && items ? (
        <div className="h-0.5 animate-pulse rounded-full bg-slate-400" />
      ) : null}
      {error ? <p className="text-sm text-slate-700">{error}</p> : null}
      {draft ? (
        <form
          className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 md:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Nombre">
            <Input
              placeholder="Mojarra frita"
              value={draft.name}
              onChange={(name) => setDraft({ ...draft, name })}
            />
          </Field>
          <Field label="Categoria">
            <Input
              placeholder="Platillos"
              value={draft.category}
              onChange={(category) => setDraft({ ...draft, category })}
            />
          </Field>
          <Field label="Descripcion">
            <TextArea
              placeholder="Como se prepara y que incluye."
              value={draft.description}
              onChange={(description) => setDraft({ ...draft, description })}
            />
          </Field>
          <Field label="Precio">
            <Input
              placeholder="180.00"
              inputMode="decimal"
              value={draft.amount}
              onChange={(amount) => setDraft({ ...draft, amount })}
            />
          </Field>
          <Field label="Foto">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                void onPhoto(file);
              }}
              className="block min-h-11 w-full text-sm text-slate-700 file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-slate-950 file:px-4 file:text-sm file:font-semibold file:text-white"
            />
          </Field>
          {draft.previewUrl && !draft.removeImage ? (
            <img
              src={draft.previewUrl}
              alt=""
              className="h-24 w-24 rounded-lg border border-slate-200 object-cover"
            />
          ) : null}
          {draft.id && draft.previewUrl && !draft.removeImage ? (
            <Button
              variant="ghost"
              onClick={() =>
                setDraft({
                  ...draft,
                  imageBase64: null,
                  removeImage: true,
                  previewUrl: null,
                })
              }
            >
              Quitar foto
            </Button>
          ) : null}
          <Switch
            checked={draft.available}
            label="Disponible"
            disabled={saving}
            onChange={(available) => setDraft({ ...draft, available })}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              <span className="inline-flex items-center gap-2">
                {showSaving && saving ? (
                  <span
                    role="status"
                    aria-label="Guardando"
                    className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                ) : null}
                Guardar
              </span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDraft(null)}
              disabled={saving}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      {items === null ? (
        <div className="flex min-h-24 items-center justify-center rounded-xl border border-slate-200 bg-white">
          {showLoading ? (
            <span
              role="status"
              aria-label="Cargando menu"
              className="size-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950"
            />
          ) : null}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6">
          <p className="text-base font-semibold text-slate-950">
            Todavia no hay platillos
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Agrega el primero con su precio y, si quieres, una foto.
          </p>
        </div>
      ) : (
        <div className="grid gap-6">
          {groups.map((group) => (
            <section
              key={group.category || "sin-categoria"}
              className="grid gap-2"
            >
              <h2 className="text-sm font-semibold text-slate-700">
                {group.category || "Sin categoria"}
              </h2>
              <ul className="grid gap-2">
                {group.items.map((item) => {
                  const src = imageSrc(item.imageUrl);
                  const index = items.findIndex((row) => row.id === item.id);
                  return (
                    <li
                      key={item.id}
                      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[auto_1fr] sm:items-center"
                    >
                      {src ? (
                        <img
                          src={src}
                          alt=""
                          className="h-16 w-16 rounded-lg border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="h-16 w-16 rounded-lg border border-slate-200 bg-slate-100" />
                      )}
                      <div className="grid gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-950">
                            {item.name}
                          </p>
                          <p className="text-sm text-slate-600">
                            {moneyText(item.amount)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            disabled={rowBusy || index <= 0}
                            onClick={() => void move(item, "up")}
                          >
                            Subir
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={rowBusy || index === items.length - 1}
                            onClick={() => void move(item, "down")}
                          >
                            Bajar
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={rowBusy}
                            onClick={() => startEdit(item)}
                          >
                            Editar
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={rowBusy}
                            busy={duplicatingId === item.id}
                            onClick={() => void duplicate(item)}
                          >
                            <span className="inline-flex items-center gap-2">
                              {showDuplicating && duplicatingId === item.id ? (
                                <span
                                  role="status"
                                  aria-label="Duplicando"
                                  className="size-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950"
                                />
                              ) : (
                                <Copy className="size-4 shrink-0" aria-hidden />
                              )}
                              Duplicar
                            </span>
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={rowBusy}
                            onClick={() => void remove(item)}
                          >
                            Eliminar
                          </Button>
                        </div>
                        <Switch
                          checked={item.available}
                          label="Disponible"
                          disabled={rowBusy}
                          onChange={(available) =>
                            void patchItem(item, { available })
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OwnerMenuPage() {
  return (
    <OwnerShell headerLabel="Menu">
      {({ selected, isLoading, error }) => {
        if (error) {
          return (
            <div className="rounded-xl border border-slate-300 bg-white p-4 text-sm text-slate-700">
              {error}
            </div>
          );
        }
        if (isLoading) {
          return (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-700">
              Cargando tenant...
            </div>
          );
        }
        if (!selected) {
          return (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
              Selecciona un tenant en el menu lateral.
            </div>
          );
        }
        return <MenuEditor key={selected.id} workspaceId={selected.id} />;
      }}
    </OwnerShell>
  );
}
