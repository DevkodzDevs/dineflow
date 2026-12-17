/**
 * Carrom live (T10) — two colleagues, two devices, one match. Pure helpers; the screen is `games/CarromLive.tsx`.
 *
 * The server (0236) keeps the match: whose turn, the shot number, every shot `{x, vx, vy}`, the hash of the board after it, the
 * points. It never simulates. The shooter's device plays the shot (`simulate`, deterministic: see carromPhysics) and sends it with
 * the hash; the other device plays the same shot from its own board and checks the hash. Two boards that disagree → `corner_match_flag`
 * → the match is disputed and nobody scores.
 *
 * The host is White (player 0, the bottom line, first to shoot); the guest is Black (player 1, the top line).
 * The clock: whoever is to shoot when their own round's time is up sends a *clock shot* (the striker not moved) that ends the match
 * — the leader wins, level is a draw.
 */
import { hashBoard, placeStriker, simulate, type Board, type Shot, type SimResult, type Side } from "./carromPhysics";
import { applyShot, endOnClock, type Match } from "./carromRules";

export type Role = "host" | "guest";
export type Points = { host: number; guest: number };
export type LiveStatus = "waiting" | "playing" | "done" | "left" | "disputed" | "expired";

export const sideOf = (r: Role): Side => (r === "host" ? 0 : 1);
export const roleOf = (p: Side): Role => (p === 0 ? "host" : "guest");

/** One shot as the server keeps it and sends it on the line. */
export type WireShot = { seq: number; by: Role; x: number; vx: number; vy: number; hash: string; next: Role; points: Points };

export type LivePlayer = { id: string; name: string };
/** The match as `corner_match_*` answers it. */
export type LiveRow = {
  match: string; topic: string; status: LiveStatus; seq: number; turn: Role;
  host: LivePlayer; guest: LivePlayer | null;
  points: Points; winner: Role | "draw" | null; why: string | null; shots: WireShot[];
};
/** An open table, from `corner_match_list()`. */
export type TableRow = { match: string; name: string; createdAt: string; mine: boolean };

const STATUSES: readonly LiveStatus[] = ["waiting", "playing", "done", "left", "disputed", "expired"];
const isRole = (v: unknown): v is Role => v === "host" || v === "guest";
const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function asPoints(v: unknown): Points {
  const o = obj(v);
  const h = int(o?.host), g = int(o?.guest);
  return { host: h !== null && h >= 0 ? h : 0, guest: g !== null && g >= 0 ? g : 0 };
}

export function asWireShot(v: unknown): WireShot | null {
  const o = obj(v);
  if (!o) return null;
  const seq = int(o.seq), x = int(o.x), vx = int(o.vx), vy = int(o.vy);
  if (seq === null || seq < 1 || x === null || vx === null || vy === null) return null;
  if (!isRole(o.by) || !isRole(o.next) || typeof o.hash !== "string" || !o.hash) return null;
  return { seq, by: o.by, x, vx, vy, hash: o.hash, next: o.next, points: asPoints(o.points) };
}

const asPlayer = (v: unknown): LivePlayer | null => {
  const o = obj(v);
  if (!o || typeof o.id !== "string") return null;
  return { id: o.id, name: typeof o.name === "string" && o.name.trim() ? o.name.trim() : "A colleague" };
};

export function asLiveRow(v: unknown): LiveRow | null {
  const o = obj(v);
  if (!o || typeof o.match !== "string" || typeof o.topic !== "string") return null;
  const status = STATUSES.includes(o.status as LiveStatus) ? (o.status as LiveStatus) : null;
  const host = asPlayer(o.host);
  if (!status || !host) return null;
  const seq = int(o.seq) ?? 0;
  const shots = (Array.isArray(o.shots) ? o.shots : []).map(asWireShot).filter((s): s is WireShot => !!s).sort((a, b) => a.seq - b.seq);
  const winner = o.winner === "draw" || isRole(o.winner) ? (o.winner as Role | "draw") : null;
  return {
    match: o.match, topic: o.topic, status, seq: Math.max(0, seq), turn: isRole(o.turn) ? o.turn : "host",
    host, guest: asPlayer(o.guest), points: asPoints(o.points), winner, why: typeof o.why === "string" ? o.why : null, shots,
  };
}

export function asTables(v: unknown): TableRow[] {
  if (!Array.isArray(v)) return [];
  const out: TableRow[] = [];
  for (const x of v) {
    const o = obj(x);
    if (!o || typeof o.match !== "string") continue;
    out.push({
      match: o.match, name: typeof o.name === "string" && o.name.trim() ? o.name.trim() : "A colleague",
      createdAt: typeof o.created_at === "string" ? o.created_at : "", mine: o.mine === true,
    });
  }
  return out;
}

/** The resting board, small: one `[in, x, y]` per coin. What the server keeps as the match's state (≤ 8000 bytes). */
export const packBoard = (b: Board): [number, number, number][] => b.coins.map((c) => [c.in ? 1 : 0, c.x, c.y]);

/** Points as the server takes them (0–9 each). */
export const pointsOf = (m: Match): Points => ({ host: Math.min(9, Math.max(0, m.scores[0])), guest: Math.min(9, Math.max(0, m.scores[1])) });

export const winnerOf = (m: Match): Role | "draw" | null => (m.winner === null ? null : m.winner === "draw" ? "draw" : roleOf(m.winner));

/** The arguments of `corner_match_shot` for a shot this device played. */
export function shotArgs(matchId: string, seq: number, sim: SimResult, next: Match) {
  const over = next.winner !== null;
  return {
    p_match: matchId, p_seq: seq,
    p_shot: { x: sim.shot.x, vx: sim.shot.vx, vy: sim.shot.vy },
    p_state: { coins: packBoard(next.board), queen: next.queen },
    p_hash: hashBoard(next.board),
    p_next: roleOf(next.turn),
    p_points: pointsOf(next),
    p_over: over,
    p_winner: over ? winnerOf(next) : null,
  };
}

/** Play a shot on this device: the simulation (with frames for the screen) and the match after it. */
export function playShot(m: Match, shot: Shot, frames = true): { sim: SimResult; next: Match } {
  const sim = simulate(m.board, shot, { frames });
  return { sim, next: applyShot(m, sim) };
}

/** The shot that ends a match on the clock: the striker where it is, not moved. The leader wins; level is a draw. */
export function clockShot(m: Match): { sim: SimResult; next: Match } {
  const p = m.turn;
  const sim = simulate(m.board, { p, x: placeStriker(m.board, p, 500), vx: 0, vy: 0 }, { frames: false });
  return { sim, next: endOnClock(applyShot(m, sim)) };
}

/**
 * The other player's shot, played here from this device's board. `ok` is false when the two boards disagree: a different
 * hash, different points, a different next turn, or a shot by someone whose turn it was not. A match the server then says
 * is over, with no winner here, ended on the clock: `endOnClock`.
 */
export function replayShot(m: Match, w: WireShot): { sim: SimResult; next: Match; ok: boolean } {
  const { sim, next } = playShot(m, { p: sideOf(w.by), x: w.x, vx: w.vx, vy: w.vy });
  const pts = pointsOf(next);
  const ok = sideOf(w.by) === m.turn && hashBoard(next.board) === w.hash && pts.host === w.points.host && pts.guest === w.points.guest
    && roleOf(next.turn) === w.next;
  return { sim, next, ok };
}
