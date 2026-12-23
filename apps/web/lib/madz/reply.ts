/**
 * The language Madz answers in, for this device (2026-12-24, the owner: "a reply-language setting — English, Tamil, Mixed
 * Tamil-English, or Auto"). Picked in the bubble's language pill or in Settings → Appearance → Robot; both write here and
 * both follow each other through `REPLY_EVENT`. Auto (the default) answers in the language of the ask.
 *
 * The microphone follows it too: English listens in English; Tamil and Mix listen in Tamil (the browser writes what it
 * hears in Tamil script, English words included); Auto listens in the app's own language.
 */
import { LANG_COOKIE, readLang, scriptOf } from "@/lib/say";
import { isPref, type Lang, type ReplyPref } from "./commands";

export const REPLY_KEY = "df-madz-reply";
export const REPLY_EVENT = "df-madz-reply";

export const REPLY_LABEL: Record<ReplyPref, { short: string; long: string; aria: string }> = {
  auto: { short: "Auto", long: "Auto", aria: "Answer in the language I ask in" },
  en: { short: "EN", long: "English", aria: "Answer in English" },
  ta: { short: "தமிழ்", long: "தமிழ்", aria: "தமிழில் பதில் சொல்லு" },
  mix: { short: "Mix", long: "Tamil + English", aria: "Answer in Tamil and English mixed" },
};

export function readReply(): ReplyPref {
  try { const v = localStorage.getItem(REPLY_KEY); if (isPref(v)) return v; } catch { /* no storage */ }
  return "auto";
}
export function setReply(p: ReplyPref) {
  try { localStorage.setItem(REPLY_KEY, p); } catch { /* this visit only */ }
  try { window.dispatchEvent(new CustomEvent(REPLY_EVENT, { detail: p })); } catch { /* none */ }
}

/** the app's own language, as a script: Tamil or English */
export function appScript(): "en" | "ta" {
  if (typeof document === "undefined") return "en";
  const c = document.cookie.split("; ").find((x) => x.startsWith(LANG_COOKIE + "="))?.split("=")[1];
  return scriptOf(readLang(c ? decodeURIComponent(c) : null)) === "ta" ? "ta" : "en";
}
/** the language the microphone listens in */
export const micOf = (p: ReplyPref): "en" | "ta" => p === "en" ? "en" : p === "auto" ? appScript() : "ta";
/** the language of Madz's own words in the bubble (prompts, "I didn't catch that") before an answer has come back */
export const uiOf = (p: ReplyPref): Lang => p !== "auto" ? p : appScript() === "ta" ? "mix" : "en";
