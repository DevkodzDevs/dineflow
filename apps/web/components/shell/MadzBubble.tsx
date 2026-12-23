"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertCircle, Check, Mic, SendHorizontal, Volume2, VolumeX } from "lucide-react";
import { tap } from "@/components/ui";
import { LANG_COOKIE, readLang, scriptOf } from "@/lib/say";
import type { PetHost } from "@/lib/pet-robot/host";
import { hush, setVoice, speak, voiceOn } from "@/lib/madz/voice";
import { press, type Act } from "@/lib/madz/press";
import type { RobotSpot } from "./MadzTalk";

export type MadzBubbleProps = {
  host: RefObject<PetHost | null>;
  /** where the robot stands now; `watch` calls back each time it moves (5 times a second) */
  spot: RefObject<RobotSpot | null>; watch: (f: (s: RobotSpot | null) => void) => () => void;
  /** goes up by one with each double tap on the robot: listen again */
  again: number; onClose: () => void;
};
type Tone = "ok" | "info" | "err";
type Lang = "en" | "ta";
type Phase = "listening" | "thinking" | "doing" | "reply" | "typing";
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
type Reply = { say?: string; en?: string; tone?: Tone; go?: string; act?: Act };

const LANG_KEY = "df-madz-lang";
const firstLang = (): Lang => {
  try { const v = localStorage.getItem(LANG_KEY); if (v === "ta" || v === "en") return v; } catch { /* none */ }
  const c = document.cookie.split("; ").find((x) => x.startsWith(LANG_COOKIE + "="))?.split("=")[1];
  return scriptOf(readLang(c ? decodeURIComponent(c) : null)) === "ta" ? "ta" : "en";
};
const Ctor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const MOVE: Record<Tone, string> = { ok: "Excited", info: "Happy", err: "Surprised" };
const SAY = {
  listen: { en: "Listening…", ta: "சொல்லுங்க…" },
  think: { en: "Hmm…", ta: "ம்ம்…" },
  type: { en: "Type to Madz", ta: "Madz-க்கு type பண்ணுங்க" },
  offline: { en: "I couldn't reach the server. Try again.", ta: "Server-ஐ அடைய முடியல. மறுபடி try பண்ணுங்க." },
  blocked: { en: "The mic is blocked. Type instead.", ta: "Mic block ஆயிருக்கு. Type பண்ணுங்க." },
  quiet: { en: "I didn't catch that. Double-tap me again.", ta: "சரியா கேக்கல. மறுபடி double-tap பண்ணுங்க." },
};

/**
 * Madz's speech bubble (2026-12-23, the owner: "no big message box — a small doodle bubble over the robot's head, and say the
 * answer out loud, in Tamil or English like a person"). It sits over the robot's head and follows it as it moves; it never
 * takes the page's taps except on itself. Double-tap the robot: it listens (EN or த — the chip switches and is remembered).
 * The answer pops up short, is spoken, and fades a few seconds after the voice ends; tap the bubble to close it sooner.
 * When the answer is "I'll do it", the robot flies to the real button on the screen and presses it (lib/madz/press.ts).
 */
