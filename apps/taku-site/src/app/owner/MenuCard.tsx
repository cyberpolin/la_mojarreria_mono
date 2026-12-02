"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { takuList } from "@/lib/taku-api";
import { CardDragHandle } from "./cardDrag";

type MenuRow = {
  available: boolean;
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

export function MenuCard() {
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showLoading = useDelayedFlag(count === null && !error);

  useEffect(() => {
    let cancelled = false;
    void takuList<MenuRow>("/menu-items")
      .then((rows) => {
        if (cancelled) return;
        setCount(rows.filter((item) => item.available).length);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo cargar el menu.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 md:p-6">
      <div className="flex min-w-0 items-center gap-2">
        <CardDragHandle />
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
          Menu
        </p>
      </div>
      <p className="mt-4 text-lg font-semibold text-slate-950">
        {count === null ? "Platillos" : `${count} disponibles`}
      </p>
      <p className="mt-2 text-sm text-slate-600">
        Precios y fotos para citarlos despues desde el bot.
      </p>
      {error ? <p className="mt-3 text-sm text-slate-700">{error}</p> : null}
      {showLoading ? (
        <div className="mt-4 flex min-h-11 items-center">
          <span
            role="status"
            aria-label="Cargando menu"
            className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-950"
          />
        </div>
      ) : null}
      <Link
        href="/owner/menu"
        className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
      >
        Administrar menu
      </Link>
    </article>
  );
}
