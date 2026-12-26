/**
 * How Madz's answers are SAID (2026-12-24, the owner: "the pronunciation is very bad, I want it proper, like a normal
 * person"). The bubble shows "Bill 23 paid ஆயிடுச்சு, ₹1,240"; a voice handed exactly that reads symbols, spells numbers the
 * way a schoolbook does, and a phone's Tamil voice cannot read English letters at all. So every word is written out the way
 * people here say it before a voice sees it:
 *
 *  - a room, bill, order or table number in English, the way staff call it out: room 102 → "one zero two", #650 → "six fifty",
 *    T7 → "T seven";
 *  - money and counts in spoken Tamil: ₹1,240 → "ஆயிரத்தி இருநூத்தி நாப்பது ரூபாய்", 3 → "மூணு";
 *  - an English word with a Tamil ending as one Tamil word: "kitchen-க்கு" → "கிச்சனுக்கு", "ready-னு" → "ரெடின்னு";
 *  - for the device's own Tamil voice (`device`), every English word we use in Tamil letters: "paid" → "பெய்ட்".
 *
 * One shown word gives one said piece, so the words can pop in exactly as they are said (`shownAt`).
 */
import type { Lang } from "./commands";

/* ── numbers ────────────────────────────────────────────────────────────────────────────────────────────────────── */
const EN1 = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN10 = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const en99 = (n: number): string => n < 20 ? EN1[n] : EN10[Math.floor(n / 10)] + (n % 10 ? " " + EN1[n % 10] : "");

/** a number that is a name (a room, a bill, a table), the way it is called out: 23 → twenty three, 102 → one zero two, 650 → six fifty */
export function calledOut(d: string): string {
  if (!/^\d+$/.test(d)) return d;
  const n = Number(d);
  if (d.startsWith("0") || d.length > 4) return [...d].map((c) => EN1[Number(c)]).join(" ");
  if (n < 100) return en99(n);
  const head = Math.floor(n / 100), rest = n % 100;
  if (!rest) return head % 10 === 0 ? `${en99(head / 10)} thousand` : `${en99(head)} hundred`;
  return `${en99(head)} ${rest < 10 ? "zero " + EN1[rest] : en99(rest)}`;
}

const TA1 = ["பூஜ்ஜியம்", "ஒண்ணு", "ரெண்டு", "மூணு", "நாலு", "அஞ்சு", "ஆறு", "ஏழு", "எட்டு", "ஒம்போது", "பத்து", "பதினொண்ணு", "பன்னெண்டு", "பதிமூணு", "பதினாலு", "பதினஞ்சு", "பதினாறு", "பதினேழு", "பதினெட்டு", "பத்தொம்போது"];
const TA10 = ["", "", "இருபது", "முப்பது", "நாப்பது", "அம்பது", "அறுபது", "எழுபது", "எம்பது", "தொண்ணூறு"];
const TA10J = ["", "", "இருபத்தி", "முப்பத்தி", "நாப்பத்தி", "அம்பத்தி", "அறுபத்தி", "எழுபத்தி", "எம்பத்தி", "தொண்ணூத்தி"];
const TA100 = ["", "நூறு", "இருநூறு", "முந்நூறு", "நானூறு", "ஐநூறு", "அறுநூறு", "எழுநூறு", "எண்ணூறு", "தொள்ளாயிரம்"];
const TA100J = ["", "நூத்தி", "இருநூத்தி", "முந்நூத்தி", "நானூத்தி", "ஐநூத்தி", "அறுநூத்தி", "எழுநூத்தி", "எண்ணூத்தி", "தொள்ளாயிரத்தி"];
const TA1000 = ["", "ஆயிரம்", "ரெண்டாயிரம்", "மூவாயிரம்", "நாலாயிரம்", "ஐயாயிரம்", "ஆறாயிரம்", "ஏழாயிரம்", "எட்டாயிரம்", "ஒம்பதாயிரம்", "பத்தாயிரம்"];

