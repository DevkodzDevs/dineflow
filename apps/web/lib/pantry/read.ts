/**
 * Reads what a person typed, pasted or said about the pantry — "rice 25 kg, onion 10 kg 400 rupees, 2 bags basmati" — into
 * lines (2026-12-27, Smart Pantry). Plain rules: no model, no cost, works with no line. English, Tanglish and Tamil script, one
 * item a line or all in one breath. It never writes: the lines are shown, a person looks, and Save is theirs.
 */
import { alike } from "@/lib/madz/understand";
import { KNOWN, KNOWN_BY, WHICH, WHICH_SAID, startLow, type Known } from "./words";

export type Have = { id: string; name: string; unit: string; pack_qty?: number | null; cost_per_unit?: number | null; category?: string | null };
export type Line = {
  said: string;
  /** the pantry's own row, when it has one */
  id: string | null;
  name: string; unit: string; category: string;
  qty: number | null;
  /** rupees for one unit */
  cost: number | null;
  /** "2 bags": how many, the word said, and what one holds (null = nobody has said yet) */
  packs: { n: number; word: string; each: number | null } | null;
  /** the word fits several things: which one? */
  which: { id: string | null; name: string; unit: string }[];
  /** neither the pantry nor the list knows it: a new item, by the name said */
  fresh: boolean;
  known: Known | null;
};

/* ── numbers ───────────────────────────────────────────────────────────────────────────────────────────────── */
const ONES: Record<string, number> = { one: 1, onnu: 1, ondru: 1, oru: 1, "ஒன்று": 1, "ஒன்னு": 1, "ஒரு": 1, two: 2, rendu: 2, irandu: 2, "இரண்டு": 2, "ரெண்டு": 2, three: 3, moonu: 3, munu: 3, "மூன்று": 3, "மூணு": 3, four: 4, naalu: 4, nalu: 4, "நான்கு": 4, "நாலு": 4,
  five: 5, anju: 5, ainthu: 5, "ஐந்து": 5, "அஞ்சு": 5, six: 6, aaru: 6, "ஆறு": 6, seven: 7, ezhu: 7, elu: 7, "ஏழு": 7, eight: 8, ettu: 8, "எட்டு": 8, nine: 9, onbathu: 9, ombathu: 9, "ஒன்பது": 9 };
const TEENS: Record<string, number> = { ten: 10, pathu: 10, "பத்து": 10, eleven: 11, pathinonnu: 11, "பதினொன்று": 11, "பதினொன்னு": 11, twelve: 12, pannendu: 12, "பன்னிரண்டு": 12, "பன்னெண்டு": 12, fifteen: 15, pathinanju: 15, "பதினைந்து": 15, "பதினஞ்சு": 15, half: 0.5, arai: 0.5, ara: 0.5, "அரை": 0.5, "அர": 0.5,
  quarter: 0.25, kaal: 0.25, "கால்": 0.25, mukkal: 0.75, mukkaal: 0.75, "முக்கால்": 0.75, onrai: 1.5, onnarai: 1.5, "ஒன்றரை": 1.5, "ஒன்னரை": 1.5, "ஒண்ணரை": 1.5, rendarai: 2.5, "இரண்டரை": 2.5, "ரெண்டரை": 2.5 };
const TENS: Record<string, number> = { twenty: 20, irupathu: 20, iruvathu: 20, irupathi: 20, iruvathi: 20, "இருபது": 20, "இருவது": 20, "இருபத்தி": 20, "இருபத்து": 20, thirty: 30, muppathu: 30, muppathi: 30, "முப்பது": 30, "முப்பத்தி": 30, forty: 40, naarpathu: 40, "நாற்பது": 40, "நாப்பது": 40,
  fifty: 50, aimbathu: 50, ambathu: 50, "ஐம்பது": 50, "அம்பது": 50, sixty: 60, aruvathu: 60, "அறுபது": 60, seventy: 70, ezhuvathu: 70, "எழுபது": 70, eighty: 80, enbathu: 80, "எண்பது": 80, ninety: 90, thonnooru: 90, "தொண்ணூறு": 90 };
const HUNDRED: Record<string, number> = { hundred: 100, nooru: 100, "நூறு": 100, irunooru: 200, "இருநூறு": 200, ainooru: 500, "ஐநூறு": 500, thousand: 1000, aayiram: 1000, "ஆயிரம்": 1000 };

