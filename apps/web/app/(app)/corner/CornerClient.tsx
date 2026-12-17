"use client";
import { useCallback, useState } from "react";
import { Trophy, Gamepad2, Music2, Settings2, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import type { Board, LockKind } from "@/lib/corner";
import type { Scores } from "@/lib/corner/scores";
import { CornerSetup } from "./CornerSetup";
import { CornerBoard } from "./CornerBoard";
import { CornerGames } from "./CornerGames";
import { CornerMusic } from "./CornerMusic";
import { voidScore } from "./actions";

export type CornerTab = "board" | "games" | "music" | "setup";

/**
 * The Staff corner's four tabs. Board (T2, the scoreboard from corner_board), Games (T4: the gate, the cards and the game frame;
 * T5–T10 the games), Music (T3, read by the browser from corner_music) and the owner's Setup. `watches` is the work that locks
 * this person's games — the page builds it from the same modules the database's _corner_watch reads.
 */
export function CornerClient({ board, scores, watches, initialTab }: { board: Board; scores: Scores | null; watches: LockKind[]; initialTab: CornerTab }) {
  const [tab, setTab] = useState<CornerTab>(initialTab);
  const canSetup = board.me.can_setup;
  const toSetup = useCallback(() => setTab("setup"), []);
  const onVoid = useCallback(async (sessionId: string) => {
    const r = await voidScore(sessionId);
    return r && "error" in r && r.error ? { ok: false, error: String(r.error) } : { ok: true };
  }, []);
  const tabs: { key: CornerTab; label: string; Icon: LucideIcon }[] = [
    { key: "board", label: "Board", Icon: Trophy },
    { key: "games", label: "Games", Icon: Gamepad2 },
    { key: "music", label: "Music", Icon: Music2 },
    ...(canSetup ? [{ key: "setup" as const, label: "Setup", Icon: Settings2 }] : []),
  ];
  return (
    <div className="space-y-6" data-corner>
      <div role="tablist" aria-label="Staff corner" className="flex gap-1 p-1 bg-[var(--color-fill)] rounded-2xl w-fit max-w-full overflow-x-auto">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-tab={t.key} onClick={() => setTab(t.key)}
            className={cn("shrink-0 h-11 px-5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors",
              tab === t.key ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
            <t.Icon size={15} /> {t.label}
          </button>
        ))}
      </div>
      {tab === "board" && (
        <CornerBoard board={board} scores={scores} canSetup={canSetup} canVoid={board.me.can_void} meId={board.me.id} toSetup={toSetup} onVoid={onVoid} />
      )}
      {tab === "games" && <CornerGames board={board} watches={watches} />}
      {tab === "music" && <CornerMusic canSetup={canSetup} toSetup={toSetup} musicOn={board.settings.music_on} />}
      {tab === "setup" && canSetup && <CornerSetup initial={board.settings} />}
    </div>
  );
}