/** a count or an amount in spoken Tamil, as people say it here: 1240 → ஆயிரத்தி இருநூத்தி நாப்பது */
export function tamilCount(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1e7) return String(n);
  if (n < 20) return TA1[n];
  if (n < 100) return n % 10 ? `${TA10J[Math.floor(n / 10)]} ${TA1[n % 10]}` : TA10[n / 10];
  if (n < 1000) return n % 100 ? `${TA100J[Math.floor(n / 100)]} ${tamilCount(n % 100)}` : TA100[n / 100];
  if (n < 1e5) {
    const k = Math.floor(n / 1000), rest = n % 1000, head = TA1000[k] ?? tamilCount(k).replace(/ு$/, "ாயிரம்");
    return rest ? `${head.replace(/ம்$/, "த்தி")} ${tamilCount(rest)}` : head;
  }
  const l = Math.floor(n / 1e5), rest = n % 1e5, head = `${l === 1 ? "ஒரு" : tamilCount(l)} லட்ச`;
  return rest ? `${head}த்தி ${tamilCount(rest)}` : `${head}ம்`;
}

/* ── the English words Madz uses, in Tamil letters ──────────────────────────────────────────────────────────────── */
const IN_TAMIL: Record<string, string> = {
  add: "ஆட்", allow: "அலவ்", app: "ஆப்", assist: "அசிஸ்ட்", bill: "பில்", bills: "பில்ஸ்", block: "ப்ளாக்", board: "போர்ட்", browser: "பிரவுசர்", busy: "பிசி", by: "பை",
  chrome: "க்ரோம்", clean: "க்ளீன்", cleaning: "க்ளீனிங்", cooking: "குக்கிங்", dashboard: "டேஷ்போர்ட்", dineflow: "டைன்ஃப்ளோ", dish: "டிஷ்", dishes: "டிஷ்ஷஸ்", double: "டபுள்",
  first: "ஃபர்ஸ்ட்", floor: "ஃப்ளோர்", free: "ஃப்ரீ", front: "ஃப்ரண்ட்", desk: "டெஸ்க்", ground: "க்ரவுண்ட்", guest: "கெஸ்ட்", inventory: "இன்வென்ட்ரி", iphone: "ஐஃபோன்", item: "ஐட்டம்", items: "ஐட்டம்ஸ்",
  join: "ஜாயின்", kitchen: "கிச்சன்", late: "லேட்", madz: "மேட்ஸ்", main: "மெயின்", maintenance: "மெயின்டனன்ஸ்", manager: "மேனேஜர்", menu: "மெனு", mic: "மைக்", move: "மூவ்", number: "நம்பர்",
  occupied: "ஆக்குபைட்", off: "ஆஃப்", on: "ஆன்", open: "ஓப்பன்", order: "ஆர்டர்", orders: "ஆர்டர்ஸ்", owner: "ஓனர்", paid: "பெய்ட்", pass: "பாஸ்", payment: "பேமென்ட்", pending: "பெண்டிங்", pick: "பிக்",
  ready: "ரெடி", repair: "ரிப்பேர்", reports: "ரிப்போர்ட்ஸ்", reservations: "ரிசர்வேஷன்ஸ்", reserve: "ரிசர்வ்", role: "ரோல்", room: "ரூம்", rooms: "ரூம்ஸ்", safari: "சஃபாரி", screen: "ஸ்க்ரீன்", seats: "சீட்ஸ்", second: "செகண்ட்",
  send: "செண்ட்", serve: "சர்வ்", served: "சர்வ்ட்", server: "சர்வர்", settings: "செட்டிங்ஸ்", staff: "ஸ்டாஃப்", start: "ஸ்டார்ட்", table: "டேபிள்", tables: "டேபிள்ஸ்", tap: "டாப்", task: "டாஸ்க்",
  terrace: "டெரஸ்", ticket: "டிக்கெட்", tickets: "டிக்கெட்ஸ்", till: "டில்", try: "ட்ரை", update: "அப்டேட்", void: "வாய்ட்", billing: "பில்லிங்", check: "செக்", out: "அவுட்",
  zero: "ஜீரோ", one: "ஒன்", two: "டூ", three: "த்ரீ", four: "ஃபோர்", five: "ஃபைவ்", six: "சிக்ஸ்", seven: "செவன்", eight: "எய்ட்", nine: "நைன்", ten: "டென்", eleven: "லெவன்", twelve: "ட்வெல்வ்", thirteen: "தர்ட்டீன்",
  fourteen: "ஃபோர்ட்டீன்", fifteen: "ஃபிஃப்டீன்", sixteen: "சிக்ஸ்டீன்", seventeen: "செவன்டீன்", eighteen: "எய்ட்டீன்", nineteen: "நைன்டீன்", twenty: "ட்வென்ட்டி", thirty: "தர்ட்டி", forty: "ஃபார்ட்டி", fifty: "ஃபிஃப்டி",
  sixty: "சிக்ஸ்ட்டி", seventy: "செவன்ட்டி", eighty: "எய்ட்டி", ninety: "நைன்ட்டி", hundred: "ஹண்ட்ரட்", thousand: "தௌசண்ட்",
  jan: "ஜனவரி", feb: "பிப்ரவரி", mar: "மார்ச்", apr: "ஏப்ரல்", may: "மே", jun: "ஜூன்", jul: "ஜூலை", aug: "ஆகஸ்ட்", sep: "செப்டம்பர்", sept: "செப்டம்பர்", oct: "அக்டோபர்", nov: "நவம்பர்", dec: "டிசம்பர்",
  am: "ஏ எம்", pm: "பி எம்",
};
const LETTER: Record<string, string> = Object.fromEntries("a ஏ,b பி,c சி,d டி,e ஈ,f எஃப்,g ஜி,h எச்,i ஐ,j ஜே,k கே,l எல்,m எம்,n என்,o ஓ,p பி,q க்யூ,r ஆர்,s எஸ்,t டி,u யூ,v வி,w டபிள்யூ,x எக்ஸ்,y வை,z இசட்".split(",").map((x) => x.split(" ") as [string, string]));

