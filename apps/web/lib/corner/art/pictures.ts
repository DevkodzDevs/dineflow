/**
 * The Staff corner's pictures (look, 2026-12-26): photo-real scenes, plates and dishes under `public/corner/`, and which one a menu item without
 * a photo wears. The plates, the tray, the cloche and the scenes are our own 3-D renders; the food photographs are CC0 (WordPress Photo
 * Directory). How they are made: docs/sections/corner.md → Look.
 *
 * Served with a year's immutable cache (next.config.mjs), so every URL carries `?v=`: raise PICTURES_V when any file changes.
 * No React, no DOM: safe in the page chunk — these are names, the browser fetches only the picture a rule or an `<img>` uses.
 */
export const PICTURES_V = 1;

/** Every picture that is not a dish, by file name. */
export const SCENES = ["lobby", "kitchen", "menu", "double", "pass", "passtall", "table", "tray", "plate", "plateT", "own", "ownT", "cloche", "clocheT"] as const;
export type Scene = (typeof SCENES)[number];

/** The glazed dishes of Double Up; a bigger number wears the last one. */
export const GLAZES = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096] as const;

/** Food photographs for a menu item that has none of its own. */
export const FOODS = ["dosa", "podi", "biryani", "paneer", "chicken", "parotta", "uthappam", "noodles", "pepper", "sweet", "vada", "pakora", "samosa", "meals"] as const;
export type Food = (typeof FOODS)[number];

export const pictureUrl = (name: string): string => `/corner/${name}.webp?v=${PICTURES_V}`;
export const sceneUrl = (s: Scene): string => pictureUrl(s);
export const glazeUrl = (value: number): string => pictureUrl(`d${Math.min(value, GLAZES[GLAZES.length - 1])}`);
export const foodUrl = (f: Food): string => pictureUrl(`f-${f}`);

/** The scenes a rule in a CSS module paints, as custom properties (a CSS file cannot carry the version). Only the one a rule uses is fetched. */
export function sceneVars(): Record<string, string> {
  return { "--pic-lobby": `url("${sceneUrl("lobby")}")`, "--pic-pass": `url("${sceneUrl("pass")}")`, "--pic-passtall": `url("${sceneUrl("passtall")}")`, "--pic-table": `url("${sceneUrl("table")}")` };
}

/** Photographs that already show their own plate: they sit on the bare steel rim, not in a china plate. */
const OWN: ReadonlySet<Food> = new Set<Food>(["dosa", "samosa", "meals"]);
export const hasOwnPlate = (f: Food): boolean => OWN.has(f);

/** Photographs with meat or fish on them: never for a vegetarian dish. */
const MEAT: ReadonlySet<Food> = new Set<Food>(["biryani", "chicken", "pepper", "pakora", "meals"]);
/** Photographs with none: never for a dish that has meat, fish or egg. */
const VEG: ReadonlySet<Food> = new Set<Food>(["dosa", "podi", "paneer", "uthappam", "sweet", "vada", "samosa"]);

/** The dish's words that decide, in order; every word of a row must be in the name. Only the same kind of dish — anything else gets the cloche. */
const RULES: readonly (readonly [Food, readonly string[]])[] = [
  ["biryani", ["biryani"]],
  ["uthappam", ["uthappam"]], ["dosa", ["dosa"]], ["podi", ["idli"]], ["vada", ["vada"]],
  ["samosa", ["samosa"]], ["parotta", ["parotta"]], ["noodles", ["noodle"]], ["paneer", ["paneer", "masala"]],
  ["sweet", ["jamun"]], ["pakora", ["chicken", "pakora"]], ["pepper", ["pepper", "chicken"]], ["pepper", ["chicken", "65"]], ["pepper", ["chicken", "fry"]],
  ["chicken", ["chicken", "chettinad"]], ["chicken", ["chicken", "masala"]], ["chicken", ["chicken", "curry"]], ["chicken", ["chicken", "gravy"]],
  ["meals", ["fish", "meal"]], ["meals", ["fish", "thali"]],
];
/** Spellings menus use for the same word. */
const SAME: Record<string, string> = {
  briyani: "biryani", biriyani: "biryani", dosai: "dosa", idly: "idli", vadai: "vada", uttapam: "uthappam", oothappam: "uthappam", porotta: "parotta", barotta: "parotta", pakoda: "pakora", chettinadu: "chettinad",
};
const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w)).map((w) => SAME[w] ?? w);

/** The stock photograph for a dish with no photo, or null (the covered plate). Pure: the same answer on every phone. */
export function stockFood(name: string, veg: boolean): Food | null {
  const have = new Set(words(name));
  for (const [food, need] of RULES) {
    if (!need.every((w) => have.has(w))) continue;
    if (veg ? MEAT.has(food) : VEG.has(food)) return null;
    return food;
  }
  return null;
}
