/**
 * The food (look, T2): the mock's empty plate and seven dishes (symbols #plate #f-biryani #f-dosa #f-jamun #f-soda #f-parotta
 * #f-paneer #f-c65), each a self-contained 120 × 120 SVG document. The mock's `<use href="#plate"/>` is the plate's shapes written
 * into the dish; the one shared gradient (`silver`) is a per-piece id.
 *
 * `plateFor(name, category)` picks a drawn dish for a menu item that has no photo: a keyword table first, then a stable hash of the
 * name, so a dish gets the same plate on every phone and on every visit. Never imported by the page chunk.
 */
import { linear, piece, type Piece } from "./svg";

const silver = (p: string) => linear(`${p}-silver`, [[0, "#f4f7fa"], [1, "#a9b4bf"]]);

const PLATE = `<ellipse cx="60" cy="72" rx="54" ry="38" fill="#e8e2d6"/><ellipse cx="60" cy="68" rx="54" ry="38" fill="#fff"/>
<ellipse cx="60" cy="68" rx="38" ry="26" fill="#f6f2ea"/>`;

const BOX: readonly [number, number, number, number] = [0, 0, 120, 120];

/** The empty plate. */
export const plate = (): Piece => piece("plate", BOX, PLATE);

export const DISHES = ["biryani", "dosa", "jamun", "soda", "parotta", "paneer", "c65"] as const;
export type Dish = (typeof DISHES)[number];

const BODY: Record<Dish, string> = {
  biryani: `${PLATE}
<path d="M22 70 Q30 30 60 28 Q92 30 98 70 Q60 84 22 70 Z" fill="#f2a93b"/>
<path d="M30 64 Q40 40 60 38 Q80 40 90 64 Q60 74 30 64Z" fill="#ffd36b"/>
<g fill="#fff3c4"><circle cx="44" cy="52" r="2.5"/><circle cx="56" cy="46" r="2.5"/><circle cx="70" cy="50" r="2.5"/><circle cx="80" cy="60" r="2.5"/><circle cx="50" cy="62" r="2.5"/><circle cx="64" cy="60" r="2.5"/></g>
<g fill="#e2561b"><circle cx="40" cy="60" r="2.5"/><circle cx="74" cy="44" r="2.5"/><circle cx="60" cy="54" r="2.5"/></g>
<ellipse cx="72" cy="40" rx="10" ry="8" fill="#fff"/><circle cx="72" cy="40" r="5" fill="#ffb703"/>
<path d="M38 40 q8 -12 18 -6 q-10 2 -18 6z" fill="#3fa34d"/>`,
  dosa: `${PLATE}
<path d="M10 82 L104 40 Q114 44 108 54 L20 92 Q8 92 10 82Z" fill="#e7a33d"/>
<path d="M14 84 L102 44" stroke="#b86e18" stroke-width="3" opacity=".6"/>
<path d="M30 80 l6 -3 M50 71 l6 -3 M70 62 l6 -3" stroke="#a65d12" stroke-width="3" stroke-linecap="round"/>
<ellipse cx="34" cy="96" rx="12" ry="6" fill="#f4f0e4" stroke="#ddd"/><ellipse cx="62" cy="98" rx="12" ry="6" fill="#e86a2b"/><ellipse cx="90" cy="92" rx="12" ry="6" fill="#7cb342"/>`,
  jamun: `<defs>${silver("jamun")}</defs>
<ellipse cx="60" cy="78" rx="46" ry="26" fill="#c9cfd6"/><path d="M14 66 Q60 120 106 66 Z" fill="url(#jamun-silver)"/>
<ellipse cx="60" cy="66" rx="46" ry="16" fill="#c77a1f"/>
<circle cx="44" cy="58" r="15" fill="#6b2e10"/><circle cx="74" cy="56" r="15" fill="#7a3512"/><circle cx="60" cy="68" r="14" fill="#5c260c"/>
<circle cx="39" cy="52" r="4" fill="#fff" opacity=".45"/><circle cx="69" cy="50" r="4" fill="#fff" opacity=".45"/><circle cx="55" cy="62" r="3.5" fill="#fff" opacity=".4"/>`,
  soda: `<ellipse cx="60" cy="108" rx="26" ry="6" fill="#000" opacity=".12"/>
<path d="M36 22 L44 106 H76 L84 22 Z" fill="#d9fbe0" opacity=".9" stroke="#9adbb0" stroke-width="3"/>
<path d="M40 46 L45 102 H75 L80 46 Z" fill="#b5f0a8"/>
<g fill="#fff"><circle cx="52" cy="80" r="3"/><circle cx="66" cy="66" r="2.5"/><circle cx="60" cy="92" r="2"/><circle cx="70" cy="86" r="3"/><circle cx="54" cy="58" r="2"/></g>
<circle cx="80" cy="26" r="16" fill="#a3e635" stroke="#65a30d" stroke-width="3"/><path d="M80 12 V40 M66 26 H94 M70 16 L90 36 M90 16 L70 36" stroke="#ecfccb" stroke-width="2"/>
<path d="M58 6 L64 70" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>`,
  parotta: `${PLATE}
<ellipse cx="60" cy="64" rx="40" ry="26" fill="#e9b45a"/>
<path d="M60 64 m-6 0 a6 4 0 1 1 12 0 a12 8 0 1 1 -24 0 a18 12 0 1 1 36 0 a24 16 0 1 1 -48 0 a30 20 0 1 1 60 0" stroke="#b8782a" stroke-width="3" fill="none"/>
<path d="M34 56 l6 3 M80 74 l6 -2 M70 48 l4 4" stroke="#8a5216" stroke-width="3" stroke-linecap="round"/>`,
  paneer: `<defs>${silver("paneer")}</defs>
<ellipse cx="60" cy="80" rx="48" ry="26" fill="#c9cfd6"/><path d="M12 66 Q60 124 108 66 Z" fill="url(#paneer-silver)"/>
<ellipse cx="60" cy="66" rx="48" ry="18" fill="#e8611c"/>
<ellipse cx="60" cy="64" rx="40" ry="13" fill="#f47c2c"/>
<g fill="#fff6e6" stroke="#f0d9b5"><rect x="38" y="56" width="13" height="11" rx="2"/><rect x="58" y="52" width="13" height="11" rx="2"/><rect x="74" y="60" width="13" height="11" rx="2"/><rect x="50" y="66" width="12" height="9" rx="2"/></g>
<path d="M30 64 q14 -8 26 0 q14 8 30 -2" stroke="#fff" stroke-width="4" fill="none" opacity=".8" stroke-linecap="round"/>
<path d="M70 46 q6 -6 12 -2 q-6 0 -12 2z" fill="#3fa34d"/>`,
  c65: `${PLATE}
<g fill="#c8281b"><circle cx="44" cy="62" r="12"/><circle cx="62" cy="54" r="13"/><circle cx="78" cy="66" r="12"/><circle cx="56" cy="72" r="12"/><circle cx="70" cy="76" r="10"/></g>
<g fill="#e2442f"><circle cx="40" cy="58" r="5"/><circle cx="58" cy="50" r="5"/><circle cx="76" cy="62" r="4"/></g>
<ellipse cx="86" cy="46" rx="12" ry="7" fill="none" stroke="#f5d0fe" stroke-width="3"/>
<path d="M28 76 q8 -14 20 -4 z" fill="#fde047" stroke="#ca8a04" stroke-width="2"/>
<path d="M48 44 q6 -10 14 -6" stroke="#3fa34d" stroke-width="4" fill="none" stroke-linecap="round"/>`,
};

