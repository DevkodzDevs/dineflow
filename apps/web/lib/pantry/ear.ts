/** The night's questions answered aloud (2026-12-27): while a question is on the screen the Pantry listens here, and Madz asks this
 *  first. "ஆமா" keeps the number, "10 தான்" changes it, anything else is an ordinary ask. The answers are saved by a tap. */
export type Heard = { yes: true } | { n: number } | { skip: true };
export type Said = { en: string; mix: string; ta: string };
let ear: ((h: Heard) => Said) | null = null;
export const listenHere = (f: (h: Heard) => Said) => { ear = f; return () => { if (ear === f) ear = null; }; };

const YES = /^(?:yes|yeah|yep|correct|right|ok|okay|aama?m?|aamaa?|aam|sari|seri|haan|ஆமா|ஆமாம்|ஆம்|சரி|கரெக்ட்|ஓகே)(?: (?:yes|right|correct|sir|sari|seri|correct ?ah iruk\w*|sariya iruk\w*|சரி|கரெக்ட்|தான்|சரிதான்|இருக்கு))*$/;
const SKIP = /^(?:skip|next|later|can'?t check|theriya(?:la|thu|adhu)|apram|தெரியல|தெரியாது|அப்புறம்|அடுத்தது)$/;
/** what an answer to "12 kg left. Right?" means, or null when it is no answer at all. `t` has its number words as digits already. */
export function answerIn(t: string): Heard | null {
  const s = t.toLowerCase().replace(/[!?।,]/g, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
  if (YES.test(s)) return { yes: true };
  if (SKIP.test(s)) return { skip: true };
  if (s.split(" ").length > 6) return null;
  const nums = s.match(/\d+(?:\.\d+)?/g);
  /* "it is not 12, it is 10": two numbers are a sentence to look at, not to guess */
  if (nums?.length === 1 && !/\b(room|table|bill|order)\b|டேபிள்|ரூம்|பில்|ஆர்டர்/.test(s)) return { n: Number(nums[0]) };
  if (/^(?:empty|finished|nothing|zero|illa|illai|kaali|theernthuduchu|காலி|இல்ல|இல்லை|தீர்ந்துடுச்சு|தீர்ந்திடுச்சு)$/.test(s)) return { n: 0 };
  return null;
}
export const pantryHears = (t: string): Said | null => { if (!ear) return null; const h = answerIn(t); return h ? ear(h) : null; };
