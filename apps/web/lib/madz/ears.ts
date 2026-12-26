/**
 * Madz's ears (2026-12-24, the owner: "double-tap to start listening, double-tap again to stop"). Between the two taps they
 * stay open: every sentence is handed over as it ends, and they listen on for the next one.
 *
 * Two kinds, the first that works on this device:
 *  - the browser's own speech recognition (Chrome and Edge on a computer or Android, Safari on iPhone and iPad): free, and
 *    the words show as they are said;
 *  - a recorder of our own, for browsers that have none that works — every browser on an iPhone or iPad except Safari:
 *    `webkitSpeechRecognition` is there but always answers "service-not-allowed". It listens for a voice (loudness only, on
 *    the device), and sends just those few seconds to /api/madz/ears. Only when the server has its voice key.
 *
 * The caller closes them for the time Madz thinks and speaks (`pause` / `resume`), so it never hears itself. The recorder keeps
 * the microphone itself through a pause — muted, not let go — and lets it go only on `close` (2026-12-25, the owner: "the phone
 * keeps saying microphone allowed, on and off — once I double-tap, keep it on"): asking for it again after every answer is
 * what made Chrome on the iPad show its microphone banner each time.
 *
 * One exception (2026-12-25, the owner: "the voice buzzes, like a torn speaker"): iOS 26.2 to 27.1 crackles every sound a page
 * plays while an echo-cancelled microphone is open, muted or not (WebKit bug 326286, put right in iOS 27.2). There the
 * microphone is let go while Madz speaks and asked for again after (`crackles`).
 */
import { audio, route } from "./sound";

type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
const Ctor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** why it cannot listen: the person said no to the microphone, or this browser has no way to */
export type Deaf = "denied" | "browser";
export type EarEvents = {
  /** somebody began to speak */ onVoice: () => void;
  /** the words so far (only the browser's own recognition gives them) */ onWords: (t: string) => void;
  /** the voice stopped and the words are being worked out (the recorder) */ onWorking?: () => void;
  /** one whole sentence; "" when a voice was heard but no words. `reply`: the server's answer, when it came with the words */ onSaid: (t: string, reply?: unknown) => void;
  onDeaf: (why: Deaf) => void;
};
export type Ears = { resume: () => void; pause: () => void; close: () => void };

/**
 * What the server's answer to a recorded sentence means (2026-12-25: on the owner's iPad every sentence came back refused,
 * and Madz took each as "heard nothing" and waited on in silence, all night). 503 / 403: the server's ears are off — say so.
 * Any other failure twice in a row: the service keeps refusing — say so too. A slow-down (429) or a lost connection (0) is
 * waited out; a sentence that came back clears the count.
 */
export function heardBack(status: number, fails: number): { gone: boolean; fails: number } {
  if (status === 503 || status === 403) return { gone: true, fails };
  if (status >= 200 && status < 300) return { gone: false, fails: 0 };
  if (status === 0 || status === 429) return { gone: false, fails };
  return { gone: fails + 1 >= 2, fails: fails + 1 };
}
/** when the server's ears last refused for good: for a minute the next double tap says so at once, then they are tried again —
    a key or plan put right meanwhile is used without a reload (2026-12-25) */
let earsDownAt = -1e9;
const earsDown = () => performance.now() - earsDownAt < 60_000;

/** a browser on iPhone / iPad other than Safari: it has the recognition's name but not the thing */
export const borrowedSafari = (ua: string) => /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo\/|YaBrowser|Instagram|FBAN|FBAV/i.test(ua) && /iPhone|iPad|iPod|Macintosh/i.test(ua);

/** does this iPhone or iPad spoil what a page plays while the microphone is open? iOS 26.2 to 27.1. Chrome asking for the desktop
    page (an iPad does by default) hides the version: taken as one that does — a clean voice matters more than the banner */
export function crackles(ua: string): boolean {
  if (!borrowedSafari(ua)) return false;
  const m = /OS (\d+)[_.](\d+)(?:[_.]\d+)* like Mac/.exec(ua); if (!m) return true;
  const v = Number(m[1]) * 100 + Number(m[2]);
  return v >= 2602 && v < 2702;
}

/** this much silence and the sentence is over (650 ms until 2026-12-25: every answer waited for it) */
export const END_MS = 500;
/**
 * When is someone speaking? Fed the loudness (0–1) many times a second. It learns how loud the room is, so a busy kitchen's
 * hum is not a voice: a voice is well above the room for 120 ms; it has ended after `END_MS` of no voice.
 */
