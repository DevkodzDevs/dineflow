"use client";
/**
 * The five games, each its own chunk (T4). Nothing here is imported by the Corner page until a game is opened:
 * `next/dynamic` with `ssr: false`, so the page carries no game code, and `prefetchGames` pulls the chunks in when the
 * browser is idle so the service worker keeps them for offline play.
 *
 * Every game default-exports a client component that takes `GameProps` (lib/corner/kit.ts).
 */
import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Loader2 } from "lucide-react";
import type { GameKey } from "@/lib/corner";
import type { GameProps } from "@/lib/corner/kit";

function GameLoading() {
  return (
    <div className="h-full w-full grid place-items-center text-[var(--color-label-2)]" role="status" aria-label="Loading the game" data-game-loading>
      <Loader2 size={28} className="animate-spin" aria-hidden />
    </div>
  );
}

export const GAME_COMPONENTS: Record<GameKey, ComponentType<GameProps>> = {
  menu_master: dynamic<GameProps>(() => import("../games/MenuMaster"), { ssr: false, loading: GameLoading }),
  super_over: dynamic<GameProps>(() => import("../games/SuperOver"), { ssr: false, loading: GameLoading }),
  kitchen_rush: dynamic<GameProps>(() => import("../games/KitchenRush"), { ssr: false, loading: GameLoading }),
  tray_runner: dynamic<GameProps>(() => import("../games/TrayRunner"), { ssr: false, loading: GameLoading }),
  carrom: dynamic<GameProps>(() => import("../games/Carrom"), { ssr: false, loading: GameLoading }),
};

const LOADERS: Record<GameKey, () => Promise<unknown>> = {
  menu_master: () => import("../games/MenuMaster"),
  super_over: () => import("../games/SuperOver"),
  kitchen_rush: () => import("../games/KitchenRush"),
  tray_runner: () => import("../games/TrayRunner"),
  carrom: () => import("../games/Carrom"),
};

const asked = new Set<GameKey>();

/** Fetch these games' chunks when the browser has nothing else to do, so they are cached for offline play. A failure is silent. */
export function prefetchGames(keys: readonly GameKey[]): void {
  if (typeof window === "undefined") return;
  const run = () => {
    for (const k of keys) {
      if (asked.has(k)) continue;
      asked.add(k);
      LOADERS[k]().catch(() => { asked.delete(k); });
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === "function") ric(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
