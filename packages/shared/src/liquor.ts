/**
 * Bar measures (0220). A bottle is a pantry line in ml: its size is `pack_qty` (750), and for liquor it has a kind and the
 * price of one full bottle (`pack_cost`). A drink is a dish whose recipe is one measure (30 ml of the bottle) and whose
 * sizes say how many times that recipe they pour (`menu_variants.recipe_mult`): 30 ml ×1, 60 ml ×2, the bottle ×25.
 */

/** The kinds the database accepts (ingredients_liquor_kind_check, 0220). No kind = not liquor. */
export const LIQUOR_KINDS = ["whisky", "rum", "vodka", "gin", "brandy", "tequila", "wine", "beer", "liqueur", "other"] as const;
export type LiquorKind = (typeof LIQUOR_KINDS)[number];

export const LIQUOR_LABEL: Record<LiquorKind, string> = {
  whisky: "Whisky", rum: "Rum", vodka: "Vodka", gin: "Gin", brandy: "Brandy",
  tequila: "Tequila", wine: "Wine", beer: "Beer", liqueur: "Liqueur", other: "Other",
};

export const isLiquorKind = (v: unknown): v is LiquorKind => typeof v === "string" && (LIQUOR_KINDS as readonly string[]).includes(v);

/** The range a size's "Uses ×" may take. The database asks only > 0 (numeric(10,4)); the screen keeps to sane pours. */
export const RECIPE_MULT_MIN = 0.25;
export const RECIPE_MULT_MAX = 10000;

/**
 * A size's "Uses ×" as typed: blank is 1 (the recipe once, as every size drew before 0220); otherwise a number from 0.25
 * to 10,000, kept to the 4 decimals the column holds (a 1 litre bottle of a 30 ml recipe is 33.3333). Anything else is
 * null, and the caller refuses it.
 */
export function parseRecipeMult(v: unknown): number | null {
  if (v === null || v === undefined) return 1;
  if (typeof v !== "number" && typeof v !== "string") return null;
  const s = typeof v === "number" ? v : v.trim();
  if (s === "") return 1;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n * 10000) / 10000;
  return r >= RECIPE_MULT_MIN && r <= RECIPE_MULT_MAX ? r : null;
}

const known = (n: number | string | null | undefined): number | null => {
  if (n === null || n === undefined || n === "") return null;
  const x = Number(n);
  return Number.isFinite(x) ? x : null;
};

/** What one ml (one unit) of a pack costs: the pack's price over its size. Null without both, or for an empty pack. */
export function costPerUnit(packCost: number | string | null | undefined, packQty: number | string | null | undefined): number | null {
  const c = known(packCost), q = known(packQty);
  if (c === null || q === null || c < 0 || q <= 0) return null;
  return c / q;
}

/**
 * What a measure costs, to the paisa, worked out from the bottle and not from a rounded per-ml price: a 30 ml peg of a
 * ₹2,000 bottle of 750 ml is ₹80 (₹2.67 a ml × 30 would say ₹80.10).
 */
export function measureCost(packCost: number | string | null | undefined, packQty: number | string | null | undefined, qty: number): number | null {
  const c = known(packCost), q = known(packQty);
  if (c === null || q === null || c < 0 || q <= 0 || !Number.isFinite(qty) || qty < 0) return null;
  return Math.round((c * qty / q) * 100) / 100;
}
