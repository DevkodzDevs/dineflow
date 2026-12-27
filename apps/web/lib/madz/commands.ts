/**
 * Madz's ears (2026-12-23, the owner: "double-tap the robot, it listens, and does what we say — join table 4 and 5, make
 * tables on a floor, is this bill paid, is this room clean, open this page, what is happening"). What a person said, as
 * one command the app knows how to carry out. Plain rules, no model: the everyday asks work without an AI key, cost
 * nothing, and answer at once. Anything these rules do not catch goes to the model (lib/madz/ai.ts), which can only pick
 * one of these same commands — never anything else.
 *
 * English, Tanglish and Tamil script (what the browser's Tamil speech recognition writes) are all understood.
 */

import type { PantryCmd } from "./pantry";
export type Screen = { path: string; name: string };
/** what Madz can press: the till's Send to kitchen, a kitchen ticket's Start / Food ready / Served, a table to take its order,
    Parcel, a dish on the till, any other button by its name, and back / scroll (lib/madz/press.ts) */
export type Press = "send" | "start" | "ready" | "serve" | "order" | "parcel" | "dish" | "tap" | "back" | "down" | "up";
/** The language Madz answers in: English, pure Tamil, or Tamil with the English words left in English (how people talk here). */
export type Lang = "en" | "ta" | "mix";
/** What the person picked (2026-12-24): one of those, or Auto — answer in the language the ask came in. */
export type ReplyPref = "auto" | Lang;
export const PREFS: ReplyPref[] = ["auto", "en", "ta", "mix"];
export const isPref = (v: unknown): v is ReplyPref => typeof v === "string" && (PREFS as string[]).includes(v);

/** The language an ask was said in: Tamil when it is in Tamil script or in Tanglish; otherwise English. */
const TANGLISH = /\b(irukka|irukaa|irukku|iruka|pannu|pannunga|panniten|aacha|aachu|aayiducha|aayiduchu|enna|epdi|eppadi|ippo|podu|vidu|kaattu|anuppu|sollu|theriyuma|aagala|illa|serthu|um|ah|aa|la|ku|nu|da|pa)\b/;
export const langOf = (said: string): "en" | "ta" =>
  /[\u0B80-\u0BFF]/.test(said) || (said.match(new RegExp(TANGLISH.source, "gi")) ?? []).length >= 2 || /\b(irukka|pannu|aacha|aayiducha|nadakuthu|anuppu|kaattu)\b/i.test(said) ? "ta" : "en";
/** The language of the answer: the person's pick, or on Auto the one they asked in — a Tamil ask gets Tamil the way it is
 *  spoken here (Mix), since that is how the asks come in. */
export const replyLang = (pref: ReplyPref, said: string): Lang => pref !== "auto" ? pref : langOf(said) === "ta" ? "mix" : "en";

