"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  fetchFaqAutoReplies,
  saveFaqAutoReply,
  type FaqAutoReply,
} from "@/components/inbox/autoReplies";
import { cx } from "@/components/inbox/helpers";
import { takuApi, TakuApiError } from "@/lib/taku-api";
import type { OwnerBotSettings } from "./numberTypes";
import type { OwnerWhatsAppNumber } from "./WhatsAppNumbersCard";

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

function Spinner({ onDark = false }: { onDark?: boolean }) {
  return (
    <span
      className={cx(
        "size-4 animate-spin rounded-full border-2 motion-reduce:animate-none",
        onDark
          ? "border-slate-500 border-t-white"
          : "border-slate-300 border-t-slate-950",
      )}
      role="status"
      aria-label="Cargando"
    />
  );
}

const EMPTY_SETTINGS: OwnerBotSettings = {
  enabled: false,
  afterHoursEnabled: false,
  afterHoursResponder: "static_message",
  afterHoursMessage: null,
  rulesEnabled: false,
  aiEnabled: false,
};

function OptionRow({
  href,
  label,
  checked,
  loading,
  saving,
  disabled,
  error,
  onToggle,
}: {
  href: string;
  label: string;
  checked: boolean;
  loading: boolean;
  saving: boolean;
  disabled?: boolean;
  error: string | null;
  onToggle: () => void;
}) {
  const showSpinner = useDelayedFlag(loading || saving);

  return (
    <div className="grid gap-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Link
          href={href}
          className="text-sm font-semibold text-slate-950 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          {label}
        </Link>
        <span className="inline-flex h-6 w-11 shrink-0 items-center justify-center">
          {loading ? (
            showSpinner ? (
              <Spinner />
            ) : null
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={checked}
              aria-busy={saving}
              aria-label={checked ? `Desactivar ${label}` : `Activar ${label}`}
              disabled={disabled || saving}
              onClick={onToggle}
              className={cx(
                "inline-flex h-6 w-11 items-center rounded-full p-1 transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 disabled:opacity-50",
                checked
                  ? "justify-end bg-slate-950"
                  : "justify-start bg-slate-300",
              )}
            >
              {saving && showSpinner ? (
                <Spinner onDark={checked} />
              ) : (
                <span className="h-4 w-4 rounded-full bg-white" />
              )}
            </button>
          )}
        </span>
      </div>
      {error ? <p className="text-sm text-slate-700">{error}</p> : null}
    </div>
  );
}

function AutoReplyRow({
  number,
  showName,
}: {
  number: OwnerWhatsAppNumber;
  showName: boolean;
}) {
  const [replies, setReplies] = useState<FaqAutoReply[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled = replies?.some((item) => item.enabled) ?? false;
  const label = showName
    ? `Respuestas automaticas · ${number.displayName}`
    : "Respuestas automaticas";

  useEffect(() => {
    let cancelled = false;
    void fetchFaqAutoReplies(number.id)
      .then((items) => {
        if (!cancelled) setReplies(items);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudieron cargar las respuestas.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [number.id]);

  async function toggle() {
    if (!replies || saving) return;
    const next = !enabled;
    const previous = replies;
    setReplies(replies.map((item) => ({ ...item, enabled: next })));
    setSaving(true);
    setError(null);
    try {
      const saved = await Promise.all(
        previous.map((item) => saveFaqAutoReply({ ...item, enabled: next })),
      );
      setReplies(saved);
    } catch (caught: unknown) {
      setReplies(previous);
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudieron actualizar las respuestas.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <OptionRow
      href={`/owner/numbers/${number.id}/auto-replies`}
      label={label}
      checked={enabled}
      loading={replies === null && !error}
      saving={saving}
      disabled={Boolean(error && replies === null)}
      error={error}
      onToggle={() => void toggle()}
    />
  );
}

function NumberOptions({
  number,
  showName,
}: {
  number: OwnerWhatsAppNumber;
  showName: boolean;
}) {
  const [settings, setSettings] = useState<OwnerBotSettings | null>(null);
  const [savingField, setSavingField] = useState<
    "afterHoursEnabled" | "aiEnabled" | null
  >(null);
  const [errorField, setErrorField] = useState<
    "afterHoursEnabled" | "aiEnabled" | "load" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const suffix = showName ? ` · ${number.displayName}` : "";

  useEffect(() => {
    let cancelled = false;
    void takuApi<OwnerBotSettings>(
      `/bot-settings?whatsappAccountId=${encodeURIComponent(number.id)}`,
    )
      .then((loaded) => {
        if (!cancelled) setSettings(loaded);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof TakuApiError && caught.status === 404) {
          setSettings(EMPTY_SETTINGS);
          return;
        }
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo cargar la automatizacion.",
        );
        setErrorField("load");
      });
    return () => {
      cancelled = true;
    };
  }, [number.id]);

  async function toggle(field: "afterHoursEnabled" | "aiEnabled") {
    if (!settings || savingField) return;
    const next = !settings[field];
    const previous = settings;
    const draft = { ...settings, [field]: next };
    setSettings(draft);
    setSavingField(field);
    setError(null);
    setErrorField(null);
    try {
      const saved = await takuApi<OwnerBotSettings>("/bot-settings", {
        method: "PATCH",
        body: JSON.stringify({
          whatsappAccountId: number.id,
          enabled: draft.enabled,
          afterHoursEnabled: draft.afterHoursEnabled,
          afterHoursResponder: draft.afterHoursResponder ?? "static_message",
          afterHoursMessage: draft.afterHoursMessage ?? "",
          rulesEnabled: draft.rulesEnabled,
          aiEnabled: draft.aiEnabled,
        }),
      });
      setSettings(saved);
    } catch (caught: unknown) {
      setSettings(previous);
      setErrorField(field);
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo actualizar la automatizacion.",
      );
    } finally {
      setSavingField(null);
    }
  }

  return (
    <>
      <AutoReplyRow number={number} showName={showName} />
      <OptionRow
        href={`/owner/numbers/${number.id}/automation#fuera-de-horario`}
        label={`Fuera de horario${suffix}`}
        checked={Boolean(settings?.afterHoursEnabled)}
        loading={settings === null && !error}
        saving={savingField === "afterHoursEnabled"}
        disabled={settings === null}
        error={errorField === "afterHoursEnabled" ? error : null}
        onToggle={() => void toggle("afterHoursEnabled")}
      />
      <OptionRow
        href={`/owner/numbers/${number.id}/automation#ia`}
        label={`IA${suffix}`}
        checked={Boolean(settings?.aiEnabled)}
        loading={settings === null && !error}
        saving={savingField === "aiEnabled"}
        disabled={settings === null}
        error={
          errorField === "aiEnabled" || errorField === "load" ? error : null
        }
        onToggle={() => void toggle("aiEnabled")}
      />
    </>
  );
}

export function AutomationCard({
  numbers,
}: {
  numbers: OwnerWhatsAppNumber[];
}) {
  if (numbers.length === 0) return null;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 md:p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
        Automatizacion
      </p>
      <div className="mt-5 grid gap-1">
        {numbers.map((number) => (
          <NumberOptions
            key={number.id}
            number={number}
            showName={numbers.length > 1}
          />
        ))}
      </div>
    </article>
  );
}