/** number words as digits, a word at a time: "twenty five" → 25, "irupathi anju" → 25, "two hundred" → 200 */
function numbers(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], n = words[i + 1] ?? "";
    if (w in TENS) { if (n in ONES) { out.push(String(TENS[w] + ONES[n])); i++; } else out.push(String(TENS[w])); continue; }
    if (w in HUNDRED) { const last = Number(out[out.length - 1]); if (HUNDRED[w] % 100 === 0 && [100, 1000].includes(HUNDRED[w]) && last > 0 && last < 100) out[out.length - 1] = String(last * HUNDRED[w]); else out.push(String(HUNDRED[w])); continue; }
    if (w in TEENS) { out.push(String(TEENS[w])); continue; }
    if (w in ONES) { out.push(String(ONES[w])); continue; }
    out.push(w);
  }
  return out;
}

/* ── units ─────────────────────────────────────────────────────────────────────────────────────────────────── */
const UNIT: [RegExp, string][] = [
  [/^(?:kgs?|kilos?|kilograms?|kilogrammes?|கிலோ\S*|கேஜி)$/, "kg"], [/^(?:g|gms?|grams?|grammes?|கிராம்\S*)$/, "g"], [/^(?:l|lt|ltrs?|lit|lits|litres?|liters?|லிட்டர்\S*|லிட்டரு\S*)$/, "l"], [/^(?:ml|mls|millilit\S+|மில்லி\S*|எம்எல்)$/, "ml"],
  [/^(?:pcs?|pieces?|nos?|numbers?|units?|பீஸ்\S*|எண்ணிக்கை)$/, "pcs"], [/^(?:dozens?|doz|dz|டஜன்\S*)$/, "dozen"], [/^(?:trays?|ட்ரே\S*)$/, "tray"],
];
const PACK = /^(?:bags?|sacks?|moottai|mootai|mutai|moota|மூட்டை\S*|மூட்ட|பேக்\S*|பை|packets?|pkts?|packs?|paakket|பாக்கெட்\S*|box|boxes|cartons?|petti|பெட்டி\S*|பாக்ஸ்\S*|tins?|டின்\S*|cans?|கேன்\S*|bottles?|பாட்டில்\S*|crates?|cases?|கிரேட்\S*|bundles?|kattu|கட்டு\S*|jars?|ஜாடி)$/;
const RUPEE = /^(?:rs|rupees?|rupee|inr|₹|roobai|rubai|ரூபாய்\S*|ரூபா\S*|ரூ)$/;
const EACH = /^(?:@|at|per|each|rate|vilai|விலை|ஒரு|வீதம்)$/;
const NOISE = /^(?:a|an|the|of|and|or|is|are|was|we|i|have|has|got|add|adding|put|update|stock|pantry|came|come|arrived|received|bought|purchased|in|to|for|with|only|now|today|just|please|pls|ok|okay|also|then|um|uh|worth|total|price|cost|size|x|-|–|:|=|\*|•|la|ku|ah|um|nga|pa|sir|vandhuchu|vanthuchu|vandhuduchu|vanthuduchu|vandhiruku|vandhirukku|vanthirukku|vandhudhu|vaanginom|vanginen|vaanginen|vangiten|irukku|iruku|irukkku|iruka|podu|podunga|pannu|pannunga|serthuko|sethuko|innaiku|inniku|ippo|மற்றும்|அப்புறம்|வந்துச்சு|வந்துடுச்சு|வந்திருச்சு|வந்தது|வந்திருக்கு|வந்துருக்கு|வாங்கினோம்|வாங்கினேன்|வாங்கியாச்சு|இருக்கு|இருக்குது|இன்னைக்கு|இப்போ|சேர்|சேர்த்துக்கோ|போடு|பண்ணு|பண்ணுங்க|ஸ்டாக்|ஸ்டாக்ல|உம்|ஆட்)$/;

