"use client";

import { useState } from "react";
import { digitsPhone } from "@/components/inbox/helpers";
import { Button, Field, Input } from "@/components/inbox/ui";
import { isGroupDestination } from "./prodDestinations";

function Row({
  label,
  detail,
  removing,
  disabled,
  onRemove,
}: {
  label: string;
  detail: string;
  removing: boolean;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-950">{label}</p>
        <p className="truncate text-xs text-slate-500">{detail}</p>
      </div>
      <Button variant="ghost" disabled={disabled} onClick={onRemove}>
        {removing ? "Quitando..." : "Quitar"}
      </Button>
    </li>
  );
}

export function ProdDestinationsEditor({
  destinations,
  names,
  saving,
  openingPicker,
  error,
  onSave,
  onAddGroups,
}: {
  destinations: string[];
  names: Record<string, string>;
  saving: boolean;
  openingPicker: boolean;
  error: string | null;
  onSave: (next: string[]) => Promise<boolean>;
  onAddGroups: () => void;
}) {
  const [driverDraft, setDriverDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const groups = destinations.filter(isGroupDestination);
  const drivers = destinations.filter((item) => !isGroupDestination(item));

  async function addDriver() {
    const raw = driverDraft.trim();
    const digits = digitsPhone(raw);
    if (digits.length < 10) {
      setDraftError("Escribe un telefono de 10 digitos o mas.");
      return;
    }
    if (drivers.some((item) => digitsPhone(item).endsWith(digits.slice(-10)))) {
      setDraftError("Ese repartidor ya esta en la lista.");
      return;
    }
    setDraftError(null);
    if (await onSave([...destinations, raw])) setDriverDraft("");
  }

  async function remove(destination: string) {
    setRemoving(destination);
    try {
      await onSave(destinations.filter((item) => item !== destination));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="mt-6 grid gap-4 border-t border-slate-200 pt-5">
      <div>
        <p className="text-sm font-medium text-slate-700">
          Destinos de produccion
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Cada pedido se envia a todos los grupos y repartidores de esta lista.
        </p>
      </div>

      <div className="grid gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
          Grupos
        </p>
        {groups.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {groups.map((jid) => (
              <Row
                key={jid}
                label={names[jid] || "Grupo"}
                detail={jid}
                removing={removing === jid}
                disabled={saving}
                onRemove={() => void remove(jid)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Sin grupos.</p>
        )}
        <Button
          variant="secondary"
          disabled={openingPicker || saving}
          onClick={onAddGroups}
        >
          {openingPicker ? "Cargando..." : "Agregar grupos"}
        </Button>
      </div>

      <div className="grid gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
          Repartidores
        </p>
        {drivers.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {drivers.map((phone) => (
              <Row
                key={phone}
                label={names[phone] || phone}
                detail={names[phone] ? phone : "Repartidor"}
                removing={removing === phone}
                disabled={saving}
                onRemove={() => void remove(phone)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Sin repartidores.</p>
        )}
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addDriver();
          }}
        >
          <Field label="Agregar repartidor">
            <Input
              placeholder="9931234567"
              inputMode="tel"
              autoComplete="tel"
              value={driverDraft}
              onChange={(value) => {
                setDraftError(null);
                setDriverDraft(value);
              }}
            />
          </Field>
          {draftError ? (
            <p className="text-sm text-slate-700">{draftError}</p>
          ) : null}
          <Button type="submit" disabled={saving || !driverDraft.trim()}>
            {saving && !removing ? "Guardando..." : "Agregar repartidor"}
          </Button>
        </form>
      </div>

      {error ? <p className="text-sm text-slate-700">{error}</p> : null}
    </div>
  );
}
