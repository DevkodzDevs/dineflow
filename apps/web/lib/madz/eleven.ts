import "server-only";
import type { Lang } from "./commands";

/**
 * Madz's real voice and its second pair of ears (2026-12-24, the owner: "no voice comes out — a good voice, like a real
 * person" and "The mic is blocked" on Chrome for iPhone, where the browser's own speech recognition does not work at all).
 * One service, ElevenLabs, one key: `ELEVENLABS_API_KEY` on the server. Without it both are simply off — Madz speaks with
 * the device's own voice and listens with the browser's own recognition, as before. The key never reaches the page.
 *
 * What is sent: the one line Madz says; and, only on a device whose browser cannot listen by itself, the few seconds of
 * sound in which someone spoke. Nothing is stored by DineFlow.
 */
const BASE = "https://api.elevenlabs.io/v1";
const key = () => process.env.ELEVENLABS_API_KEY?.trim() || "";
export const voiceReady = () => key().length > 0;

/** Janani: a young Tamil voice that talks like a friend, and says the English words in between as people here do
    (2026-12-24, the owner: "it sounds like an AI — I want a lively, cute voice, a normal person's pronunciation"; Velan before). */
const VOICE = () => process.env.MADZ_VOICE_ID?.trim() || "wLIQpmGi7jT7aiEmDsE3";
/** a voice every plan may use through the API — ElevenLabs's own Jessica (playful, bright, warm), speaking Tamil and English
    through the multilingual model. Used when the plan refuses the chosen one (2026-12-25, the log: "402 payment_required: Free
    users cannot use library voices via the API" — Janani is a library voice; the owner heard the device's robot voice, or
    nothing on the iPhone). On a paid plan Janani speaks and this is never asked for. */
export const FREE_VOICE = "cgSgspJ2msm6clMCkdW9";
/** the plan refuses this voice: try the one every plan may use */
export const planRefusesVoice = (status: number, why: string) => status === 402 || /library voice|upgrade your subscription/i.test(why);
/** the acting model, quick enough to talk with (about a tenth of a second to begin); the plain one when it is refused */
const MODEL = () => process.env.MADZ_VOICE_MODEL?.trim() || "eleven_v4_turbo", PLAIN = "eleven_flash_v2_5";
/** how each kind of line is spoken: the v3 and v4 models read a word in square brackets as a direction, not aloud. Warm and
    clear, not acted (2026-12-24, the owner on the cheerful / playful / surprised acting: "more beautiful, clearer") */
export type Mood = "ok" | "info" | "err" | "go";
const ACT: Record<Mood, string> = { ok: "[happy] [clearly]", info: "[warmly] [clearly]", err: "[warmly] [clearly]", go: "[warmly] [clearly]" };
export const isMood = (v: unknown): v is Mood => typeof v === "string" && v in ACT;
export const directed = (text: string, mood: Mood, model: string) => /_v[34]/.test(model) ? `${ACT[mood]} ${text}` : text;

/**
 * Why the voice service said no, in its own words (2026-12-25: the owner's iPad heard nothing for a night, and the log said only
 * "400" — the free plan, a wrong key and an unreadable clip all answer 400). Its `detail` status and message, short, with
 * anything that looks like a key cut out. Never the key; never what was said.
 */
export function refusal(body: unknown): string {
  const d = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  let t = "";
  if (typeof d === "string") t = d;
  else if (d && typeof d === "object") { const o = d as Record<string, unknown>; t = [o.status ?? o.code ?? o.type, o.message].filter((x) => typeof x === "string" && x).join(": "); }
  return t.replace(/\b(sk|xi)_[A-Za-z0-9]{8,}/g, "$1_…").replace(/\s+/g, " ").trim().slice(0, 200);
}
/** a refusal that will not change by asking again — the plan, the key, the account: the page stops asking until it is reloaded */
export const forGood = (status: number, why: string) =>
  status === 401 || status === 402 || status === 403 || (status === 400 && /quota|plan|payment|subscri|api.?key|unusual|permission|free|voice_not|not.?allowed|credit/i.test(why));
const reason = async (r: Response) => refusal(await r.json().catch(() => null));

export type Said = { ok: true; audio: string; ends: number[] } | { ok: false; status: number; why: string };

export async function sayAloud(text: string, mood: Mood = "info", model = MODEL(), voice = VOICE()): Promise<Said> {
  const line = directed(text, mood, model);
  try {
    const r = await fetch(`${BASE}/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": key(), "content-type": "application/json" },
      body: JSON.stringify({ text: line, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.85 } }),
      signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    if (!r.ok) {
      const why = await reason(r);
      if (voice !== FREE_VOICE && planRefusesVoice(r.status, why)) return sayAloud(text, mood, PLAIN, FREE_VOICE);   // the free plan
      if ([400, 404, 422].includes(r.status) && model !== PLAIN) return sayAloud(text, mood, PLAIN, voice);          // this voice or plan has no acting model
      return { ok: false, status: r.status, why };
    }
    const d = (await r.json()) as { audio_base64?: string; alignment?: { character_end_times_seconds?: number[] } | null };
    if (!d.audio_base64) return { ok: false, status: 502, why: "no sound in the answer" };
    return { ok: true, audio: d.audio_base64, ends: (d.alignment?.character_end_times_seconds ?? []).slice(line.length - text.length).map((n) => Math.round(n * 1000) / 1000) };
  } catch { return { ok: false, status: 504, why: "no answer in 8 s" }; }
}

export type Heard = { ok: true; text: string } | { ok: false; status: number; why: string };

export async function hearWords(sound: Blob, lang: Lang | "auto"): Promise<Heard> {
  const form = new FormData();
  form.append("model_id", "scribe_v2");
  form.append("file", sound, sound.type.includes("mp4") ? "ask.mp4" : sound.type.includes("ogg") ? "ask.ogg" : "ask.webm");
  form.append("tag_audio_events", "false");
  if (lang !== "auto") form.append("language_code", lang === "en" ? "en" : "ta");
  try {
    const r = await fetch(`${BASE}/speech-to-text`, { method: "POST", headers: { "xi-api-key": key() }, body: form, signal: AbortSignal.timeout(12000), cache: "no-store" });
    if (!r.ok) return { ok: false, status: r.status, why: await reason(r) };
    const d = (await r.json()) as { text?: string };
    return { ok: true, text: (d.text ?? "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) };
  } catch { return { ok: false, status: 504, why: "no answer in 12 s" }; }
}
