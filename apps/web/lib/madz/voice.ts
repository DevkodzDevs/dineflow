/**
 * Madz's voice (2026-12-23, the owner: "reply by voice, in the language I asked — Tamil, English, or both mixed, like a
 * person talks"; 2026-12-24: "no voice comes out — a good voice, like a real person"). Two voices, best first:
 *
 *  1. the real one: /api/madz/voice — one natural Tamil-and-English voice, the same on every device. On only when the server
 *     has its key (`cloudReady`, asked once: GET /api/madz); the words are sent to the voice service, nothing else.
 *  2. the device's own speech: nothing sent anywhere. It picks the most natural voice the device has for the language; a
 *     device with no Tamil voice says the English answer, while the bubble still shows the Tamil one.
 *
 * While it speaks, `onProgress` says how far it has got (0–1) so the bubble can pop each word as it is said: from the real
 * voice's own letter times, the device voice's word marks, or else the clock. On a phone sound has to be woken by the tap
 * first — lib/madz/sound.ts.
 *
 * Each device can turn the voice off (Settings → Appearance → Robot; `df-madz-voice` = "off"); it is on unless turned off.
 */
import type { Lang } from "./commands";
import { playClip, route, stopSound } from "./sound";
import { pieces, shownAt, spoken } from "./say";

/** how a line is said: done, news, something wrong, or on its way to press a button (the real voice acts it; lib/madz/eleven.ts) */
export type Mood = "ok" | "info" | "err" | "go";

const KEY = "df-madz-voice";
export const VOICE_EVENT = "df-madz-voice";
export const voiceOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const setVoice = (on: boolean) => {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* this visit only */ }
  if (!on) hush();
  try { window.dispatchEvent(new Event(VOICE_EVENT)); } catch { /* none */ }
};

const can = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
/** a new number each time Madz starts, or is told to stop, speaking: a clip that arrives late is then not played */
let turn = 0;
export const hush = () => { turn++; stopSound(); try { if (can()) speechSynthesis.cancel(); } catch { /* none */ } };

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
  if (/natural|neural|online|premium|enhanced|siri/i.test(v.name)) n += 4;
  if (/google/i.test(v.name)) n += 2;
  if (l === "en-in" || l === "ta-in") n += 2;
  if (v.localService === false) n += 1;
  if (/compact|espeak/i.test(v.name)) n -= 2;
  return Math.max(0, n);
}

/* ── the real voice ─────────────────────────────────────────────────────────────────────────────────────────────── */
let cloud = false, asked: Promise<boolean> | null = null, offAt = -1e9;
/** how long a "no" holds before the server is asked again (2026-12-25: the owner put the key and the plan right, and the open
    page went on with the robot voice and "open Safari", because a refusal held until a reload) */
export const AGAIN_MS = 60_000;
/** does this server have the real voice (and the ears)? A "no" — no key, or a refusal — holds for a minute, then it is asked again */
export const cloudReady = (): Promise<boolean> => {
  if (asked && !cloud && performance.now() - offAt > AGAIN_MS) asked = null;
  return (asked ??= fetch("/api/madz", { cache: "no-store" })
    .then(async (r) => { cloud = r.ok && !!((await r.json()) as { voice?: boolean }).voice; if (!cloud) offAt = performance.now(); return cloud; })
    .catch(() => { asked = null; return false; })).then(() => cloud);
};
/** is a voice of ours sounding now, or was it a moment ago? The ears ignore what they hear then */
let speaking = 0, quietAt = -1e9;
export const talkingNow = () => speaking > 0 || performance.now() - quietAt < 600;
type Clip = { bytes: ArrayBuffer; ends: number[] };
const kept = new Map<string, Clip>();   // the last few lines, so "Clean and free." is fetched once

/** how much of the line has been said at `t` seconds, from when each letter ends */
export function saidAt(ends: number[], t: number): number {
  if (!ends.length) return 0;
  let lo = 0, hi = ends.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ends[m] <= t + 0.06) lo = m + 1; else hi = m; }
  return lo / ends.length;
}

