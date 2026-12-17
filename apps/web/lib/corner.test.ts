import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  GAMES, GAME_KEYS, RETIRED_GAMES, BOUNDS, DEFAULT_SETTINGS, MAX_BREAKS, PRIZE_MAX, MIN_START_S,
  validateSettings, asSettings, asBoard, inBreak, breakEndsAt, nextBreakStart, gateOf, clock12, daysLabel, windowLabel, minutesLeft, sameISTDay,
  type BreakWindow, type Board, type Settings,
} from "./corner";

/** An India-time moment: `dow` 1 Mon … 7 Sun, as a real instant. 2026-12-14 is a Monday. */
const ist = (dow: number, hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 14 + (dow - 1), hh, mm) - 5.5 * 3600 * 1000);
const win = (days: number[], from: string, to: string): BreakWindow => ({ days, from, to });
const ALL = [1, 2, 3, 4, 5, 6, 7];

describe("the games and their bounds", () => {
  it("every game has a label, a hint and exactly one set of bounds", () => {
    expect(GAMES.map((g) => g.key)).toEqual([...GAME_KEYS]);
    expect(Object.keys(BOUNDS).sort()).toEqual([...GAME_KEYS].sort());
    expect(GAMES.map((g) => g.label)).toEqual(["Menu Master", "Kitchen Rush", "Double Up"]);
    for (const g of GAMES) expect(g.hint.length).toBeGreaterThan(10);
  });
  it("a retired game is not a game: no key, no label, no bounds", () => {
    expect(RETIRED_GAMES).toEqual(["tray_runner", "super_over", "carrom"]);
    for (const k of RETIRED_GAMES) {
      expect(GAME_KEYS as readonly string[]).not.toContain(k);
      expect(Object.keys(BOUNDS)).not.toContain(k);
      expect(GAMES.map((g) => g.key as string)).not.toContain(k);
    }
  });
  it("the bounds (as the client holds them)", () => {
    expect(BOUNDS.menu_master).toEqual({ capS: 180, maxScore: 1500, perSecond: null, minS: 10 });
    expect(BOUNDS.kitchen_rush).toEqual({ capS: 180, maxScore: 9000, perSecond: 50, minS: 20 });
    expect(BOUNDS.double_up).toEqual({ capS: 180, maxScore: 20000, perSecond: 120, minS: 10 });
    // a game cannot be shorter than its minimum nor longer than its cap
    for (const b of Object.values(BOUNDS)) expect(b.minS).toBeLessThan(b.capS);
  });
});

