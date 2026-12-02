"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  fetchFaqAutoReplies,
  saveFaqAutoReply,
  type FaqAutoReply,
} from "@/components/inbox/autoReplies";
import { cx } from "@/components/inbox/helpers";
import { takuApi, takuPaginated, TakuApiError } from "@/lib/taku-api";
import {
  activeHourLines,
  isBusinessOpenAt,
  type HoursDay,
} from "./businessHoursStatus";
import type { OwnerBotSettings, OwnerBusinessHours } from "./numberTypes";
import type { OwnerWhatsAppNumber } from "./WhatsAppNumbersCard";
import { CardDragHandle } from "./cardDrag";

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
  flag,
  onToggle,
}: {
  href: string;
  label: string;
  checked: boolean;
  loading: boolean;
  saving: boolean;
  disabled?: boolean;
  error: ReactNode;
  flag?: ReactNode;
  onToggle: () => void;
}) {
  const showSpinner = useDelayedFlag(loading || saving);

  return (
    <div className="grid gap-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            href={href}
            className="min-w-0 truncate text-sm font-semibold text-slate-950 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          >
            {label}
          </Link>
          {flag}
        </span>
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
      {error ? <div className="text-sm text-slate-700">{error}</div> : null}
    </div>
  );
}

type HoursSchedule = {
  days: HoursDay[];
  timeZone: string;
};

function HoursFlag({ active, lines }: { active: boolean; lines: string[] }) {
  const tooltipId = useId();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || pinned;
  const label = active ? "Activo" : "No disponible";

  return (
    <span
      className="relative shrink-0"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        aria-label={
          active
            ? "Fuera de horario activo ahora"
            : "Fuera de horario no disponible por el horario"
        }
        onClick={() => setPinned((current) => !current)}
        onBlur={() => setPinned(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setPinned(false);
            setHover(false);
          }
        }}
        className={cx(
          "inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950",
          active
            ? "bg-slate-950 text-white"
            : "border border-slate-300 bg-white text-slate-600",
        )}
      >
        {label}
      </button>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute left-0 top-full z-20 mt-2 w-64 rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm"
        >
          <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
            Horario
          </span>
          <span className="mt-2 grid gap-1">
            {lines.map((line) => (
              <span key={line} className="block text-xs text-slate-700">
                {line}
              </span>
            ))}
          </span>
        </span>
      ) : null}
    </span>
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
  const [schedule, setSchedule] = useState<HoursSchedule | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [savingField, setSavingField] = useState<
    "afterHoursEnabled" | "aiEnabled" | null
  >(null);
  const [errorField, setErrorField] = useState<
    "afterHoursEnabled" | "aiEnabled" | "load" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [activeBotCount, setActiveBotCount] = useState<number | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    function loadBots() {
      void takuPaginated<{ status: string }>("/bots?pageSize=100")
        .then((result) => {
          if (cancelled) return;
          setActiveBotCount(
            result.items.filter((bot) => bot.status === "active").length,
          );
        })
        .catch(() => {
          if (!cancelled) setActiveBotCount(null);
        });
    }
    loadBots();
    function onVisible() {
      if (document.visibilityState === "visible") loadBots();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const accountQuery = `whatsappAccountId=${encodeURIComponent(number.id)}`;
    void Promise.all([
      takuApi<OwnerBusinessHours>(`/business-hours?${accountQuery}`),
      takuApi<OwnerBusinessHours>("/business-hours"),
    ])
      .then(([accountHours, workspaceHours]) => {
        if (cancelled) return;
        const days = accountHours.days.length
          ? accountHours.days
          : workspaceHours.days;
        setSchedule({
          days,
          timeZone:
            number.timezone ||
            accountHours.timezone ||
            workspaceHours.timezone ||
            "America/Mexico_City",
        });
      })
      .catch(() => {
        if (!cancelled) setSchedule(null);
      });
    return () => {
      cancelled = true;
    };
  }, [number.id, number.timezone]);

  useEffect(() => {
    const timeoutId = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timeoutId);
  }, []);

  async function toggle(field: "afterHoursEnabled" | "aiEnabled") {
    if (!settings || savingField) return;
    const next = !settings[field];
    if (field === "aiEnabled" && next && !activeBotCount) {
      setErrorField("aiEnabled");
      setError("Agrega un bot activo para encender IA.");
      return;
    }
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
        flag={
          settings?.afterHoursEnabled && schedule ? (
            <HoursFlag
              active={!isBusinessOpenAt(schedule.days, now, schedule.timeZone)}
              lines={activeHourLines(schedule.days)}
            />
          ) : null
        }
        onToggle={() => void toggle("afterHoursEnabled")}
      />
      <OptionRow
        href={`/owner/numbers/${number.id}/automation#ia`}
        label={`IA${suffix}`}
        checked={Boolean(settings?.aiEnabled)}
        loading={settings === null && !error}
        saving={savingField === "aiEnabled"}
        disabled={settings === null || (!settings.aiEnabled && !activeBotCount)}
        error={
          errorField === "load" ? (
            error
          ) : !settings?.aiEnabled && activeBotCount === 0 ? (
            <Link
              href={`/owner/numbers/${number.id}/automation?nuevo=1#ia`}
              className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
            >
              Agrega un bot activo para encender IA.
            </Link>
          ) : errorField === "aiEnabled" ? (
            error
          ) : null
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
      <div className="flex items-center gap-2">
        <CardDragHandle />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
          Automatizacion
        </p>
      </div>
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
