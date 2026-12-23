"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Languages, SendHorizontal, Volume2, VolumeX } from "lucide-react";
import { tap } from "@/components/ui";
import type { PetHost } from "@/lib/pet-robot/host";
import { hush, setVoice, speak, voiceOn } from "@/lib/madz/voice";
import { press, type Act } from "@/lib/madz/press";
import { PREFS, type Lang, type ReplyPref } from "@/lib/madz/commands";
import { micOf, readReply, REPLY_EVENT, REPLY_LABEL, setReply, uiOf } from "@/lib/madz/reply";
import type { RobotSpot } from "./MadzTalk";
import { MadzFace } from "./MadzFace";
import { assistHere, centreOf, land, LINK, send, spark, TO_ASSIST, type AssistAsk, type MadzAsk, type MadzSaid } from "@/lib/madz/link";

export type MadzBubbleProps = {
  host: RefObject<PetHost | null>;
  /** where the robot stands now; `watch` calls back each time it moves (5 times a second) */
  spot: RefObject<RobotSpot | null>; watch: (f: (s: RobotSpot | null) => void) => () => void;
  /** goes up by one with each double tap on the robot: listen again */
  again: number; onClose: () => void;
  /** an ask handed over from the Assist panel: carry it out instead of listening (lib/madz/link.ts) */
  asked?: MadzAsk | null;
};
type Tone = "ok" | "info" | "err";
type Phase = "listening" | "thinking" | "doing" | "reply" | "typing";
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
type Reply = { say?: string; en?: string; tone?: Tone; go?: string; act?: Act; lang?: Lang; cmd?: string };

const Ctor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const MOVE: Record<Tone, string> = { ok: "Excited", info: "Happy", err: "Surprised" };
type T3 = Record<Lang, string>;
const SAY: Record<string, T3> = {
  listen: { en: "Go on — “is room 102 clean?”", mix: "சொல்லுங்க — “room 102 clean-ஆ?”", ta: "சொல்லுங்க — “அறை 102 சுத்தமா?”" },
  type: { en: "Ask Madz…", mix: "Madz-கிட்ட கேளுங்க…", ta: "Madz-இடம் கேளுங்க…" },
  offline: { en: "I couldn't reach the server. Try again.", mix: "Server-ஐ அடைய முடியல. மறுபடி try பண்ணுங்க.", ta: "சர்வரை அடைய முடியல. மறுபடி முயற்சி பண்ணுங்க." },
  blocked: { en: "The mic is blocked. Type instead.", mix: "Mic block ஆயிருக்கு. Type பண்ணுங்க.", ta: "மைக் தடுக்கப்பட்டிருக்கு. எழுதிக் கேளுங்க." },
  quiet: { en: "I didn't catch that. Double-tap me again.", mix: "சரியா கேக்கல. மறுபடி double-tap பண்ணுங்க.", ta: "சரியா கேட்கல. மறுபடி ரெண்டு தடவை தட்டுங்க." },
};
/** the small word next to Madz's name: what it is doing */
const STATUS: Record<string, T3> = {
  listening: { en: "Listening", mix: "கேக்குறேன்", ta: "கேட்கிறேன்" },
  thinking: { en: "Thinking", mix: "யோசிக்கிறேன்", ta: "யோசிக்கிறேன்" },
  doing: { en: "On it", mix: "செய்றேன்", ta: "செய்கிறேன்" },
  speaking: { en: "Speaking", mix: "பேசுறேன்", ta: "பேசுகிறேன்" },
  ok: { en: "Done", mix: "முடிஞ்சது", ta: "முடிந்தது" },
  err: { en: "Oops", mix: "அச்சோ", ta: "அச்சோ" },
  info: { en: "Madz", mix: "Madz", ta: "Madz" },
  typing: { en: "Type it", mix: "Type பண்ணுங்க", ta: "எழுதுங்க" },
};

/**
 * Madz's speech bubble (2026-12-23; redrawn 2026-12-24, the owner: "make it more creative and modern, and let me set the reply
 * language"). A small glass bubble over the robot's head with a living colour ring, Madz's face and a word for what it is
 * doing; it follows the robot as it moves and never takes the page's taps except on itself. Double-tap the robot: it
 * listens. The answer lights up word by word as it is spoken, then fades a few seconds after the voice ends; tap the bubble
 * to close it sooner. The language pill picks the reply language (Auto, English, தமிழ், Mix) — lib/madz/reply.ts.
 * When the answer is "I'll do it", the robot flies to the real button on the screen and presses it (lib/madz/press.ts).
 */
