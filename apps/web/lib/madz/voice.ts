/**
 * Madz's voice (2026-12-23, the owner: "reply by voice, in the language I asked — Tamil, English, or both mixed, like a
 * person talks"). The browser's own speech: nothing to download, nothing sent anywhere, no key. It picks the most natural
 * voice the device has for the language (the "Natural" / "Online" / Google voices first, India first); a device with no
 * Tamil voice says the English answer instead, while the bubble still shows the Tamil one.
 *
 * Tamil and Mix are both said by the Tamil voice. While it speaks, `onProgress` says how far it has got (0–1), so the bubble
 * can light the words as they are said: from the voice's own word marks when it gives them, else from the time (many online
 * voices give none).
 *
 * Each device can turn the voice off (`df-madz-voice` = "off"); it is on unless turned off.
 */
import type { Lang } from "./commands";

const KEY = "df-madz-voice";
export const voiceOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const setVoice = (on: boolean) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* this visit only */ } if (!on) hush(); };

const can = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
export const hush = () => { try { if (can()) speechSynthesis.cancel(); } catch { /* none */ } };

/** the device's voices; some browsers fill the list a moment after the page loads */
function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((res) => {
    const t = window.setTimeout(() => res(speechSynthesis.getVoices()), 1200);
    speechSynthesis.addEventListener("voiceschanged", () => { window.clearTimeout(t); res(speechSynthesis.getVoices()); }, { once: true });
  });
}

/** how good a voice is for a language: -1 = not that language */
export function voiceScore(v: { name: string; lang: string; localService?: boolean }, lang: Lang): number {
  const l = v.lang.toLowerCase().replace("_", "-");
  if (!l.startsWith(lang === "en" ? "en" : "ta")) return -1;
  let n = 0;
  if (/natural|neural|online|premium|enhanced/i.test(v.name)) n += 4;
  if (/google/i.test(v.name)) n += 2;
  if (l === "en-in" || l === "ta-in") n += 2;
  if (v.localService === false) n += 1;
  return n;
}

/** what a voice should say: no symbols read out as symbols */
export function spoken(text: string, lang: Lang): string {
  return text
    .replace(/#\s?(\d)/g, (_, d: string) => `${lang === "en" ? "number" : "நம்பர்"} ${d}`)
    .replace(/\s+—\s+|\s+-\s+/g, ", ")
    .replace(/[“”"]/g, "")
    .trim();
}

/** Say it. Resolves true when it has finished, false at once when the device cannot speak or the voice is off. */
export async function speak(say: string, en: string, lang: Lang, onProgress?: (p: number) => void): Promise<boolean> {
  if (!can() || !voiceOn() || !say) return false;
  const all = await voices();
  const best = (l: Lang) => all.map((v) => [v, voiceScore(v, l)] as const).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1])[0]?.[0];
  let v = best(lang), text = say, as: Lang = lang;
  if (!v && lang !== "en") { v = best("en"); text = en; as = "en"; }
  hush();
  const line = spoken(text, as);
  await new Promise<void>((res) => {
    const u = new SpeechSynthesisUtterance(line);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = as === "en" ? "en-IN" : "ta-IN";
    u.rate = 1; u.pitch = 1.05;
    let marks = false, began = 0, tick = 0;
    const est = Math.max(900, line.length * (as === "en" ? 62 : 85));   // about how long it takes to say, when the voice gives no marks
    const done = () => { window.clearTimeout(t); window.clearInterval(tick); onProgress?.(1); res(); };
    const t = window.setTimeout(done, 15000);   // a voice that never says it has ended
    u.onstart = () => {
      began = performance.now();
      if (onProgress) tick = window.setInterval(() => { if (!marks) onProgress(Math.min(0.96, (performance.now() - began) / est)); }, 90);
    };
    u.onboundary = (e) => { if (e.name && e.name !== "word") return; marks = true; onProgress?.(Math.min(0.99, (e.charIndex + (e.charLength || 1)) / line.length)); };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  });
  return true;
}
