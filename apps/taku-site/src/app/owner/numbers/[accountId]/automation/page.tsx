"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useParams } from "next/navigation";
import { takuApi } from "@/lib/taku-api";
import { Button, Field, Select, TextArea } from "@/components/inbox/ui";
import { CheckOption } from "../../../CheckOption";
import { IaBots } from "./IaBots";
import { NumberBreadcrumb } from "../../../NumberBreadcrumb";
import { OwnerShell } from "../../../OwnerShell";
import type { OwnerWhatsAppAccount } from "../../../NumberForms";
import type { OwnerBotSettings } from "../../../numberTypes";

type AutomationForm = {
  enabled: boolean;
  afterHoursEnabled: boolean;
  afterHoursResponder: "static_message" | "assigned_bot" | "none";
  afterHoursMessage: string;
  rulesEnabled: boolean;
  aiEnabled: boolean;
};

type AutomationSection = "ia" | "fuera-de-horario";

function sectionFromLocation(): AutomationSection | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash.replace("#", "");
  if (hash === "ia" || hash === "fuera-de-horario") return hash;
  return null;
}

function formFromSettings(settings: OwnerBotSettings | null): AutomationForm {
  return {
    enabled: settings?.enabled ?? false,
    afterHoursEnabled: settings?.afterHoursEnabled ?? false,
    afterHoursResponder: settings?.afterHoursResponder ?? "static_message",
    afterHoursMessage: settings?.afterHoursMessage ?? "",
    rulesEnabled: settings?.rulesEnabled ?? false,
    aiEnabled: settings?.aiEnabled ?? false,
  };
}

export default function OwnerNumberAutomationPage() {
  const params = useParams();
  const accountId = String(params.accountId ?? "");
  const [account, setAccount] = useState<OwnerWhatsAppAccount | null>(null);
  const [form, setForm] = useState<AutomationForm>(formFromSettings(null));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [section, setSection] = useState<AutomationSection | null>(null);

  const load = useCallback(async () => {
    if (!accountId) return;
    try {
      const [loadedAccount, settings] = await Promise.all([
        takuApi<OwnerWhatsAppAccount>(`/whatsapp-accounts/${accountId}`),
        takuApi<OwnerBotSettings>(
          `/bot-settings?whatsappAccountId=${encodeURIComponent(accountId)}`,
        ),
      ]);
      setAccount(loadedAccount);
      setForm(formFromSettings(settings));
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cargar la automatizacion.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load]);

  useLayoutEffect(() => {
    const sync = () => setSection(sectionFromLocation());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  async function save() {
    setMessage(null);
    if (
      section === "fuera-de-horario" &&
      form.afterHoursEnabled &&
      form.afterHoursResponder === "static_message" &&
      !form.afterHoursMessage.trim()
    ) {
      setMessage("Escribe el mensaje fijo fuera de horario.");
      return;
    }
    setIsSaving(true);
    try {
      await takuApi("/bot-settings", {
        method: "PATCH",
        body: JSON.stringify({
          whatsappAccountId: accountId,
          ...form,
          afterHoursMessage: form.afterHoursMessage.trim(),
        }),
      });
      setMessage(
        section === "ia" ? "IA guardada." : "Fuera de horario guardado.",
      );
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar la automatizacion.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <OwnerShell headerLabel="Informacion general">
      {() => (
        <div className="grid gap-6">
          <NumberBreadcrumb
            accountId={accountId}
            accountName={account?.displayName}
            current={
              section === "ia"
                ? "IA"
                : section === "fuera-de-horario"
                  ? "Fuera de horario"
                  : "Automatizacion"
            }
          />
          {error ? (
            <div className="rounded-xl border border-slate-300 bg-white p-4 text-sm text-slate-700">
              {error}
            </div>
          ) : null}
          {isLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-700">
              Cargando automatizacion...
            </div>
          ) : (
            <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-5 md:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                {section === "ia"
                  ? "IA"
                  : section === "fuera-de-horario"
                    ? "Fuera de horario"
                    : "Automatizacion"}
              </p>
              {message ? (
                <div className="mt-4 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
                  {message}
                </div>
              ) : null}
              {section === null ? (
                <div className="mt-5 grid gap-2">
                  <a
                    href="#ia"
                    className="flex min-h-11 items-center text-sm font-semibold text-slate-950 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
                  >
                    IA
                  </a>
                  <a
                    href="#fuera-de-horario"
                    className="flex min-h-11 items-center text-sm font-semibold text-slate-950 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
                  >
                    Fuera de horario
                  </a>
                </div>
              ) : null}
              {section === "ia" ? (
                <div className="mt-5 grid gap-4">
                  <p className="text-sm leading-6 text-slate-600">
                    El bot asignado a este numero responde los mensajes.
                  </p>
                  <CheckOption
                    checked={form.aiEnabled}
                    label="IA"
                    onChange={(aiEnabled) =>
                      setForm((current) => ({ ...current, aiEnabled }))
                    }
                  />
                  <Button disabled={isSaving} onClick={() => void save()}>
                    {isSaving ? "Guardando..." : "Guardar"}
                  </Button>
                  <IaBots />
                </div>
              ) : null}
              {section === "fuera-de-horario" ? (
                <div id="fuera-de-horario" className="mt-5 grid gap-4">
                  <CheckOption
                    checked={form.afterHoursEnabled}
                    label="Fuera de horario"
                    onChange={(afterHoursEnabled) =>
                      setForm((current) => ({ ...current, afterHoursEnabled }))
                    }
                  />
                  {form.afterHoursEnabled ? (
                    <>
                      <Field label="Responder">
                        <Select
                          value={form.afterHoursResponder}
                          onChange={(afterHoursResponder) =>
                            setForm((current) => ({
                              ...current,
                              afterHoursResponder:
                                afterHoursResponder as AutomationForm["afterHoursResponder"],
                            }))
                          }
                        >
                          <option value="static_message">Mensaje fijo</option>
                          <option value="assigned_bot">Bot asignado</option>
                          <option value="none">Sin respuesta</option>
                        </Select>
                      </Field>
                      {form.afterHoursResponder === "static_message" ? (
                        <Field label="Mensaje fijo">
                          <TextArea
                            placeholder="Mensaje fuera de horario"
                            value={form.afterHoursMessage}
                            onChange={(afterHoursMessage) =>
                              setForm((current) => ({
                                ...current,
                                afterHoursMessage,
                              }))
                            }
                          />
                        </Field>
                      ) : null}
                    </>
                  ) : null}
                  <Button disabled={isSaving} onClick={() => void save()}>
                    {isSaving ? "Guardando..." : "Guardar"}
                  </Button>
                </div>
              ) : null}
            </section>
          )}
        </div>
      )}
    </OwnerShell>
  );
}