export function MadzBubble({ host, spot, watch, again, onClose, asked }: MadzBubbleProps) {
  const router = useRouter(), path = usePathname();
  const [phase, setPhase] = useState<Phase>("listening");
  const [pref, setPrefState] = useState<ReplyPref>(readReply);
  const [picking, setPicking] = useState(false);
  const [heard, setHeard] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: Tone; lang: Lang }>({ text: "", tone: "info", lang: "en" });
  const [lit, setLit] = useState(1);              // how much of the answer has been said, 0–1 (the words light up)
  const [talking, setTalking] = useState(false);
  const [text, setText] = useState("");
  const [voice, setVoiceState] = useState(voiceOn);
  const wrap = useRef<HTMLDivElement>(null), bub = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const rec = useRef<Rec | null>(null), hide = useRef<number | null>(null), hover = useRef(false), job = useRef(0);
  const pathRef = useRef(path), prefRef = useRef(pref), askedRef = useRef(asked);
  useEffect(() => { pathRef.current = path; prefRef.current = pref; askedRef.current = asked; });
  const ui = uiOf(pref);
  const move = useCallback((name: string) => { try { host.current?.perform(name); } catch { /* restarting */ } }, [host]);

  /* follow the robot's head */
  useEffect(() => {
    const place = (s: RobotSpot | null) => {
      const w = wrap.current, b = bub.current; if (!w || !b) return;
      if (!s) { w.style.opacity = "0"; return; }
      const vw = innerWidth, bw = b.offsetWidth, bh = b.offsetHeight;
      const headTop = s.y - s.h * 0.92, under = headTop - bh - 30 < 8;     // no room above: hang under the feet instead
      const left = Math.max(8, Math.min(vw - bw - 8, s.x - bw / 2));
      const top = under ? Math.min(innerHeight - bh - 8, s.y + 24) : headTop - bh - 26;
      w.style.opacity = "1";
      w.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      b.style.setProperty("--tail", `${Math.max(22, Math.min(bw - 22, s.x - left))}px`);
      b.dataset.under = under ? "1" : "";
    };
    place(spot.current);
    return watch(place);
  }, [spot, watch, phase, msg, heard, picking]);

  /* the reply language changed in Settings (or another bubble) */
  useEffect(() => {
    const sync = () => setPrefState(readReply());
    window.addEventListener(REPLY_EVENT, sync);
    return () => window.removeEventListener(REPLY_EVENT, sync);
  }, []);

  const later = useCallback((ms: number) => {
    if (hide.current) window.clearTimeout(hide.current);
    hide.current = window.setTimeout(function tick() { if (hover.current) { hide.current = window.setTimeout(tick, 1500); return; } onClose(); }, ms);
  }, [onClose]);
  const stopLater = () => { if (hide.current) { window.clearTimeout(hide.current); hide.current = null; } };

  /** light the words of `say` as it is spoken; with no voice, light them as if read at a quick pace */
  const sayIt = useCallback(async (say: string, en: string, l: Lang, n: number) => {
    setLit(0); setTalking(true);
    const spokeIt = await speak(say, en, l, (p) => { if (n === job.current) setLit(p); });
    if (!spokeIt && n === job.current) {
      const steps = Math.min(40, Math.max(8, Math.round(say.length / 3)));
      for (let i = 1; i <= steps && n === job.current; i++) { setLit(i / steps); await new Promise((r) => window.setTimeout(r, 24)); }
    }
    if (n === job.current) { setLit(1); setTalking(false); }
  }, []);

  /* show and say one answer */
  const answer = useCallback(async (say: string, en: string, tone: Tone, l: Lang, n: number) => {
    if (n !== job.current) return;
    setMsg({ text: say, tone, lang: l }); setPhase("reply"); setPicking(false); move(MOVE[tone]);
    bub.current?.animate([{ transform: "translateY(8px) scale(.82)", opacity: 0 }, { transform: "translateY(-2px) scale(1.03)", opacity: 1, offset: 0.62 }, { transform: "none", opacity: 1 }],
      { duration: 380, easing: "cubic-bezier(.2,.9,.3,1.2)" });
    stopLater();
    await sayIt(say, en, l, n);
    if (n === job.current) later(tone === "err" ? 6000 : 4000);
  }, [later, move, sayIt]);

  const ask = useCallback(async (said: string, id?: string) => {
    const q = said.trim(); if (!q) { setPhase("typing"); return; }
    /* what Madz said in the end goes back to the Assist chat it came from */
    const tell = (say: string, en: string, tone: Tone, lang: Lang) => { if (id) send<MadzSaid>(LINK.madzSaid, { id, say, en, tone, lang }); };
    const n = ++job.current, p = prefRef.current, u = uiOf(p);
    stopLater(); hush(); setText(""); setHeard(q); setPhase("thinking"); setPicking(false); move("Thinking");
    let r: Reply;
    try { r = await (await fetch("/api/madz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q, lang: p }) })).json(); }
    catch { r = { say: SAY.offline[u], en: SAY.offline.en, tone: "err", lang: u }; }
    if (n !== job.current) return;
    const tone: Tone = r.tone === "ok" || r.tone === "err" ? r.tone : "info";
    const said2 = r.say || "OK", en = r.en || said2;
    const l: Lang = r.lang === "ta" || r.lang === "mix" || r.lang === "en" ? r.lang : /[\u0B80-\u0BFF]/.test(said2) ? "mix" : "en";
    if (r.act) {
      setMsg({ text: said2, tone: "info", lang: l }); setPhase("doing"); setLit(1);
      void speak(said2, en, l);
      const done = await press(r.act, { path: pathRef.current, go: (to) => router.push(to), host });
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
    if (r.go && /^\/[a-z0-9/-]*$/.test(r.go) && r.go !== pathRef.current) { const go = r.go; window.setTimeout(() => router.push(go), 700); }
  }, [answer, host, move, router]);

  const listen = useCallback(() => {
    const C = Ctor(); stopLater(); hush(); ++job.current; setTalking(false);
    if (!C) { setPhase("typing"); window.setTimeout(() => input.current?.focus(), 30); return; }
    { const old = rec.current; rec.current = null; try { old?.abort(); } catch { /* none */ } }
    { const saved = readReply(); if (saved !== prefRef.current) { prefRef.current = saved; setPrefState(saved); } }   // changed on another screen or tab
    const u = uiOf(prefRef.current);
    const r = new C(); r.lang = micOf(prefRef.current) === "ta" ? "ta-IN" : "en-IN"; r.interimResults = true; r.continuous = false; rec.current = r;
    let final = "", failed = false;
    r.onresult = (e) => {
      let t = ""; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) final = t; }
      setHeard(t);
    };
    r.onerror = (e) => {
      if (rec.current !== r) return;                // stopped on purpose (a new language, typing instead)
      failed = true;
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
        setPhase("typing"); setMsg({ text: SAY.blocked[u], tone: "err", lang: u }); window.setTimeout(() => input.current?.focus(), 30);
      } else void answer(SAY.quiet[u], SAY.quiet.en, "info", u, job.current);
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      if (final) void ask(final); else if (!failed) void answer(SAY.quiet[u], SAY.quiet.en, "info", u, job.current);
    };
    setHeard(""); setMsg({ text: "", tone: "info", lang: u }); setPhase("listening"); tap();
    try { r.start(); } catch { setPhase("typing"); }
  }, [answer, ask]);

  /* each double tap on the robot: wave once at the start, then listen */
  useEffect(() => {
    const handed = askedRef.current;
    if (handed) { move("Thinking"); const t = window.setTimeout(() => void ask(handed.text, handed.id), 60); return () => window.clearTimeout(t); }
    if (again <= 1) move("Waving");
    const t = window.setTimeout(listen, 200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new double tap (or hand-over), not a new `listen`
  }, [again]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const jobs = job;   // the same box for the whole life of the bubble
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); stopLater(); hush(); ++jobs.current; const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } };
  }, [onClose]);

  const pickPref = (p: ReplyPref) => {
    const micChanged = micOf(p) !== micOf(prefRef.current);
    setPrefState(p); prefRef.current = p; setReply(p); setPicking(false); tap();
    if (phase === "listening" && micChanged) { const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } window.setTimeout(listen, 60); }
    if (phase === "reply") later(4000);
  };
  const openPicker = () => { setPicking((v) => !v); stopLater(); };

  const toggleVoice = () => { const on = !voice; setVoice(on); setVoiceState(on); if (!on) { setTalking(false); setLit(1); } };
  const tapBubble = () => {
    if (picking) { setPicking(false); return; }
    if (phase === "reply") { onClose(); return; }
    if (phase === "listening") { const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } setPhase("typing"); window.setTimeout(() => input.current?.focus(), 30); }
  };

  const status = phase === "reply" ? (talking ? STATUS.speaking : STATUS[msg.tone]) : STATUS[phase];
  const statusLang = phase === "reply" || phase === "doing" ? msg.lang : ui;
  const mood = phase === "reply" ? (talking ? "talk" : msg.tone) : phase;
  /* the answer as words, each lit once the voice has reached it */
  const parts = msg.text.split(/(\s+)/), total = msg.text.length || 1;
  let at = 0;
  const icon = "grid size-11 shrink-0 place-items-center rounded-full";

  return (
    <div ref={wrap} className="pointer-events-none fixed left-0 top-0 z-40" style={{ opacity: 0, transition: "transform .2s linear, opacity .15s" }} aria-live="polite">
      <div ref={bub} data-madz-bubble data-madz-state={phase} data-madz-tone={phase === "reply" ? msg.tone : undefined} data-madz-talking={talking ? "1" : undefined} role="status"
        onClick={(e) => { if ((e.target as HTMLElement).closest("button, input, form")) return; tapBubble(); }}
        onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }}
        className="madz-bubble pointer-events-auto relative w-max min-w-[236px] max-w-[min(312px,84vw)]">
        <span className="madz-ring" aria-hidden />
        <div className="madz-glass relative px-3 pb-2.5 pt-1">
          {/* Madz, what it is doing, the reply language, the voice */}
          <div className="flex h-11 items-center gap-2">
            <MadzFace mood={mood} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] leading-none">
              <b className="font-extrabold tracking-[.02em]">Madz</b>
              {status[statusLang] !== "Madz" && <span className="madz-status ml-1.5 font-semibold" data-madz-status>{status[statusLang]}</span>}
            </span>
            {talking && <span className="madz-eq -mr-0.5" aria-hidden><i /><i /><i /><i /></span>}
            <button type="button" onClick={openPicker} aria-expanded={picking} aria-label={`Reply language: ${REPLY_LABEL[pref].long}`} data-madz-langpill={pref}
              className="madz-pill -my-1.5 flex h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold">
              <Languages size={13} aria-hidden />{REPLY_LABEL[pref].short}
            </button>
            <button type="button" onClick={toggleVoice} aria-pressed={voice} aria-label={voice ? "Turn Madz's voice off" : "Turn Madz's voice on"} data-madz-voice
              className={icon + " -my-1.5 -mr-2 opacity-75 hover:opacity-100"}>{voice ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
          </div>

          {picking && (
            <div className="madz-seg mb-1 grid grid-cols-4 gap-1 rounded-[14px] p-1" role="radiogroup" aria-label="Madz replies in" data-madz-picker>
              {PREFS.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={pref === p} aria-label={REPLY_LABEL[p].aria} onClick={() => pickPref(p)} data-madz-reply-lang={p}
                  className="min-h-11 min-w-0 rounded-[11px] px-1 text-[12.5px] font-bold">{REPLY_LABEL[p].short}</button>
              ))}
            </div>
          )}

          {phase === "listening" && (
            <div className="flex min-h-[26px] items-center gap-2.5">
              <span className="madz-wave" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ animationDelay: `${i * 0.09}s` }} />)}</span>
              <span className={"min-w-0 text-[14.5px] font-semibold leading-snug" + (heard ? "" : " madz-hint")} data-madz-heard>{heard || SAY.listen[ui]}</span>
            </div>
          )}
          {phase === "thinking" && (
            <div className="flex min-h-[26px] items-center gap-2.5">
              <span className="madz-orbit" aria-hidden><i /><i /><i /></span>
              <span className="madz-hint min-w-0 truncate text-[14px] font-medium italic">“{heard}”</span>
            </div>
          )}
          {(phase === "doing" || phase === "reply") && (
            <p className="text-[15px] font-semibold leading-snug" data-madz-reply={phase === "reply" ? msg.tone : undefined}>
              {parts.map((w, i) => {
                if (!w.trim()) { at += w.length; return w; }
                const start = at; at += w.length;
                const on = phase === "doing" || lit >= 1 || (start + w.length) / total <= lit + 0.001;
                const now = talking && !on && start / total <= lit + 0.04;
                return <span key={i} className="madz-w" data-on={on ? "1" : undefined} data-now={now ? "1" : undefined}>{w}</span>;
              })}
            </p>
          )}
          {phase === "doing" && <span className="madz-busy mt-2 block" aria-hidden><i /></span>}
          {phase === "typing" && (
            <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={msg.text || SAY.type[ui]} aria-label="Type to Madz" data-madz-input
                className="madz-input h-11 min-w-0 flex-1 rounded-full px-3.5 text-[14px] font-medium outline-none" />
              <button type="submit" disabled={!text.trim()} aria-label="Send" data-madz-send className={icon + " madz-send disabled:opacity-35"}><SendHorizontal size={17} /></button>
            </form>
          )}
        </div>
        {/* a trail of thought dots down to the robot's head */}
        <span className="madz-trail" aria-hidden><i /><i /><i /></span>
      </div>
    </div>
  );
}
