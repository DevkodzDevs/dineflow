/**
 * What was said, understood the way a colleague would (2026-12-25, the owner: "my pronunciation is not perfect; Tamil, English or
 * mixed, in any simple sentence, it must understand" — "go to Pulse menu" had gone to Assist). On top of the plain rules
 * (commands.ts `parse`), in this order:
 *
 *  1. asks about the screen in front of the person: take an order at a table, add dishes on the till, press a button by its
 *     name, back, scroll;
 *  2. `parse`, as before;
 *  3. words the ears misheard are put right — each unknown word is compared, by its sound, with the app's own words (Tamil
 *     letters are read as sounds too, so "பல்ஸ்" and "palse" are both Pulse) — and the sentence is read again;
 *  4. a screen's name in a short sentence that asks nothing is a wish to see it.
 *
 * What is still not understood goes on to the model and Assist. `parse` itself stays strict: it also decides whether something
 * typed into Assist is for Madz. `overheard` below decides for talk Madz catches while it roams.
 */
import { clean, GO, meantForMadz, parse, screenIn, unnamed, type Cmd } from "./commands";
import { pantryAsk } from "./pantry";

/* ── sounds ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
const TA: Record<string, string> = { "க": "k", "ங": "n", "ச": "s", "ஜ": "j", "ஞ": "n", "ட": "t", "ண": "n", "த": "t", "ந": "n", "ப": "p", "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "l", "ள": "l", "ற": "r", "ன": "n", "ஷ": "sh", "ஸ": "s", "ஹ": "h", "ஃ": "f",
  "அ": "a", "ஆ": "a", "இ": "i", "ஈ": "i", "உ": "u", "ஊ": "u", "எ": "e", "ஏ": "e", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au", "ா": "a", "ி": "i", "ீ": "i", "ு": "u", "ூ": "u", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au" };
const isTa = (s: string) => /[\u0B80-\u0BFF]/.test(s);
/** Tamil letters as English ones: "கிச்சன்" → "kissan", "ஃப்ரண்ட்" → "frant" */
export function latin(word: string): string {
  let out = ""; const s = [...word.normalize("NFC")];
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1] ?? "";
    if (c === "ஃ" && n === "ப") { out += "f"; i++; if (s[i + 1] === "்") i++; else if (!/[\u0BBE-\u0BCC]/.test(s[i + 1] ?? "")) out += "a"; continue; }
    if (c === "்") continue;
    const l = TA[c]; if (l === undefined) { if (/[a-z0-9]/i.test(c)) out += c; continue; }
    out += l; if (/[\u0B95-\u0BB9]/.test(c) && !/[\u0BBE-\u0BCD]/.test(n)) out += "a";
  }
  return out;
}
/** the bones of a word: its consonants, with the ones people swap made the same */
export function bones(word: string): string {
  const w = (isTa(word) ? latin(word) : word).toLowerCase().replace(/[^a-z]/g, "");
  const s = w.replace(/tch|ch|sh/g, "s").replace(/ph/g, "f").replace(/[tdkgbpj]h/g, (m) => m[0]).replace(/ng(?=$|[^aeiou])/g, "n").replace(/ck/g, "k")
    .replace(/c(?=[eiy])/g, "s").replace(/[cqg]/g, "k").replace(/x/g, "ks").replace(/[zj]/g, "s").replace(/d/g, "t").replace(/b/g, "p").replace(/w/g, "v");
  return (/^[aeiou]/.test(s) ? "a" : "") + s.replace(/(?!^)[hy]/g, "").replace(/[aeiou]/g, "").replace(/(.)\1+/g, "$1");
}
export function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
/** how alike two words sound, 0–1 */
export function alike(a: string, b: string): number {
  const x = (isTa(a) ? latin(a) : a).toLowerCase(), y = (isTa(b) ? latin(b) : b).toLowerCase();
  if (x === y) return 1;
  const letters = 1 - apart(x, y) / Math.max(x.length, y.length), p = bones(a), q = bones(b);
  if (!p || !q) return letters;
  const sound = 1 - apart(p, q) / Math.max(p.length, q.length);
  return letters * 0.5 + sound * 0.5;
}
/** the name in a list closest to what was said (dishes on the till, buttons on the screen), or null when none is close */
export function closest<T>(said: string, list: T[], nameOf: (x: T) => string, need = 0.62): T | null {
  const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean), A = words(said);
  if (!A.length) return null;
  let best: T | null = null, top = 0;
  for (const x of list) {
    const B = words(nameOf(x)); if (!B.length) continue;
    const got = A.map((a) => Math.max(...B.map((b) => alike(a, b)))), hit = got.filter((g) => g >= 0.6);
    const s = Math.max(alike(A.join(""), B.join("")), (hit.reduce((t, g) => t + g, 0) / A.length) * 0.94 + (hit.length / Math.max(A.length, B.length)) * 0.06);
    if (s > top) { top = s; best = x; }
  }
  return top >= need ? best : null;
}

