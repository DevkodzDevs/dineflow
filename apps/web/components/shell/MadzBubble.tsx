"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { tap } from "@/components/ui";
import type { PetHost } from "@/lib/pet-robot/host";
import { cloudReady, hush, speak, talkingNow, voiceOn } from "@/lib/madz/voice";
import { blip } from "@/lib/madz/sound";
import { openEars, type Deaf, type Ears } from "@/lib/madz/ears";
import { press, type Act } from "@/lib/madz/press";
import { meantForMadz, type Lang, type ReplyPref } from "@/lib/madz/commands";
import { micOf, readReply, REPLY_EVENT, uiOf } from "@/lib/madz/reply";
import { wakeIdle } from "@/lib/idleScreen";
import type { RobotSpot } from "./MadzTalk";
import { MadzMic, MadzPill, MadzRing } from "./MadzListen";
import { assistHere, centreOf, land, LINK, send, spark, TO_ASSIST, type AssistAsk, type MadzAsk, type MadzSaid } from "@/lib/madz/link";

export type MadzBubbleProps = {
  host: RefObject<PetHost | null>;
  /** where the robot stands now; `watch` calls back each time it moves (5 times a second) */
  spot: RefObject<RobotSpot | null>; watch: (f: (s: RobotSpot | null) => void) => () => void;
  /** true between the double tap that starts listening and the one that stops it */
  on: boolean;
  /** goes up by one with each start (and each ask handed over from Assist) */
  again: number; onClose: () => void;
  /** an ask handed over from the Assist panel: carry it out (lib/madz/link.ts) */
  asked?: MadzAsk | null;
};
type Tone = "ok" | "info" | "err";
/** listening: waiting for you · hearing: you are speaking · roaming: quiet for 10 s, the robot is about its day, the
    microphone still on · thinking / doing / reply: an ask · bye: just switched off · rest: nothing to show */
type Phase = "listening" | "hearing" | "roaming" | "thinking" | "doing" | "reply" | "bye" | "rest";
type Reply = { say?: string; en?: string; tone?: Tone; go?: string; act?: Act; lang?: Lang; cmd?: string };

/** quiet this long and the robot goes back to its day (the owner, 2026-12-24); this long with nothing asked and the mic goes off */
const QUIET_MS = 10_000, FORGOTTEN_MS = 10 * 60_000, STAY_MS = 3800;
const MOVE: Record<Tone, string> = { ok: "Excited", info: "Happy", err: "Surprised" };
type T3 = Record<Lang, string>;
const SAY: Record<string, T3> = {
  offline: { en: "Oh no, I can't reach the server. Try once more?", mix: "அச்சோ, net கொஞ்சம் சரியில்ல போல. இன்னொரு தடவை சொல்லுங்களேன்?", ta: "அச்சோ, இணைப்பு கொஞ்சம் சரியில்ல போல. இன்னொரு தடவை சொல்லுங்களேன்?" },
  denied: { en: "My mic is off. Allow it in the browser, then double-tap me!", mix: "Mic off-ல இருக்குங்க. Browser-ல allow பண்ணிட்டு என்னை double tap பண்ணுங்க!", ta: "மைக் அனுமதி இல்லைங்க. அனுமதி குடுத்துட்டு என்னை ரெண்டு தடவை தட்டுங்க!" },
  browser: { en: "This browser can't listen. Open DineFlow in Safari or Chrome's own app, then double-tap me.", mix: "இந்த browser-ல எனக்கு கேக்காது. வேற browser-ல DineFlow open பண்ணி double-tap பண்ணுங்க.", ta: "இந்த உலாவியில எனக்குக் கேட்காது. வேற உலாவியில திறந்து ரெண்டு தடவை தட்டுங்க." },
  iphone: { en: "Chrome on iPhone can't listen yet. Open DineFlow in Safari and double-tap me.", mix: "iPhone Chrome-ல எனக்கு கேக்காது. Safari-ல DineFlow open பண்ணி double-tap பண்ணுங்க.", ta: "ஐபோன் குரோம்ல எனக்குக் கேட்காது. சஃபாரியில திறந்து ரெண்டு தடவை தட்டுங்க." },
};
const WORD: Record<string, T3> = {
  listening: { en: "I'm listening…", mix: "சொல்லுங்க…", ta: "சொல்லுங்க…" },
  hearing: { en: "I hear you…", mix: "கேக்குறேன்…", ta: "கேக்குறேன்…" },
  hmm: { en: "One sec…", mix: "ஒரு நிமிஷம்…", ta: "ஒரு நிமிஷம்…" },
  ok: { en: "Done!", mix: "முடிஞ்சது!", ta: "முடிஞ்சது!" },
  err: { en: "Oops!", mix: "அச்சோ!", ta: "அச்சோ!" },
  doing: { en: "On it!", mix: "இதோ!", ta: "இதோ!" },
  bye: { en: "Bye! Mic off.", mix: "சரி, mic off!", ta: "சரி, நிறுத்திட்டேன்!" },
  mic: { en: "Madz is listening", mix: "Madz கேக்குது", ta: "Madz கேக்குது" },
};

