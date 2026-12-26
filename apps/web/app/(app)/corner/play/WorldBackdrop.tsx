import type { CSSProperties } from "react";
import type { World } from "@/lib/corner/art/palette";
import { sceneVars } from "@/lib/corner/art/pictures";
import s from "./Game.module.css";

/** One object for every frame: the pictures a rule may paint. The browser fetches only the one the rule in force uses. */
const PICTURES = sceneVars() as CSSProperties;

/**
 * The photograph behind a game (look, 2026-12-26): the steel pass under its lamps for Kitchen Rush (a tall one on an upright screen), the rosewood
 * table for the other two. It is the first thing on screen, so the Ready sheet and the result sit on the game's world before the game itself has
 * loaded; until the picture arrives it is the world's dark brown. Decoration only: hidden from assistive tech, never takes a tap.
 */
export function WorldBackdrop({ world }: { world: World }) {
  return <div className={`${s.backdrop} ${s[`world_${world}`] ?? ""}`} style={PICTURES} aria-hidden data-world-backdrop={world} />;
}