const SIGN: Record<string, string> = { "ஆ": "ா", "இ": "ி", "ஈ": "ீ", "உ": "ு", "ஊ": "ூ", "எ": "ெ", "ஏ": "ே", "ஐ": "ை", "ஒ": "ொ", "ஓ": "ோ" };
/** a word and its Tamil ending said as one: கிச்சன் + க்கு → கிச்சனுக்கு, சர்வர் + ஐ → சர்வரை, ரெடி + ஆ → ரெடியா */
export function joined(word: string, end: string): string {
  const v = SIGN[end[0]], bare = word.endsWith("்");
  if (v) return (bare ? word.slice(0, -1) : word + (/[ிீெேை]$/.test(word) ? "ய" : "வ")) + v + end.slice(1);
  if (bare && end.startsWith("க்")) return word.slice(0, -1) + "ு" + end;
  if (end.startsWith("னு")) return word + (bare ? "" : "ன்") + end;
  return word + end;
}

/* ── one shown word → what is said for it ───────────────────────────────────────────────────────────────────────── */
/** words after which a number is a name, not a count */
const NAMES_NEXT = /^(room|bill|order|table|number|அறை|பில்|ஆர்டர்|மேசை|டேபிள்|ரூம்|நம்பர்)$/i;
const EN_LONG: Record<string, string> = { min: "minutes", h: "hours", jan: "January", feb: "February", mar: "March", apr: "April", jun: "June", jul: "July", aug: "August", sep: "September", sept: "September", oct: "October", nov: "November", dec: "December" };

function latin(w: string, device: boolean): string {
  if (!device) return w;
  return IN_TAMIL[w.toLowerCase()] ?? (/^[A-Z]$/i.test(w) ? LETTER[w.toLowerCase()] : w);
}
/** English words written out for a number, for this voice */
const letters = (s: string, device: boolean) => s.split(" ").map((x) => latin(x, device)).join(" ");

