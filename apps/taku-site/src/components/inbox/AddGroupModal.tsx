"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  addGroupConversation,
  fetchAccountGroups,
  fetchDriversGroupMode,
} from "./api";
import type { WhatsAppGroupOption } from "./api";
import {
  accountStatusLabel,
  isAccountConnected,
  type DriversGroupMode,
} from "./helpers";
import type { InboxConversation, InboxWhatsAppAccount } from "./types";
import { Button } from "./ui";

function modalHost() {
  return document.getElementById("taku-mobile-window") ?? document.body;
}

export function AddGroupModal({
  accounts,
  onClose,
  onAdded,
  role,
  multiple = false,
}: {
  accounts: InboxWhatsAppAccount[];
  onClose: () => void;
  onAdded: (conversation: InboxConversation) => void;
  role?: DriversGroupMode;
  // Keep the modal open after each pick so several groups can be added.
  multiple?: boolean;
}) {
  const connected = useMemo(
    () => accounts.filter((account) => isAccountConnected(account.status)),
    [accounts],
  );
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [accountId, setAccountId] = useState(connected[0]?.id ?? "");
  const [groups, setGroups] = useState<WhatsAppGroupOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [groupMode, setGroupMode] = useState<DriversGroupMode>(role ?? "prod");

  useEffect(() => {
    setHost(modalHost());
    if (role) {
      setGroupMode(role);
      return;
    }
    void fetchDriversGroupMode()
      .then(setGroupMode)
      .catch(() => undefined);
  }, [role]);

  useEffect(() => {
    if (!accountId) {
      setGroups([]);
      return;
    }
    setLoading(true);
    setError(null);
    void fetchAccountGroups(accountId)
      .then((rows) => {
        setGroups(rows);
      })
      .catch((caught: unknown) => {
        setGroups([]);
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudieron cargar los grupos.",
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [accountId, reloadKey]);

  async function addGroup(group: WhatsAppGroupOption) {
    if (!accountId || group.pinned) return;
    setAddingId(group.id);
    setError(null);
    try {
      const conversation = await addGroupConversation({
        whatsappAccountId: accountId,
        groupJid: group.id,
        name: group.subject,
        role: groupMode,
      });
      onAdded(conversation);
      if (multiple) {
        setGroups((current) =>
          current.map((item) =>
            item.id === group.id
              ? { ...item, pinned: true, added: true }
              : item,
          ),
        );
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo agregar el grupo.",
      );
    } finally {
      setAddingId(null);
    }
  }

  if (!host) return null;

  const overlayClass =
    host.id === "taku-mobile-window"
      ? "absolute inset-0 z-[90] grid place-items-end bg-slate-950/40 p-4"
      : "fixed inset-0 z-40 grid place-items-center bg-slate-950/40 p-4";

  return createPortal(
    <div className={overlayClass}>
      <div className="grid w-full max-w-lg gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Agregar grupo
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {groupMode === "prod"
                ? multiple
                  ? "Elige uno o varios grupos de produccion. El de pruebas se queda aparte."
                  : "Elige el grupo de produccion. El de pruebas se queda aparte."
                : "Elige el grupo de pruebas. El de produccion no se toca."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center text-lg text-slate-500"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>
        {connected.length === 0 ? (
          <div className="grid gap-2 text-sm text-slate-600">
            <p>
              No hay numeros conectados. Conecta un WhatsApp para ver grupos.
            </p>
            {accounts.length ? (
              <>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {accounts.map((account) => (
                    <li
                      key={account.id}
                      className="flex items-center justify-between gap-3 px-4 py-2"
                    >
                      <span className="min-w-0 truncate font-semibold text-slate-950">
                        {account.displayName} ·{" "}
                        {account.phoneNumber ?? "Sin numero"}
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="text-slate-500">
                          {accountStatusLabel(account.status)}
                        </span>
                        <a
                          href={`/owner/numbers/${account.id}#conectar`}
                          className="inline-flex min-h-11 items-center rounded-md px-2 font-semibold text-slate-950 underline underline-offset-4 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
                        >
                          Ver QR
                        </a>
                      </span>
                    </li>
                  ))}
                </ul>
                <p>
                  Abre el QR y escanealo desde WhatsApp en el telefono de ese
                  numero (Dispositivos vinculados).
                </p>
              </>
            ) : null}
          </div>
        ) : (
          <>
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              Telefono
              <select
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-slate-950"
              >
                {connected.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.displayName} ·{" "}
                    {account.phoneNumber ?? "Sin numero"} ·{" "}
                    {accountStatusLabel(account.status)}
                  </option>
                ))}
              </select>
            </label>
            {error ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-700">{error}</p>
                <Button
                  variant="secondary"
                  disabled={loading}
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  Reintentar
                </Button>
              </div>
            ) : null}
            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
              {loading ? (
                <p className="p-4 text-sm text-slate-500">Cargando grupos...</p>
              ) : null}
              {!loading && !error && groups.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">
                  Este numero no tiene grupos visibles.
                </p>
              ) : null}
              {groups.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  disabled={group.pinned || addingId === group.id}
                  onClick={() => void addGroup(group)}
                  className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-b-0 hover:bg-slate-50 disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">
                      {group.subject}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {group.size} participantes
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-slate-700">
                    {group.pinned
                      ? "Fijado"
                      : addingId === group.id
                        ? "Fijando..."
                        : group.added
                          ? "Fijar"
                          : "Agregar y fijar"}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