describe("inBreak — India time, windows may pass midnight (the same rule as _happy_hour_pct)", () => {
  it("a plain window: from inclusive, to exclusive, on a ticked day only", () => {
    const b = [win([1, 2, 3, 4, 5], "15:00", "17:00")];
    expect(inBreak(b, ist(1, 14, 59))).toBe(false);
    expect(inBreak(b, ist(1, 15, 0))).toBe(true);
    expect(inBreak(b, ist(1, 16, 59))).toBe(true);
    expect(inBreak(b, ist(1, 17, 0))).toBe(false);
    expect(inBreak(b, ist(6, 15, 30))).toBe(false);   // Saturday is not ticked
    expect(inBreak(b, ist(5, 15, 30))).toBe(true);
  });
  it("a window past midnight: the evening is the ticked day's, the small hours the day after", () => {
    const b = [win([5], "22:00", "01:00")];   // Friday 22:00 to Saturday 01:00
    expect(inBreak(b, ist(5, 21, 59))).toBe(false);
    expect(inBreak(b, ist(5, 22, 0))).toBe(true);
    expect(inBreak(b, ist(5, 23, 59))).toBe(true);
    expect(inBreak(b, ist(6, 0, 0))).toBe(true);
    expect(inBreak(b, ist(6, 0, 59))).toBe(true);
    expect(inBreak(b, ist(6, 1, 0))).toBe(false);
    expect(inBreak(b, ist(6, 22, 30))).toBe(false);   // Saturday evening is not ticked
    expect(inBreak(b, ist(5, 0, 30))).toBe(false);    // Friday small hours belong to Thursday
    expect(inBreak(b, ist(4, 23, 0))).toBe(false);
  });
  it("Sunday's evening runs into Monday's small hours (the week wraps)", () => {
    const b = [win([7], "23:00", "02:00")];
    expect(inBreak(b, ist(7, 23, 30))).toBe(true);
    expect(inBreak(b, ist(1, 1, 59))).toBe(true);
    expect(inBreak(b, ist(1, 2, 0))).toBe(false);
  });
  it("overlapping windows: any one opens the break", () => {
    const b = [win(ALL, "15:00", "17:00"), win([1], "16:00", "18:00"), win(ALL, "22:00", "00:30")];
    expect(inBreak(b, ist(1, 17, 30))).toBe(true);     // only the second
    expect(inBreak(b, ist(2, 17, 30))).toBe(false);    // the second is Monday's
    expect(inBreak(b, ist(1, 16, 30))).toBe(true);     // both
    expect(inBreak(b, ist(3, 0, 15))).toBe(true);      // the third, small hours
    expect(inBreak(b, ist(3, 0, 30))).toBe(false);
  });
  it("from = to is no window; windows that do not read are no window; none at all is never a break", () => {
    expect(inBreak([win(ALL, "15:00", "15:00")], ist(1, 15, 0))).toBe(false);
    expect(inBreak([win(ALL, "3pm", "5pm")], ist(1, 15, 30))).toBe(false);
    expect(inBreak([], ist(1, 15, 30))).toBe(false);
    expect(inBreak(null, ist(1, 15, 30))).toBe(false);
    expect(inBreak([win(ALL, "00:00", "23:59")], ist(2, 23, 59))).toBe(false);   // 'to' is exclusive
    expect(inBreak([win(ALL, "00:00", "23:59")], ist(2, 23, 58))).toBe(true);
  });
  it("reads India's clock, not the server's: 09:30 UTC is 15:00 in India", () => {
    expect(inBreak([win(ALL, "15:00", "17:00")], new Date("2026-12-14T09:30:00Z"))).toBe(true);
    expect(inBreak([win(ALL, "15:00", "17:00")], new Date("2026-12-14T09:29:00Z"))).toBe(false);
    // 19:00 UTC on a Sunday is already Monday 00:30 in India
    expect(inBreak([win([1], "00:00", "01:00")], new Date("2026-12-13T19:00:00Z"))).toBe(true);
  });
});

describe("nextBreakStart", () => {
  const b = [win([1, 2, 3, 4, 5], "15:00", "17:00")];
  it("today's start when it is still ahead, else the next ticked day's", () => {
    expect(nextBreakStart(b, ist(1, 9, 0))?.toISOString()).toBe(ist(1, 15, 0).toISOString());
    expect(nextBreakStart(b, ist(1, 16, 0))?.toISOString()).toBe(ist(2, 15, 0).toISOString());   // inside a window: the next one
    expect(nextBreakStart(b, ist(5, 17, 0))?.toISOString()).toBe(ist(8, 15, 0).toISOString());   // Friday evening → Monday
  });
  it("the earliest of several windows, and a past-midnight window starts on its evening", () => {
    const two = [win([3], "22:00", "01:00"), win([2], "18:00", "19:00")];
    expect(nextBreakStart(two, ist(1, 12, 0))?.toISOString()).toBe(ist(2, 18, 0).toISOString());
    expect(nextBreakStart(two, ist(2, 19, 0))?.toISOString()).toBe(ist(3, 22, 0).toISOString());
  });
  it("within seven days or null; none, or no readable window, is null", () => {
    expect(nextBreakStart([], ist(1, 9, 0))).toBeNull();
    expect(nextBreakStart([win(ALL, "10:00", "10:00")], ist(1, 9, 0))).toBeNull();
    expect(nextBreakStart([win([], "10:00", "11:00")], ist(1, 9, 0))).toBeNull();
    // the same window next week is exactly seven days away: allowed (a start at the 7-day mark counts)
    expect(nextBreakStart([win([1], "10:00", "11:00")], ist(1, 10, 0))?.toISOString()).toBe(ist(8, 10, 0).toISOString());
  });
  it("what it returns is a moment inBreak agrees is the start", () => {
    for (const at of [ist(1, 9, 0), ist(3, 17, 30), ist(6, 4, 0), ist(7, 23, 59)]) {
      const s = nextBreakStart(DEFAULT_SETTINGS.breaks, at)!;
      expect(s.getTime()).toBeGreaterThan(at.getTime());
      expect(inBreak(DEFAULT_SETTINGS.breaks, s)).toBe(true);
      expect(inBreak(DEFAULT_SETTINGS.breaks, new Date(s.getTime() - 60000))).toBe(false);
    }
  });
});