/** the amount in the item's own unit, or null when the two cannot be turned into each other (a kilo is not a count) */
export function toUnit(n: number, from: string, to: string): number | null {
  if (from === to) return n;
  if (from === "dozen") return to === "pcs" ? n * 12 : null;
  if (from === "tray") return to === "pcs" ? n * 30 : null;
  if ((from === "kg" && to === "g") || (from === "l" && to === "ml")) return n * 1000;
  if ((from === "g" && to === "kg") || (from === "ml" && to === "l")) return n / 1000;
  return null;
}
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
/** 2500 g as people say it: " = 2.5 kg"; nothing for anything already short */
export const asSaid = (n: number | null | undefined, unit: string) => (Number(n) >= 1000 && (unit === "g" || unit === "ml") ? ` = ${round(Number(n) / 1000)} ${unit === "g" ? "kg" : "l"}` : "");
/** another unit picked for a new item: the same amount in it, and the same money for it */
export function inUnit(l: { qty: number | null; cost: number | null; unit: string }, unit: string) {
  const one = toUnit(1, l.unit, unit);
  return one ? { unit, qty: l.qty === null ? null : round(l.qty * one), cost: l.cost === null ? null : round(l.cost / one, 4) } : { unit };
}

/* ── names ─────────────────────────────────────────────────────────────────────────────────────────────────── */
export const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const SAID = new Map<string, Known>();
for (const k of KNOWN) for (const w of [k.name, k.ta, ...k.also]) if (w) { const b = bare(w); if (!SAID.has(b)) SAID.set(b, k); }
/** the item of the list a name means, whatever language it is written in */
export const knownFor = (name: string): Known | null => SAID.get(bare(name)) ?? SAID.get(bare(name).replace(/s$/, "")) ?? null;
/** a pantry thing by any of its names, or a word for several of them */
export const isPantryWord = (name: string) => !!knownFor(name) || !!groupOf(name);
/** the word for several things ("rice", "arisi", "அரிசி") */
const groupOf = (name: string) => { const b = bare(name), w = WHICH_SAID[b] ?? b; return WHICH[w] ? w : null; };

type Found = { id: string | null; name: string; unit: string; category: string; known: Known | null; which: Line["which"]; fresh: boolean };
/** Which item a name means: the pantry's own first (so nothing is added twice), then the list, then one that sounds like it. */
export function find(name: string, have: Have[]): Found {
  const b = bare(name), mine = (h: Have): Found => ({ id: h.id, name: h.name, unit: h.unit, category: h.category ?? "other", known: knownFor(h.name), which: [], fresh: false });
  const list = (k: Known): Found => ({ id: null, name: k.name, unit: k.unit, category: k.category, known: k, which: [], fresh: false });
  const own = have.find((h) => bare(h.name) === b) ?? have.find((h) => bare(h.name) === b.replace(/s$/, "") || bare(h.name).replace(/s$/, "") === b);
  if (own) return mine(own);
  const k = knownFor(name), group = groupOf(name);
  if (k && !group) { const same = have.filter((h) => knownFor(h.name)?.name === k.name); if (same.length) return same.length === 1 ? mine(same[0]) : { ...mine(same[0]), which: same }; return list(k); }
  if (group) {
    const kin = have.filter((h) => { const kk = knownFor(h.name); return (kk && WHICH[group].includes(kk.name)) || bare(h.name).split(" ").includes(group); });
    if (kin.length === 1) return mine(kin[0]);
    if (kin.length > 1) return { ...mine(kin[0]), which: kin.slice(0, 6).map(({ id, name: n, unit }) => ({ id, name: n, unit })) };
    const opts = WHICH[group].map((n) => KNOWN_BY.get(n.toLowerCase())!).filter(Boolean);
    return { ...list(opts[0]), which: opts.map((o) => ({ id: null, name: o.name, unit: o.unit })) };
  }
  /* part of one name only ("samba" of "Seeraga samba rice"), then the nearest sound */
  const part = b.length >= 4 ? have.filter((h) => ` ${bare(h.name)} `.includes(` ${b} `)) : [];
  if (part.length) return part.length === 1 ? mine(part[0]) : { ...mine(part[0]), which: part.slice(0, 6).map(({ id, name: n, unit }) => ({ id, name: n, unit })) };
  if (b.length >= 4) {
    let best: Found | null = null, top = 0;
    const near = (said: string, f: () => Found) => { if (Math.abs(said.length - b.length) > 4) return; const s = alike(b.replace(/ /g, ""), said.replace(/ /g, "")); if (s > top) { top = s; best = f(); } };
    for (const h of have) near(bare(h.name), () => mine(h));
    for (const [w, kn] of SAID) if (w.length >= 4) near(w, () => { const h = have.find((x) => knownFor(x.name)?.name === kn.name); return h ? mine(h) : list(kn); });
    if (best && top >= 0.84) return best;
  }
  return { id: null, name: name.trim().replace(/\s+/g, " ").replace(/^\p{L}/u, (c) => c.toUpperCase()).slice(0, 60), unit: "kg", category: "other", known: null, which: [], fresh: true };
}