export function makeVad() {
  let room = 0.01, up = 0, down = 0, on = false, began = 0;
  return (level: number, now: number): "start" | "end" | null => {
    const loud = level > Math.max(0.018, room * 2.6);
    if (!on) {
      if (loud) { if (!up) up = now; if (now - up >= 120) { on = true; began = up; down = 0; return "start"; } }
      else { up = 0; room += (Math.max(0.002, level) - room) * 0.05; }
      if (loud) room += (level - room) * 0.004;     // a noise that never stops becomes the room
      return null;
    }
    if (level > Math.max(0.014, room * 1.8)) down = 0; else if (!down) down = now;
    if ((down && now - down >= END_MS) || now - began >= 12000) { on = false; up = 0; return "end"; }
    return null;
  };
}

export function openEars(ev: EarEvents, opt: { lang: () => "en" | "ta"; cloud: () => Promise<boolean>; /** are these words already a whole ask? then it does not wait for more */ full?: (t: string) => boolean;
  /** will the answer be spoken aloud? */ aloud?: () => boolean;
  /** the reply language and the screen, so the server can answer in the same trip */ about?: () => { reply: string; path: string } }): Ears {
  let open = true, wanted = false, stopNow: (() => void) | null = null, own = !!Ctor() && !borrowedSafari(navigator.userAgent), run = 0;
  /** the microphone, kept from the first sentence to `close` */
  let held: MediaStream | null = null;
  const letGo = () => { held?.getTracks().forEach((x) => x.stop()); held = null; };
  /* a locked screen or another app: the microphone is let go at once, so nothing shows outside the app (2026-12-25, the owner:
     "not even me talking to the robot"); the next sentence asks for it again */
  const hidden = () => { if (document.visibilityState === "hidden") { letGo(); route("off"); } };
  document.addEventListener("visibilitychange", hidden);
  const deaf = (why: Deaf) => { if (!open) return; wanted = false; run++; stopNow?.(); stopNow = null; ev.onDeaf(why); };

  /* the browser's own recognition: one round after another for as long as it is wanted */
  let quick = 0;
  function browser() {
    const C = Ctor(); if (!C) { own = false; go(); return; }
    const me = ++run, r = new C(), began = performance.now();
    r.lang = opt.lang() === "ta" ? "ta-IN" : "en-IN"; r.interimResults = true;
    r.continuous = !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);   // phones do it one sentence at a time
    let from = 0, words = "", count = 0, voiced = false, settle = 0;
    const live = () => open && wanted && me === run;
    const commit = () => {
      window.clearTimeout(settle); const t = words.trim(); from = count; words = ""; voiced = false;
      if (t && live()) ev.onSaid(t);
    };
    r.onresult = (e) => {
      if (!live()) return;
      let t = "", done = true; count = e.results.length;
      for (let i = from; i < count; i++) { t += e.results[i][0].transcript; if (!e.results[i].isFinal) done = false; }
      if (!t.trim()) return;
      quick = 0; words = t;
      if (!voiced) { voiced = true; ev.onVoice(); }
      ev.onWords(t.trim());
      window.clearTimeout(settle); settle = window.setTimeout(commit, done ? 220 : opt.full?.(t) ? 500 : 1100);   // a pause for breath is not the end
    };
    r.onerror = (e) => {
      if (!live()) return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture" || e.error === "language-not-supported") {
        own = false; run++; window.clearTimeout(settle);
        void recorder(e.error === "not-allowed" || e.error === "audio-capture" ? "denied" : "browser");
      }
    };
    r.onend = () => {
      if (!live()) return;
      if (words.trim()) commit();
      if (!live()) return;                                           // what it heard is being answered
      quick = performance.now() - began < 700 ? quick + 1 : 0;       // ending at once, again and again: slow down
      if (quick > 6) { own = false; run++; void recorder("browser"); return; }
      window.setTimeout(() => { if (live()) browser(); }, 60 + Math.min(3000, quick * 400));
    };
    stopNow = () => { window.clearTimeout(settle); try { r.abort(); } catch { /* already over */ } };
    route("talk");
    try { r.start(); } catch { own = false; void recorder("browser"); }
  }

  /* our own recorder: what was said is recorded, and only that is sent */
  async function recorder(why: Deaf) {
    const me = ++run, live = () => open && wanted && me === run;
    for (let i = 0; i < 12 && !audio(); i++) await new Promise((r) => window.setTimeout(r, 80));   // the finger has not lifted yet
    if (earsDown() || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined" || !audio() || !(await opt.cloud())) { if (live()) deaf(why); return; }
    if (!live()) return;
    route("talk");
    let mic: MediaStream;
    if (held && micLive(held)) mic = held;
    else {
      letGo();
      try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch { if (live()) deaf("denied"); return; }
      if (!open) { mic.getTracks().forEach((t) => t.stop()); return; }
      held = mic;
    }
    mic.getAudioTracks().forEach((x) => { x.enabled = true; });
    const ctx = audio();
    if (!live() || !ctx) { mic.getAudioTracks().forEach((x) => { x.enabled = false; }); return; }
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(mic), ear = ctx.createAnalyser(); ear.fftSize = 1024; src.connect(ear);
    const buf = new Float32Array(ear.fftSize), type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const vad = makeVad(); let rec: MediaRecorder | null = null, bits: Blob[] = [], since = 0, voice = false, fails = 0;
    const roll = () => {      // always recording, thrown away every 4 s of no voice, so the first syllable is never cut off
      const old = rec; if (old && old.state !== "inactive") { old.ondataavailable = null; old.onstop = null; old.stop(); }
      const mine: Blob[] = []; bits = mine; since = performance.now();
      rec = new MediaRecorder(mic, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
      rec.ondataavailable = (e) => { if (e.data.size) mine.push(e.data); };
      rec.start();
    };
    const send = async (b: Blob) => {
      ev.onWorking?.();
      let text = "", status = 0, reply: unknown; const a = opt.about?.(), more = a ? `&reply=${encodeURIComponent(a.reply)}&path=${encodeURIComponent(a.path)}` : "";
      try { const res = await fetch(`/api/madz/ears?lang=${opt.lang()}${more}`, { method: "POST", headers: { "content-type": b.type || "audio/webm" }, body: b }); status = res.status; if (res.ok) { const d = (await res.json()) as { text?: string; reply?: unknown }; text = String(d.text ?? "").trim(); reply = d.reply ?? undefined; } } catch { /* no line: nothing heard */ }
      const v = heardBack(status, fails); fails = v.fails; if (v.gone) earsDownAt = performance.now();
      if (!live()) return;
      if (v.gone) deaf(why); else ev.onSaid(text, reply);
    };
    roll();
    const t = window.setInterval(() => {
      if (!live()) return;
      ear.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const now = performance.now(), what = vad(Math.sqrt(s / buf.length), now);
      if (what === "start") { voice = true; ev.onVoice(); }
      else if (what === "end" && voice && rec) {
        voice = false; const r = rec, mine = bits, kind = (r.mimeType || type || "audio/webm").split(";")[0];
        r.onstop = () => { void send(new Blob(mine, { type: kind })); }; r.stop(); rec = null; roll();
      } else if (!voice && now - since > 4000) roll();
    }, 50);
    // a pause mutes the microphone and keeps it; close lets it go
    stopNow = () => { window.clearInterval(t); try { if (rec && rec.state !== "inactive") { rec.onstop = null; rec.stop(); } } catch { /* over */ } try { src.disconnect(); } catch { /* over */ } mic.getAudioTracks().forEach((x) => { x.enabled = false; }); };
  }

  function go() { if (own) browser(); else void recorder("browser"); }
  return {
    resume: () => { if (!open || wanted) return; wanted = true; go(); },
    pause: () => {
      if (!wanted) return; wanted = false; run++; stopNow?.(); stopNow = null;
      /* let go now, not when the voice starts: the phone has the whole think to change back to its loudspeaker */
      if (held && opt.aloud?.() && crackles(navigator.userAgent)) { letGo(); route("off"); }
    },
    close: () => { open = false; wanted = false; run++; stopNow?.(); stopNow = null; letGo(); route("off"); document.removeEventListener("visibilitychange", hidden); },
  };
}

/** a kept microphone can still be used: the device has not taken it away (a call, another app) */
export const micLive = (m: { getAudioTracks: () => { readyState: string }[] }) => m.getAudioTracks().some((x) => x.readyState === "live");