describe("breakEndsAt — when the running break closes (look, T4)", () => {
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  const at = (d: Date) => iso(d);
  it("a plain window closes at its `to`, the same day", () => {
    const b = [win([1, 2, 3, 4, 5], "15:00", "17:00")];
    expect(iso(breakEndsAt(b, ist(1, 15, 0)))).toBe(at(ist(1, 17, 0)));    // from is inclusive
    expect(iso(breakEndsAt(b, ist(3, 16, 59)))).toBe(at(ist(3, 17, 0)));
    expect(breakEndsAt(b, ist(1, 17, 0))).toBeNull();                       // to is exclusive
    expect(breakEndsAt(b, ist(1, 14, 59))).toBeNull();
    expect(breakEndsAt(b, ist(6, 15, 30))).toBeNull();                      // Saturday is not ticked
  });
  it("a window past midnight: the evening closes tomorrow, the small hours close today", () => {
    const b = [win([5], "22:00", "01:00")];    // Friday 22:00 to Saturday 01:00
    expect(iso(breakEndsAt(b, ist(5, 22, 0)))).toBe(at(ist(6, 1, 0)));
    expect(iso(breakEndsAt(b, ist(5, 23, 30)))).toBe(at(ist(6, 1, 0)));
    expect(iso(breakEndsAt(b, ist(6, 0, 0)))).toBe(at(ist(6, 1, 0)));
    expect(iso(breakEndsAt(b, ist(6, 0, 59)))).toBe(at(ist(6, 1, 0)));
    expect(breakEndsAt(b, ist(6, 1, 0))).toBeNull();
    expect(breakEndsAt(b, ist(5, 0, 30))).toBeNull();                       // Friday's small hours belong to Thursday
    expect(breakEndsAt(b, ist(6, 22, 30))).toBeNull();                      // Saturday evening is not ticked
    // the week wraps: Sunday evening closes on Monday
    expect(iso(breakEndsAt([win([7], "23:00", "02:00")], ist(7, 23, 30)))).toBe(at(ist(8, 2, 0)));
  });
  it("from = to is no window; windows that do not read are no window; none is null", () => {
    expect(breakEndsAt([win(ALL, "15:00", "15:00")], ist(1, 15, 0))).toBeNull();
    expect(breakEndsAt([win(ALL, "3pm", "5pm")], ist(1, 15, 30))).toBeNull();
    expect(breakEndsAt([], ist(1, 15, 30))).toBeNull();
    expect(breakEndsAt(null, ist(1, 15, 30))).toBeNull();
    expect(breakEndsAt(undefined, ist(1, 15, 30))).toBeNull();
    expect(breakEndsAt([win(ALL, "15:00", "17:00")], new Date("nope"))).toBeNull();
    // an unreadable window beside a good one does not spoil it
    expect(iso(breakEndsAt([win(ALL, "3pm", "5pm"), win(ALL, "15:00", "17:00")], ist(2, 16, 0)))).toBe(at(ist(2, 17, 0)));
  });
  it("overlapping windows: the latest end among those that hold the moment", () => {
    const b = [win(ALL, "15:00", "17:00"), win([1], "16:00", "18:00")];
    expect(iso(breakEndsAt(b, ist(1, 15, 30)))).toBe(at(ist(1, 18, 0)));    // only the first holds it, but the second is running when it ends
    expect(iso(breakEndsAt(b, ist(1, 16, 30)))).toBe(at(ist(1, 18, 0)));    // both hold it: the later end
    expect(iso(breakEndsAt([win(ALL, "15:00", "17:30"), win(ALL, "16:00", "17:00")], ist(1, 16, 30)))).toBe(at(ist(1, 17, 30)));   // the longer one, whichever is listed first
    expect(iso(breakEndsAt(b, ist(1, 17, 30)))).toBe(at(ist(1, 18, 0)));    // only the second
    expect(iso(breakEndsAt(b, ist(2, 16, 30)))).toBe(at(ist(2, 17, 0)));    // the second is Monday's
  });
  it("back-to-back windows run on to the last one's end", () => {
    const b = [win(ALL, "15:00", "17:00"), win(ALL, "17:00", "19:00"), win(ALL, "19:00", "20:00")];
    expect(iso(breakEndsAt(b, ist(2, 16, 0)))).toBe(at(ist(2, 20, 0)));
    expect(iso(breakEndsAt(b, ist(2, 19, 59)))).toBe(at(ist(2, 20, 0)));
    expect(breakEndsAt(b, ist(2, 20, 0))).toBeNull();
    // a window that starts in a gap is not joined to the one before it
    expect(iso(breakEndsAt([win(ALL, "15:00", "17:00"), win(ALL, "17:01", "18:00")], ist(2, 16, 0)))).toBe(at(ist(2, 17, 0)));
    // an overnight window continues into the next day's own window
    expect(iso(breakEndsAt([win([1], "22:00", "00:00"), win([2], "00:00", "01:00")], ist(1, 22, 30)))).toBe(at(ist(2, 1, 0)));
  });
  it("a chain that never stops has no closing time", () => {
    expect(breakEndsAt([win(ALL, "00:00", "12:00"), win(ALL, "12:00", "00:00")], ist(3, 9, 0))).toBeNull();
  });
  it("what it returns is a moment inBreak agrees is the end (a minute before: in; at it: out)", () => {
    for (const a of [ist(1, 15, 0), ist(3, 16, 30), ist(5, 16, 59)]) {
      const e = breakEndsAt(DEFAULT_SETTINGS.breaks, a)!;
      expect(e.getTime()).toBeGreaterThan(a.getTime());
      expect(inBreak(DEFAULT_SETTINGS.breaks, new Date(e.getTime() - 60000))).toBe(true);
      expect(inBreak(DEFAULT_SETTINGS.breaks, e)).toBe(false);
    }
  });
});

