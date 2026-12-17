"use client";
// TEMPORARY harness for the T4 lobby — never committed.
import { CornerGames } from "../(app)/corner/CornerGames";
import { DEFAULT_SETTINGS, type Board, type GameKey } from "@/lib/corner";

const IST = 5.5 * 3600 * 1000;
const hhmm = (ms: number) => { const d = new Date(ms + IST); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

export function Harness({ q, nowIso: nowIso0 }: { q: Record<string, string | undefined>; nowIso: string }) {
  const nowIso = q.t ?? nowIso0; const now = Date.parse(nowIso);
  const s = q.s ?? "open";
  const mode = (q.mode ?? "windows") as "windows" | "any";
  const gamesQ = q.games ?? "all";
  const games: GameKey[] = ["menu_master", "super_over", "kitchen_rush", "carrom"].includes(gamesQ) ? [gamesQ as GameKey] : gamesQ === "none" ? [] : gamesQ === "one" ? ["carrom"] : gamesQ === "three" ? ["menu_master", "super_over", "carrom"] : ["menu_master", "super_over", "kitchen_rush", "carrom"];
  const allDays = [1, 2, 3, 4, 5, 6, 7];
  const windows = s === "break"
    ? [{ days: allDays, from: hhmm(now + 2 * 3600000), to: hhmm(now + 3 * 3600000) }]
    : q.overnight ? [{ days: allDays, from: hhmm(now - 3600000), to: hhmm(now + 3600000) }]
    : [{ days: allDays, from: hhmm(now - 30 * 60000), to: hhmm(now + 90 * 60000) }];
  const bestsQ = q.bests ?? "mixed";
  const bests = bestsQ === "none" ? [] : bestsQ === "today" ? [
    { game: "super_over", best: 74, today: 74 }, { game: "kitchen_rush", best: 1120, today: 1120 }, { game: "menu_master", best: 1450, today: 1450 }, { game: "carrom", best: 19, today: 19 },
  ] : bestsQ === "alltime" ? [
    { game: "super_over", best: 74, today: null }, { game: "kitchen_rush", best: 8120, today: null }, { game: "menu_master", best: 1450, today: null }, { game: "carrom", best: 19, today: null },
  ] : [
    { game: "super_over", best: 112, today: 74 }, { game: "kitchen_rush", best: 8120, today: null }, { game: "menu_master", best: 0, today: null },
  ];
  const board: Board = {
    me: { id: "m1", name: "Tester", role: "waiter", can_setup: false, can_void: false },
    settings: { ...DEFAULT_SETTINGS, games, break_mode: mode, breaks: mode === "windows" ? windows : [], games_on: s !== "off", offline_play: q.nopractice ? false : true },
    in_break: s === "break" ? false : true, next_break: null,
    used_s: s === "limit" ? 900 : 180, remaining_s: s === "limit" ? 0 : q.rem ? Number(q.rem) : 720,
    lock_until: s === "busy" ? new Date(now + 10 * 60000).toISOString() : null, lock_kind: s === "busy" ? "kot" : null,
    bests, now: nowIso,
  };
  return (
    <div style={{ padding: "16px", width: q.cw ? Number(q.cw) + 32 : undefined }} className="space-y-6">
      <div className="text-sm">harness: s={s} mode={mode} games={gamesQ} bests={bestsQ}</div>
      <CornerGames board={board} watches={["kot"]} />
    </div>
  );
}
