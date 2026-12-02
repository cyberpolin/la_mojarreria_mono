"use client";

import { createContext, useContext, type ReactNode } from "react";

const CardDragContext = createContext<ReactNode>(null);

export function CardDragProvider({
  handle,
  children,
}: {
  handle: ReactNode;
  children: ReactNode;
}) {
  return (
    <CardDragContext.Provider value={handle}>
      {children}
    </CardDragContext.Provider>
  );
}

export function CardDragHandle() {
  return useContext(CardDragContext);
}