export function MadzBubble({ host, spot, watch, again, onClose }: MadzBubbleProps) {
  const router = useRouter(), path = usePathname();
  const [phase, setPhase] = useState<Phase>("listening");
  const [lang, setLangState] = useState<Lang>(firstLang);
  const [heard, setHeard] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: Tone }>({ text: "", tone: "info" });
  const [text, setText] = useState("");
  const [voice, setVoiceState] = useState(voiceOn);
  const wrap = useRef<HTMLDivElement>(null), bub = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const rec = useRef<Rec | null>(null), hide = useRef<number | null>(null), hover = useRef(false), job = useRef(0);
  const pathRef = useRef(path), langRef = useRef(lang);
  useEffect(() => { pathRef.current = path; langRef.current = lang; });
  const move = useCallback((name: string) => { try { host.current?.perform(name); } catch { /* restarting */ } }, [host]);

  /* follow the robot's head */
  useEffect(() => {
    const place = (s: RobotSpot | null) => {
      const w = wrap.current, b = bub.current; if (!w || !b) return;
      if (!s) { w.style.opacity = "0"; return; }
      const vw = innerWidth, bw = b.offsetWidth, bh = b.offsetHeight;
      const headTop = s.y - s.h * 0.92, under = headTop - bh - 18 < 8;     // no room above: hang under the feet instead
      const left = Math.max(8, Math.min(vw - bw - 8, s.x - bw / 2));
      const top = under ? Math.min(innerHeight - bh - 8, s.y + 12) : headTop - bh - 14;
      w.style.opacity = "1";
      w.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      b.style.setProperty("--tail", `${Math.max(18, Math.min(bw - 18, s.x - left))}px`);
      b.dataset.under = under ? "1" : "";
    };
    place(spot.current);
    return watch(place);
  }, [spot, watch, phase, msg, heard]);

  const later = useCallback((ms: number) => {
    if (hide.current) window.clearTimeout(hide.current);
    hide.current = window.setTimeout(function tick() { if (hover.current) { hide.current = window.setTimeout(tick, 1500); return; } onClose(); }, ms);
  }, [onClose]);
  const stopLater = () => { if (hide.current) { window.clearTimeout(hide.current); hide.current = null; } };

  /* show and say one answer */
  const answer = useCallback(async (say: string, en: string, tone: Tone, l: Lang, n: number) => {
    if (n !== job.current) return;
    setMsg({ text: say, tone }); setPhase("reply"); move(MOVE[tone]);
    bub.current?.animate([{ transform: "scale(.6) rotate(-3deg)", opacity: 0 }, { transform: "scale(1.06) rotate(1deg)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "ease-out" });
    stopLater();
    await speak(say, en, l);
    if (n === job.current) later(tone === "err" ? 6000 : 4000);
  }, [later, move]);

  const ask = useCallback(async (said: string, l: Lang) => {
    const q = said.trim(); if (!q) { setPhase("typing"); return; }
    const n = ++job.current;
    stopLater(); hush(); setText(""); setHeard(q); setPhase("thinking"); move("Thinking");
    let r: Reply;
    try { r = await (await fetch("/api/madz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q, lang: l }) })).json(); }
    catch { r = { say: SAY.offline[l], en: SAY.offline.en, tone: "err" }; }
    if (n !== job.current) return;
    const tone: Tone = r.tone === "ok" || r.tone === "err" ? r.tone : "info";
    const said2 = r.say || "OK", en = r.en || said2;
    const al: Lang = /[\u0B80-\u0BFF]/.test(said2) ? "ta" : l;
    if (r.act) {
      setMsg({ text: said2, tone: "info" }); setPhase("doing");
      void speak(said2, en, al);
      const done = await press(r.act, { path: pathRef.current, go: (p) => router.push(p), host });
      if (n !== job.current) return;
      await answer(al === "ta" ? done.ta : done.en, done.en, done.ok ? "ok" : "err", al, n);
      return;
    }
    void answer(said2, en, tone, al, n);
    if (r.go && /^\/[a-z0-9/-]*$/.test(r.go) && r.go !== pathRef.current) { const go = r.go; window.setTimeout(() => router.push(go), 700); }
  }, [answer, host, move, router]);

  const listen = useCallback(() => {
    const C = Ctor(); stopLater(); hush(); ++job.current;
    if (!C) { setPhase("typing"); window.setTimeout(() => input.current?.focus(), 30); return; }
    { const old = rec.current; rec.current = null; try { old?.abort(); } catch { /* none */ } }
    const l = langRef.current;
    const r = new C(); r.lang = l === "ta" ? "ta-IN" : "en-IN"; r.interimResults = true; r.continuous = false; rec.current = r;
    let final = "", failed = false;
    r.onresult = (e) => {
      let t = ""; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) final = t; }
      setHeard(t);
    };
    r.onerror = (e) => {
      if (rec.current !== r) return;                // stopped on purpose (a new language, typing instead)
      failed = true;
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
        setPhase("typing"); setMsg({ text: SAY.blocked[l], tone: "err" }); window.setTimeout(() => input.current?.focus(), 30);
      } else void answer(SAY.quiet[l], SAY.quiet.en, "info", l, job.current);
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      if (final) void ask(final, l); else if (!failed) void answer(SAY.quiet[l], SAY.quiet.en, "info", l, job.current);
    };
    setHeard(""); setMsg({ text: "", tone: "info" }); setPhase("listening"); tap();
    try { r.start(); } catch { setPhase("typing"); }
  }, [answer, ask]);

  /* each double tap on the robot: wave once at the start, then listen */
  useEffect(() => {
    if (again <= 1) move("Waving");
    const t = window.setTimeout(listen, 200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new double tap, not a new `listen`
  }, [again]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const jobs = job;   // the same box for the whole life of the bubble
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); stopLater(); hush(); ++jobs.current; const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } };
  }, [onClose]);

  const pickLang = (l: Lang) => {
    setLangState(l); langRef.current = l; try { localStorage.setItem(LANG_KEY, l); } catch { /* this visit */ }
    if (phase === "listening") { const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } window.setTimeout(listen, 60); }
  };

  const toggleVoice = () => { const on = !voice; setVoice(on); setVoiceState(on); };
  const tapBubble = () => {
    if (phase === "reply") { onClose(); return; }
    if (phase === "listening") { const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* none */ } setPhase("typing"); window.setTimeout(() => input.current?.focus(), 30); }
  };

  const chip = "grid size-11 shrink-0 place-items-center rounded-full text-[13px] font-bold";
  const toneIcon = msg.tone === "ok" ? <Check size={16} aria-hidden className="mt-[3px] shrink-0 text-[var(--color-green)]" />
    : msg.tone === "err" ? <AlertCircle size={16} aria-hidden className="mt-[3px] shrink-0 text-[var(--color-red)]" /> : null;

  return (
    <div ref={wrap} className="pointer-events-none fixed left-0 top-0 z-40" style={{ opacity: 0, transition: "transform .2s linear, opacity .15s" }} aria-live="polite">
      <div ref={bub} data-madz-bubble data-madz-state={phase} data-madz-tone={phase === "reply" ? msg.tone : undefined} role="status"
        onClick={(e) => { if ((e.target as HTMLElement).closest("button, input, form")) return; tapBubble(); }}
        onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }}
        className="madz-bubble pointer-events-auto relative flex w-max max-w-[min(300px,80vw)] items-start gap-2 px-3.5 py-2.5 text-[14.5px] font-semibold leading-snug">
        {phase === "listening" && <>
          <span className="flex h-11 items-center gap-1.5" aria-hidden><Mic size={16} />{[0, 1, 2, 3].map((i) => <span key={i} className="madz-bar" style={{ animationDelay: `${i * 0.11}s` }} />)}</span>
          <span className="min-w-0 self-center" data-madz-heard>{heard || SAY.listen[lang]}</span>
          <span className="ml-1 flex shrink-0 gap-0.5 self-center">
            <button type="button" onClick={() => pickLang("en")} aria-pressed={lang === "en"} aria-label="Speak English" data-madz-lang="en" className={chip} style={lang === "en" ? { background: "var(--color-paper-ink)", color: "var(--color-paper)" } : undefined}>EN</button>
            <button type="button" onClick={() => pickLang("ta")} aria-pressed={lang === "ta"} aria-label="தமிழில் பேசுங்க" data-madz-lang="ta" className={chip} style={lang === "ta" ? { background: "var(--color-paper-ink)", color: "var(--color-paper)" } : undefined}>த</button>
          </span>
        </>}
        {phase === "thinking" && <span className="flex h-11 items-center gap-2"><span className="flex gap-1" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="madz-dot" style={{ animationDelay: `${i * 0.13}s` }} />)}</span><span className="max-w-[200px] truncate font-medium opacity-70">{heard || SAY.think[lang]}</span></span>}
        {(phase === "doing" || phase === "reply") && <>
          {phase === "doing" ? <span className="madz-dot mt-[7px] shrink-0" aria-hidden /> : toneIcon}
          <span className="min-w-0 self-center py-[11px]" data-madz-reply={phase === "reply" ? msg.tone : undefined}>{msg.text}</span>
          {phase === "reply" && <button type="button" onClick={toggleVoice} aria-pressed={voice} aria-label={voice ? "Turn Madz's voice off" : "Turn Madz's voice on"} data-madz-voice className={chip + " -mr-1.5 opacity-70 hover:opacity-100"}>{voice ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>}
        </>}
        {phase === "typing" && (
          <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void ask(text, lang); }}>
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={msg.text || SAY.type[lang]} aria-label="Type to Madz" data-madz-input
              className="h-11 w-[min(210px,58vw)] min-w-0 rounded-full border-2 bg-transparent px-3.5 text-[14px] font-medium outline-none" style={{ borderColor: "color-mix(in srgb, var(--color-paper-ink) 35%, transparent)" }} />
            <button type="submit" disabled={!text.trim()} aria-label="Send" data-madz-send className={chip + " disabled:opacity-35"} style={{ background: "var(--color-paper-ink)", color: "var(--color-paper)" }}><SendHorizontal size={17} /></button>
          </form>
        )}
        <svg className="madz-tail" width="26" height="16" viewBox="0 0 26 16" aria-hidden><path d="M1 1 C 8 3, 11 8, 9 15 C 14 9, 19 4, 25 1" /></svg>
      </div>
    </div>
  );
}
