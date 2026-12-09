"use client";

import { useState } from "react";

export const BUSY_REASON_MAX = 300;

export type BusyDriverPrompt = {
  driverPhone: string;
  driverName: string | null;
  openOrders: number;
};

// Shown when the owner assigns a driver who already has an order in progress.
// The order is only assigned once a reason is given; it is saved on the order.
export function BusyDriverSheet({
  prompt,
  onConfirm,
  onCancel,
}: {
  prompt: BusyDriverPrompt;
  onConfirm: (reason: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const driver = prompt.driverName || prompt.driverPhone;
  const trimmed = reason.trim();

  async function submit() {
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    const failure = await onConfirm(trimmed);
    setSubmitting(false);
    if (failure) setError(failure);
  }

  return (
    <div className="absolute inset-0 z-[70] flex items-end bg-slate-950/50 p-4">
      <form
        className="w-full overflow-hidden rounded-2xl bg-white shadow-xl"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-col gap-1 border-b border-slate-100 px-4 py-3">
          <p className="text-sm font-semibold text-slate-950">
            {driver} ya tiene{" "}
            {prompt.openOrders === 1
              ? "un pedido en curso"
              : `${prompt.openOrders} pedidos en curso`}
          </p>
          <p className="text-sm text-slate-500">
            Escribe por que le asignas otro. Queda guardado en el pedido.
          </p>
        </div>
        <div className="flex flex-col gap-2 px-4 py-4">
          <label
            htmlFor="busy-driver-reason"
            className="text-sm font-medium text-slate-950"
          >
            Motivo
          </label>
          <textarea
            id="busy-driver-reason"
            value={reason}
            maxLength={BUSY_REASON_MAX}
            rows={3}
            autoFocus
            disabled={submitting}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ej. va a la misma colonia"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus-visible:border-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-950/20 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid]:border-slate-950"
          />
          {error ? (
            <p role="alert" className="text-sm text-slate-700">
              {error}
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="flex min-h-12 items-center justify-center px-4 text-sm font-semibold text-slate-950 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none disabled:text-slate-400"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!trimmed || submitting}
            aria-busy={submitting || undefined}
            className="flex min-h-12 items-center justify-center bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:bg-slate-300"
          >
            {submitting ? "Asignando..." : "Asignar de todos modos"}
          </button>
        </div>
      </form>
    </div>
  );
}
