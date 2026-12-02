"use client";

import Link from "next/link";
import type { OwnerWhatsAppNumber } from "./WhatsAppNumbersCard";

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
          <Link
            key={number.id}
            href={`/owner/numbers/${number.id}/auto-replies`}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-950 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          >
            Respuestas automaticas
            {numbers.length > 1 ? ` · ${number.displayName}` : ""}
          </Link>
        ))}
      </div>
    </article>
  );
}
