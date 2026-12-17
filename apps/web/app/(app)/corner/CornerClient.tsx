"use client";
import { useState } from "react";
import { Trophy, Gamepad2, Music2, Settings2, Lock, UtensilsCrossed, Target, Flame, Footprints, CircleDot, Clock, type LucideIcon } from "lucide-react";
import { Button, Card, Empty, cn } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import {
  GAMES, gameLabel, gateOf, minutesLeft, sameISTDay, windowLabel, LOCK_KIND_WORDS,
  type Board, type GameKey, type Gate,
} from "@/lib/corner";
import { CornerSetup } from "./CornerSetup";

export type CornerTab = "board" | "games" | "music" | "setup";

/** Each game's picture — resolved here, on the client: a server page cannot hand a Lucide icon across the boundary. */
const GAME_ICON: Record<GameKey, LucideIcon> = { menu_master: UtensilsCrossed, super_over: Target, kitchen_rush: Flame, tray_runner: Footprints, carrom: CircleDot };
const score = (n: number) => n.toLocaleString("en-IN");

export function CornerClient({ board, initialTab }: { board: Board; initialTab: CornerTab }) {
  const [tab, setTab] = useState<CornerTab>(initialTab);
  const canSetup = board.me.can_setup;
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
      {tab === "board" && <BoardTab board={board} canSetup={canSetup} toSetup={() => setTab("setup")} />}
      {tab === "games" && <GamesTab board={board} />}
      {tab === "music" && <MusicTab board={board} canSetup={canSetup} toSetup={() => setTab("setup")} />}
      {tab === "setup" && canSetup && <CornerSetup initial={board.settings} />}
    </div>
  );
}

/* ───────── Board (T1: an honest placeholder, the person's own bests, the prize) ───────── */