/* ── the whole ask ─────────────────────────────────────────────────────────────────────────────────────────── */
type Tok = { t: "num"; n: number } | { t: "unit"; u: string } | { t: "pack"; w: string } | { t: "rs" } | { t: "each" } | { t: "x" } | { t: "word"; w: string };
function tokens(s: string): Tok[] {
  const spaced = s.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/(\d+)\s*\/\s*(\d+)/g, (_, a: string, b: string) => String(Number(b) ? Number(a) / Number(b) : a)).replace(/[₹@=*•()]/g, (c) => ` ${c} `).replace(/\/-/g, " ").replace(/\//g, " per ")
    .replace(/(\d)\s*[x×]\s*(\d)/g, "$1 x $2").replace(/(\d)(?=\p{L})/gu, "$1 ").replace(/(\p{L}|\p{M})(?=\d)/gu, "$1 ").replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  return numbers(spaced.split(/\s+/).filter(Boolean)).flatMap((w): Tok[] => {
    if (/^\d+(\.\d+)?$/.test(w)) return [{ t: "num", n: Number(w) }];
    if (w === "x" || w === "×") return [{ t: "x" }];
    if (RUPEE.test(w)) return [{ t: "rs" }];
    const u = UNIT.find(([re]) => re.test(w)); if (u) return [{ t: "unit", u: u[1] }];
    if (PACK.test(w)) return [{ t: "pack", w }];
    if (EACH.test(w)) return [{ t: "each" }];
    if (NOISE.test(w)) return [];
    return [{ t: "word", w }];
  });
}

/** is an amount said with its measure: "25 kg", "2 bags"? A weight or a volume is surer than a packet. */
export function measured(s: string): "weight" | "pack" | null {
  const t = tokens(s); let got: "weight" | "pack" | null = null;
  t.forEach((x, i) => { if (t[i - 1]?.t !== "num") return; if (x.t === "unit" && /^(?:kg|g|l|ml)$/.test(x.u)) got = "weight"; else if (!got && (x.t === "pack" || x.t === "unit")) got = "pack"; });
  return got;
}

type Raw = { words: string[]; n: number | null; unit: string | null; pack: string | null; each: number | null; eachUnit: string | null; money: number | null; per: boolean };
const blank = (): Raw => ({ words: [], n: null, unit: null, pack: null, each: null, eachUnit: null, money: null, per: false });

