"use client";

import { useEffect, useState, type FormEvent } from "react";
import { takuApi, takuPaginated } from "@/lib/taku-api";
import { Button, Field, Input, Select, TextArea } from "@/components/inbox/ui";

type OwnerBot = {
  id: string;
  name: string;
  instructions: string;
  status: string;
};

const STATUS_LABEL: Record<string, string> = {
  active: "Activo",
  paused: "Pausado",
  draft: "Borrador",
};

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

function Spinner() {
  return (
    <span
      className="size-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950 motion-reduce:animate-none"
      role="status"
      aria-label="Cargando"
    />
  );
}

export function IaBots() {
  const [bots, setBots] = useState<OwnerBot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [savingId, setSavingId] = useState<string | null>(null);
  const showLoading = useDelayedFlag(bots === null && !error);

  useEffect(() => {
    let cancelled = false;
    void takuPaginated<OwnerBot>("/bots?pageSize=100")
      .then((result) => {
        if (!cancelled) setBots(result.items);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudieron cargar los bots.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function nameTaken(value: string, exceptId?: string) {
    const normalized = value.trim().toLowerCase();
    return (bots ?? []).some(
      (bot) =>
        bot.id !== exceptId && bot.name.trim().toLowerCase() === normalized,
    );
  }

  async function createBot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (nameTaken(name)) {
      setError("Ya existe un bot con ese nombre.");
      return;
    }
    setCreating(true);
    try {
      const created = await takuApi<OwnerBot>("/bots", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          instructions: instructions.trim(),
          status: "active",
        }),
      });
      setBots((current) => [...(current ?? []), created]);
      setName("");
      setInstructions("");
      setAdding(false);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "No se pudo crear el bot.",
      );
    } finally {
      setCreating(false);
    }
  }

  function startEdit(bot: OwnerBot) {
    setEditingId(bot.id);
    setEditName(bot.name);
    setEditInstructions(bot.instructions);
    setEditStatus(
      bot.status === "paused" || bot.status === "draft" ? bot.status : "active",
    );
    setAdding(false);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId) return;
    setError(null);
    if (nameTaken(editName, editingId)) {
      setError("Ya existe un bot con ese nombre.");
      return;
    }
    setSavingId(editingId);
    try {
      const updated = await takuApi<OwnerBot>(`/bots/${editingId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          instructions: editInstructions.trim(),
          status: editStatus,
        }),
      });
      setBots((current) =>
        (current ?? []).map((bot) => (bot.id === updated.id ? updated : bot)),
      );
      setEditingId(null);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo actualizar el bot.",
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="grid gap-4 border-t border-slate-200 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-950">Bots</p>
        <Button onClick={() => setAdding((current) => !current)}>
          {adding ? "Cerrar" : "Agregar nuevo bot"}
        </Button>
      </div>
      {error ? <p className="text-sm text-slate-700">{error}</p> : null}
      {adding ? (
        <form onSubmit={createBot} className="grid gap-4">
          <Field label="Nombre">
            <Input
              placeholder="Ej. Ventas automaticas"
              value={name}
              onChange={setName}
            />
          </Field>
          <Field label="Instrucciones">
            <TextArea
              placeholder="Responde breve y pide los datos que falten."
              value={instructions}
              onChange={setInstructions}
            />
          </Field>
          <Button
            type="submit"
            disabled={creating || !name.trim() || !instructions.trim()}
          >
            <span className="inline-flex items-center gap-2">
              {creating ? <Spinner /> : null}
              Agregar nuevo bot
            </span>
          </Button>
        </form>
      ) : null}
      {bots === null ? (
        <div className="flex min-h-24 items-center justify-center">
          {showLoading ? <Spinner /> : null}
        </div>
      ) : bots.length === 0 ? (
        <p className="text-sm text-slate-600">No hay bots.</p>
      ) : (
        <ul className="grid gap-2">
          {bots.map((bot) => (
            <li
              key={bot.id}
              className="rounded-lg border border-slate-200 px-3 py-2"
            >
              <div className="flex min-h-11 items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">
                    {bot.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {STATUS_LABEL[bot.status] ?? bot.status}
                  </p>
                </div>
                <Button variant="secondary" onClick={() => startEdit(bot)}>
                  Editar
                </Button>
              </div>
              {editingId === bot.id ? (
                <form onSubmit={saveEdit} className="mt-3 grid gap-4">
                  <Field label="Nombre">
                    <Input value={editName} onChange={setEditName} />
                  </Field>
                  <Field label="Estado">
                    <Select value={editStatus} onChange={setEditStatus}>
                      <option value="active">Activo</option>
                      <option value="paused">Pausado</option>
                      <option value="draft">Borrador</option>
                    </Select>
                  </Field>
                  <Field label="Instrucciones">
                    <TextArea
                      value={editInstructions}
                      onChange={setEditInstructions}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      disabled={
                        savingId === bot.id ||
                        !editName.trim() ||
                        !editInstructions.trim()
                      }
                    >
                      <span className="inline-flex items-center gap-2">
                        {savingId === bot.id ? <Spinner /> : null}
                        Guardar
                      </span>
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={savingId === bot.id}
                      onClick={() => setEditingId(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
