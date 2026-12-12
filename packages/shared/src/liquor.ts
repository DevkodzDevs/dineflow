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

/* ───────── the Bar screen (0222, T3): stock in bottles, the pour sizes, a new brand ───────── */

/** A bar's pour sizes until the owner saves its own (restaurants.bar_measures, 0222). */
export const DEFAULT_BAR_MEASURES: { name: string; ml: number }[] = [{ name: "30 ml", ml: 30 }, { name: "60 ml", ml: 60 }];
export const BAR_MEASURES_MAX = 8;
export const BAR_MEASURE_NAME_MAX = 20;
export const BAR_MEASURE_ML_MAX = 3000;
export const BAR_BOTTLE_ML_MAX = 5000;
export const BAR_SIZES_MAX = 8;
/** The bottle sizes a bar buys, offered as chips (a custom size is typed). */
export const BOTTLE_SIZES_ML = [180, 375, 750, 1000] as const;

const trimMl = (n: number) => Math.round(n * 10) / 10;

/**
 * What is on the shelf, in the words a bar uses: "12 bottles + 450 ml". A bottle's size is `pack_qty`; with none, or for an
 * empty or oversold shelf, it is plain ml ("Empty", "-30 ml").
 */
export function bottlesLabel(stockMl: number | string | null | undefined, packQty: number | string | null | undefined): string {
  const s = known(stockMl), q = known(packQty);
  if (s === null) return "—";
  if (s === 0) return "Empty";
  if (s < 0) return `${trimMl(s)} ml`;
  if (q === null || q <= 0) return `${trimMl(s)} ml`;
  const whole = Math.floor(s / q + 1e-9);
  const rest = trimMl(Math.max(0, s - whole * q));
  const bottles = whole + (rest >= q ? 1 : 0), ml = rest >= q ? 0 : rest;
  const b = bottles === 1 ? "1 bottle" : `${bottles} bottles`;
  return bottles === 0 ? `${ml} ml` : ml === 0 ? b : `${b} + ${ml} ml`;
}

export type BarMeasure = { name: string; ml: number };
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** The measures as the database keeps them (bar_setup_save, 0222): 1–8, a name of 1–20 characters unique ignoring case, ml > 0 and ≤ 3000. */
export function validateMeasures(input: unknown): Checked<BarMeasure[]> {
  if (!Array.isArray(input)) return fail("Add at least one measure");
  if (input.length < 1) return fail("Add at least one measure");
  if (input.length > BAR_MEASURES_MAX) return fail(`At most ${BAR_MEASURES_MAX} measures`);
  const out: BarMeasure[] = []; const seen = new Set<string>();
  for (const m of input as { name?: unknown; ml?: unknown }[]) {
    const name = typeof m?.name === "string" ? m.name.trim() : "";
    if (name.length < 1) return fail("Every measure needs a name");
    if (name.length > BAR_MEASURE_NAME_MAX) return fail(`A measure's name is at most ${BAR_MEASURE_NAME_MAX} characters`);
    const key = name.toLowerCase();
    if (seen.has(key)) return fail(`Two measures are called "${name}"`);
    seen.add(key);
    const ml = known(m?.ml as number | string | null | undefined);
    if (ml === null || ml <= 0) return fail(`Enter the ml of "${name}"`);
    if (ml > BAR_MEASURE_ML_MAX) return fail(`"${name}" is more than ${BAR_MEASURE_ML_MAX} ml`);
    out.push({ name, ml: Math.round(ml * 100) / 100 });
  }
  return { ok: true, value: out };
}

export type BrandInput = { name: string; kind: LiquorKind; bottle_ml: number; bottle_cost?: number | null; vat_rate?: number | null; opening_bottles?: number | null; sizes: { name: string; ml: number; price: number }[] };