/** one stretch of text with no comma or new line in it — still maybe several items, said in one breath */
function stretch(s: string, have: Have[]): Raw[] {
  /* a name the list knows with a number or a pack word in it ("Chicken 65 masala", "water bottle") keeps them */
  const k = [...new Set([...have.map((h) => bare(h.name)), ...SAID.keys()])].filter((w) => /\d/.test(w) || w.split(" ").some((x) => PACK.test(x))).sort((a, b) => b.length - a.length);
  const kept: string[] = []; let text = ` ${s.toLowerCase()} `;
  for (const w of k) if (` ${bare(text)} `.includes(` ${w} `)) { const re = new RegExp(`(?<=\\s)${w.replace(/ /g, "[^\\p{L}\\p{M}\\p{N}]+")}(?=[^\\p{L}\\p{M}\\p{N}]|$)`, "u"); if (re.test(text)) { text = text.replace(re, `§${String.fromCharCode(97 + kept.length)}`); kept.push(w); } }
  const toks = tokens(text).map((t) => (t.t === "word" && /^§[a-z]$/.test(t.w) ? { t: "word" as const, w: kept[t.w.charCodeAt(1) - 97] } : t));
  const out: Raw[] = []; let cur = blank();
  const first = toks.find((t) => t.t === "num" || t.t === "word")?.t === "num";      // "25 kg rice 10 kg onion": the amount comes first
  const flush = () => { if (cur.words.length) out.push(cur); cur = blank(); };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], a = toks[i + 1], b = toks[i + 2];
    if (t.t === "word") {
      if (first ? cur.words.length > 0 && (toks[i - 1]?.t !== "word") : (cur.n !== null || cur.money !== null) && cur.words.length > 0 && toks[i - 1]?.t !== "word") flush();
      cur.words.push(t.w); continue;
    }
    if (t.t === "rs" && a?.t === "num") { cur.money = a.n; cur.per = cur.per || toks[i - 1]?.t === "each" || (b?.t === "each"); i++; continue; }           // ₹400
    if (t.t === "each" && a?.t === "num") { const m = b?.t === "rs"; if (m || !b || b.t === "each" || b.t === "word" || b.t === "num") { cur.money = a.n; cur.per = true; i += m ? 2 : 1; continue; } }  // @ 40, at 40 rupees
    if (t.t === "num" && a?.t === "rs") { cur.money = t.n; if (toks[i - 1]?.t === "each" || b?.t === "each" || (toks[i - 1]?.t === "unit" && toks[i - 2]?.t !== "num")) cur.per = true; i++; continue; }  // 400 rupees
    if (t.t === "num" && a?.t === "each") { cur.money = t.n; cur.per = true; i++; if (toks[i + 1]?.t === "unit") i++; continue; }                        // 40 per kg
    if (t.t === "each") { cur.per = cur.per || cur.money !== null; if (a?.t === "unit") i++; continue; }                                              // ₹40 per kg
    if (t.t === "num") {
      if (a?.t === "pack") {
        if (first && cur.words.length) flush();
        cur.n = t.n; cur.pack = a.w; i++;
        const x = toks[i + 1]?.t === "x" || toks[i + 1]?.t === "each" ? 1 : 0, m = toks[i + 1 + x], v = toks[i + 2 + x];
        if (m?.t === "num" && v?.t === "unit") { cur.each = m.n; cur.eachUnit = v.u; i += 2 + x; }
        continue;
      }
      if (a?.t === "x" && b?.t === "num" && toks[i + 3]?.t === "unit") { if (first && cur.words.length) flush(); cur.n = t.n; cur.pack = "pack"; cur.each = b.n; cur.eachUnit = (toks[i + 3] as { u: string }).u; i += 3; continue; }  // 2 x 25 kg
      if (a?.t === "unit") {
        if (cur.pack && cur.n !== null && cur.each === null) { cur.each = t.n; cur.eachUnit = a.u; i++; continue; }          // 2 bags rice 25 kg
        if ((first && cur.words.length) || (cur.n !== null && cur.unit)) flush();
        if (cur.n !== null && !cur.unit && cur.words.length) cur.words.push(String(cur.n));                                    // a number that was part of the name
        cur.n = t.n; cur.unit = a.u; i++; continue;
      }
      if (first && cur.words.length && cur.n !== null) flush();
      if (cur.n === null) cur.n = t.n; else if (cur.money === null) cur.money = t.n;                                         // "tomato 10 kg 400": the second number is money
      continue;
    }
  }
  flush();
  return out;
}

const PACK_SAID = (w: string) => /sack|moot|mutai|moota|மூட்ட|bag|பேக்|பை/.test(w) ? "bag" : /pack|pkt|பாக்கெட்/.test(w) ? "packet" : /box|carton|petti|பெட்டி|பாக்ஸ்/.test(w) ? "box" : /tin|டின்/.test(w) ? "tin" : /bottle|பாட்டில்/.test(w) ? "bottle" : /can|கேன்/.test(w) ? "can" : /crate|case|கிரேட்/.test(w) ? "crate" : /bundle|kattu|கட்டு/.test(w) ? "bundle" : "pack";