/** The rest of the menu (2026-12-25: "go to Pulse" went to Assist, because only fifteen screens were known). */
const MORE: { path: string; name: string; words: RegExp }[] = [
  { path: "/pulse", name: "Pulse", words: /\b(pulse|waiting list|waitlist|queue)\b|பல்ஸ்|பல்சு?/ },
  { path: "/pulse/qr", name: "Join by QR", words: /\b(join by qr|queue qr)\b/ },
  { path: "/online-orders", name: "Online orders", words: /\b(online orders?|swiggy|zomato)\b|ஆன்லைன் ஆர்டர்/ },
  { path: "/online-orders/payouts", name: "Payouts", words: /\bpayouts?\b/ },
  { path: "/customers", name: "Customers", words: /\bcustomers?\b|கஸ்டமர்|வாடிக்கையாளர்/ },
  { path: "/kitchen/board", name: "Order board", words: /\border board\b|ஆர்டர் போர்ட/ },
  { path: "/invoices", name: "Invoices", words: /\binvoices?\b|இன்வாய்ஸ்/ },
  { path: "/inventory/leaks", name: "Leaks", words: /\b(stock leaks?|leaks)\b/ },
  { path: "/labour", name: "Labour", words: /\blabou?r\b/ },
  { path: "/proof", name: "Proof of business", words: /\bproof(?: of business)?\b/ },
  { path: "/neighbours", name: "Neighbours", words: /\bneighbou?rs\b/ },
  { path: "/channels", name: "Channels", words: /\bchannels\b/ },
  { path: "/tax", name: "Tax & GST", words: /\b(tax|gst)\b/ },
  { path: "/tomorrow", name: "Tomorrow", words: /\btomorrow\b/ },
  { path: "/scan", name: "Scan", words: /\bscan(?:ner)?\b|ஸ்கேன்/ },
  { path: "/facilities", name: "Facilities", words: /\bfacilit(?:y|ies)\b/ },
  { path: "/connections", name: "Connections", words: /\bconnections?\b/ },
  { path: "/intelligence", name: "Intelligence", words: /\bintelligence\b/ },
  { path: "/controls", name: "Cash & controls", words: /\b(cash (?:and |& )?controls?|cash ?up)\b/ },
  { path: "/audit", name: "Audit trail", words: /\b(audit trail|audit)\b/ },
  { path: "/frontdesk/night-audit", name: "Night audit", words: /\bnight audit\b|நைட் ஆடிட்/ },
  { path: "/live", name: "Live", words: /\blive (?:page|screen|board|view|floor)\b|\bopen live\b/ },
  { path: "/security", name: "Security", words: /\bsecurity\b/ },
  { path: "/chain", name: "Outlets", words: /\b(outlets|branches)\b/ },
  { path: "/payroll", name: "Payroll", words: /\b(payroll|salary|sambalam)\b|சம்பளம்/ },
  { path: "/expenses", name: "Expenses", words: /\b(expenses?|selavu)\b|செலவு/ },
  { path: "/tasks", name: "Checklists", words: /\bcheck ?lists?\b/ },
  { path: "/cleaning", name: "Cleaning", words: /\bcleaning (?:list|page|screen|board|menu)\b/ },
  { path: "/work-records", name: "Work records", words: /\bwork records?\b/ },
  { path: "/work", name: "Work", words: /\bwork (?:list|page|screen|board|menu)\b|\bopen work\b/ },
  { path: "/lock", name: "Display lock", words: /\bdisplay lock\b/ },
  { path: "/files", name: "File Manager", words: /\b(file manager|files)\b/ },
  { path: "/bar", name: "Bar", words: /\bbar\b/ },
  { path: "/corner", name: "Staff corner", words: /\b(staff corner|games)\b/ },
  { path: "/me", name: "My profile", words: /\b(my )?profile\b/ },
  { path: "/voice", name: "Feedback", words: /\b(feedback|complaints)\b/ },
  { path: "/help", name: "Help & support", words: /\b(help (?:and |& )?support|support)\b/ },
  { path: "/chat", name: "Chat", words: /\bchat\b|சாட்/ },
  { path: "/home", name: "My day", words: /\bmy day\b/ },
  { path: "/orders/phone", name: "Phone order", words: /\bphone orders?\b/ },
  { path: "/settings/printers", name: "Printers", words: /\bprinters?\b|பிரிண்டர்/ },
  { path: "/settings/screens", name: "Screens", words: /\b(?:settings screens|tv screens)\b/ },
  { path: "/settings/signage", name: "TV signage", words: /\bsignage\b/ },
  { path: "/qr/tables", name: "Table QR", words: /\btable qr\b/ },
  { path: "/qr/rooms", name: "Room QR", words: /\broom qr\b/ },
  { path: "/settings/booking-page", name: "Booking page", words: /\bbooking page\b/ },
  { path: "/settings/storefront", name: "Storefront", words: /\bstore ?front\b/ },
];
/** The screens Madz can open, and the words for each (English, Tanglish, Tamil script). */
export const SCREENS: { path: string; name: string; words: RegExp }[] = [
  { path: "/orders", name: "Orders", words: /\b(orders?|till|pos)\b|ஆர்டர்/ },
  { path: "/tables", name: "Tables", words: /\btables?\b|டேபிள்|மேசை/ },
  { path: "/kitchen", name: "Kitchen", words: /\b(kitchen|kot|samaiyal)\b|கிச்சன|சமையல/ },
  { path: "/billing", name: "Billing", words: /\b(billing|bills?|payments?)\b|பில்/ },
  { path: "/menu", name: "Menu", words: /\bmenu\b|மெனு/ },
  { path: "/inventory", name: "Pantry", words: /\b(inventory|stock|pantry)\b|ஸ்டாக்/ },
  { path: "/rooms", name: "Rooms", words: /\brooms?\b|ரூம்|அறை/ },
  { path: "/frontdesk", name: "Front desk", words: /\b(front ?desk|reception|check ?in)\b|ஃப்ரண்ட் டெஸ்க்|ரிசப்ஷன்/ },
  { path: "/housekeeping", name: "Room status", words: /\b(housekeeping|cleaning)\b|ஹவுஸ்கீப்பிங்/ },
  { path: "/reservations", name: "Reservations", words: /\b(reservations?|bookings?)\b|ரிசர்வேஷன்|புக்கிங்/ },
  { path: "/guests", name: "Guests", words: /\bguests?\b|விருந்தினர்|கெஸ்ட்/ },
  { path: "/reports", name: "Reports", words: /\breports?\b|ரிப்போர்ட்/ },
  { path: "/staff", name: "Staff", words: /\bstaff\b|ஸ்டாஃப்|ஊழியர்/ },
  { path: "/settings", name: "Settings", words: /\bsettings?\b|செட்டிங்/ },
  { path: "/dashboard", name: "Control room", words: /\b(dashboard|home|control room)\b|டாஷ்போர்டு|முகப்பு/ },
  ...MORE,
];
/** words that name no screen by themselves when another one is named: "Pulse menu", "orders page" */
const PLAIN = /^(?:menu|மெனு)$/;
/** the screen a sentence names: the longest name in it wins ("online orders" over "orders", "Pulse menu" is Pulse) */
export function screenIn(t: string): { path: string; name: string; at: string; more: boolean } | null {
  let best: { path: string; name: string; at: string; more: boolean } | null = null;
  for (const s of SCREENS) {
    const at = s.words.exec(t)?.[0]; if (!at) continue;
    if (!best || (PLAIN.test(best.at) && !PLAIN.test(at)) || (!PLAIN.test(at) && at.length > best.at.length)) best = { path: s.path, name: s.name, at, more: MORE.includes(s) };
  }
  return best;
}

