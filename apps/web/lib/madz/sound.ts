/**
 * Sound on a phone (2026-12-24, the owner: "no voice comes out"). iPhone and iPad play sound only when a finger's own tap
 * started it — and Madz answers after a trip to the server, long after the tap. So the double tap itself wakes the sound:
 * `unlock()` (called from the tap's pointerup / click, MadzTalk.tsx) opens one audio player with a moment of silence and
 * lets the device's own voice say nothing once; everything after that may speak when it likes.
 *
 * `route()` tells iOS what the sound is for: "play" uses the speaker at full volume and does not go quiet with the ring
 * switch; "talk" keeps the microphone open. Browsers without it ignore it.
 */
import { onQuiet, want } from "../audioSession";

let ctx: AudioContext | null = null, primed = false, playing: AudioBufferSourceNode | null = null;

export const audio = () => ctx;
/** asked through lib/audioSession.ts, so the page is on the lock screen only while Madz speaks or listens — and given back:
    "done" when it has finished speaking, "off" when it stops listening (2026-12-25, the owner's lock screen) */
export function route(to: "play" | "talk" | "done" | "off") {
  if (to === "play") want("madz-voice", "playback");
  else if (to === "talk") want("madz-ears", "play-and-record");
  else if (to === "done") want("madz-voice", null);
  else want("madz-ears", null);
}
/* nobody needs sound: Madz's player sleeps (a double tap wakes it, and a clip resumes it before it plays) */
if (typeof window !== "undefined") onQuiet(() => { if (ctx && ctx.state === "running" && !playing) void ctx.suspend().catch(() => {}); });

/** Call from inside a tap (pointerup, touchend or click). Cheap, and safe to call again. */
export function unlock() {
  if (typeof window === "undefined") return;
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctx && C) ctx = new C();
    if (ctx) {
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    }
  } catch { /* no player: the device's voice is still tried */ }
  if (primed) return; primed = true;
  try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch { /* no device voice */ }
}

/** two soft notes: up when Madz starts listening, down when it stops — so the double tap is answered without looking */
export function blip(up: boolean) {
  if (!ctx || ctx.state !== "running") return;
  try {
    const t = ctx.currentTime;
    (up ? [587, 880] : [784, 494]).forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), s = t + i * 0.09;
      o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.12, s + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, s + 0.16);
      o.connect(g); g.connect(ctx!.destination); o.start(s); o.stop(s + 0.18);
    });
  } catch { /* no sound */ }
}

export function stopSound() { const p = playing; playing = null; try { p?.stop(); } catch { /* already over */ } }

/** The clip as it was made, only brought to one loudness: its loudest moment just under full (2026-12-25, the owner: "clean and
    clear"). No filter and no compressor. The day before there were three: measured, they raised the hiss between the words by
    7 to 8 dB; and a high-pass alone pushed the peaks of a loud clip over full, which is a rattle. */
export function levelOf(x: ArrayLike<number>): number {
  let peak = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
  return peak < 0.05 ? 1 : Math.min(2.2, 0.92 / peak);
}

/** Play one clip; `onTime` hears the seconds played, about 12 times a second. True once it has played to its end (or been
    stopped), false when this device would not play it — the caller then uses the device's own voice. */
export async function playClip(bytes: ArrayBuffer, onTime?: (t: number) => void): Promise<boolean> {
  if (!ctx) return false;
  try {
    route("play");
    if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => window.setTimeout(r, 500))]);
    if (ctx.state !== "running") return false;
    const buf = await ctx.decodeAudioData(bytes), c = ctx;
    stopSound();
    const s = c.createBufferSource(); s.buffer = buf; const loud = c.createGain(); loud.gain.value = levelOf(buf.getChannelData(0)); s.connect(loud); loud.connect(c.destination); playing = s;
    const t0 = c.currentTime;
    await new Promise<void>((res) => {
      const tick = onTime ? window.setInterval(() => onTime(c.currentTime - t0), 80) : 0;
      const done = () => { window.clearInterval(tick); window.clearTimeout(cap); if (playing === s) playing = null; try { s.disconnect(); loud.disconnect(); } catch { /* gone */ } route("done"); res(); };
      const cap = window.setTimeout(done, buf.duration * 1000 + 1500);   // a player that never says it has ended
      s.onended = done; s.start();
    });
    return true;
  } catch { route("done"); return false; }
}