/* ── the app's own words, and how they come back misheard ───────────────────────────────────────────────────────── */
const HEARD: Record<string, string[]> = {
  pulse: ["pulls", "pools", "pals", "palse", "puls", "plus"], billing: ["building", "bilding", "pilling"], kitchen: ["kichen", "chicken board", "kitchin"], menu: ["menoo", "manu", "venu"],
  pantry: ["pantri", "country"], reservation: [], reservations: [], customers: ["customer", "costumers"], invoices: ["invoice", "in voice"], reports: ["report", "repot"], orders: ["oders", "odars"], order: ["oder", "odar", "older"],
  tables: ["tebles", "tabels"], table: ["teble", "tabel", "taple", "tabla"], rooms: ["rums"], room: ["rum", "roam"], bill: ["pill", "bil"], staff: ["stuff", "staf"], settings: ["setting"], dashboard: ["dash board"], expenses: ["expense", "expensive"],
  payroll: ["pay roll"], inventory: ["inventry"], housekeeping: ["house keeping"], checklists: ["checklist", "check list"], facilities: ["facility"], neighbours: [], channels: [], connections: [], intelligence: [], security: [], outlets: ["outlet"],
  tomorrow: ["tomorow"], feedback: ["feed back"], online: [], night: [], audit: ["odit"], board: [], profile: [], printers: ["printer"], storefront: ["store front"], signage: [], payouts: ["pay outs"], labour: ["labor"], guests: ["guest", "guess"], tax: ["tacks"],
  open: ["ofen", "oppen", "opan"], show: ["sho"], send: ["sent", "sand"], ready: ["reddy", "redy"], served: ["surved"], join: ["joint"], clean: ["klean"], parcel: ["parsel", "partial"], happening: [], status: [],
};
const VOCAB = Object.keys(HEARD);
const KEEP = new Set(("a an the to of for on in at is are am be my me we you it this that and or please pls can could will now go see check want need take make add new give tell any all no yes ok okay hi hello hey do did done put press click back up down next "
  + "one two three four five six seven eight nine ten first second third floor paid free pay "
  + "pannu pannunga panna podu po poi ku la ah aa um da nga konjam irukka enna aachu achu kaattu kattu kaami anuppu edu venum vendum seri sari oru inda indha antha").split(" "));
/** each word that is not one of ours, put right when it sounds like one */
function repair(t: string): string {
  for (const w of VOCAB) for (const h of HEARD[w]) if (h.includes(" ")) t = t.replace(new RegExp(`\\b${h}\\b`, "g"), w);
  return t.split(" ").map((w) => {
    if (!w || /\d/.test(w) || KEEP.has(w) || w in HEARD) return w;
    const tamil = isTa(w); if (!tamil && w.length < 3) return w;
    if (!tamil) for (const k of VOCAB) if (HEARD[k].includes(w)) return k;
    /* the ending that says "to", "in" or "the" in Tamil is not part of the name */
    const forms = tamil ? [w, w.replace(/(ுக்கு|க்கு|ிக்கு|வுக்கு|ில்|ுல|ல|ஐ|ை|யை|ும்|ஆ|ா|ு)$/, "")] : [w, w.replace(/(ku|ukku|la|ah|ai|um)$/, "")];
    let best = "", top = 0;
    for (const f of forms) { if ((tamil ? latin(f) : f).length < 3) continue; for (const k of VOCAB) { const s = alike(f, k); if (s > top) { top = s; best = k; } } }
    return top >= (tamil ? 0.74 : 0.8) ? best : w;
  }).join(" ");
}