export type Cmd =
  | { k: "go"; path: string; name: string }
  | { k: "create_tables"; count: number; zone: string; seats: number | null }
  | { k: "join_tables"; a: string; b: string }
  | { k: "bill"; no: number }
  | { k: "room"; no: string }
  | { k: "table"; name: string }
  /** press a button on the screen, the way a person would: the robot goes to it and presses it (lib/madz/press.ts) */
  | { k: "press"; what: Press; table?: string; order?: number; label?: string; items?: { name: string; qty: number }[] }
  | { k: "summary" }
  /** the pantry: opens the right sheet with what was said already in it, or answers how much there is (lib/madz/pantry.ts) */
  | PantryCmd
  | { k: "help" }
  /** a number said on its own ("102", "one zero two"): a room, a table or a bill — run.ts looks for each in turn */
  | { k: "number"; no: string }
  | { k: "thanks" }
  | { k: "unknown" };

/** Number words → digits, English, Tanglish and Tamil script, zero to twenty. */
const NUM: [RegExp, number][] = [
  [/\b(zero|ziro|jeero|nil)\b|ஜீரோ|பூஜ்ஜியம்|பூஜ்யம்/, 0],
  [/\b(one|onnu|ondru|oru)\b|ஒன்று|ஒன்னு|ஒரு/, 1], [/\b(two|rendu|irandu)\b|இரண்டு|ரெண்டு/, 2], [/\b(three|moonu|munu)\b|மூன்று|மூணு/, 3],
  [/\b(four|naalu|nalu|naangu)\b|நான்கு|நாலு/, 4], [/\b(five|anju|ainthu)\b|ஐந்து|அஞ்சு/, 5], [/\b(six|aaru)\b|ஆறு/, 6],
  [/\b(seven|ezhu|elu)\b|ஏழு/, 7], [/\b(eight|ettu)\b|எட்டு/, 8], [/\b(nine|onbathu|ombathu)\b|ஒன்பது/, 9], [/\b(ten|pathu)\b|பத்து/, 10],
  [/\beleven\b/, 11], [/\btwelve\b/, 12], [/\bfifteen\b/, 15], [/\btwenty\b|இருபது/, 20],
];
export function digits(text: string): string {
  let t = ` ${text} `;
  for (const [re, n] of NUM) t = t.replace(new RegExp(re.source, "g"), ` ${n} `);
  t = t.replace(/\s+/g, " ")
    // "one hundred and two" → 102, "two hundred" → 200
    .replace(/\b(\d) hundred(?: and)? (\d{1,2})\b/g, (_, h: string, r: string) => String(Number(h) * 100 + Number(r)))
    .replace(/\b(\d) hundred\b/g, (_, h: string) => String(Number(h) * 100))
    // a room said digit by digit, "one zero two" → 102 (three or more single digits in a row are one number)
    .replace(/\b\d(?: \d){2,}\b/g, (m) => m.replace(/ /g, ""));
  return t.trim();
}