function BoardTab({ board, canSetup, toSetup }: { board: Board; canSetup: boolean; toSetup: () => void }) {
  const { settings, bests } = board;
  return (
    <div className="space-y-5" data-corner-board>
      {settings.prize && (
        <Card className="flex items-start gap-3" data-corner-prize>
          <span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-orange)]"><Trophy size={16} /></span>
          <div className="min-w-0 pt-1">
            <div className="text-[13px] font-semibold text-[var(--color-label-2)]">The prize</div>
            <p className="text-base font-semibold break-words">{settings.prize}</p>
          </div>
        </Card>
      )}

      {settings.board_on
        ? <Empty icon="chart" title="The scoreboard arrives soon" hint="Everyone's best scores, for the day, the week and the month, will be listed here once the games open." />
        : <Empty icon="chart" title="The scoreboard is switched off"
            hint={canSetup ? "Switch it on in Setup to show the team's scores here." : "The owner has switched the scoreboard off."}
            action={canSetup ? <Button type="button" onClick={toSetup} data-corner-to-setup><Settings2 size={16} /> Open Setup</Button> : undefined} />}

      <Card className="space-y-3 !p-0 overflow-hidden" data-corner-bests>
        <div className="px-5 pt-4"><h3 className="text-base font-semibold">Your best scores</h3></div>
        {bests.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-[var(--color-label-2)]" data-corner-bests-empty>No scores yet. Play a game in your break and your best lands here.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-separator)] border-t border-[var(--color-separator)]">
            {bests.map((b) => (
              <li key={b.game} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-5 min-h-[56px] py-2" data-best={b.game}>
                <div className="min-w-0">
                  <div className="font-semibold truncate">{gameLabel(b.game)}</div>
                  {b.today !== null && <div className="footnote">{`Today ${score(b.today)}`}</div>}
                </div>
                <div className="num text-[22px] font-semibold text-right">{score(b.best)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ───────── Games (T1: the status from gateOf, the five cards switched off until T4/T5) ───────── */

/** "3:00 pm", or "Thu 3:00 pm" when it is not today in India — the same clock the server used for the answer. */
function whenLabel(iso: string, nowIso: string): string {
  const t = fmtTime(iso);
  if (sameISTDay(iso, nowIso)) return t;
  return `${new Date(iso).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })} ${t}`;
}

function statusOf(board: Board, gate: Gate): { title: string; note?: string; tone: "ok" | "wait" | "off" } {
  const { settings } = board;
  switch (gate.state) {
    case "open":
      return { title: `Break time — ${minutesLeft(board.remaining_s)} min left today`, tone: "ok" };
    case "off":
      return { title: "Games are switched off", note: "The owner has switched the break games off for now.", tone: "off" };
    case "limit":
      return { title: `Today's ${settings.daily_minutes} minutes are used`, note: "The games are back tomorrow.", tone: "wait" };
    case "busy":
      return {
        title: gate.until ? `New work came in — games open at ${fmtTime(gate.until)}` : "New work came in",
        note: board.lock_kind ? `The games wait while ${LOCK_KIND_WORDS[board.lock_kind]}.` : undefined, tone: "wait",
      };
    case "break": {
      if (gate.until) return { title: `Games open at ${whenLabel(gate.until, board.now)}`, note: breakNote(board), tone: "wait" };
      return { title: "No break window is set", note: "The games open in the owner's break windows; none is set yet.", tone: "wait" };
    }
  }
}
const breakNote = (board: Board) => (board.settings.breaks.length ? `Break windows: ${board.settings.breaks.map(windowLabel).join(" · ")}` : undefined);

function GamesTab({ board }: { board: Board }) {
  const gate = gateOf(board);
  const st = statusOf(board, gate);
  const shown = GAMES.filter((g) => board.settings.games.includes(g.key));
  return (
    <div className="space-y-5" data-corner-games>
      <Card className="flex items-start gap-3" data-gate={gate.state}>
        <span className={cn("h-9 w-9 rounded-xl grid place-items-center shrink-0",
          st.tone === "ok" ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : st.tone === "wait" ? "bg-[var(--color-orange-2)] text-[var(--color-orange)]" : "bg-[var(--color-fill)] text-[var(--color-label-2)]")}>
          {st.tone === "off" ? <Lock size={16} /> : <Clock size={16} />}
        </span>
        <div className="min-w-0 pt-1">
          <h3 className="text-base font-semibold break-words" data-gate-title>{st.title}</h3>
          {st.note && <p className="text-sm text-[var(--color-label-2)] mt-0.5 break-words">{st.note}</p>}
        </div>
      </Card>

      <div className="grid gap-3 grid-cols-[repeat(1,minmax(0,1fr))] sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]">
        {shown.map((g) => {
          const Icon = GAME_ICON[g.key];
          return (
            <div key={g.key} className="card p-4 min-w-0 flex flex-col gap-3" data-game={g.key}>
              <div className="flex items-start gap-3 min-w-0">
                <span className="h-10 w-10 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-label-2)]"><Icon size={18} /></span>
                <div className="min-w-0">
                  <div className="text-base font-semibold truncate">{g.label}</div>
                  <p className="text-sm text-[var(--color-label-2)] mt-0.5">{g.hint}</p>
                </div>
              </div>
              <Button type="button" variant="gray" disabled className="mt-auto w-full">Coming soon</Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────── Music (T1: a placeholder that says where it is switched on) ───────── */

function MusicTab({ board, canSetup, toSetup }: { board: Board; canSetup: boolean; toSetup: () => void }) {
  if (!board.settings.music_on) {
    return (
      <Empty icon="inbox" title="Music is switched off"
        hint={canSetup ? "Switch music on in Setup, then pick the loops the team hears." : "The owner can switch music on in Setup."}
        action={canSetup ? <Button type="button" onClick={toSetup} data-corner-to-setup><Settings2 size={16} /> Open Setup</Button> : undefined} />
    );
  }
  return <Empty icon="inbox" title="Music for the team arrives soon" hint="The loops the owner picks will play here, in the breaks or all day." />;
}