function piece(raw: string, prev: string, lang: Lang, device: boolean): string {
  const m = /^([“”"'(]*)(.*?)([“”"').,;:!?…]*)$/su.exec(raw)!, tail = m[3].replace(/[“”"()']/g, "").replace(/;/g, "."), ta = lang !== "en";
  let w = m[2], end = "";
  if (!w || /^[—–-]$/.test(w)) return tail;
  const cut = /^(.*[A-Za-z0-9])-([\u0B80-\u0BFF].*)$/u.exec(w);   // an English word or a number with a Tamil ending
  if (cut) { w = cut[1]; end = cut[2]; }
  const named = NAMES_NEXT.test(prev), hash = w.startsWith("#");
  let said: string;
  let x: RegExpExecArray | null;
  if ((x = /^₹([\d,]+)(?:\.(\d{1,2}))?$/.exec(w))) {
    const n = Number(x[1].replace(/,/g, "")), p = Number(x[2] ?? 0);
    said = ta ? `${tamilCount(n)} ரூபாய்${p ? ` ${tamilCount(p)} பைசா` : ""}` : `${n}${p ? "." + x[2] : ""} rupees`;
    if (end) return joined(said, end) + tail;
  } else if ((x = /^#?(\d[\d,]*)$/.exec(w))) {
    const d = x[1].replace(/,/g, "");
    said = hash || named ? (lang === "ta" ? tamilCount(Number(d)) : lang === "mix" ? letters(calledOut(d), device) : d.length > 2 ? calledOut(d) : d) : ta ? tamilCount(Number(d)) : d;
    if (hash && !named) said = (lang === "en" ? "number " : latin("number", device) + " ") + said;
  } else if ((x = /^([A-Za-z]{1,2})-?(\d{1,4})$/.exec(w))) {            // a table's name: T7, AC12
    said = `${[...x[1].toUpperCase()].map((c) => latin(c, device)).join(" ")} ${lang === "ta" ? tamilCount(Number(x[2])) : letters(calledOut(x[2]), device && ta)}`;
  } else if (!ta) said = /^\d/.test(prev) ? EN_LONG[w.toLowerCase()] ?? w : EN_LONG[w.toLowerCase()] && /^[A-Z]/.test(w) ? EN_LONG[w.toLowerCase()] : w;
  else if (end && IN_TAMIL[w.toLowerCase()]) return joined(IN_TAMIL[w.toLowerCase()], end) + tail;
  else said = w.split("-").map((s) => latin(s, device)).join(" ");
  if (end) said = /[\u0B80-\u0BFF]$/.test(said) ? joined(said, end) : `${said}-${end}`;
  return said + tail;
}

/** What a voice should say for each shown word (same order; "" for a dash). `device`: the phone's own Tamil voice. */
export function pieces(text: string, lang: Lang, device = false): string[] {
  const words = text.trim().split(/\s+/);
  return words.map((w, i) => piece(w, (words[i - 1] ?? "").replace(/[.,;:!?…“”"]+$/u, ""), lang, device && lang !== "en"));
}
export const spoken = (text: string, lang: Lang, device = false): string => pieces(text, lang, device).filter(Boolean).join(" ").replace(/ ([.,!?…])/g, "$1");

/** The voice has said `p` (0–1) of the spoken line: how much of the shown line that is, so each word pops in as it is said. */
export function shownAt(text: string, said: string[], p: number): number {
  if (p >= 1) return 1;
  const words = text.trim().split(/\s+/), all = said.reduce((n, s) => n + s.length + 1, 0), shown = words.reduce((n, s) => n + s.length + 1, 0);
  let a = 0, b = 0;
  for (let i = 0; i < words.length; i++) {
    const next = a + (said[i]?.length ?? 0) + 1;
    if (next / all > p) return (b + ((p * all - a) / (next - a)) * (words[i].length + 1)) / shown;
    a = next; b += words[i].length + 1;
  }
  return 1;
}