/** Floor names: "first floor", "1st floor", "mudhal maadi", "முதல் மாடி", "terrace", "garden" → a zone name. */
const FLOORS: [RegExp, string][] = [
  [/\b(ground|keezh|kizh)\b|தரை|கீழ்/, "Ground floor"],
  [/\b(first|1st|mudhal|muthal)\b|முதல்/, "First floor"],
  [/\b(second|2nd|irandaam|randaam)\b|இரண்டாம்|இரண்டாவது|ரெண்டாவது/, "Second floor"],
  [/\b(third|3rd|moondraam)\b|மூன்றாம்|மூன்றாவது/, "Third floor"],
  [/\b(terrace|rooftop|roof|maadi mel)\b|மொட்டை மாடி|டெரஸ்/, "Terrace"],
  [/\b(garden|lawn|outdoor|outside)\b|தோட்டம்|கார்டன்/, "Garden"],
  [/\b(ac hall|ac)\b/, "AC hall"],
];
const title = (s: string) => s.replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 30);

function zoneOf(t: string): string | null {
  for (const [re, z] of FLOORS) if (re.test(t)) return z;
  // "on the patio", "in the family section", "in Hall B"
  const m = /\b(?:on|in|at|to)\s+(?:the\s+)?([a-z][a-z0-9 ]{1,24}?(?:\s+(?:floor|section|area|zone|hall))?)\s*$/.exec(t);
  if (m && !/\btables?\b/.test(m[1])) return title(m[1]);
  const f = /\b([a-z0-9]+)\s+(?:floor|section|zone)\b/.exec(t);
  return f ? title(`${f[1]} ${/section|zone/.test(t) ? "section" : "floor"}`) : null;
}

/** A table someone named: "table 4", "T4", "4", "டேபிள் 4". */
const tableRefs = (t: string): string[] => {
  const out: string[] = [];
  const re = /\b(?:table|t|டேபிள்)?\s*-?\s*(\d{1,3}[a-z]?)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) out.push(m[1].toUpperCase());
  return out;
};

const JOIN = /\b(join|merge|combine|club|serthu|serkka|sethu|joint)\b|சேர்|இணை|ஜாயின்|மெர்ஜ்/;
const MAKE = /\b(create|add|make|new|set ?up|podu|pottu|uruvaakku)\b|உருவாக்கு|க்ரியேட்|போடு|சேர்க்க|புதிய|ஆட்/;
export const GO = /\b(open|go|show|take me|navigate|po|poi|kaattu|kaatu|kattu|kaami|thira)\b|போ|காட்டு|திற|ஓபன்|செல்/;
const SUMMARY = /\b(what'?s happening|what is happening|what'?s going on|status|update|summary|overview|how (are|is) (we|things|it) (doing|going)|enna nadakuthu|enna nadakkudhu|nilavaram)\b|என்ன நடக்குது|என்ன நடக்கிறது|நிலவரம்|சுருக்கம்/;
const HELP = /^(help|hi|hello|hey|vanakkam|madz)\b|வணக்கம்|உதவி/;
/** Madz's name as the ears write it (2026-12-25: the owner's "Madz" came back as "Maths") */
const NAME = /\b(ma[dt]+[sz]|maths|madhs|mads|matz|max)\b|மேட்ஸ்|மாட்ஸ்|மேத்ஸ்|மாத்ஸ்|மேட்ச்/;
/** "and then?", "okay", "hmm": nothing to do, so Madz says what it can do instead of handing it to Assist */
const FILLER = /^(?:appuram|apram|aprom|aprm|then|next|ok|okay|hmm+|sari|seri|yes|yeah|aama|aamam|haan|ha|so)$|^(?:அப்புறம்|அப்றம்|சரி|ஆமா|ஆமாம்|ம்ம்+|ஓகே)$/;
const THANKS = /\b(thanks|thank you|thank u|thankyou|nandri|nanri|super|great|good job)\b|நன்றி|தேங்க்ஸ்|சூப்பர்/;
/** "is there any…", "how many…", "check" — a question about what is going on */
const ASKING = /\b(any|pending|how many|evlo|evvalavu|ethana|ethanai|ethavathu|ethachum|edhavadhu|irukka|iruka|irukaa|irukkaa|irukkaa|check(?! ?(?:in|out)\b))\b|எதாவது|ஏதாவது|இருக்கா|இருக்குதா|எத்தனை|எவ்வளவு|செக்/;
const BUSY = /\b(orders?|kots?|tickets?|bills?|unpaid)\b|ஆர்டர்|பில்/;
/** "see", "show me" in Tanglish and Tamil — enough, with a screen's name, to open it */
const SEE = /\b(paaru|paru|paakanum|pakanum|paakkanum|parkanum|paarkanum|see|view|kaatu|kaami|kaamii|kamikku|thirakku|thora)\b|பார்|பாக்க|காமி|காண்பி|தொற/;
const SEND = /\b(send|anuppu|anupu|fire|kot ?podu)\b|அனுப்பு|சென்ட்|அனுப்பி/;
const TO_KITCHEN = /\b(kitchen|kot|order)\b|கிச்சன|ஆர்டர்|சமையல/;
const SERVED = /\b(served|serve (?:it|pannu|panniten|pannitom|pannidu|done)|delivered|handed over|kuduthachu|koduthachu)\b|சர்வ் பண்ண|பரிமாறியாச்சு|சர்வ்ட்|கொடுத்தாச்சு/;
const READY = /\b(ready|pass(?! (?:me|us|him|her)\b)|serving)\b|ரெடி|பாஸ்|சர்விங்/;
const START = /\b(start(?: cooking)?|cook (?:it|this|pannu)|samaika|samaikka)\b|ஸ்டார்ட்|சமைக்க|சமைக்க ஆரம்பி/;

