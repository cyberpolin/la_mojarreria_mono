"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { getWorkspaceSession } from "@/lib/auth";
import { cx } from "@/components/inbox/helpers";
import {
  DASHBOARD_CARD_IDS,
  fetchDashboardLayout,
  readDashboardLayout,
  reorderCards,
  saveDashboardLayout,
  writeDashboardLayout,
  type DashboardCardId,
  type DashboardLayout,
} from "./dashboardLayout";

const CARD_LABELS: Record<DashboardCardId, string> = {
  drivers: "Grupo de repartidores",
  automation: "Automatizacion",
  messages: "Mensajes",
  users: "Usuarios",
  expenses: "Gastos",
  numbers: "Numeros",
};

function GripIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
      <circle cx="7" cy="5" r="1.2" fill="currentColor" />
      <circle cx="13" cy="5" r="1.2" fill="currentColor" />
      <circle cx="7" cy="10" r="1.2" fill="currentColor" />
      <circle cx="13" cy="10" r="1.2" fill="currentColor" />
      <circle cx="7" cy="15" r="1.2" fill="currentColor" />
      <circle cx="13" cy="15" r="1.2" fill="currentColor" />
    </svg>
  );
}

function defaultLayout(): DashboardLayout {
  return {
    order: [...DASHBOARD_CARD_IDS],
    updatedAt: "",
  };
}

export function OwnerDashboardGrid({
  workspaceId,
  hasNumbers,
  cards,
}: {
  workspaceId: string;
  hasNumbers: boolean;
  cards: Record<DashboardCardId, ReactNode>;
}) {
  const userId = getWorkspaceSession()?.user.id ?? "local";
  const [order, setOrder] = useState<DashboardCardId[]>(defaultLayout().order);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const orderRef = useRef(order);
  const startOrder = useRef<string>("");
  const dragging = useRef<string | null>(null);
  const visibleIds = (
    hasNumbers ? DASHBOARD_CARD_IDS : (["numbers"] as const)
  ).filter((id) => order.includes(id));
  const visibleRef = useRef(visibleIds);
  visibleRef.current = visibleIds;
  const shown = order.filter((id) => visibleIds.includes(id));

  function remember(next: DashboardCardId[]) {
    orderRef.current = next;
    setOrder(next);
  }

  function commit(next: DashboardCardId[]) {
    const layout = {
      order: next,
      updatedAt: new Date().toISOString(),
    };
    writeDashboardLayout(userId, workspaceId, layout);
    if (userId === "local") return;
    setSaveError(null);
    void saveDashboardLayout(layout)
      .then((saved) => {
        if (saved.updatedAt === layout.updatedAt) return;
        writeDashboardLayout(userId, workspaceId, saved);
        remember(saved.order);
      })
      .catch(() => {
        setSaveError(
          "El orden quedo en este dispositivo. No se pudo guardar en el servidor.",
        );
      });
  }

  useLayoutEffect(() => {
    const local = readDashboardLayout(userId, workspaceId);
    remember(local?.order ?? defaultLayout().order);
  }, [userId, workspaceId]);

  useEffect(() => {
    if (userId === "local") return;
    let cancelled = false;
    const local = readDashboardLayout(userId, workspaceId);
    void fetchDashboardLayout()
      .then((remote) => {
        if (cancelled) return;
        if (remote && (!local || remote.updatedAt > local.updatedAt)) {
          writeDashboardLayout(userId, workspaceId, remote);
          remember(remote.order);
          return;
        }
        if (local && (!remote || local.updatedAt > remote.updatedAt)) {
          void saveDashboardLayout(local).catch(() => {
            setSaveError(
              "El orden quedo en este dispositivo. No se pudo guardar en el servidor.",
            );
          });
        }
      })
      .catch(() => {
        // The local order stays on screen. The next change tries the server again.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, workspaceId]);

  function moveTo(fromId: string, toId: string) {
    const next = reorderCards(
      orderRef.current,
      visibleRef.current,
      fromId,
      toId,
    );
    if (next.join("|") === orderRef.current.join("|")) return;
    remember(next);
  }

  function onPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    id: string,
  ) {
    if (event.button !== 0) return;
    dragging.current = id;
    startOrder.current = orderRef.current.join("|");
    setDraggingId(id);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const from = dragging.current;
    if (!from) return;
    if (event.clientY < 72) window.scrollBy(0, -16);
    else if (event.clientY > window.innerHeight - 72) window.scrollBy(0, 16);
    const nodes = document.querySelectorAll<HTMLElement>("[data-card-id]");
    let target: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    nodes.forEach((node) => {
      const rect = node.getBoundingClientRect();
      const dx = rect.left + rect.width / 2 - event.clientX;
      const dy = rect.top + rect.height / 2 - event.clientY;
      const distance = dx * dx + dy * dy;
      if (distance < best) {
        best = distance;
        target = node.dataset.cardId ?? null;
      }
    });
    if (target) moveTo(from, target);
  }

  function finishDrag() {
    const moved = startOrder.current !== orderRef.current.join("|");
    dragging.current = null;
    startOrder.current = "";
    setDraggingId(null);
    if (moved) commit(orderRef.current);
  }

  function moveByKey(id: string, delta: number) {
    const visible = visibleRef.current;
    const index = visible.indexOf(id as DashboardCardId);
    const target = visible[index + delta];
    if (!target) return;
    moveTo(id, target);
    commit(orderRef.current);
  }

  return (
    <>
      <div
        className={
          hasNumbers ? "grid gap-4 md:grid-cols-2 xl:grid-cols-3" : "grid gap-4"
        }
      >
        {shown.map((id) => (
          <div
            key={id}
            data-card-id={id}
            className={cx("min-w-0", draggingId === id && "opacity-70")}
          >
            <button
              type="button"
              aria-label={`Mover ${CARD_LABELS[id]}`}
              onPointerDown={(event) => onPointerDown(event, id)}
              onPointerMove={onPointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              onKeyDown={(event) => {
                if (
                  event.key !== "ArrowUp" &&
                  event.key !== "ArrowDown" &&
                  event.key !== "ArrowLeft" &&
                  event.key !== "ArrowRight"
                ) {
                  return;
                }
                event.preventDefault();
                moveByKey(
                  id,
                  event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1,
                );
              }}
              className="mb-2 flex h-11 w-full cursor-grab touch-none select-none items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:border-slate-950 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 active:cursor-grabbing md:w-auto"
            >
              <GripIcon />
              Mover
            </button>
            {cards[id]}
          </div>
        ))}
      </div>
      {saveError ? <p className="text-sm text-slate-700">{saveError}</p> : null}
    </>
  );
}