/**
 * Talking with Madz (2026-12-23; a cartoon since 2026-12-24, the owner: "creative, like a cartoon"). Double-tap the robot:
 * it stops where it is and listens, a soft spotlight behind it and one small pill above (MadzListen.tsx). It goes on
 * listening, ask after ask, until it is double-tapped again. The answer comes in a comic-book speech bubble, each word popping in as the voice says it; numbers
 * and money are marked with a highlighter. Quiet for ten seconds: the robot goes back to its day with a small microphone
 * beside its head, and stops on the spot the moment somebody speaks.
 *
 * No text box, language button or speaker button here (the owner): the reply language and the voice are in Settings →
 * Appearance → Robot. Typing an ask is what the Assist box is for.
 */
export function MadzBubble({ host, spot, watch, on, again, onClose, asked }: MadzBubbleProps) {
  const router = useRouter(), path = usePathname();
  const [phase, setPhaseState] = useState<Phase>("rest");
  const [pref, setPref] = useState<ReplyPref>(readReply);
  const [heard, setHeard] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: Tone; lang: Lang }>({ text: "", tone: "info", lang: "en" });
  const [lit, setLit] = useState(1);              // how much of the answer has been said, 0–1 (the words pop in)
  const [talking, setTalking] = useState(false);
  const wrap = useRef<HTMLDivElement>(null), bub = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), mic = useRef<HTMLDivElement>(null);
  const ears = useRef<Ears | null>(null), hide = useRef<number | null>(null), quiet = useRef<number | null>(null), forgotten = useRef<number | null>(null);
  const job = useRef(0), away = useRef(false), phaseRef = useRef<Phase>("rest");
  const live = useRef({ path, pref, asked, on, onClose });
  useEffect(() => { live.current = { path, pref, asked, on, onClose }; });
  const setPhase = useCallback((p: Phase) => { phaseRef.current = p; setPhaseState(p); }, []);
  const ui = uiOf(pref);
  const move = useCallback((name: string) => { try { host.current?.perform(name); } catch { /* restarting */ } }, [host]);
  const hold = useCallback((b: boolean) => { try { host.current?.listen(b); } catch { /* restarting */ } }, [host]);

  /* two balanced lines are narrower than the box they were given: shrink the paper to the words, so there is no empty side */
  useLayoutEffect(() => {
    const b = bub.current, p = b?.querySelector<HTMLElement>(".mz-say"); if (!b || !p) return;
    b.style.width = "";
    if (phase !== "reply" && phase !== "doing") return;
    let l = Infinity, r = -Infinity;
    p.querySelectorAll<HTMLElement>(".mz-w").forEach((w) => { l = Math.min(l, w.offsetLeft); r = Math.max(r, w.offsetLeft + w.offsetWidth); });
    const spare = p.clientWidth - (r - l);
    if (spare > 6) b.style.width = `${Math.ceil(b.offsetWidth - spare + 3)}px`;
  }, [phase, msg]);

  /* follow the robot: the spotlight stands behind it, the pill or the bubble above it (under its feet when there is no room above) */
  useEffect(() => {
    const place = (s: RobotSpot | null) => {
      const w = wrap.current, b = bub.current;
      const size = s ? Math.round(Math.max(100, Math.min(210, s.h * 1.34))) : 0, mid = s ? s.y - s.h * 0.5 : 0;
      for (const el of [ring.current, mic.current]) if (el) {
        el.style.opacity = s ? "1" : "0";
        if (!s) continue;
        el.style.setProperty("--mz-d", `${size}px`);
        el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(el === mic.current ? s.y - s.h * 0.78 : mid)}px)`;
        el.style.setProperty("--mz-s", `${Math.round(s.h * 0.3 + 8) * (s.x + s.h * 0.3 + 44 > innerWidth ? -1 : 1)}px`);   // the mic at the shoulder with room beside it
      }
      if (!w || !b) return;
      if (!s) { w.style.opacity = "0"; return; }
      const vw = innerWidth, bw = b.offsetWidth, bh = b.offsetHeight, pill = !!b.dataset.madzPill, gap = pill ? 14 : 32;
      const hat = s.y - s.h * (s.top ?? 1.06), headTop = pill ? Math.min(hat, mid - size / 2) : hat, under = headTop - bh - gap < 8;     // no room above: hang under the feet instead
      const left = Math.max(10, Math.min(vw - bw - 14, s.x - bw / 2));
      const top = under ? Math.min(innerHeight - bh - 12, pill ? Math.max(s.y, mid + size / 2) + 10 : s.y + 28) : headTop - bh - gap;
      w.style.opacity = "1";
      w.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      b.style.setProperty("--tail", `${Math.max(30, Math.min(bw - 30, s.x - left))}px`);
      b.dataset.under = under ? "1" : "";
      b.dataset.lean = s.x - left > bw / 2 ? "r" : "l";
    };
    place(spot.current);
    return watch(place);
  }, [spot, watch, phase, msg, heard]);

  /* the reply language changed in Settings */
  useEffect(() => {
    const sync = () => setPref(readReply());
    window.addEventListener(REPLY_EVENT, sync);
    return () => window.removeEventListener(REPLY_EVENT, sync);
  }, []);

  const drop = (t: RefObject<number | null>) => { if (t.current) { window.clearTimeout(t.current); t.current = null; } };

  /* ── listening ─────────────────────────────────────────────────────────────────────────────────────────────────── */
  /** ten quiet seconds from now the robot may go about its day; the ears stay open */
  const armQuiet = useCallback(() => {
    drop(quiet);
    quiet.current = window.setTimeout(() => {
      if (phaseRef.current !== "listening" && phaseRef.current !== "hearing") return;
      hold(false); setHeard(""); setPhase("roaming");
    }, QUIET_MS);
  }, [hold, setPhase]);
  /** open the ears (nothing happens when they are open already); never while the page is in the background */
  const hear = useCallback(() => { if (!document.hidden) ears.current?.resume(); }, []);
  /** ready for the next sentence (`counting`: the ten quiet seconds began when the answer ended, they do not begin again) */
  const wait = useCallback((counting?: boolean) => { setHeard(""); setPhase("listening"); hold(true); hear(); if (!counting || !quiet.current) armQuiet(); }, [armQuiet, hear, hold, setPhase]);

  /* ── answering ─────────────────────────────────────────────────────────────────────────────────────────────────── */
  /** pop the words of `say` as it is spoken; with no voice, at a quick reading pace */
  const sayIt = useCallback(async (say: string, en: string, l: Lang, n: number, tone: Tone) => {
    setLit(0); setTalking(true);
    const spokeIt = await speak(say, en, l, (p) => { if (n === job.current) setLit(p); }, tone);
    if (!spokeIt && n === job.current) {
      const steps = Math.min(40, Math.max(8, Math.round(say.length / 3)));
      for (let i = 1; i <= steps && n === job.current; i++) { setLit(i / steps); await new Promise((r) => window.setTimeout(r, 34)); }
    }
    if (n === job.current) { setLit(1); setTalking(false); }
  }, []);

  const answer = useCallback(async (say: string, en: string, tone: Tone, l: Lang, n: number) => {
    if (n !== job.current) return;
    drop(hide); setMsg({ text: say, tone, lang: l }); setPhase("reply"); move(MOVE[tone]);
    await sayIt(say, en, l, n, tone);
    if (n !== job.current) return;
    /* the bubble stays a moment; while it does, the ears are already open for the next ask */
    if (live.current.on && ears.current) { hear(); armQuiet(); }
    hide.current = window.setTimeout(() => {
      if (n !== job.current || phaseRef.current !== "reply") return;
      if (live.current.on && ears.current) wait(true); else { hold(false); live.current.onClose(); }
    }, tone === "err" ? STAY_MS + 1800 : STAY_MS);
  }, [armQuiet, hear, hold, move, sayIt, setPhase, wait]);

  const ask = useCallback(async (said: string, id?: string) => {
    const q = said.trim(); if (!q) return;
    /* what Madz said in the end goes back to the Assist chat it came from */
    const tell = (say: string, en: string, tone: Tone, lang: Lang) => { if (id) send<MadzSaid>(LINK.madzSaid, { id, say, en, tone, lang }); };
    const n = ++job.current, p = live.current.pref, u = uiOf(p);
    ears.current?.pause(); drop(hide); drop(quiet); hush(); hold(true); setTalking(false); setPhase("thinking"); move("Thinking");
    let r: Reply;
    try { r = await (await fetch("/api/madz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q, lang: p }) })).json(); }
    catch { r = { say: SAY.offline[u], en: SAY.offline.en, tone: "err", lang: u }; }
    if (n !== job.current) return;
    const tone: Tone = r.tone === "ok" || r.tone === "err" ? r.tone : "info";
    const said2 = r.say || "OK", en = r.en || said2;
    const l: Lang = r.lang === "ta" || r.lang === "mix" || r.lang === "en" ? r.lang : /[\u0B80-\u0BFF]/.test(said2) ? "mix" : "en";
    if (r.act) {
      setMsg({ text: said2, tone: "info", lang: l }); setPhase("doing"); setLit(1);
      void speak(said2, en, l, undefined, "go");
      const done = await press(r.act, { path: live.current.path, go: (to) => router.push(to), host });
      if (n !== job.current) return;
      tell(done[l], done.en, done.ok ? "ok" : "err", l);
      await answer(done[l], done.en, done.ok ? "ok" : "err", l, n);
      return;
    }
    /* not one of Madz's own asks, and Assist is on this page: say so, send a spark to Assist, and Assist takes the question */
    if (!id && r.cmd === "unknown" && assistHere()) {
      const orb = document.querySelector("[data-assist]");
      void answer(TO_ASSIST[l], TO_ASSIST.en, "info", l, n);
      window.setTimeout(() => {
        if (n !== job.current) return;
        void spark(centreOf(bub.current), centreOf(orb) ?? { x: innerWidth - 52, y: innerHeight - 52 }).then(() => { land(orb); send<AssistAsk>(LINK.assistAsk, { text: q }); });
      }, 260);
      return;
    }
    tell(said2, en, tone, l);
    void answer(said2, en, tone, l, n);
    if (r.go && /^\/[a-z0-9/-]*$/.test(r.go) && r.go !== live.current.path) { const go = r.go; window.setTimeout(() => router.push(go), 700); }
  }, [answer, hold, host, move, router, setPhase]);

  /** switched off: by the second double tap, by Esc, or because nobody has asked anything for ten minutes */
  const stop = useCallback((say: boolean) => {
    const n = ++job.current;
    ears.current?.close(); ears.current = null; hush(); drop(hide); drop(quiet); drop(forgotten); setTalking(false); setHeard(""); hold(false);
    if (!say) { live.current.onClose(); return; }
    tap(); if (voiceOn()) blip(false); setPhase("bye");
    hide.current = window.setTimeout(() => { if (n === job.current) live.current.onClose(); }, 1300);
  }, [hold, setPhase]);

  const start = useCallback(() => {
    ++job.current; hush(); drop(hide); ears.current?.close(); away.current = false;
    const remember = () => { drop(forgotten); forgotten.current = window.setTimeout(() => stop(true), FORGOTTEN_MS); };
    const deaf = (why: Deaf) => {
      const n = ++job.current, p = uiOf(live.current.pref), k = why === "denied" ? "denied" : /CriOS/i.test(navigator.userAgent) ? "iphone" : "browser";
      ears.current?.close(); ears.current = null; drop(quiet);
      void answer(SAY[k][p], SAY[k].en, "err", p, n);
    };
    ears.current = openEars({
      onVoice: () => {
        if (talkingNow()) return;                                    // that was one of our own voices
        wakeIdle(); drop(hide); away.current = phaseRef.current === "roaming";
        hold(true); setHeard(""); setPhase("hearing"); armQuiet();   // it stops wherever it is
      },
      onWords: (t) => { if (talkingNow()) return; setHeard(t); armQuiet(); },
      onWorking: () => { if (phaseRef.current === "hearing") { drop(quiet); setPhase("thinking"); } },
      onSaid: (t) => {
        if (!t || talkingNow()) { wait(); return; }
        /* it was wandering and heard people talking among themselves: only something it understands, or its name, is for it */
        if (away.current && !meantForMadz(t)) { wait(); return; }
        away.current = false; remember(); void ask(t);
      },
      onDeaf: deaf,
    }, { lang: () => micOf(readReply()), cloud: cloudReady });
    void cloudReady();
    tap(); if (voiceOn()) window.setTimeout(() => blip(true), 140);   // once the finger has lifted
    remember(); wait();
  }, [answer, armQuiet, ask, hold, setPhase, stop, wait]);

  /* the double taps, and asks handed over from Assist */
  const was = useRef({ on: false, again: 0 });
  useEffect(() => {
    const before = was.current; was.current = { on, again };
    if (before.on === on && before.again === again) return;
    const handed = live.current.asked;
    if (handed) { const t = window.setTimeout(() => void ask(handed.text, handed.id), 60); return () => window.clearTimeout(t); }
    if (on) start(); else if (before.on) stop(true);
  }, [on, again, ask, start, stop]);

  /* the page went to the background: the microphone goes with it, and comes back with it */
  useEffect(() => {
    const seen = () => {
      const e = ears.current; if (!e) return;
      if (document.hidden) { e.pause(); return; }
      if (phaseRef.current === "listening" || phaseRef.current === "hearing") wait();
      else if (phaseRef.current === "roaming" || (phaseRef.current === "reply" && !talkingNow())) hear();
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [hear, wait]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") stop(!!ears.current); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [stop]);
  useEffect(() => {
    const jobs = job, h = host, e = ears;   // the same boxes for the whole life of the bubble
    return () => { ++jobs.current; was.current = { on: false, again: 0 }; drop(hide); drop(quiet); drop(forgotten); hush(); e.current?.close(); e.current = null; try { h.current?.listen(false); } catch { /* gone */ } };
  }, [host]);

  /** a tap on the answer puts it away; Madz goes on listening */
  const tapBubble = () => {
    if (phase !== "reply") return;
    ++job.current; hush(); drop(hide); setTalking(false);
    if (on && ears.current) wait(); else { hold(false); onClose(); }
  };

  const ear = phase === "listening" || phase === "hearing" || phase === "thinking" || phase === "bye" ? phase : null;
  /** the ears are open again under a finished answer: the sign sits on the bubble's own corner, not beside the robot, where the bubble would cover it */
  const micOn = phase === "roaming", micHere = on && !!ears.current && phase === "reply" && !talking;
  const speech = phase === "reply" || phase === "doing";
  const sticker = phase === "doing" ? "doing" : phase === "reply" && msg.tone !== "info" ? msg.tone : null;
  const parts = msg.text.split(/(\s+)/), total = msg.text.length || 1;
  let at = 0;

  return (
    <>
      {/* behind the robot (its layer is 29), over the page */}
      {ear && ear !== "bye" && <div ref={ring} className="mz-at madz-vars pointer-events-none fixed left-0 top-0" style={{ opacity: 0, zIndex: 28 }}><MadzRing mode={ear} label={WORD.mic[ui]} /></div>}
      {micOn && <div ref={mic} className="mz-at madz-vars pointer-events-none fixed left-0 top-0 z-40" style={{ opacity: 0 }}><MadzMic label={WORD.mic[ui]} /></div>}
      <div ref={wrap} className="pointer-events-none fixed left-0 top-0 z-40" style={{ opacity: 0, transition: "transform .2s linear, opacity .12s" }} aria-live="polite">
        {ear && (
          <div key="pill" ref={bub} data-madz-bubble data-madz-pill="1" data-madz-state={ear} role="status" className="mz-tip madz-vars">
            <MadzPill mode={ear} text={ear === "listening" ? WORD.listening[ui] : ear === "thinking" ? WORD.hmm[ui] : ear === "bye" ? WORD.bye[ui] : !heard ? WORD.hearing[ui] : heard.length > 64 ? "…" + heard.slice(-62) : heard} />
          </div>
        )}
        {speech && (
          <div key={`say${job.current}`} ref={bub} data-madz-bubble data-madz-state={phase} data-madz-tone={phase === "reply" ? msg.tone : undefined} data-madz-talking={talking ? "1" : undefined}
            role="status" onClick={tapBubble} className="mz-bub madz-vars pointer-events-auto cursor-pointer">
            <span className="mz-paper" aria-hidden /><span className="mz-line" aria-hidden /><span className="mz-line" data-hand="1" aria-hidden />
            {sticker && <span className="mz-tag" data-madz-tag={sticker}>{WORD[sticker][msg.lang]}</span>}
            {micHere && <span className="mz-corner"><MadzMic label={WORD.mic[ui]} /></span>}
              <p className="mz-say" data-madz-reply={phase === "reply" ? msg.tone : undefined}>
                {parts.map((w, i) => {
                  if (!w.trim()) { at += w.length; return w; }
                  const start = at; at += w.length;
                  const said = phase === "doing" || lit >= 1 || start / total <= lit;
                  return <span key={i} className="mz-w" data-on={said ? "1" : undefined} data-key={/[\d₹]/.test(w) ? "1" : undefined}>{w}</span>;
                })}
              </p>
            <svg className="mz-tail" viewBox="0 0 44 40" aria-hidden><path className="mz-tail-paper" d="M4 0 C 9 12, 13 24, 9 37 C 22 31, 33 17, 36 0 Z" /><path className="mz-tail-line" d="M4 2 C 9 13, 13 24, 9 37 C 22 31, 33 17, 36 2" /></svg>
          </div>
        )}
      </div>
    </>
  );
}
