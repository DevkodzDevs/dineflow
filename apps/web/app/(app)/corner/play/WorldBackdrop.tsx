import type { World } from "@/lib/corner/art/palette";
import s from "./Game.module.css";

/**
 * The world behind a game screen (look, T3): a plain CSS gradient from the world's own colours (`--g-*`, set on the frame's root by
 * `worldVars()`), with one soft static light for the rooms that have one. It is the first thing on screen, so the Ready card, the
 * result and the lock all sit on the game's world before the game itself has loaded. A game adds its own scenery on top. Decoration only:
 * hidden from assistive tech, never takes a tap. No art import — the page chunk stays small.
 */
export function WorldBackdrop({ world }: { world: World }) {
  return (
    <div className={`${s.backdrop} ${s[`world_${world}`] ?? ""}`} aria-hidden data-world-backdrop={world}>
      {(world === "menu_master" || world === "super_over") && <div className={s.glow} />}
    </div>
  );
}