function finish(r: Raw, have: Have[]): Line {
  const said = r.words.join(" "), f = find(said, have), own = f.id ? have.find((h) => h.id === f.id) : undefined;
  let unit = f.unit;
  /* a new thing nobody knows is kept in the unit it was said in */
  if (f.fresh) unit = r.pack && r.eachUnit ? (r.eachUnit === "dozen" || r.eachUnit === "tray" ? "pcs" : r.eachUnit) : r.unit ? (r.unit === "dozen" || r.unit === "tray" ? "pcs" : r.unit) : "pcs";
  let qty: number | null = null, packs: Line["packs"] = null;
  if (r.pack && r.n !== null) {
    const each = r.each !== null ? toUnit(r.each, r.eachUnit ?? unit, unit) : unit === "pcs" && !own?.pack_qty ? 1 : Number(own?.pack_qty) || null;
    packs = { n: r.n, word: PACK_SAID(r.pack), each };
    qty = each !== null ? round(r.n * each) : null;
    if (each === 1 && unit === "pcs") packs = null;
  } else if (r.n !== null) {
    const q = toUnit(r.n, r.unit ?? unit, unit);
    if (q !== null) qty = round(q);
    else if (!f.id) { unit = r.unit === "dozen" || r.unit === "tray" ? "pcs" : r.unit!; qty = toUnit(r.n, r.unit!, unit); }   // new here: the unit said wins over the list's
  }
  const cost = r.money === null ? null : r.per ? toCost(r, unit, packs) : qty ? round(r.money / qty, 4) : null;
  return { said, id: f.id, name: f.name, unit, category: f.category, qty, cost, packs, which: f.which, fresh: f.fresh, known: f.known };
}
/** "40 per kg" on an item kept in grams is 0.04 a gram; "per bag" is shared by what the bag holds */
function toCost(r: Raw, unit: string, packs: Line["packs"]): number | null {
  if (packs) return packs.each ? round(r.money! / packs.each, 4) : null;
  const one = toUnit(1, r.unit ?? unit, unit);
  return one ? round(r.money! / one, 4) : null;
}

/** What was typed, pasted or said, as lines. The same thing twice is one line, its amounts added. */
export function readPantry(text: string, have: Have[]): Line[] {
  const parts = text.slice(0, 8000).replace(/(\d),(?=\d{3}(?!\d))/g, "$1").split(/[\n\r;,]+|\s(?:and|மற்றும்|அப்புறம்|apram|appuram|plus|then)\s/i).map((s) => s.trim().replace(/^\d{1,3}[.)]\s+/, "")).filter(Boolean);
  const out: Line[] = [];
  for (const r of parts.flatMap((p) => stretch(p, have))) {
    const l = finish(r, have), same = out.find((o) => o.name === l.name && o.unit === l.unit && !l.which.length && !o.which.length);
    if (same) { same.qty = same.qty !== null || l.qty !== null ? round((same.qty ?? 0) + (l.qty ?? 0)) : null; same.cost = l.cost ?? same.cost; same.packs = null; } else out.push(l);
  }
  return out.slice(0, 200);
}

/** The person picked which rice it was: the line again, as that item (the amount turned into its unit). */
export function pickWhich(l: Line, pick: Line["which"][number], have: Have[]): Line {
  const f = find(pick.name, have), q = l.qty === null ? null : toUnit(l.qty, l.unit, f.unit);
  return { ...l, id: pick.id ?? f.id, name: f.name, unit: f.unit, category: f.category, known: f.known, qty: q ?? l.qty, which: [], fresh: false };
}

/** Is this number worth asking about? Said in words, or null. `usual`: what one purchase of it usually is, and its last price. */
export function oddOne(l: { qty: number | null; cost: number | null; unit: string }, usual?: { qty?: number | null; cost?: number | null; n?: number } | null): string | null {
  const q = Number(l.qty) || 0, c = Number(l.cost) || 0, uq = Number(usual?.qty) || 0, uc = Number(usual?.cost) || 0, f = (n: number) => String(round(n, 2));
  if (uq > 0 && (usual?.n ?? 2) >= 2 && q > uq * 4) return `${f(q)} ${l.unit}? You usually buy ${f(uq)}.`;
  if (uq > 0 && (usual?.n ?? 2) >= 2 && q > 0 && q < uq / 10) return `Only ${f(q)} ${l.unit}? You usually buy ${f(uq)}.`;
  if (!uq && q > (l.unit === "g" || l.unit === "ml" ? 50000 : l.unit === "pcs" ? 5000 : 500)) return `${f(q)} ${l.unit}? That is a lot.`;
  if (uc > 0 && c > uc * 2) return `₹${f(c)} a ${l.unit}? Last time it was ₹${f(uc)}.`;
  if (uc > 0 && c > 0 && c < uc / 2.5) return `₹${f(c)} a ${l.unit}? Last time it was ₹${f(uc)}.`;
  return null;
}

/** what a new item starts with */
export const starter = (l: Pick<Line, "known" | "unit" | "category" | "fresh">) => {
  const k = l.known, same = !!k && k.unit === l.unit, low = same ? k!.low : startLow(l.unit, l.category);
  return { low, full: same ? k!.full : low * 4, track: k?.level ? "level" : "exact", shelf: k?.shelf ?? null } as const;
};