/** One brand for bar_add_brand (0222): a name of 1–80 characters, a bottle of > 0 and ≤ 5,000 ml, 1–8 sizes none bigger than the bottle, no price below 0. */
export function validateBrand(input: unknown): Checked<BrandInput> {
  const p = (input ?? {}) as Record<string, unknown>;
  const name = typeof p.name === "string" ? p.name.trim() : "";
  if (name.length < 1) return fail("Enter the brand's name");
  if (name.length > 80) return fail("The name is at most 80 characters");
  if (!isLiquorKind(p.kind)) return fail("Choose what kind of drink it is");
  const bottle = known(p.bottle_ml as number | string | null | undefined);
  if (bottle === null || bottle <= 0) return fail("Enter the bottle's size in ml");
  if (bottle > BAR_BOTTLE_ML_MAX) return fail(`A bottle is at most ${BAR_BOTTLE_ML_MAX} ml`);
  const cost = p.bottle_cost === null || p.bottle_cost === undefined || p.bottle_cost === "" ? null : known(p.bottle_cost as number | string);
  if (p.bottle_cost !== null && p.bottle_cost !== undefined && p.bottle_cost !== "" && (cost === null || cost < 0)) return fail("The bottle's cost cannot be below 0");
  const vat = p.vat_rate === null || p.vat_rate === undefined || p.vat_rate === "" ? null : known(p.vat_rate as number | string);
  if (p.vat_rate !== null && p.vat_rate !== undefined && p.vat_rate !== "" && (vat === null || vat < 0 || vat > 100)) return fail("VAT is between 0 and 100 %");
  const open = p.opening_bottles === null || p.opening_bottles === undefined || p.opening_bottles === "" ? null : known(p.opening_bottles as number | string);
  if (p.opening_bottles !== null && p.opening_bottles !== undefined && p.opening_bottles !== "" && (open === null || open < 0 || open > 100000)) return fail("Opening bottles cannot be below 0");
  if (!Array.isArray(p.sizes) || p.sizes.length < 1) return fail("Price at least one size");
  if (p.sizes.length > BAR_SIZES_MAX) return fail(`At most ${BAR_SIZES_MAX} sizes`);
  const sizes: BrandInput["sizes"] = []; const seen = new Set<string>();
  for (const z of p.sizes as { name?: unknown; ml?: unknown; price?: unknown }[]) {
    const sn = typeof z?.name === "string" ? z.name.trim() : "";
    if (sn.length < 1 || sn.length > BAR_MEASURE_NAME_MAX) return fail("A size's name is 1 to 20 characters");
    if (seen.has(sn.toLowerCase())) return fail(`Two sizes are called "${sn}"`);
    seen.add(sn.toLowerCase());
    const ml = known(z?.ml as number | string | null | undefined);
    if (ml === null || ml <= 0) return fail(`Enter the ml of "${sn}"`);
    if (ml > bottle) return fail(`"${sn}" is bigger than the bottle`);
    const price = known(z?.price as number | string | null | undefined);
    if (price === null || price < 0) return fail(`Enter a price for "${sn}"`);
    sizes.push({ name: sn, ml: Math.round(ml * 100) / 100, price: Math.round(price * 100) / 100 });
  }
  return { ok: true, value: { name, kind: p.kind, bottle_ml: Math.round(bottle * 100) / 100, ...(cost !== null ? { bottle_cost: Math.round(cost * 100) / 100 } : {}), ...(vat !== null ? { vat_rate: Math.round(vat * 100) / 100 } : {}), ...(open !== null && open > 0 ? { opening_bottles: Math.round(open * 1000) / 1000 } : {}), sizes } };
}

/* ───────── the closing count and the register (0223, T4) ───────── */

export const COUNT_LINES_MAX = 300;
export const COUNT_NOTE_MAX = 200;
export const COUNT_ML_MAX = 10_000_000;
export const REGISTER_SPAN_MAX_DAYS = 93;

/**
 * What a counter has in front of them for one bottle, in ml: full bottles × the bottle's size + the ml in the open one. With no
 * bottle size only the ml counts. A blank box is 0; anything that is not a number ≥ 0 gives null (the caller refuses the row).
 */
export function countedMl(bottles: number | string | null | undefined, ml: number | string | null | undefined, bottleMl: number | string | null | undefined): number | null {
  const part = (v: number | string | null | undefined) => (v === null || v === undefined || (typeof v === "string" && v.trim() === "") ? 0 : Number(v));
  const b = part(bottles), m = part(ml), size = known(bottleMl);
  if (!Number.isFinite(b) || !Number.isFinite(m) || b < 0 || m < 0) return null;
  const total = (size !== null && size > 0 ? b * size : 0) + m;
  if (size === null || size <= 0) { if (b > 0) return null; }
  return Math.round(total * 100) / 100;
}

