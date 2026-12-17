"use client";
import { Art } from "./Art";
import type { GameKey } from "@/lib/corner";
import { raviBust, selviBust, type Mood } from "@/lib/corner/art/people";

/**
 * The corner's mascot on the Ready and result cards (look, T3). Its own chunk: `GameFrame` loads it with `next/dynamic`, because the
 * art must never ride in the Corner page's chunk (lib/corner/look.test.ts). Ravi hosts the quiz and the cricket, Selvi the kitchen and the
 * carrom; a mood is mouth and brows only. Decorative: the card's words say everything.
 */
export type { Mood };
export default function PanelArt({ game, mood = "idle" }: { game: GameKey; mood?: Mood }) {
  const piece = game === "kitchen_rush" || game === "carrom" ? selviBust(mood) : raviBust(mood);
  return <Art piece={piece} h={120} />;
}
