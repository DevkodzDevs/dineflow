/**
 * Carrom rules (T9) — DineFlow's short format, a pure reducer over the match. Shared by one-device play and the live mode (T10).
 *
 * - Player 0 plays white from the bottom base line and goes first; player 1 plays black from the top.
 * - A player's points are their colour's coins that are in a pocket (whoever pocketed them) plus 3 for a covered queen —
 *   so pocketing the opponent's coin gives *them* the point, and a coin put back on the board takes its point away.
 * - Pocket one of your own coins: shoot again. Pocket the queen: shoot again; she is *covered* (3 points) if you pocket one of
 *   your own coins on the same shot or the next one, otherwise she goes back to the centre.
 * - The striker in a pocket is a foul: one of your pocketed coins goes back to the centre (−1), the queen goes back if she
 *   was in play for you, and your turn ends.
 * - First to 5 wins (two reaching it on one shot: the higher; level, the shooter). At the clock the leader wins; level is a draw.
 */
import {
  BASE_X0, BASE_X1, BASE_Y, STRIKER, initialBoard, returnToCentre,
  type Board, type CoinKind, type SimResult, type Side,
} from "./carromPhysics";

export type Player = Side;
export const WIN_POINTS = 5;
export const QUEEN_POINTS = 3;
export const QUEEN = 0;

export type Queen =
  | { at: "board" }
  /** Pocketed by `by`, waiting for a cover on the same turn's next shot. */
  | { at: "pending"; by: Player }
  | { at: "covered"; by: Player };

/** What the last shot did — for the banner. */
export type ShotNote = {
  by: Player;
  own: number;
  theirs: number;
  queen: "none" | "pocketed" | "covered" | "returned";
  foul: boolean;
  /** A coin of the shooter's that went back to the centre for the foul. */
  returned: boolean;
  /** The shooter shoots again. */
  again: boolean;
};

export type Match = {
  board: Board;
  turn: Player;
  scores: [number, number];
  queen: Queen;
  winner: Player | "draw" | null;
  shots: number;
  last: ShotNote | null;
};

export const colourOf = (p: Player): CoinKind => (p === 0 ? "white" : "black");
export const sideName = (p: Player) => (p === 0 ? "White" : "Black");

/** Where player `p` may put the striker: y, and x from x0 to x1 (integers). */
export function legalBaseline(p: Player): { y: number; x0: number; x1: number } {
  return { y: BASE_Y[p], x0: BASE_X0, x1: BASE_X1 };
}

/** The points, worked out from the board and the queen — never kept apart from them. */
export function scoresOf(board: Board, queen: Queen): [number, number] {
  const s: [number, number] = [0, 0];
  for (const c of board.coins) {
    if (!c.in) continue;
    if (c.kind === "white") s[0]++;
    else if (c.kind === "black") s[1]++;
  }
  if (queen.at === "covered") s[queen.by] += QUEEN_POINTS;
  return s;
}

export function newMatch(board: Board = initialBoard()): Match {
  const queen: Queen = { at: "board" };
  return { board, turn: 0, scores: scoresOf(board, queen), queen, winner: null, shots: 0, last: null };
}

/** Apply a settled shot (from `simulate`) to the match. A finished match is returned as it is. */
export function applyShot(m: Match, sim: Pick<SimResult, "board" | "events">): Match {
  if (m.winner !== null) return m;
  const by = m.turn, mine = colourOf(by), theirs = colourOf(by === 0 ? 1 : 0);
  let board = sim.board;
  const fell = sim.events.filter((e) => e.id !== STRIKER);
  const foul = sim.events.some((e) => e.id === STRIKER);
  const own = fell.filter((e) => e.kind === mine).length;
  const opp = fell.filter((e) => e.kind === theirs).length;
  const queenIn = fell.some((e) => e.id === QUEEN);

  let queen: Queen = m.queen;
  let qNote: ShotNote["queen"] = "none";
  let returned = false;
  let again = false;

  const queenBack = () => { board = returnToCentre(board, QUEEN); queen = { at: "board" }; qNote = "returned"; };

  if (foul) {
    if (queenIn || (m.queen.at === "pending" && m.queen.by === by)) queenBack();
    // one of the shooter's pocketed coins comes back (the lowest index: a fixed choice, so both devices agree)
    const back = board.coins.findIndex((c) => c.in && c.kind === mine);
    if (back >= 0) { board = returnToCentre(board, back); returned = true; }
  } else {
    if (queenIn) {
      if (own > 0) { queen = { at: "covered", by }; qNote = "covered"; }
      else { queen = { at: "pending", by }; qNote = "pocketed"; }
    } else if (m.queen.at === "pending" && m.queen.by === by) {
      if (own > 0) { queen = { at: "covered", by }; qNote = "covered"; }
      else queenBack();
    }
    again = own > 0 || queen.at === "pending";
  }

  const scores = scoresOf(board, queen);
  let winner: Match["winner"] = null;
  if (scores[0] >= WIN_POINTS || scores[1] >= WIN_POINTS) {
    winner = scores[0] === scores[1] ? by : scores[0] > scores[1] ? 0 : 1;
  }
  const next: Player = again ? by : by === 0 ? 1 : 0;
  return {
    board, turn: winner === null ? next : m.turn, scores, queen, winner, shots: m.shots + 1,
    last: { by, own, theirs: opp, queen: qNote, foul, returned, again: again && winner === null },
  };
}

/** The clock ran out: the leader wins, level is a draw. A finished match is returned as it is. */
export function endOnClock(m: Match): Match {
  if (m.winner !== null) return m;
  const [a, b] = m.scores;
  return { ...m, winner: a === b ? "draw" : a > b ? 0 : 1 };
}

/** The result for player `p`. */
export function resultFor(m: Match, p: Player): "won" | "lost" | "draw" | null {
  if (m.winner === null) return null;
  if (m.winner === "draw") return "draw";
  return m.winner === p ? "won" : "lost";
}