describe("validateSettings", () => {
  const good = (): Settings => ({ ...DEFAULT_SETTINGS, games: [...DEFAULT_SETTINGS.games], breaks: DEFAULT_SETTINGS.breaks.map((w) => ({ ...w, days: [...w.days] })), music_loops: [] });
  const bad = (patch: Record<string, unknown>) => validateSettings({ ...good(), ...patch });
  const err = (patch: Record<string, unknown>) => { const r = bad(patch); return r.ok ? "" : r.error; };

  it("the defaults are valid and unchanged by saving", () => {
    const r = validateSettings(DEFAULT_SETTINGS);
    expect(r).toEqual({ ok: true, value: DEFAULT_SETTINGS });
    expect(DEFAULT_SETTINGS).toMatchObject({
      games_on: true, board_on: true, break_mode: "windows", daily_minutes: 15, lock_minutes: 5, offline_play: true, show_amounts: false,
      music_on: false, music_break_only: false, music_loops: [], prize: null,
    });
    expect(DEFAULT_SETTINGS.games).toEqual([...GAME_KEYS]);
    expect(DEFAULT_SETTINGS.breaks).toEqual([{ days: ALL, from: "15:00", to: "17:00" }]);
  });
  it("a key left out takes its default; the input is not changed", () => {
    const r = validateSettings({ daily_minutes: 30 });
    expect(r.ok && r.value).toEqual({ ...DEFAULT_SETTINGS, daily_minutes: 30 });
    const input = good(); input.breaks[0].days = [3, 1, 3];
    const r2 = validateSettings(input);
    expect(r2.ok && r2.value.breaks[0].days).toEqual([1, 3]);   // sorted, unique
    expect(input.breaks[0].days).toEqual([3, 1, 3]);
  });
  it("minutes a day: a whole number, 5 to 120", () => {
    for (const v of [5, 15, 120, "45"]) expect(bad({ daily_minutes: v }).ok).toBe(true);
    for (const v of [4, 121, 0, -5, 7.5, "x", "", NaN, null]) expect(err({ daily_minutes: v }), String(v)).toMatch(/Minutes a day/);
  });
  it("lock minutes: a whole number, 1 to 30", () => {
    for (const v of [1, 5, 30, "10"]) expect(bad({ lock_minutes: v }).ok).toBe(true);
    for (const v of [0, 31, 2.5, "", "abc"]) expect(err({ lock_minutes: v }), String(v)).toMatch(/lock the games/);
  });
  it("games: a subset of the three, at least one, kept in the usual order", () => {
    const r = bad({ games: ["double_up", "menu_master", "double_up"] });
    expect(r.ok && r.value.games).toEqual(["menu_master", "double_up"]);
    expect(err({ games: [] })).toMatch(/at least one game/);
    expect(err({ games: ["chess"] })).toMatch(/A game is one of/);
    expect(err({ games: "double_up" })).toMatch(/A game is one of/);
  });
  it("a retired game cannot be saved: the save path refuses it, in words that name only the three", () => {
    const e = err({ games: ["tray_runner"] });
    expect(e).toMatch(/A game is one of Menu Master, Kitchen Rush or Double Up\./);
    expect(err({ games: ["menu_master", "tray_runner"] })).toBe(e);
  });
  it("break mode is windows or any; flags are on or off", () => {
    expect(bad({ break_mode: "any" }).ok).toBe(true);
    expect(err({ break_mode: "always" })).toMatch(/windows, or any time/);
    for (const k of ["games_on", "board_on", "offline_play", "show_amounts", "music_on", "music_break_only"]) {
      expect(bad({ [k]: false }).ok, k).toBe(true);
      expect(err({ [k]: "yes" }), k).toMatch(/on or off/);
    }
  });
  it("break windows: up to six, days 1–7 and at least one, HH:MM, from ≠ to; none only with any time (the server refuses it too)", () => {
    const w = (n: number) => Array.from({ length: n }, () => win([1], "10:00", "11:00"));
    expect(bad({ breaks: w(MAX_BREAKS) }).ok).toBe(true);
    expect(err({ breaks: w(MAX_BREAKS + 1) })).toMatch(/At most 6 break windows/);
    expect(err({ breaks: [] })).toMatch(/Add a break window/);
    expect(bad({ breaks: [], break_mode: "any" }).ok).toBe(true);
    expect(err({ breaks: [win([], "10:00", "11:00")] })).toMatch(/at least one day/);
    expect(err({ breaks: [win([0], "10:00", "11:00")] })).toMatch(/Monday \(1\) to Sunday \(7\)/);
    expect(err({ breaks: [win([8], "10:00", "11:00")] })).toMatch(/Monday \(1\) to Sunday \(7\)/);
    expect(err({ breaks: [win([1], "24:00", "11:00")] })).toMatch(/HH:MM/);
    expect(err({ breaks: [win([1], "9:00", "11:00")] })).toMatch(/HH:MM/);
    expect(err({ breaks: [win([1], "", "11:00")] })).toMatch(/HH:MM/);
    expect(err({ breaks: [win([1], "10:00", "10:00")] })).toMatch(/different times/);
    expect(bad({ breaks: [win([5], "22:00", "01:00")] }).ok).toBe(true);   // past midnight is fine
    expect(err({ breaks: "15:00" })).toMatch(/did not read/);
  });
  it("the prize line: at most 80 characters, blank is none, trimmed", () => {
    expect(bad({ prize: "Top scorer of the month takes a free lunch" }).ok).toBe(true);
    expect(bad({ prize: "x".repeat(PRIZE_MAX) }).ok).toBe(true);
    expect(err({ prize: "x".repeat(PRIZE_MAX + 1) })).toMatch(/at most 80/);
    const blank = bad({ prize: "   " }); expect(blank.ok && blank.value.prize).toBeNull();
    const trimmed = bad({ prize: "  A free lunch  " }); expect(trimmed.ok && trimmed.value.prize).toBe("A free lunch");
    expect(err({ prize: 5 })).toMatch(/words/);
    const none = bad({ prize: null }); expect(none.ok && none.value.prize).toBeNull();
  });
  it("music loops are ids", () => {
    const id = "0b6a1d3e-5c1f-4d6a-9a38-2f1b7c8d9e01";
    const r = bad({ music_loops: [id, id] }); expect(r.ok && r.value.music_loops).toEqual([id]);
    expect(err({ music_loops: ["nope"] })).toMatch(/music loop/);
  });
  it("not an object", () => {
    for (const v of [null, undefined, 5, "x", []]) expect(validateSettings(v).ok).toBe(false);
  });
  it("asSettings keeps what reads and defaults what does not", () => {
    expect(asSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(asSettings({ daily_minutes: 30, lock_minutes: "lots", games: ["double_up"], prize: "A cake" })).toEqual({ ...DEFAULT_SETTINGS, daily_minutes: 30, games: ["double_up"], prize: "A cake" });
  });
  it("asSettings drops a retired game and keeps the owner's other choices (not 'all the games')", () => {
    const s = asSettings({ games: ["menu_master", "tray_runner"], daily_minutes: 20 });
    expect(s.games).toEqual(["menu_master"]);
    expect(s.daily_minutes).toBe(20);
    expect(asSettings({ games: [...GAME_KEYS, "tray_runner"] }).games).toEqual([...GAME_KEYS]);   // the old default list of five
    expect(asSettings({ games: ["tray_runner", "kitchen_rush", "double_up"], prize: "A cake" })).toEqual({ ...DEFAULT_SETTINGS, games: ["kitchen_rush", "double_up"], prize: "A cake" });
    // the four-game list saved before 2026-12-18 loses Super Over and Carrom and keeps the owner's other choices
    expect(asSettings({ games: ["menu_master", "super_over", "kitchen_rush", "carrom"] }).games).toEqual(["menu_master", "kitchen_rush"]);
    // a list that held only Super Over and Carrom stays empty (no game on), like Tray Runner's
    expect(asSettings({ games: ["super_over", "carrom"] }).games).toEqual([]);
  });
  it("asSettings: a list that held only the retired game stays empty — no game is on, it does not fall back to all three", () => {
    const s = asSettings({ games: ["tray_runner"], daily_minutes: 20 });
    expect(s.games).toEqual([]);
    expect(s.daily_minutes).toBe(20);
    expect(asSettings({ games: ["tray_runner", "tray_runner"] }).games).toEqual([]);
    // the input is not changed
    const input = { games: ["tray_runner"] }; asSettings(input); expect(input.games).toEqual(["tray_runner"]);
    // an empty list that never held the retired game is not read as "none on": it falls back, as before
    expect(asSettings({ games: [] }).games).toEqual([...GAME_KEYS]);
    // a bad key next to the retired one is still just a bad key
    expect(asSettings({ games: ["tray_runner", "chess"] }).games).toEqual([...GAME_KEYS]);
  });
});

describe("gateOf", () => {
  const NOW = "2026-12-14T09:30:00Z";   // Monday 15:00 in India
  const board = (patch: Partial<Pick<Board, "in_break" | "next_break" | "remaining_s" | "lock_until" | "now">> & { settings?: Partial<Settings> } = {}) => {
    const { settings, ...rest } = patch;
    return { settings: { ...DEFAULT_SETTINGS, ...settings }, in_break: true, next_break: null, remaining_s: 900, lock_until: null, now: NOW, ...rest };
  };
  it("open: games on, in a break, minutes left, no lock", () => {
    expect(gateOf(board())).toEqual({ state: "open" });
  });
  it("off: the owner switched games off — before anything else", () => {
    expect(gateOf(board({ settings: { games_on: false }, remaining_s: 0, lock_until: "2026-12-14T09:40:00Z", in_break: false }))).toEqual({ state: "off" });
  });
  it("busy: a lock in the future, with when it ends; a lock in the past is none", () => {
    expect(gateOf(board({ lock_until: "2026-12-14T09:35:00Z" }))).toEqual({ state: "busy", until: "2026-12-14T09:35:00Z" });
    expect(gateOf(board({ lock_until: "2026-12-14T09:30:00Z" })).state).toBe("open");   // ends exactly now
    expect(gateOf(board({ lock_until: "2026-12-14T09:00:00Z" })).state).toBe("open");
    expect(gateOf(board({ lock_until: "2026-12-14T09:35:00Z", remaining_s: 0, in_break: false })).state).toBe("busy");
  });
  it("limit: under 30 seconds left today", () => {
    expect(gateOf(board({ remaining_s: MIN_START_S - 1 }))).toEqual({ state: "limit" });
    expect(gateOf(board({ remaining_s: 0 }))).toEqual({ state: "limit" });
    expect(gateOf(board({ remaining_s: MIN_START_S })).state).toBe("open");
    expect(gateOf(board({ remaining_s: 0, in_break: false })).state).toBe("limit");
  });
  it("break: windows mode and not in one — until the server's next start, else worked out from the windows, else nothing", () => {
    expect(gateOf(board({ in_break: false, next_break: "2026-12-14T11:30:00Z" }))).toEqual({ state: "break", until: "2026-12-14T11:30:00Z" });
    const worked = gateOf(board({ in_break: false, settings: { breaks: [win(ALL, "20:00", "21:00")] } }));
    expect(worked).toEqual({ state: "break", until: ist(1, 20, 0).toISOString() });
    expect(gateOf(board({ in_break: false, settings: { breaks: [] } }))).toEqual({ state: "break" });
  });
  it("any time: the windows do not matter", () => {
    expect(gateOf(board({ in_break: false, settings: { break_mode: "any" } }))).toEqual({ state: "open" });
  });
  it("the screen may pass its own clock", () => {
    const b = board({ lock_until: "2026-12-14T09:35:00Z" });
    expect(gateOf(b, new Date("2026-12-14T09:36:00Z")).state).toBe("open");
  });
});

describe("asBoard", () => {
  const raw = {
    me: { id: "u1", name: "Asha", role: "waiter", can_setup: false, can_void: false },
    settings: DEFAULT_SETTINGS, in_break: true, next_break: null, used_s: 120, remaining_s: 780, lock_until: null, lock_kind: null,
    bests: [{ game: "menu_master", best: 840, today: 700 }, { game: "double_up", best: 12, today: null }], now: "2026-12-14T09:30:00Z",
  };
  it("reads a board", () => {
    const b = asBoard(raw)!;
    expect(b.me).toEqual({ id: "u1", name: "Asha", role: "waiter", can_setup: false, can_void: false });
    expect(b.bests).toEqual([{ game: "menu_master", best: 840, today: 700 }, { game: "double_up", best: 12, today: null }]);
    expect(b.remaining_s).toBe(780);
    expect(b.settings).toEqual(DEFAULT_SETTINGS);
  });
  it("reads defensively", () => {
    expect(asBoard(null)).toBeNull();
    expect(asBoard({ ...raw, now: "later" })).toBeNull();
    expect(asBoard({ ...raw, me: undefined })).toBeNull();
    const b = asBoard({ ...raw, settings: null, bests: "no", lock_until: "garbage", lock_kind: "weird", remaining_s: -5, used_s: "12" })!;
    expect(b.settings).toEqual(DEFAULT_SETTINGS);
    expect(b.bests).toEqual([]);
    expect(b.lock_until).toBeNull();
    expect(b.lock_kind).toBeNull();
    expect(b.remaining_s).toBe(0);
    expect(b.used_s).toBe(12);
    expect(asBoard({ ...raw, lock_kind: "kot", lock_until: "2026-12-14T09:35:00Z", me: { ...raw.me, can_setup: true } })).toMatchObject({ lock_kind: "kot", me: { can_setup: true } });
  });
  it("drops the best of a game that is not offered (the database still returns a retired game's)", () => {
    const b = asBoard({ ...raw, bests: [{ game: "super_over", best: 100, today: 50 }, { game: "carrom", best: 9, today: null }, { game: "tray_runner", best: 3000, today: 2000 }, ...raw.bests, { game: "chess", best: 1, today: null }] })!;
    expect(b.bests).toEqual([{ game: "menu_master", best: 840, today: 700 }, { game: "double_up", best: 12, today: null }]);
  });
  it("reads a saved settings list that still names the retired game", () => {
    const b = asBoard({ ...raw, settings: { ...DEFAULT_SETTINGS, games: ["menu_master", "tray_runner"] } })!;
    expect(b.settings.games).toEqual(["menu_master"]);
  });
});

describe("the words", () => {
  it("clock12", () => {
    expect(clock12("15:00")).toBe("3:00 pm");
    expect(clock12("00:30")).toBe("12:30 am");
    expect(clock12("12:00")).toBe("12:00 pm");
    expect(clock12("09:05")).toBe("9:05 am");
    expect(clock12("nope")).toBe("nope");
  });
  it("daysLabel and windowLabel", () => {
    expect(daysLabel(ALL)).toBe("Every day");
    expect(daysLabel([1, 2, 3, 4, 5])).toBe("Mon–Fri");
    expect(daysLabel([1, 3, 6])).toBe("Mon, Wed, Sat");
    expect(daysLabel([6, 7])).toBe("Sat, Sun");
    expect(daysLabel([1, 2, 3, 5])).toBe("Mon–Wed, Fri");
    expect(daysLabel([])).toBe("No days");
    expect(windowLabel(win([1, 2, 3, 4, 5], "15:00", "17:00"))).toBe("Mon–Fri · 3:00 pm–5:00 pm");
  });
  it("minutesLeft rounds up while a game can still start", () => {
    expect(minutesLeft(900)).toBe(15);
    expect(minutesLeft(861)).toBe(15);
    expect(minutesLeft(60)).toBe(1);
    expect(minutesLeft(0)).toBe(0);
  });
  it("sameISTDay is India's calendar day", () => {
    expect(sameISTDay("2026-12-14T18:29:00Z", "2026-12-14T00:00:00Z")).toBe(true);    // 23:59 and 05:30, both the 14th in India
    expect(sameISTDay("2026-12-14T18:30:00Z", "2026-12-14T18:29:00Z")).toBe(false);   // midnight in India
  });
});

/**
 * The client's BOUNDS are the server's: read them from the migrations, the latest definition of `_corner_game` winning
 * (0233 defines it, 0244 adds double_up). Every game the corner offers must be in that definition and match it.
 */
describe("BOUNDS match the latest _corner_game in the migrations", () => {
  const dir = resolve(__dirname, "../../../supabase/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let latest: string | null = null;
  for (const f of files) {
    const sql = readFileSync(join(dir, f), "utf8");
    const m = /create or replace function public\._corner_game\(p_game text\)[\s\S]*?\$\$;/i.exec(sql);
    if (m) latest = m[0];
  }
  const sqlBounds = new Map<string, { cap: number; max: number | null; rate: number | null; min: number }>();
  for (const m of (latest ?? "").matchAll(/when '(\w+)'\s+then '(\{[^']*\})'::jsonb/g)) sqlBounds.set(m[1], JSON.parse(m[2]));

  it("finds the function", () => { expect(latest).not.toBeNull(); expect(sqlBounds.size).toBeGreaterThan(0); });
  for (const k of GAME_KEYS) {
    it(`${k}: capS, maxScore, perSecond and minS are the server's`, () => {
      const q = sqlBounds.get(k);
      expect(q, `${k} is in the latest _corner_game`).toBeDefined();
      expect(BOUNDS[k]).toEqual({ capS: q!.cap, maxScore: q!.max, perSecond: q!.rate, minS: q!.min });
    });
  }
});
