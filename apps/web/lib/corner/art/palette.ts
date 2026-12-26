/**
 * The Staff corner's colours: the one file that owns them. The games wear their own look — a photo-real evening kitchen in espresso, ivory and
 * copper — and it does not follow the app theme, so a game looks the same in dark, paper, royal classic and ember.
 *
 * The rule (docs/decisions.md, 2026-12-17; enforced by `lib/corner/look.test.ts`): in the corner's games a colour literal
 * (hex, rgb(), hsl()) lives only under `lib/corner/art/`. Components and CSS modules use `var(--g-*)`.
 * Board, Music and Setup stay on the theme tokens.
 *
 * `worldVars(world)` returns the `--g-*` custom properties for one world; the two scope roots (the lobby panel and the frame) set
 * them as an inline style. A pair is two stops (`-1`, `-2`). Safe to import from the page chunk.
 */

/** Two stops of a gradient. */
type Pair = readonly [first: string, second: string];

export const PAL = {
  /** Shared by the HUD, the sheets and every world. */
  ui: {
    /** Text on a dark surface, and its two quieter tones. */
    white: "#f7f0e6",
    soft: "#dccdbb",
    muted: "#c9baa8",
    /** Text on paper. */
    ink: "#2a211b",
    inkSoft: "#5a4b3e",
    inkDone: "#7d7064",
    base: "#140d09",
    sheet: "#21160f",
    /** The see-through dark behind a control on the scene. */
    panel: "rgba(24,16,11,.88)",
    line: "rgba(255,232,206,.16)",
    track: "rgba(255,232,206,.17)",
    quiet: "rgba(255,236,214,.1)",
    copper: "#e39a62",
    btn: ["#f6bd8b", "#dc8a50"] as Pair,
    btnInk: "#2b1408",
    btnEdge: "rgba(255,255,255,.55)",
    good: "#58a663",
    bad: "#e2573f",
    /** A warning on a dark surface: the ring, then the words. */
    low: "#ff6a4d",
    lowInk: "#ffab98",
    scrim: "rgba(14,8,5,.66)",
    shade: "rgba(14,8,5,.72)",
    shadow: "rgba(0,0,0,.5)",
    deep: "rgba(0,0,0,.78)",
    /** The soft shadow a plate or a dish drops: middle, then edge. */
    drop: ["rgba(8,4,2,.75)", "rgba(8,4,2,.5)"] as Pair,
  },
  lobby: {
    card: "#1c110b",
    cardMid: "rgba(28,17,11,.72)",
  },
  kitchen_rush: {
    paper: ["#f1ece1", "#fdfbf6"] as Pair,
    paperEdge: "#f6f1e6",
    paperShade: "rgba(60,40,20,.2)",
    tear: "#b8ab99",
    bar: "#ddd3c3",
    barMid: "#e09226",
    stampGood: "#2f8440",
    stampBad: "#b8351f",
    stampBack: "rgba(252,249,242,.9)",
    tick: "#3c8f49",
    /** The steel rail the tickets hang from. */
    rail: ["#f2f2ef", "#a9abab", "#6e7071", "#b9babb", "#4c4d4e"] as readonly string[],
    heart: "#e2513b",
    heartLost: "rgba(255,236,214,.2)",
    name: "rgba(20,12,8,.8)",
    pop: "#ffe2c2",
    thumbRing: "#ffffff",
    thumbShade: "rgba(60,35,15,.55)",
  },
  menu_master: {
    /** An answer: a china price card, then the right and the wrong one. */
    card: ["#fffdf8", "#f1e9da"] as Pair,
    cardIn: "#f6efe2",
    cardLine: "#d9c6a8",
    right: ["#3f8a4b", "#2f7339"] as Pair,
    wrong: ["#c8432d", "#a52b1a"] as Pair,
    onMark: "#ffffff",
    markEdge: "rgba(255,255,255,.4)",
    pipRight: "#6fbf79",
    veg: "#4fae5c",
    nonveg: "#e2573f",
  },
  double_up: {
    /** The number on a pale dish and on a deep one, each with the glaze's own light and dark edge. */
    onPale: "#4a2f1a",
    onPaleEdge: ["rgba(255,255,255,.55)", "rgba(60,30,10,.25)"] as Pair,
    onDeep: "#fff8ec",
    onDeepEdge: ["rgba(0,0,0,.45)", "rgba(255,255,255,.12)"] as Pair,
  },
  /** Light on the food, the same in every world: the warm edge where it meets the plate, the lamp's sheen, the shade below. */
  plate: {
    rim: "rgba(80,45,15,.25)",
    melt: "rgba(96,62,30,.42)",
    sheen: "rgba(255,236,205,.24)",
    under: "rgba(40,18,4,.42)",
    over: "rgba(255,240,220,.22)",
  },
} as const;

export type World = Exclude<keyof typeof PAL, "ui" | "plate">;
export const WORLDS: readonly World[] = ["lobby", "kitchen_rush", "menu_master", "double_up"];

type Leaf = string | readonly string[];

/** camelCase → kebab-case, for custom property names. */
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/_/g, "-");

function flatten(group: Record<string, Leaf>, into: Record<string, string>, pre = "") {
  for (const [k, v] of Object.entries(group)) {
    const name = `--g-${pre}${kebab(k)}`;
    if (typeof v === "string") into[name] = v;
    else v.forEach((c, i) => { into[`${name}-${i + 1}`] = c; });
  }
}

/**
 * The `--g-*` custom properties for a world: the shared colours, the plate's light (`--g-plate-*`) and the world's own. A pair or list becomes
 * `--g-name-1`, `--g-name-2`, … A world never reuses a shared name (a test checks).
 */
export function worldVars(world: World): Record<string, string> {
  const out: Record<string, string> = {};
  flatten(PAL.ui, out);
  flatten(PAL.plate, out, "plate-");
  flatten(PAL[world] as Record<string, Leaf>, out);
  return out;
}