export type CountLine = { ingredient_id: string; counted_ml: number };

/** A count as bar_count takes it (0223): 1–300 bottles, each once, counted_ml a finite number ≥ 0 and ≤ 10,000,000, a note of at most 200 characters. */
export function validateCount(lines: unknown, note?: unknown): Checked<{ counts: CountLine[]; note: string | null }> {
  if (!Array.isArray(lines) || lines.length < 1) return fail("Count at least one bottle");
  if (lines.length > COUNT_LINES_MAX) return fail(`At most ${COUNT_LINES_MAX} bottles in one count`);
  const out: CountLine[] = []; const seen = new Set<string>();
  for (const l of lines as { ingredient_id?: unknown; counted_ml?: unknown }[]) {
    const id = typeof l?.ingredient_id === "string" ? l.ingredient_id.trim() : "";
    if (!id) return fail("A line has no bottle");
    if (seen.has(id)) return fail("A bottle is counted once in a count.");
    seen.add(id);
    const ml = typeof l?.counted_ml === "number" ? l.counted_ml : NaN;
    if (!Number.isFinite(ml) || ml < 0) return fail("A count cannot be below 0");
    if (ml > COUNT_ML_MAX) return fail("That count is too large to be right");
    out.push({ ingredient_id: id, counted_ml: Math.round(ml * 100) / 100 });
  }
  const n = note === null || note === undefined ? "" : typeof note === "string" ? note.trim() : null;
  if (n === null) return fail("The note must be text");
  if (n.length > COUNT_NOTE_MAX) return fail(`The note is at most ${COUNT_NOTE_MAX} characters`);
  return { ok: true, value: { counts: out, note: n === "" ? null : n } };
}

