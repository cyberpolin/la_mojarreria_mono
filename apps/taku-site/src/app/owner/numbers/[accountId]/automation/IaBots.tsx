"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { takuApi, takuPaginated } from "@/lib/taku-api";
import {
  Button,
  Field,
  Input,
  Select,
  Switch,
  TextArea,
} from "@/components/inbox/ui";

type OwnerBot = {
  id: string;
  name: string;
  instructions: string;
  includeMenu: boolean;
  status: string;
};

type Assignment = {
  id: string;
  botId: string;
  enabled: boolean;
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

export function IaBots({ accountId }: { accountId: string }) {
  const [bots, setBots] = useState<OwnerBot[] | null>(null);
  const [assignedBotId, setAssignedBotId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [editIncludeMenu, setEditIncludeMenu] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const showLoading = useDelayedFlag(bots === null && !error);
  const createFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("nuevo") === "1") setAdding(true);
    if (params.get("asignar") === "1") setAssigning(true);
  }, []);

  useEffect(() => {
    if (!assigning || !bots || bots.length > 0) return;
    setAdding(true);
  }, [assigning, bots]);

  useEffect(() => {
    if (!adding) return;
    createFormRef.current?.querySelector("input")?.focus();
  }, [adding]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      takuPaginated<OwnerBot>("/bots?pageSize=100"),
      takuPaginated<Assignment>(
        `/bot-assignments?whatsappAccountId=${encodeURIComponent(accountId)}&pageSize=100`,
      ),
    ])
      .then(([botResult, assignmentResult]) => {
        if (cancelled) return;
        const assigned = assignmentResult.items.find((item) => item.enabled);
        setBots(botResult.items);
        setAssignedBotId(assigned?.botId ?? null);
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
  }, [accountId]);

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

  async function assignBot(bot: OwnerBot) {
    if (assigningId || bot.id === assignedBotId) return;
    if (bot.status !== "active") {
      setError("Activa el bot para poder asignarlo.");
      return;
    }
    const previousBotId = assignedBotId;
    setAssigningId(bot.id);
    setAssignedBotId(bot.id);
    setError(null);
    try {
      const saved = await takuApi<Assignment>("/bot-assignments", {
        method: "POST",
        body: JSON.stringify({
          whatsappAccountId: accountId,
          botId: bot.id,
          mode: "always",
          enabled: true,
        }),
      });
      setAssignedBotId(saved.botId || bot.id);
    } catch (caught: unknown) {
      setAssignedBotId(previousBotId);
      setError(
        caught instanceof Error ? caught.message : "No se pudo asignar el bot.",
      );
    } finally {
      setAssigningId(null);
    }
  }

  function startEdit(bot: OwnerBot) {
    setEditingId(bot.id);
    setEditName(bot.name);
    setEditInstructions(bot.instructions);
    setEditIncludeMenu(bot.includeMenu === true);
    setEditStatus(
      bot.status === "paused" || bot.status === "draft" ? bot.status : "active",
    );
    setAdding(false);
    setSavedNote(null);
  }

  useEffect(() => {
    if (!editingId) return;
    const current = bots?.find((bot) => bot.id === editingId);
    if (!current) return;
    const nextName = editName.trim();
    const nextInstructions = editInstructions.trim();
    if (!nextName || !nextInstructions) return;
    if (
      nextName === current.name &&
      nextInstructions === current.instructions &&
      editStatus === current.status &&
      editIncludeMenu === (current.includeMenu === true)
    ) {
      return;
    }
    if (nameTaken(nextName, editingId)) {
      setError("Ya existe un bot con ese nombre.");
      return;
    }
    const timeoutId = window.setTimeout(() => {
      setSavingId(editingId);
      setError(null);
      void takuApi<OwnerBot>(`/bots/${editingId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: nextName,
          instructions: nextInstructions,
          status: editStatus,
          includeMenu: editIncludeMenu,
        }),
      })
        .then((updated) => {
          setBots((list) =>
            (list ?? []).map((bot) => (bot.id === updated.id ? updated : bot)),
          );
          setSavedNote("Guardado");
        })
        .catch((caught: unknown) => {
          setError(
            caught instanceof Error
              ? caught.message
              : "No se pudo actualizar el bot.",
          );
        })
        .finally(() => setSavingId(null));
    }, 500);
    return () => window.clearTimeout(timeoutId);
  }, [
    bots,
    editIncludeMenu,
    editInstructions,
    editName,
    editStatus,
    editingId,
  ]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-950">
          {assigning ? "Asigna un bot a este numero" : "Bots"}
        </p>
        <Button onClick={() => setAdding((current) => !current)}>
          {adding ? "Cerrar" : "Agregar nuevo bot"}
        </Button>
      </div>
      {error ? <p className="text-sm text-slate-700">{error}</p> : null}
      {adding ? (
        <form ref={createFormRef} onSubmit={createBot} className="grid gap-4">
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
                    {bot.includeMenu ? " · Menu" : ""}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  {bot.id === assignedBotId ? (
                    <span className="text-sm font-semibold text-slate-950">
                      Asignado
                    </span>
                  ) : bot.status === "active" ? (
                    <Button
                      variant="secondary"
                      disabled={assigningId !== null}
                      onClick={() => void assignBot(bot)}
                    >
                      <span className="inline-flex items-center gap-2">
                        {assigningId === bot.id ? <Spinner /> : null}
                        Asignar
                      </span>
                    </Button>
                  ) : null}
                  <Button variant="secondary" onClick={() => startEdit(bot)}>
                    Editar
                  </Button>
                </span>
              </div>
              {editingId === bot.id ? (
                <div className="mt-3 grid gap-4">
                  <Field label="Nombre">
                    <Input
                      placeholder="Ej. Ventas automaticas"
                      value={editName}
                      onChange={setEditName}
                    />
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
                      placeholder="Responde breve y pide los datos que falten."
                      value={editInstructions}
                      onChange={setEditInstructions}
                    />
                  </Field>
                  <Switch
                    checked={editIncludeMenu}
                    label="Incluir menu"
                    disabled={savingId === bot.id}
                    onChange={setEditIncludeMenu}
                  />
                  <p className="text-xs text-slate-500">
                    Al responder, este bot cita los platillos disponibles y sus
                    precios. La lista sale del menu y se actualiza sola.
                  </p>
                  <p className="flex min-h-6 items-center gap-2 text-xs text-slate-500">
                    {savingId === bot.id ? <Spinner /> : null}
                    {savingId === bot.id ? "Guardando" : savedNote}
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
