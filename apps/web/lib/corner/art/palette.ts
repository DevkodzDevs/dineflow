/**
 * The Staff corner's colours (look, T2): the one file that owns them. The games wear their own look — a fixed world, palette and
 * display font that do not follow the app theme — so a game looks the same in dark, paper, royal classic and ember.
 *
 * The rule (docs/decisions.md, 2026-12-17; enforced by `lib/corner/look.test.ts`): in the corner's games a colour literal
 * (hex, rgb(), hsl()) lives only under `lib/corner/art/`. Components and CSS modules use `var(--g-*)`; canvas code imports `PAL`.
 * Board, Music and Setup stay on the theme tokens.
 *
 * `worldVars(world)` returns the `--g-*` custom properties for one world; the two scope roots (the lobby panel and the frame) set
 * them as an inline style. A gradient is a pair (`-1` top / `-2` bottom in the variable names). Safe to import from the page chunk.
 */

/** A top / bottom pair for a vertical gradient. */
type Pair = readonly [top: string, bottom: string];

/** One answer button of Menu Master: gradient plus the text colour that holds 4.5:1 on both stops (checked in art.test.ts). */
type Answer = { top: string; bottom: string; ink: string };

export const PAL = {
  /** Shared by the HUD and the paper cards in every world. */
  ui: {
    ink: "#2b2140",
    inkSoft: "#6b5a8e",
    white: "#ffffff",
    /** The score / time chip face and its small caps label. */
    chip: "#ffffff",
    chipLabel: "#8a7fa3",
    gold: ["#ffe27a", "#ffb627"] as Pair,
    goldInk: "#5a3200",
    goldLabel: "#8a5a00",
    /** A solid dark pill (title, sound) — solid, not see-through, so its text holds 4.5:1 over any scene. */
    pill: "#241a44",
    pillInk: "#ffffff",
    /** Big words are outlined with a text-shadow in this colour. */
    outline: "#3b1d00",
    ring: "#ffd23f",
    right: "#22c55e",
    wrong: "#ef4444",
    shadow: "rgba(0,0,0,.25)",
  },
  lobby: {
    bg: ["#ffb86b", "#ff7a59", "#c2366e", "#5b1f6e"] as readonly string[],
    timeRing: "#ff4f8b",
    timeTrack: "#f3dbe9",
    panelInk: "#3a1747",
    panelInkSoft: "#8b5a87",
    live: "#c2185b",
    liveDot: "#ff2d55",
    /** The four cards' gradients (carrom is a flat wood). */
    superOver: ["#3b82f6", "#1e3a8a"] as Pair,
    kitchenRush: ["#ff9f43", "#e8590c"] as Pair,
    menuMaster: ["#a855f7", "#4c1d95"] as Pair,
    carrom: "#7c3f1d",
  },
  super_over: {
    sky: ["#0b1d4d", "#2a4fa8"] as Pair,
    stands: "#1b2a55",
    standsLight: "#24376e",
    grass: ["#2f9e44", "#1f7a33"] as Pair,
    stripe: "#38b24f",
    pitch: ["#d9bf86", "#e8cf98"] as Pair,
    board: "#ff8a00",
    bug: "#14213d",
    bugInk: "#ffffff",
    ball: "#dc2626",
    four: "#2563eb",
    six: "#9333ea",
    wicket: "#e11d48",
    jersey: "#2563eb",
    jerseyTrim: "#f97316",
    jerseyDark: "#1e3a8a",
  },
  kitchen_rush: {
    tile: "#2f8f8a",
    steel: ["#eef2f6", "#c3ccd5"] as Pair,
    lamp: "#ffcf70",
    paper: "#fffdf4",
    plate: ["#ffffff", "#f1eadf"] as Pair,
    plateShadow: "#b9a98f",
    selected: "#ffd23f",
    selectedShadow: "#e0a800",
    combo: ["#ffcf3f", "#ff7a00"] as Pair,
    dishInk: "#3a2a1a",
  },
  menu_master: {
    stage: ["#8b3df0", "#4c1d95"] as Pair,
    cardEdge: "#5b2bb5",
    cardInk: "#2b1a4a",
    pip: "#e6defa",
    pipRight: "#22c55e",
    pipWrong: "#ef4444",
    pipNow: "#7c3aed",
    /**
     * Four answer colours: pink, blue, yellow and violet — violet takes the mock's green, so green can mean "right" only.
     * The stops are a touch deeper than the mock's so the text holds 4.5:1 (art.test.ts computes it).
     */
    answerPink: { top: "#d9306e", bottom: "#b3125a", ink: "#ffffff" } as Answer,
    answerBlue: { top: "#4cc9ff", bottom: "#2a9df0", ink: "#2b1a4a" } as Answer,
    answerYellow: { top: "#ffcf3f", bottom: "#f59e0b", ink: "#5a3200" } as Answer,
    answerViolet: { top: "#7c4dff", bottom: "#5b21b6", ink: "#ffffff" } as Answer,
  },
  carrom: {
    room: ["#b0612f", "#4a2210"] as Pair,
    frame: "#5a2c12",
    frameDark: "#3a1a08",
    surface: ["#fbe6bd", "#e9c88d"] as Pair,
    coinWhite: ["#fffaf0", "#e3d3b0"] as Pair,
    coinBlack: ["#5a4636", "#15100c"] as Pair,
    queen: ["#ff6b7a", "#a30f22"] as Pair,
    striker: ["#ffffff", "#cfe0ff"] as Pair,
    pocket: ["#0b0604", "#2a160a"] as Pair,
    card: "#fff8eb",
    cardInk: "#3a2414",
    /** The turn pill: deeper than the mock's #22c55e so its white text holds 4.5:1. */
    turn: "#15803d",
    turnInk: "#ffffff",
    turnShadow: "#14532d",
  },
} as const;

export type World = Exclude<keyof typeof PAL, "ui">;
export const WORLDS: readonly World[] = ["lobby", "super_over", "kitchen_rush", "menu_master", "carrom"];

type Leaf = string | readonly string[] | { top: string; bottom: string; ink: string };

/** camelCase → kebab-case, for custom property names. */
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/_/g, "-");

function flatten(group: Record<string, Leaf>, into: Record<string, string>) {
  for (const [k, v] of Object.entries(group)) {
    const name = `--g-${kebab(k)}`;
    if (typeof v === "string") into[name] = v;
    else if (Array.isArray(v)) (v as readonly string[]).forEach((c, i) => { into[`${name}-${i + 1}`] = c; });
    else { const a = v as { top: string; bottom: string; ink: string }; into[`${name}-1`] = a.top; into[`${name}-2`] = a.bottom; into[`${name}-ink`] = a.ink; }
  }
}

/**
 * The `--g-*` custom properties for a world: the shared UI colours plus the world's own. A pair or list becomes `--g-name-1`,
 * `--g-name-2`, …; an answer becomes `--g-answer-pink-1`, `-2` and `-ink`. A world never reuses a shared name (a test checks).
 */
export function worldVars(world: World): Record<string, string> {
  const out: Record<string, string> = {};
  flatten(PAL.ui as unknown as Record<string, Leaf>, out);
  flatten(PAL[world] as unknown as Record<string, Leaf>, out);
  return out;
}