/** One dish, drawn on its plate (or in its bowl or glass). Natural size 120 × 120. */
export const dish = (d: Dish): Piece => piece(d, BOX, BODY[d]);

/** Every finished food piece, so tests (and the harness) can walk them. */
export const ART = {
  plate: plate(),
  biryani: dish("biryani"), dosa: dish("dosa"), jamun: dish("jamun"), soda: dish("soda"),
  parotta: dish("parotta"), paneer: dish("paneer"), c65: dish("c65"),
} satisfies Record<string, Piece>;

/* ───────── which dish for a menu item ───────── */

/** In priority order: the first row with a word the item has wins. Whole words (an "s" on the end is ignored). */
const WORDS: readonly (readonly [Dish, readonly string[]])[] = [
  ["biryani", ["biryani", "briyani", "rice", "pulao", "pulav", "meal", "meals", "thali", "khichdi", "bisibelebath"]],
  ["dosa", ["dosa", "dosai", "idli", "idly", "uttapam", "uthappam", "vada", "vadai", "pongal", "upma", "appam", "puttu", "poori"]],
  ["jamun", ["jamun", "gulab", "halwa", "laddu", "ladoo", "payasam", "kheer", "rasgulla", "jalebi", "sweet", "dessert", "kulfi", "ice", "cake", "brownie", "pudding", "mysore", "barfi", "burfi", "kesari"]],
  ["soda", ["soda", "lassi", "juice", "tea", "chai", "coffee", "shake", "milkshake", "mojito", "lime", "lemonade", "drink", "beverage", "water", "cola", "buttermilk", "badam", "smoothie", "mocktail"]],
  ["parotta", ["parotta", "paratha", "parantha", "roti", "chapati", "chapathi", "naan", "kulcha", "bhatura", "bread", "phulka"]],
  ["c65", ["65", "tandoori", "fry", "fried", "tikka", "kebab", "kabab", "pakora", "pakoda", "bajji", "bhaji", "manchurian", "cutlet", "nugget", "finger", "wing", "starter", "lollipop", "samosa", "roll", "crispy", "chilli", "chilly"]],
  ["paneer", ["paneer", "curry", "gravy", "masala", "dal", "dhal", "sambar", "kurma", "korma", "sabzi", "palak", "chettinad", "makhani", "main"]],
];

const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

/** FNV-1a over the lower-cased name — the same number on every phone and every run. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/**
 * The drawn dish for a menu item. Pure: the name's words are looked up in the table first (the name decides before the category does),
 * then the category's words, then a stable hash of the name picks one of the seven — so the answer never changes between runs.
 */
export function plateFor(name: string, category?: string | null): Dish {
  for (const text of [name, category ?? ""]) {
    const have = new Set(words(text));
    if (have.size === 0) continue;
    for (const [d, list] of WORDS) if (list.some((w) => have.has(w))) return d;
  }
  return DISHES[hash(name.trim().toLowerCase()) % DISHES.length];
}
