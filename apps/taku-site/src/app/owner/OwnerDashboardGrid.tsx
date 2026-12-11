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
  placeCard,
  readDashboardLayout,
  reorderCards,
  saveDashboardLayout,
  slotIndex,
  splitIntoColumns,
  writeDashboardLayout,
  type DashboardCardId,
  type DashboardLayout,
} from "./dashboardLayout";
import { CardDragProvider } from "./cardDrag";

const CARD_LABELS: Record<DashboardCardId, string> = {
  drivers: "Grupo de repartidores",
  automation: "Automatizacion",
  messages: "Mensajes",
  users: "Usuarios",
  expenses: "Gastos",
  ads: "Publicidad",
  facebook: "Facebook e Instagram",
  numbers: "Numeros",
  menu: "Menu",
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

// Same breakpoints as Tailwind md / xl.
function useColumnCount(enabled: boolean) {
  const [columns, setColumns] = useState(1);
  useEffect(() => {
    if (!enabled) {
      setColumns(1);
      return;
    }
    const wide = window.matchMedia("(min-width: 1280px)");
    const medium = window.matchMedia("(min-width: 768px)");
    const update = () => setColumns(wide.matches ? 3 : medium.matches ? 2 : 1);
    update();
    wide.addEventListener("change", update);
    medium.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      medium.removeEventListener("change", update);
    };
  }, [enabled]);
  return columns;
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
  const [draggingId, setDraggingId] = useState<DashboardCardId | null>(null);
  const [ghost, setGhost] = useState<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const orderRef = useRef(order);
  const startOrder = useRef<DashboardCardId[]>([]);
  const dragging = useRef<DashboardCardId | null>(null);
  const visibleIds = (
    hasNumbers ? DASHBOARD_CARD_IDS : (["numbers", "menu"] as const)
  ).filter((id) => order.includes(id));
  const visibleRef = useRef(visibleIds);
  visibleRef.current = visibleIds;
  const shown = order.filter((id) => visibleIds.includes(id));
  const columnCount = useColumnCount(hasNumbers);
  const columnCountRef = useRef(columnCount);
  columnCountRef.current = columnCount;
  const columns = splitIntoColumns(shown, columnCount);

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

  // Snaps to the slot under the pointer: the column by x, then the row inside
  // that column by y. The dragged card's placeholder counts as a slot, so
  // holding the pointer still over it keeps the card where it is.
  function indexAt(x: number, y: number) {
    const columnNodes = [
      ...document.querySelectorAll<HTMLElement>("[data-dashboard-column]"),
    ];
    if (!columnNodes.length) return 0;
    let column = columnNodes.length - 1;
    for (let i = 0; i < columnNodes.length; i += 1) {
      const rect = columnNodes[i]?.getBoundingClientRect();
      if (rect && x < rect.right) {
        column = i;
        break;
      }
    }
    const cards = [
      ...(columnNodes[column]?.querySelectorAll<HTMLElement>(
        ":scope > [data-card-id]",
      ) ?? []),
    ];
    let row = cards.length;
    for (let i = 0; i < cards.length; i += 1) {
      const rect = cards[i]?.getBoundingClientRect();
      if (rect && y <= rect.bottom) {
        row = i;
        break;
      }
    }
    return slotIndex(
      column,
      row,
      columnNodes.length,
      visibleRef.current.length,
    );
  }

  function onPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    id: DashboardCardId,
  ) {
    if (event.button !== 0) return;
    const card = event.currentTarget.closest("[data-card-id]");
    if (!(card instanceof HTMLElement)) return;
    const rect = card.getBoundingClientRect();
    dragging.current = id;
    startOrder.current = orderRef.current;
    setDraggingId(id);
    setGhost({
      x: event.clientX,
      y: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const from = dragging.current;
    if (!from) return;
    if (event.clientY < 72) window.scrollBy(0, -16);
    else if (event.clientY > window.innerHeight - 72) window.scrollBy(0, 16);
    setGhost((current) =>
      current ? { ...current, x: event.clientX, y: event.clientY } : current,
    );
    const index = indexAt(event.clientX, event.clientY);
    const next = placeCard(orderRef.current, visibleRef.current, from, index);
    if (next.join("|") !== orderRef.current.join("|")) remember(next);
  }

  function finishDrag(cancelled = false) {
    if (!dragging.current) return;
    const start = startOrder.current;
    const moved = start.join("|") !== orderRef.current.join("|");
    dragging.current = null;
    startOrder.current = [];
    setDraggingId(null);
    setGhost(null);
    if (cancelled) {
      if (start.length) remember(start);
      return;
    }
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
        className="grid items-start gap-4"
        style={{
          gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
        }}
      >
        {columns.map((columnIds, columnIndex) => (
          <div
            key={columnIndex}
            data-dashboard-column={columnIndex}
            className="flex min-w-0 flex-col gap-4"
          >
            {columnIds.map((id) => {
              const draggingThis = draggingId === id;
              return (
                <div
                  key={id}
                  data-card-id={id}
                  data-dragging={draggingThis ? "" : undefined}
                  className="min-w-0"
                >
                  {draggingThis && ghost ? (
                    <div
                      aria-hidden
                      className="flex items-center justify-center rounded-xl border border-dashed border-slate-400 bg-slate-50 text-sm font-semibold text-slate-600"
                      style={{ height: ghost.height }}
                    >
                      Soltar aqui
                    </div>
                  ) : null}
                  <div
                    className={cx(
                      draggingThis && ghost && "fixed z-50 shadow-sm",
                    )}
                    style={
                      draggingThis && ghost
                        ? {
                            left: ghost.x - ghost.offsetX,
                            top: ghost.y - ghost.offsetY,
                            width: ghost.width,
                          }
                        : undefined
                    }
                  >
                    <CardDragProvider
                      handle={
                        <button
                          type="button"
                          aria-label={`Mover ${CARD_LABELS[id]}`}
                          onPointerDown={(event) => onPointerDown(event, id)}
                          onPointerMove={onPointerMove}
                          onPointerUp={() => finishDrag()}
                          onPointerCancel={() => finishDrag(true)}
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
                            const rowStep = columnCountRef.current;
                            moveByKey(
                              id,
                              event.key === "ArrowUp"
                                ? -rowStep
                                : event.key === "ArrowDown"
                                  ? rowStep
                                  : event.key === "ArrowLeft"
                                    ? -1
                                    : 1,
                            );
                          }}
                          className="inline-flex size-11 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 active:cursor-grabbing"
                        >
                          <GripIcon />
                        </button>
                      }
                    >
                      {cards[id]}
                    </CardDragProvider>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {saveError ? <p className="text-sm text-slate-700">{saveError}</p> : null}
    </>
  );
}