/* ── the screen in front ────────────────────────────────────────────────────────────────────────────────────────── */
const ASKS = /\b(which|why|how|what|who|whom|when|where|evlo|evvalavu|enna|yen|epdi|eppadi|yaaru|yaar|ethana|ethanai|sold|most|best|total|compare|yesterday|nethu|last (?:week|month|year)|vs|irukka|iruka|aacha|aachu)\b|ஏன்|எப்படி|என்ன|எவ்வளவு|எத்தனை|யார்|எங்க|நேத்து|இருக்கா|ஆச்சா/;
const TAKE = /\b(take|taking|new|place|book|puthu|pudhu|podu|podanum|podunga|poda|edu|edunga|eduka|edukka|edukanum|edukkanum|eduthuko|start|create|make)\b|எடு|போடு|போட|புது|புதிய/;
const AN_ORDER = /\border\b|ஆர்டர/, KITCHEN = /\b(kitchen|kot|ready|served?|send|anuppu|cancel|delete|paid)\b|கிச்சன|சமையல|அனுப்பு|ரெடி|சர்வ/;
const PARCEL = /\b(parcel|take ?away)\b|பார்சல/;
const TABLE = /(?:\btable|\bt|டேபிள்\S*|மேசை\S*)\s*-?\s*(\d{1,3}[a-z]?)\b/, TABLE_AFTER = /\b(\d{1,3})\s*(?:-?\s*(?:aam|am|vathu|th|வது|ஆம்))?\s*(?:table|டேபிள்|மேசை)/;
const PUT = /\b(add|put|give|podu|podunga|serthuko|sethuko|serthu|sethu|vai|venum|vendum|order|kudu|kudunga)\b|சேர்\S*|போடு\S*|வேணும்|குடு\S*|ஆட்\b|பண்ணு\S*|\b(?:pannu|pannunga|please|pls|the|some|more|innum|oru|um|ah|a)\b|இன்னும்/g;

/** "two chicken biryani and one coffee" → the dishes and how many of each */
export function dishesIn(t: string): { name: string; qty: number }[] {
  return t.split(/\s*(?:,|&|\band\b|\bplus\b|அப்புறம்|\bapram\b|(?<=[a-z\u0B80-\u0BFF]) (?=\d))\s*/).flatMap((part) => {
    const n = /(?:^|\s)(\d{1,2})(?:\s|$)/.exec(part), name = part.replace(/(?:^|\s)\d{1,2}(?=\s|$)/g, " ").replace(PUT, " ").replace(/\b(plates?|nos?|x)\b|பிளேட்/g, " ").replace(/\s+/g, " ").trim();
    return name.length >= 2 ? [{ name, qty: Math.min(20, Math.max(1, n ? Number(n[1]) : 1)) }] : [];
  }).slice(0, 6);
}

