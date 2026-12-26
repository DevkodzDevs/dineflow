/**
 * What is said to Madz about the pantry (2026-12-27, Smart Pantry): "rice 25 kg came", "எல்லாம் வந்துடுச்சு", "tomorrow's order",
 * "stock check", "how much rice", "what should I buy", "why is oil low". Plain rules over the pantry's own word list, so a question
 * about anything else stays Assist's. Filling is all Madz does here: Save and Send are a person's tap.
 */
import { isPantryWord, measured, readPantry } from "@/lib/pantry/read";
import type { PantryAsk } from "@/lib/pantry/open";

export type PantryCmd = { k: "pantry"; what: PantryAsk["what"] | "stock" | "buy" | "why"; text?: string; item?: string };

const CAME = /\b(came|come in|arrived|received|delivered|bought|purchased|van(?:dh|th|d|t)(?:uchu|uduchu|iruchu|achu|hu|iruk\w*|huchu|huduchu|hiruk\w*)|vaan?g(?:inom|iyachu|inen|iten|iniom))\b|வந்து\S*|வந்த\S*|வந்தி\S*|வாங்கி\S*/;
const ALL = /\b(all|everything|ellam|ellaam|goods|delivery|sarakku|saamaan|saman)\b|எல்லாம்|எல்லாமே|சரக்கு|சாமான்|பொருள்/;
const PUT = /\b(add|put|enter|podu|podunga|serthuko|sethuko|serthu|sethu)\b|சேர்\S*|போடு\S*|ஆட்\b/;
const STOCK = /\b(stock|pantry|inventory)\b|ஸ்டாக்|சரக்கு/;
const NEXT = /\b(tomorrow'?s?|naal?ai(?:kku|ku)?|nalaiku|naalaikku)\b|நாளை\S*/, ORDER = /\border\b|ஆர்டர்/;
const BUY = /\b(what (?:should|do|must|all)?\s*(?:i|we|to)?\s*(?:need to |have to )?(?:buy|order|purchase)|what to buy|enna (?:vaan?ganum|vaan?gan?um|order pannanum|vaanga)|(?:buying|shopping) list)\b|என்ன வாங்க\S*|என்ன ஆர்டர்/;
const CHECK = /\b(?:stock|pantry|inventory) ?(?:check|count|tally)(?! ?(?:in|out))\b|\b(?:check|count) (?:the )?(?:stock|pantry)\b|\bstock (?:ah )?(?:check|count) pannu\b|ஸ்டாக் (?:செக்|எண்)\S*/;
const HOW = /\b(how much|how many|evlo|evvalavu|evalavu|left|balance|baaki|meethi|irukka|iruka|irukku|is there|do we have)\b|எவ்வளவு|எவ்ளோ|இருக்கா|இருக்கு|மீதி|பாக்கி/;
const WHY = /\b(why|yen|en)\b|ஏன்/, LOW = /\b(low|less|short|missing|gone|finish(?:ed)?|kammi|kuraiyuthu|korayudhu|theernthu\w*|kaali|over)\b|கம்மி|குறை\S*|தீர்ந்\S*|காலி/;
/** a sentence about a table, a room or the till is not about the pantry */
const ELSEWHERE = /\b(room|table|kitchen|parcel|kot|bill|guest|sales?|earn\w*|profit)\b|ரூம்|டேபிள்|மேசை|கிச்சன|பில்|அறை/;
/** …and a question with these in it is about money or a day, which is Assist's */
const MONEY = /\b(sold|cost|price|rate|today|yesterday|week|month)\b|விலை|நேத்து/;
const FILL = /\b(how much|how many|evlo|evvalavu|evalavu|left|balance|baaki|meethi|irukka|iruka|irukku|is there|there|do we have|have|we|why|yen|en|is|are|the|of|in|our|now|ippo|stock|pantry|inventory|low|less|short|missing|gone|finish(?:ed)?|kammi|kuraiyuthu|korayudhu|theernthu\w*|kaali|over|so|la|ah|aa|any|still|does|do|much|check|please|got)\b|எவ்வளவு|எவ்ளோ|இருக்கா|இருக்கு|மீதி|பாக்கி|ஏன்|கம்மி\S*|குறை\S*|தீர்ந்\S*|காலி\S*|ஸ்டாக்\S*|இப்போ|இன்னும்/g;

/** `t`: the cleaned words (commands.ts); `raw`: as they were said, without Madz's name; `till`: the person is taking an order */
export function pantryAsk(t: string, raw: string, path = ""): PantryCmd | null {
  const till = path.startsWith("/orders/new"), here = path === "/inventory";
  if (BUY.test(t)) return { k: "pantry", what: "buy" };
  if (NEXT.test(t) && ORDER.test(t) && !/\d/.test(t) && !ELSEWHERE.test(t)) return { k: "pantry", what: "order" };
  if (CHECK.test(t)) return { k: "pantry", what: "check" };
  if (!ELSEWHERE.test(t)) {
    if (CAME.test(t) && ALL.test(t) && !/\d/.test(t) && !ORDER.test(t)) return { k: "pantry", what: "arrived" };
    /* an amount of something the list knows, or an amount with its measure and "came" */
    if (/\d/.test(t) || measured(raw)) {
      const lines = readPantry(raw, []), came = CAME.test(t), m = measured(raw);
      if (lines.length && lines.every((l) => l.known || (m && (came || here))) && lines.some((l) => l.qty !== null || l.packs)) {
        if (came) return { k: "pantry", what: "came", text: raw };
        if (!till && !HOW.test(t.replace(/இருக்கு|\birukku\b|\bleft\b/, "")) && (here || STOCK.test(t) || (m === "weight" && (PUT.test(t) || t.split(" ").length <= 6)))) return { k: "pantry", what: "add", text: raw };
      }
    }
    if (/\d/.test(t) || MONEY.test(t)) return null;
    const item = t.replace(FILL, " ").replace(/\s+/g, " ").trim(), known = !!item && item.split(" ").length <= 3 && isPantryWord(item);
    if (known && WHY.test(t) && LOW.test(t)) return { k: "pantry", what: "why", item };
    if (known && (HOW.test(t) || STOCK.test(t))) return { k: "pantry", what: "stock", item };
  }
  return null;
}
