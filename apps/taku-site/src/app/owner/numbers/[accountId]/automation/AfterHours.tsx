"use client";

import { useEffect, useRef, useState } from "react";
import { TakuApiError, takuApi, takuPaginated } from "@/lib/taku-api";
import { Field, Select, TextArea } from "@/components/inbox/ui";
import type { OwnerBotSettings } from "../../../numberTypes";

type Responder = "static_message" | "assigned_bot" | "none";

type Assignment = {
  id: string;
  botId: string;
  enabled: boolean;
  bot?: { id: string; name: string; status: string } | null;
};

type OwnerBot = {
  id: string;
  name: string;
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

function isResponder(value: string): value is Responder {
  return (
    value === "static_message" || value === "assigned_bot" || value === "none"
  );
}

export function AfterHours({ accountId }: { accountId: string }) {
  const assignHref = `/owner/numbers/${accountId}/automation?asignar=1#ia`;
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [responder, setResponder] = useState<Responder>("static_message");
  const [message, setMessage] = useState("");
  const [bots, setBots] = useState<OwnerBot[]>([]);
  const [assignedBotId, setAssignedBotId] = useState<string | null>(null);
  const [status, setStatus] = useState<"saving" | "saved" | "error" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef<{ responder: Responder; message: string } | null>(
    null,
  );
  const requestRef = useRef(0);
  const assignRequestRef = useRef(0);
  const showLoading = useDelayedFlag(!ready && !loadError);
  const showSaving = useDelayedFlag(status === "saving");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [settingsResult, assignmentsResult, botsResult] =
          await Promise.all([
            takuApi<OwnerBotSettings>(
              `/bot-settings?whatsappAccountId=${encodeURIComponent(accountId)}`,
            ).catch((caught: unknown) => {
              if (
                caught instanceof TakuApiError &&
                caught.code === "BOT_SETTINGS_NOT_FOUND"
              ) {
                return null;
              }
              throw caught;
            }),
            takuPaginated<Assignment>(
              `/bot-assignments?whatsappAccountId=${encodeURIComponent(accountId)}&pageSize=100`,
            ),
            takuPaginated<OwnerBot>("/bots?pageSize=100"),
          ]);
        if (cancelled) return;
        const nextResponder = isResponder(
          settingsResult?.afterHoursResponder ?? "",
        )
          ? settingsResult!.afterHoursResponder!
          : "static_message";
        const nextMessage = settingsResult?.afterHoursMessage ?? "";
        const assigned = assignmentsResult.items.find(
          (item) => item.enabled && item.bot,
        );
        const listed = [...botsResult.items].sort((left, right) =>
          left.name.localeCompare(right.name, "es"),
        );
        const assignedBot = assigned?.bot;
        if (assignedBot && !listed.some((bot) => bot.id === assignedBot.id)) {
          listed.push({
            id: assignedBot.id,
            name: assignedBot.name,
            status: assignedBot.status,
          });
        }
        savedRef.current = { responder: nextResponder, message: nextMessage };
        setEnabled(Boolean(settingsResult?.afterHoursEnabled));
        setResponder(nextResponder);
        setMessage(nextMessage);
        setBots(listed);
        setAssignedBotId(assigned?.botId ?? null);
        setReady(true);
      } catch (caught: unknown) {
        if (cancelled) return;
        setLoadError(
          caught instanceof Error
            ? caught.message
            : "No se pudo cargar fuera de horario.",
        );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  useEffect(() => {
    if (!ready) return;
    const saved = savedRef.current;
    if (!saved) return;
    if (saved.responder === responder && saved.message === message) return;
    if (enabled && responder === "static_message" && !message.trim()) {
      setStatus("error");
      setError("Escribe el mensaje fijo fuera de horario.");
      return;
    }
    const delay = saved.responder === responder ? 500 : 0;
    const nextResponder = responder;
    const nextMessage = message;
    const timeoutId = window.setTimeout(() => {
      const requestId = ++requestRef.current;
      setStatus("saving");
      setError(null);
      void takuApi("/bot-settings", {
        method: "PATCH",
        body: JSON.stringify({
          whatsappAccountId: accountId,
          afterHoursEnabled: enabled,
          afterHoursResponder: nextResponder,
          afterHoursMessage: nextMessage.trim(),
        }),
      })
        .then(() => {
          if (requestRef.current !== requestId) return;
          savedRef.current = {
            responder: nextResponder,
            message: nextMessage,
          };
          setStatus("saved");
        })
        .catch((caught: unknown) => {
          if (requestRef.current !== requestId) return;
          setStatus("error");
          setError(
            caught instanceof Error
              ? caught.message
              : "No se pudo guardar fuera de horario.",
          );
        });
    }, delay);
    return () => window.clearTimeout(timeoutId);
  }, [accountId, enabled, message, ready, responder]);

  if (loadError) {
    return <p className="text-sm text-slate-700">{loadError}</p>;
  }

  if (!ready) {
    return (
      <div
        className="flex min-h-24 items-center justify-center"
        aria-busy="true"
      >
        {showLoading ? <Spinner /> : null}
      </div>
    );
  }

  const selectValue =
    responder === "static_message" || responder === "none"
      ? responder
      : assignedBotId
        ? `bot:${assignedBotId}`
        : bots.length === 0
          ? "assign"
          : "";

  function goAssign() {
    window.location.assign(assignHref);
  }

  async function chooseBot(botId: string) {
    if (botId === assignedBotId && responder === "assigned_bot") return;
    const previousBotId = assignedBotId;
    const previousResponder = responder;
    const requestId = ++assignRequestRef.current;
    setAssignedBotId(botId);
    setError(null);
    if (responder === "assigned_bot") setStatus("saving");
    else setResponder("assigned_bot");
    try {
      const saved = await takuApi<Assignment>("/bot-assignments", {
        method: "POST",
        body: JSON.stringify({
          whatsappAccountId: accountId,
          botId,
          mode: "always",
          enabled: true,
        }),
      });
      if (assignRequestRef.current !== requestId) return;
      setAssignedBotId(saved.botId || botId);
      if (previousResponder === "assigned_bot") setStatus("saved");
    } catch (caught: unknown) {
      if (assignRequestRef.current !== requestId) return;
      setAssignedBotId(previousBotId);
      setResponder(previousResponder);
      setStatus("error");
      setError(
        caught instanceof Error ? caught.message : "No se pudo asignar el bot.",
      );
    }
  }

  return (
    <div className="grid gap-4">
      <Field label="Responder">
        <Select
          value={selectValue}
          onChange={(value) => {
            if (value === "assign") {
              goAssign();
              return;
            }
            if (value.startsWith("bot:")) {
              void chooseBot(value.slice(4));
              return;
            }
            if (isResponder(value)) setResponder(value);
          }}
        >
          <option value="static_message">Mensaje fijo</option>
          {bots.map((bot) => (
            <option
              key={bot.id}
              value={`bot:${bot.id}`}
              disabled={bot.status !== "active" && bot.id !== assignedBotId}
            >
              {bot.status === "active"
                ? bot.name
                : `${bot.name} · ${STATUS_LABEL[bot.status] ?? bot.status}`}
            </option>
          ))}
          {bots.length === 0 ? (
            <option value="assign">Asignar un bot</option>
          ) : null}
          {selectValue === "" ? (
            <option value="" disabled>
              Elige un bot
            </option>
          ) : null}
          <option value="none">Sin respuesta</option>
        </Select>
      </Field>
      {selectValue === "assign" ? (
        <a
          href={assignHref}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          Asignar un bot
        </a>
      ) : null}
      {responder === "static_message" ? (
        <Field label="Mensaje fijo">
          <TextArea
            placeholder="Mensaje fuera de horario"
            value={message}
            onChange={setMessage}
          />
        </Field>
      ) : null}
      <p className="flex min-h-6 items-center gap-2 text-xs text-slate-500">
        {showSaving ? <Spinner /> : null}
        {status === "saving"
          ? "Guardando"
          : status === "saved"
            ? "Guardado"
            : error}
      </p>
    </div>
  );
}