/** The days between two YYYY-MM-DD dates, from to to inclusive; null when either is not a date. */
export function spanDays(from: string, to: string): number | null {
  const ok = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
  if (!ok(from) || !ok(to)) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

/** The register's dates: real days, from not after to, and at most 93 days (bar_register, 0223). */
export function validateRegisterRange(from: unknown, to: unknown): Checked<{ from: string; to: string }> {
  if (typeof from !== "string" || typeof to !== "string") return fail("Choose both dates");
  const n = spanDays(from, to);
  if (n === null) return fail("Choose both dates");
  if (n < 1) return fail("The first date is after the last");
  if (n > REGISTER_SPAN_MAX_DAYS) return fail(`The register covers at most ${REGISTER_SPAN_MAX_DAYS} days`);
  return { ok: true, value: { from, to } };
}

/** Who may see the gap and the register (0223): the owner, a manager, or a person whose position is the bar manager. */
export const seesBarGap = (role: string | null | undefined, position: string | null | undefined): boolean =>
  role === "owner" || role === "manager" || position === "bar_manager";

export type CountResult = { count_id: string | null; counted: number; short_lines?: number; gap_ml?: number; gap_value?: number };
export type RegisterBottle = { ingredient_id: string; name: string; kind: string | null; bottle_ml: number | null; active: boolean; cost_per_ml: number | null; opening: number; received: number; sold: number; wasted: number; count_gap: number; other_adj: number; closing: number };
export type RegisterMeasure = { dish: string; size: string; qty: number; ml: number; amount: number; vat: number };
export type RegisterCount = { id: string; counted_at: string; by: string | null; note: string | null; lines: number; short_lines: number; gap_ml: number; gap_value: number;
  detail: { ingredient_id: string; name: string; expected_ml: number; counted_ml: number; gap_ml: number; gap_value: number }[] };
export type RegisterData = { from: string; to: string; bottles: RegisterBottle[]; measures: RegisterMeasure[]; counts: RegisterCount[] };

const n0 = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const nn = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** The count RPC's answer with every number a number (numeric columns can arrive as text). The gap fields exist only when the database sent them. */
export function asCountResult(d: unknown): CountResult {
  const o = (d ?? {}) as Record<string, unknown>;
  return {
    count_id: typeof o.count_id === "string" ? o.count_id : null, counted: n0(o.counted),
    ...("short_lines" in o ? { short_lines: n0(o.short_lines), gap_ml: n0(o.gap_ml), gap_value: n0(o.gap_value) } : {}),
  };
}

/** The register RPC's answer, every ml and rupee value coerced to a number. */
export function asRegister(d: unknown): RegisterData {
  const o = (d ?? {}) as Record<string, unknown>;
  return {
    from: String(o.from ?? ""), to: String(o.to ?? ""),
    bottles: arr(o.bottles).map((b) => ({ ingredient_id: String(b.ingredient_id ?? ""), name: String(b.name ?? ""), kind: typeof b.kind === "string" ? b.kind : null, bottle_ml: nn(b.bottle_ml), active: b.active !== false,
      cost_per_ml: nn(b.cost_per_ml), opening: n0(b.opening), received: n0(b.received), sold: n0(b.sold), wasted: n0(b.wasted), count_gap: n0(b.count_gap), other_adj: n0(b.other_adj), closing: n0(b.closing) })),
    measures: arr(o.measures).map((m) => ({ dish: String(m.dish ?? ""), size: String(m.size ?? ""), qty: n0(m.qty), ml: n0(m.ml), amount: n0(m.amount), vat: n0(m.vat) })),
    counts: arr(o.counts).map((c) => ({ id: String(c.id ?? ""), counted_at: String(c.counted_at ?? ""), by: typeof c.by === "string" ? c.by : null, note: typeof c.note === "string" ? c.note : null,
      lines: n0(c.lines), short_lines: n0(c.short_lines), gap_ml: n0(c.gap_ml), gap_value: n0(c.gap_value),
      detail: arr(c.detail).map((x) => ({ ingredient_id: String(x.ingredient_id ?? ""), name: String(x.name ?? ""), expected_ml: n0(x.expected_ml), counted_ml: n0(x.counted_ml), gap_ml: n0(x.gap_ml), gap_value: n0(x.gap_value) })) })),
  };
}

/* ───────── bar tabs (T5): a running tab is an open dine_in order with no table and the guest's name ───────── */

export const TAB_NAME_MAX = 60;

/** The name (and optional phone) on a new bar tab. Plain-English errors; the phone is digits, +, spaces, 6 to 15 digits when given. */
export function validateTabName(name: unknown, phone?: unknown): Checked<{ name: string; phone: string | null }> {
  const n = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (!n) return { ok: false, error: "Type the guest's name for the tab." };
  if (n.length > TAB_NAME_MAX) return { ok: false, error: `The name on a tab is at most ${TAB_NAME_MAX} characters.` };
  const p = typeof phone === "string" ? phone.trim() : "";
  if (!p) return { ok: true, value: { name: n, phone: null } };
  const digits = p.replace(/\D/g, "").length;
  if (!/^[0-9+ ]+$/.test(p) || digits < 6 || digits > 15) return { ok: false, error: "The phone needs 6 to 15 digits." };
  return { ok: true, value: { name: n, phone: p } };
}

/** An open dine_in order with no table is a bar tab. */
export const isBarTab = (o: { type?: string | null; table_id?: string | null; status?: string | null }): boolean =>
  o.type === "dine_in" && !o.table_id && o.status === "open";

/** Who sees a tab's phone and may go on to bill it: the owner, a manager, a cashier, or the bar manager. */
export const seesBarMoney = (role: string | null | undefined, position: string | null | undefined): boolean =>
  role === "owner" || role === "manager" || role === "cashier" || position === "bar_manager";

/* ───────── happy hour (T6, 0224): one weekly window, India time, liquor only ───────── */

/** restaurants.bar_happy_hour — null / absent = never set. `days` are ISO weekdays, Monday 1 to Sunday 7. */
export type HappyHour = { on: boolean; days: number[]; from: string; to: string; pct: number };

const HH_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const hhMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_ISO: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
export const HAPPY_DAYS = DAY_SHORT;

/** The setting as the database holds it, read defensively: anything that does not read is null (no happy hour). */
export function asHappyHour(v: unknown): HappyHour | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const days = Array.isArray(o.days) ? o.days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7) : [];
  return { on: o.on === true, days, from: String(o.from ?? ""), to: String(o.to ?? ""), pct: Number(o.pct) };
}

/** The clock in India at a moment: ISO weekday (1 Mon … 7 Sun) and minutes since midnight. */
let ISTFMT: Intl.DateTimeFormat | null = null;
function istClock(at: Date): { dow: number; min: number } {
  ISTFMT ??= new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = ISTFMT.formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { dow: WEEKDAY_ISO[get("weekday")] ?? 0, min: Number(get("hour")) * 60 + Number(get("minute")) };
}

