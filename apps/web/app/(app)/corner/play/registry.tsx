"use client";
/**
 * The games, each its own chunk (T4). Nothing here is imported by the Corner page until a game is opened:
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

/**
 * The games already drawn in the new look (look, T3). A game in this set fills the whole frame and reserves the HUD band itself
 * (`padding-top: var(--hud-top)`); a game not in it plays inside a rounded, theme-coloured card below the HUD, on the world's gradient
 * (`play/GameFrame.tsx`). T5–T8 add their key as each game is redrawn; T8 deletes this set and the legacy card.
 */
export const NEW_LOOK: ReadonlySet<GameKey> = new Set<GameKey>(["kitchen_rush", "menu_master", "double_up"]);

/** The spinner while a game's chunk loads: white on the world for a new-look game, the theme's grey on an old game's card. */
function loadingFor(game: GameKey) {
  const fresh = NEW_LOOK.has(game);
  return function GameLoading() {
    return (
      <div className="h-full w-full grid place-items-center" style={{ color: fresh ? "var(--g-white)" : "var(--color-label-2)", paddingTop: fresh ? "var(--hud-top)" : undefined }} role="status" aria-label="Loading the game" data-game-loading>
        <Loader2 size={28} className="animate-spin" aria-hidden />
      </div>
    );
  };
}

/**
 * Partial on purpose: a game whose key is known to the corner but whose component is not built yet (Double Up, until its own task lands)
 * has no entry. The lobby then shows its card as "Coming soon" and does not open it; `GameFrame` never renders a game without one.
 */
export const GAME_COMPONENTS: Partial<Record<GameKey, ComponentType<GameProps>>> = {
  menu_master: dynamic<GameProps>(() => import("../games/MenuMaster"), { ssr: false, loading: loadingFor("menu_master") }),
  kitchen_rush: dynamic<GameProps>(() => import("../games/KitchenRush"), { ssr: false, loading: loadingFor("kitchen_rush") }),
  double_up: dynamic<GameProps>(() => import("../games/DoubleUp"), { ssr: false, loading: loadingFor("double_up") }),
};

const LOADERS: Partial<Record<GameKey, () => Promise<unknown>>> = {
  menu_master: () => import("../games/MenuMaster"),
  kitchen_rush: () => import("../games/KitchenRush"),
  double_up: () => import("../games/DoubleUp"),
};

const asked = new Set<GameKey>();

/** Fetch these games' chunks when the browser has nothing else to do, so they are cached for offline play. A failure is silent. */
export function prefetchGames(keys: readonly GameKey[]): void {
  if (typeof window === "undefined") return;
  const run = () => {
    for (const k of keys) {
      if (asked.has(k)) continue;
      asked.add(k);
      LOADERS[k]?.().catch(() => { asked.delete(k); });
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === "function") ric(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