async function clipFor(line: string, lang: Lang, mood: Mood): Promise<Clip | null> {
  const key = `${lang}|${mood}|${line}`, have = kept.get(key);
  if (have) return have;
  const stop = new AbortController(), t = window.setTimeout(() => stop.abort(), 6000);   // slower than this: the device's voice instead
  try {
    const r = await fetch("/api/madz/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: line, lang, mood }), signal: stop.signal });
    if (r.status === 503 || r.status === 403) { cloud = false; offAt = performance.now(); }
    if (!r.ok) return null;
    const d = (await r.json()) as { audio?: string; ends?: number[] };
    if (!d.audio) return null;
    const bin = atob(d.audio), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const clip = { bytes: u8.buffer, ends: Array.isArray(d.ends) ? d.ends : [] };
    kept.set(key, clip); if (kept.size > 30) kept.delete(kept.keys().next().value as string);
    return clip;
  } catch { return null; } finally { window.clearTimeout(t); }
}

/** Say it. Resolves true when it has finished, false at once when the device cannot speak or the voice is off. */
export async function speak(say: string, en: string, lang: Lang, onProgress?: (p: number) => void, mood: Mood = "info"): Promise<boolean> {
  if (!voiceOn() || !say) return false;
  hush(); const mine = turn;
  speaking++;
  route("play");   // before the clip is fetched, so the phone is on its loudspeaker by the time it comes (2026-12-25)
  // finished, either voice: the sound is given back (lib/audioSession.ts), so the page leaves the lock screen
  try { return await sayWith(say, en, lang, mine, mood, onProgress); } finally { speaking--; quietAt = performance.now(); if (!speaking) route("done"); }
}

async function sayWith(say: string, en: string, lang: Lang, mine: number, mood: Mood, onProgress?: (p: number) => void): Promise<boolean> {
  if (await cloudReady()) {
    if (mine !== turn) return true;
    const said = pieces(say, lang), clip = await clipFor(spoken(say, lang), lang, mood);
    if (mine !== turn) return true;            // stopped, or something newer to say
    if (clip) {
      const ok = await playClip(clip.bytes.slice(0), (t) => { if (mine === turn) onProgress?.(shownAt(say, said, saidAt(clip.ends, t))); });
      if (ok) { if (mine === turn) onProgress?.(1); return true; }
    }
  }
  return deviceSpeak(say, en, lang, mine, onProgress);
}

async function deviceSpeak(say: string, en: string, lang: Lang, mine: number, onProgress?: (p: number) => void): Promise<boolean> {
  if (!can()) return false;
  const all = await voices();
  if (mine !== turn) return true;
  const best = (l: Lang) => all.map((v) => [v, voiceScore(v, l)] as const).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1])[0]?.[0];
  let v = best(lang), text = say, as: Lang = lang;
  if (!v && lang !== "en") { v = best("en"); text = en; as = "en"; }
  const line = spoken(text, as, true), said = pieces(text, as, true);   // in Tamil letters throughout: this voice cannot read English ones
  const tell = (p: number) => { if (mine === turn) onProgress?.(shownAt(text, said, p)); };
  route("play");
  const once = () => new Promise<boolean>((res) => {
    const u = new SpeechSynthesisUtterance(line);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = as === "en" ? "en-IN" : "ta-IN";
    u.rate = 0.95; u.pitch = 1.06;   // unhurried and close to the voice's own pitch: fast and high is what made it sound like a machine
    let marks = false, began = 0, tick = 0;
    const est = Math.max(900, line.length * (as === "en" ? 62 : 85));   // about how long it takes to say, when the voice gives no marks
    const done = (ok: boolean) => { window.clearTimeout(t); window.clearTimeout(stuck); window.clearInterval(tick); if (ok) tell(1); res(ok); };
    const t = window.setTimeout(() => done(true), 15000);                       // a voice that never says it has ended
    const stuck = window.setTimeout(() => { if (!began) done(false); }, 2500);   // one that never starts (iOS keeps a stuck queue until it is cleared)
    u.onstart = () => {
      began = performance.now();
      if (onProgress) tick = window.setInterval(() => { if (!marks) tell(Math.min(0.96, (performance.now() - began) / est)); }, 90);
    };
    u.onboundary = (e) => { if (e.name && e.name !== "word") return; marks = true; tell(Math.min(0.99, (e.charIndex + (e.charLength || 1)) / line.length)); };
    u.onend = () => done(true); u.onerror = () => done(began > 0 || mine !== turn);
    speechSynthesis.speak(u); try { speechSynthesis.resume(); } catch { /* none */ }
  });
  if (await once()) return true;
  if (mine !== turn) return true;
  try { speechSynthesis.cancel(); } catch { /* none */ }
  return once();
}
