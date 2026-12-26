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
import { GLAZES, glazeUrl, sceneUrl, type Scene } from "@/lib/corner/art/pictures";

/** The spinner while a game's chunk loads, on the game's own scene. A game fills the frame and keeps the bar's band clear itself (`padding-top: var(--hud-top)`). */
function GameLoading() {
  return (
    <div className="h-full w-full grid place-items-center" style={{ color: "var(--g-white)", paddingTop: "var(--hud-top)" }} role="status" aria-label="Loading the game" data-game-loading>
      <Loader2 size={28} className="animate-spin" aria-hidden />
    </div>
  );
}

/**
 * Partial on purpose: a game whose key is known to the corner but whose component is not built yet (Double Up, until its own task lands)
 * has no entry. The lobby then shows its card as "Coming soon" and does not open it; `GameFrame` never renders a game without one.
 */
export const GAME_COMPONENTS: Partial<Record<GameKey, ComponentType<GameProps>>> = {
  menu_master: dynamic<GameProps>(() => import("../games/MenuMaster"), { ssr: false, loading: GameLoading }),
  kitchen_rush: dynamic<GameProps>(() => import("../games/KitchenRush"), { ssr: false, loading: GameLoading }),
  double_up: dynamic<GameProps>(() => import("../games/DoubleUp"), { ssr: false, loading: GameLoading }),
};

const LOADERS: Partial<Record<GameKey, () => Promise<unknown>>> = {
  menu_master: () => import("../games/MenuMaster"),
  kitchen_rush: () => import("../games/KitchenRush"),
  double_up: () => import("../games/DoubleUp"),
};

/** What each game shows from the first second, so a game opened offline has its scene, its plates and its dishes. */
const PICTURES: Record<GameKey, () => string[]> = {
  kitchen_rush: () => scenes(typeof matchMedia === "function" && matchMedia("(max-width: 1000px) and (orientation: portrait)").matches ? "passtall" : "pass", "plateT", "clocheT", "cloche"),
  menu_master: () => scenes("table", "plate", "cloche"),
  double_up: () => [...scenes("table", "tray"), ...GLAZES.map(glazeUrl)],
};
const scenes = (...names: Scene[]) => names.map(sceneUrl);

const asked = new Set<GameKey>();
const pictured = new Set<string>();

/** Ask for pictures quietly: the browser and the service worker keep them (they are immutable). About 60–150 KB a game. */
function prefetchPictures(urls: readonly string[]): void {
  for (const u of urls) {
    if (pictured.has(u)) continue;
    pictured.add(u);
    const im = new Image();
    im.fetchPriority = "low";
    im.onerror = () => pictured.delete(u);
    im.src = u;
  }
}

/** Fetch these games' chunks and pictures when the browser has nothing else to do, so they are kept for offline play. A failure is silent. */
export function prefetchGames(keys: readonly GameKey[]): void {
  if (typeof window === "undefined") return;
  const run = () => {
    for (const k of keys) {
      if (asked.has(k)) continue;
      asked.add(k);
      LOADERS[k]?.().catch(() => { asked.delete(k); });
      prefetchPictures(PICTURES[k]());
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === "function") ric(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