function here(t: string): Cmd | null {
  if (/^(?:please )?(?:go )?(?:back|previous)(?: page| screen)?$|^(?:pinnadi|thirumbi) po$|^பின்னாடி(?: போ)?$|^திரும்பி போ$/.test(t)) return { k: "press", what: "back" };
  if (/^(?:scroll|move|page)? ?down$|^scroll(?: pannu)?$|^(?:keela|keezha|kizha) (?:po|poi|scroll)|^கீழ(?:ே)? (?:போ|ஸ்க்ரோல்)/.test(t)) return { k: "press", what: "down" };
  if (/^(?:scroll|move|page) up$|^(?:mela|mele) (?:po|poi|scroll)|^மேல(?:ே)? (?:போ|ஸ்க்ரோல்)/.test(t)) return { k: "press", what: "up" };
  // "press Print", "Print button ah click pannu"
  const b = /^(?:please )?(?:press|click|tap|hit|push)(?: on)?(?: the)? (.+?)(?: button)?$/.exec(t) ?? /^(.+?)(?: button)?(?: ah| ai| a)? (?:press|click|tap|amukku|azhuthu|aluthu|thattu)(?: pannu| pannunga)?$/.exec(t)
    ?? /^(.+?)(?: (?:பட்டன்\S*|button))? (?:அழுத்து\S*|அமுக்கு\S*|கிளிக்\S*|க்ளிக்\S*|பிரஸ்\S*|ப்ரஸ்\S*|click|press)(?: பண்ணு\S*)?$/.exec(t);
  if (b && !ASKS.test(t)) { const inner = parse(b[1]); return inner.k === "press" ? inner : { k: "press", what: "tap", label: b[1].trim().slice(0, 40) }; }
  if (!KITCHEN.test(t) && !ASKS.test(t)) {
    const tb = TABLE.exec(t) ?? TABLE_AFTER.exec(t), table = tb?.[1].toUpperCase();
    if (PARCEL.test(t) && (AN_ORDER.test(t) || TAKE.test(t) || t.split(" ").length <= 2)) return { k: "press", what: "parcel" };
    if (AN_ORDER.test(t) && TAKE.test(t) && !/(?:\border|ஆர்டர்)\s*(?:no\.?|number|#)?\s*\d/.test(t) && !/\bphone\b/.test(t)) return { k: "press", what: "order", ...(table ? { table } : {}) };
    if (table && AN_ORDER.test(t) && t.split(" ").length <= 5) return { k: "press", what: "order", table };
  }
  return null;
}

/** What was said, as one command; `path` is the screen it was said on. */
export function understand(said: string, path = ""): Cmd {
  const t = clean(said);
  if (!t) return parse(said);
  const near = here(t); if (near) return near;
  const store = pantryAsk(t, unnamed(said), path); if (store) return store;
  const plain = parse(said), till = path.startsWith("/orders/new");
  /* "Pulse menu", "palse menu": Menu only won because nothing else in the sentence was known */
  const other = plain.k === "go" && plain.path === "/menu" && /\S+ menu\b/.test(t);
  if (plain.k !== "unknown" && !other) return plain;
  const fixed = repair(t);
  if (fixed !== t) { const again = here(fixed) ?? parse(fixed); if (again.k !== "unknown" && again.k !== "help") return again; }
  if (plain.k !== "unknown") return plain;
  if (ASKS.test(t)) return plain;
  if (!/\d/.test(fixed) && fixed.split(" ").length <= 7) { const s = screenIn(fixed); if (s) return { k: "go", path: s.path, name: s.name }; }
  // on the till, a few words that are nothing else are dishes: the page looks for them on the menu (press.ts)
  if (till && t.split(" ").length <= 12) { const items = dishesIn(t); if (items.length) return { k: "press", what: "dish", items }; }
  return plain;
}

/**
 * Madz was roaming and caught this: is it for Madz? The strict rules first; then the same sentence with its misheard words put
 * right, but only a short one that names what to do and to what — "order 672 is redy", "parcel order edu", "expences kaatu" —
 * because people nearby also talk to each other ("I will be redy by five" moves no ticket).
 */
export function overheard(said: string, path = ""): boolean {
  if (meantForMadz(said)) return true;
  const t = clean(said); if (t.split(" ").length > 7) return false;
  const c = understand(said, path);
  if (c.k === "press") return c.what === "send" || c.what === "parcel" ? TAKE.test(t) || c.what === "send" : (c.what === "order" || c.what === "start" || c.what === "ready" || c.what === "serve") && !!(c.table || c.order);
  return c.k === "go" && GO.test(t);
}