/**
 * The % off liquor at a moment — mirrors `_happy_hour_pct` (0224) exactly. 0 when it is off, does not read, from = to, or the
 * % is outside 1 to 90. `from` is inclusive, `to` exclusive; when `to` is before `from` the window runs past midnight: the evening
 * belongs to a ticked day, the small hours (before `to`) to the day before it.
 */
export function happyHourPct(h: HappyHour | null | undefined, at: Date): number {
  if (!h || h.on !== true) return 0;
  if (!HH_TIME.test(String(h.from)) || !HH_TIME.test(String(h.to))) return 0;
  const pct = Math.round(Number(h.pct) * 100) / 100;
  const f = hhMin(h.from), e = hhMin(h.to);
  if (!Number.isFinite(pct) || pct <= 0 || pct > 90 || f === e) return 0;
  const days = Array.isArray(h.days) ? h.days.map(Number) : [];
  const { dow, min } = istClock(at);
  if (!dow) return 0;
  const prev = dow === 1 ? 7 : dow - 1;
  if (f < e) return days.includes(dow) && min >= f && min < e ? pct : 0;
  return (days.includes(dow) && min >= f) || (days.includes(prev) && min < e) ? pct : 0;
}

/** The price after a happy hour, to the paise: round(price × (100 − pct) / 100, 2), as the database stores it. */
export function happyPrice(price: number, pct: number): number {
  return Math.round(((Number(price) * (100 - Number(pct))) / 100 + Number.EPSILON) * 100) / 100;
}

/** The setting a person typed, checked with the words bar_happy_hour_save answers in. Off needs nothing else. */
export function validateHappyHour(input: unknown): Checked<{ on: boolean; days?: number[]; from?: string; to?: string; pct?: number }> {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (o.on !== true) return { ok: true, value: { on: false } };
  const raw = Array.isArray(o.days) ? o.days : [];
  if (!raw.length) return fail("Tick at least one day.");
  if (raw.some((d) => !/^[1-7]$/.test(String(d)))) return fail("A day is Monday (1) to Sunday (7).");
  const days = [...new Set(raw.map(Number))].sort((a, b) => a - b);
  const from = String(o.from ?? ""), to = String(o.to ?? "");
  if (!HH_TIME.test(from) || !HH_TIME.test(to)) return fail("A time is HH:MM, 00:00 to 23:59.");
  if (from === to) return fail("The happy hour starts and ends at different times.");
  const n = typeof o.pct === "string" && o.pct.trim() === "" ? NaN : Number(o.pct);
  const pct = Math.round(n * 100) / 100;
  if (!Number.isFinite(pct) || pct < 1 || pct > 90) return fail("The happy hour takes 1 to 90 % off.");
  return { ok: true, value: { on: true, days, from, to, pct } };
}

/** "Mon–Fri · 17:00–19:00 · 30 % off liquor" — consecutive days run together, others are listed. */
export function happyHourLabel(h: HappyHour): string {
  const days = [...new Set(h.days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < days.length; ) {
    let j = i; while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAY_SHORT[days[i] - 1]}–${DAY_SHORT[days[j] - 1]}` : days.slice(i, j + 1).map((d) => DAY_SHORT[d - 1]).join(", "));
    i = j + 1;
  }
  return `${parts.join(", ") || "No days"} · ${h.from}–${h.to} · ${h.pct} % off liquor`;
}

/** What the setup card says about now: on until when, the next start, or off. Pure of the clock but for `at`. */
export function happyHourStatus(h: HappyHour | null | undefined, at: Date): string {
  if (!h || h.on !== true) return "Off";
  const pct = happyHourPct(h, at);
  if (pct > 0) return `On now — ${pct} % off liquor until ${h.to}`;
  // the next start within the coming week, to the minute
  for (let m = 1; m <= 8 * 24 * 60; m++) {
    const t = new Date(at.getTime() + m * 60000);
    if (happyHourPct(h, t) > 0 && happyHourPct(h, new Date(t.getTime() - 60000)) === 0) return `Next: ${DAY_SHORT[istClock(t).dow - 1]} ${h.from}`;
  }
  return "On, but no day or time matches";
}