/** Which order or table a kitchen ask is about: "order 650", "#650", "T2", "table 2". */
function ticketRef(t: string): { table?: string; order?: number } {
  const o = /(?:\border|ஆர்டர்|#)\s*(?:no\.?|number|#)?\s*(\d{1,6})\b/.exec(t);
  if (o) return { order: Number(o[1]) };
  const tb = /(?:\btable|\bt|டேபிள்)\s*-?\s*(\d{1,3}[a-z]?)\b/.exec(t);
  return tb ? { table: tb[1].toUpperCase() } : {};
}

/** the words of an ask, small letters, numbers as digits; "hey Madz, …": the name and a greeting in front are not part of it */
export const clean = (said: string) => digits(said.toLowerCase().replace(/[.,!?।]/g, " ")).replace(new RegExp(`^(?:(?:hi|hello|hey|ok|okay)\\s+)?(?:${NAME.source})\\s*`), "").trim();

/** what was said without Madz's name in front, its numbers and full stops as they were ("2.5 kg") */
export const unnamed = (said: string) => said.replace(new RegExp(`^\\s*(?:(?:hi|hello|hey|ok|okay)[\\s,]+)?(?:${NAME.source})[\\s,.!]*`, "i"), "").trim();

/** What was said, as one command. */
export function parse(said: string): Cmd {
  if (!said.replace(/[.,!?।]/g, " ").trim()) return { k: "unknown" };
  const t = clean(said);
  if (!t || (NAME.test(t) && t.split(" ").length === 1) || FILLER.test(t)) return { k: "help" };
  if (THANKS.test(t) && t.split(" ").length <= 4 && !/\d/.test(t)) return { k: "thanks" };

  if (JOIN.test(t)) {
    const r = tableRefs(t);
    if (r.length >= 2 && r[0] !== r[1]) return { k: "join_tables", a: r[0], b: r[1] };
  }
  if (MAKE.test(t) && /\btables?\b|டேபிள்|மேசை/.test(t)) {
    const n = /\b(\d{1,2})\s*(?:new\s+)?(?:tables?|டேபிள்)/.exec(t) ?? /(?:tables?|டேபிள்)\D{0,12}(\d{1,2})\b/.exec(t);
    const seats = /\b(\d{1,2})\s*(?:seats?|seater|chairs?|pax|people|per table)\b|(?:seats?|seater)\s*(\d{1,2})/.exec(t);
    const count = n ? Number(n[1]) : 1;
    const zone = zoneOf(t.replace(/\b\d{1,2}\s*(seats?|seater|chairs?|pax|people)\b/g, ""));
    return { k: "create_tables", count, zone: zone ?? "Main", seats: seats ? Number(seats[1] ?? seats[2]) : null };
  }
  const bill = /(?:\bbill|பில்)\s*(?:no\.?|number|#)?\s*(\d{1,7})\b/.exec(t) ?? /#\s*(\d{1,7})\b.*\b(paid|bill)\b/.exec(t);
  if (bill) return { k: "bill", no: Number(bill[1]) };
  const room = /(?:\broom|ரூம்|அறை)\s*(?:no\.?|number|#)?\s*([a-z]?\d{1,4}[a-z]?)\b/.exec(t);
  if (room) return { k: "room", no: room[1].toUpperCase() };
  const screen = screenIn(t);
  if (screen && GO.test(t) && screen.at.includes(" ")) return { k: "go", path: screen.path, name: screen.name };   // "open order board", "show room qr": a name of two words is the screen
  if (SUMMARY.test(t)) return { k: "summary" };
  // "Order எதாவது இருக்கா check பண்ணு", "any pending orders?", "how many bills unpaid" — no number: how the house is doing
  if (ASKING.test(t) && BUSY.test(t) && !/\d/.test(t)) return { k: "summary" };
  // the buttons: "send to kitchen", "T2 ready", "order 650 served", "start T7" (before the screens: "kitchen" is also a screen)
  if (SEND.test(t) && TO_KITCHEN.test(t)) return { k: "press", what: "send" };
  if (SERVED.test(t)) return { k: "press", what: "serve", ...ticketRef(t) };
  if (READY.test(t) && !/\broom|ரூம்/.test(t)) return { k: "press", what: "ready", ...ticketRef(t) };
  if (START.test(t)) return { k: "press", what: "start", ...ticketRef(t) };
  // "table 7" on its own is a question about that table; "open tables" is the screen
  const oneTable = /(?:\btable|டேபிள்)\s*(\d{1,3}[a-z]?)\b/.exec(t);
  if (oneTable && !GO.test(t)) return { k: "table", name: oneTable[1].toUpperCase() };
  /* the newer names count without "open" only when nothing else is said: "payroll this month" may be a question for Assist */
  const short = screen && (screen.more ? !t.replace(screen.at, " ").replace(/\b(menu|page|screen|section|the|please|ku|ah)\b/g, " ").trim() : t.split(" ").length <= 3);
  if (screen && (GO.test(t) || SEE.test(t) || short)) return { k: "go", path: screen.path, name: screen.name };
  // a number on its own, "102", "102 enna", "check 205": run.ts finds whether it is a room, a table or a bill
  const bare = t.replace(new RegExp(ASKING.source, "g"), " ").replace(/\b(status|please|pls|enna|aachu|achu|sir|madam|nga|ah|aa|na|number|no)\b|என்ன|ஆச்சு/g, " ").replace(/\s+/g, " ").trim();
  if (/^#?\s?\d{1,5}[a-z]?$/.test(bare)) return { k: "number", no: bare.replace(/^#\s?/, "").toUpperCase() };
  if (HELP.test(t)) return { k: "help" };
  return { k: "unknown" };
}

/**
 * Is an overheard sentence meant for Madz? Asked only while the robot is about its day with the microphone still on (quiet for
 * ten seconds): people nearby are then talking to each other, and "I am ready" must not move a kitchen ticket. Its name always
 * counts. Without it: a button only when the table or order (or the kitchen) is said too, a screen only with "open", "show"…
 */
export function meantForMadz(said: string): boolean {
  if (NAME.test(said.toLowerCase())) return true;
  const c = parse(said);
  if (c.k === "press") return c.what === "send" || !!c.table || !!c.order;
  if (c.k === "go") return GO.test(said.toLowerCase());
  return c.k !== "unknown" && c.k !== "help" && c.k !== "thanks" && c.k !== "number";
}

/** Table names as people write them, compared loosely: "4", "T4", "Table 4", "t-4" are one table. */
export const tableKey = (name: string) => name.toUpperCase().replace(/^(TABLE|TBL|T)\s*-?\s*/, "").replace(/\s+/g, "");

/** The next free names for new tables, following the style the property already uses ("T7", "Table 7" or "7"). */
export function nextNames(existing: string[], count: number): string[] {
  const nums = existing.map((n) => /^(?:t|table\s*)?-?\s*(\d+)$/i.exec(n.trim())).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1]));
  const style = existing.filter((n) => /^t\s*-?\d+$/i.test(n.trim())).length >= existing.filter((n) => /^\d+$/.test(n.trim())).length
    ? (existing.some((n) => /^table\s/i.test(n)) && !existing.some((n) => /^t\d/i.test(n)) ? "Table " : "T") : "";
  const taken = new Set(existing.map(tableKey));
  const out: string[] = []; let n = nums.length ? Math.max(...nums) : 0;
  while (out.length < count) { n++; if (!taken.has(String(n))) out.push(`${style}${n}`); }
  return out;
}
