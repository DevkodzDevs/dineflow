"use client";
import { createContext, useContext, type ReactNode } from "react";

/**
 * The property this screen works in, for the realtime listeners (lib/liveScope.ts): useLive, the bell (Notifier) and the
 * ready dock ask the server only for its rows. Handed down once from the (app) layout; outside it there is no provider and
 * the listeners stay unfiltered, as before.
 */
const Ctx = createContext<string | null>(null);
export function LiveScopeProvider({ rid, children }: { rid: string; children: ReactNode }) {
  return <Ctx.Provider value={rid}>{children}</Ctx.Provider>;
}
export const useLiveScope = () => useContext(Ctx);
