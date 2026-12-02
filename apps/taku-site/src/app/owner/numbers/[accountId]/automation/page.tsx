"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useParams } from "next/navigation";
import { takuApi } from "@/lib/taku-api";
import { AfterHours } from "./AfterHours";
import { IaBots } from "./IaBots";
import { NumberBreadcrumb } from "../../../NumberBreadcrumb";
import { OwnerShell } from "../../../OwnerShell";
import type { OwnerWhatsAppAccount } from "../../../NumberForms";

type AutomationSection = "ia" | "fuera-de-horario";

function sectionFromLocation(): AutomationSection | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash.replace("#", "");
  if (hash === "ia" || hash === "fuera-de-horario") return hash;
  return null;
}

export default function OwnerNumberAutomationPage() {
  const params = useParams();
  const accountId = String(params.accountId ?? "");
  const [account, setAccount] = useState<OwnerWhatsAppAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<AutomationSection | null>(null);

  const load = useCallback(async () => {
    if (!accountId) return;
    try {
      const loadedAccount = await takuApi<OwnerWhatsAppAccount>(
        `/whatsapp-accounts/${accountId}`,
      );
      setAccount(loadedAccount);
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cargar la automatizacion.",
      );
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  useLayoutEffect(() => {
    const sync = () => setSection(sectionFromLocation());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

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
          <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-5 md:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              {section === "ia"
                ? "IA"
                : section === "fuera-de-horario"
                  ? "Fuera de horario"
                  : "Automatizacion"}
            </p>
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
              <div className="mt-5">
                <IaBots accountId={accountId} />
              </div>
            ) : null}
            {section === "fuera-de-horario" ? (
              <div id="fuera-de-horario" className="mt-5">
                <AfterHours accountId={accountId} />
              </div>
            ) : null}
          </section>
        </div>
      )}
    </OwnerShell>
  );
}
