"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Mail, Mic, SendHorizontal, X } from "lucide-react";
import { cn, tap } from "@/components/ui";
import { LANG_COOKIE, readLang, scriptOf } from "@/lib/say";
import type { PetHost } from "@/lib/pet-robot/host";
import type { RobotSpot } from "./MadzTalk";

export type MadzCardProps = { at: RobotSpot; host: RefObject<PetHost | null>; onClose: () => void };
type Tone = "ok" | "info" | "err";
type Line = { id: number; who: "me" | "madz"; text: string; tone?: Tone };
type Phase = "listening" | "thinking" | "ready";
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };

const speechLang = () => {
  const v = document.cookie.split("; ").find((c) => c.startsWith(LANG_COOKIE + "="))?.split("=")[1];
  const s = scriptOf(readLang(v ? decodeURIComponent(v) : null));
  return s === "ta" ? "ta-IN" : s === "hi" ? "hi-IN" : "en-IN";
};
const Ctor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
/** the robot's answer to each kind of reply (clip names the engine knows; an unknown one is ignored) */
const MOVE: Record<Tone, string> = { ok: "Excited", info: "Happy", err: "Surprised" };

/**
 * Madz's talk card (2026-12-23 — lib/madz/, api/madz). It opens beside the robot after a double tap and starts listening at
 * once (the browser's own speech recognition, in the app's language: English, Tamil or Hindi); a mic button listens again and
 * a box takes typing where speech is not available. Each reply comes out of the robot as a letter that flies to the card and
 * opens into the answer, while the robot reacts — excited when something was done, happy with news, surprised at a problem.
 * A reply that names a screen opens it. The card never covers the whole screen and the page under it keeps working.
 */
export function MadzCard({ at, host, onClose }: MadzCardProps) {
  const router = useRouter(), path = usePathname();
  const [lines, setLines] = useState<Line[]>([]);
  const [phase, setPhase] = useState<Phase>("ready");
  const [heard, setHeard] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const rec = useRef<Rec | null>(null);
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), env = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const seq = useRef(0), fly = useRef<number | null>(null);
  const canListen = Ctor() !== null;
  const move = useCallback((name: string) => { try { host.current?.perform(name); } catch { /* the robot is restarting */ } }, [host]);

  const send = useCallback(async (said: string) => {
    const q = said.trim(); if (!q) { setPhase("ready"); return; }
    setLines((l) => [...l.slice(-7), { id: ++seq.current, who: "me", text: q }]);
    setText(""); setHeard(""); setPhase("thinking"); move("Thinking");
    let r: { say?: string; tone?: Tone; go?: string };
    try { r = await (await fetch("/api/madz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q }) })).json(); }
    catch { r = { say: "I couldn't reach the server. Check the connection and try again.", tone: "err" }; }
    const tone: Tone = r.tone === "ok" || r.tone === "err" ? r.tone : "info";
    const id = ++seq.current; fly.current = id;
    setLines((l) => [...l.slice(-7), { id, who: "madz", text: r.say || "Done.", tone }]);
    setPhase("ready"); move(MOVE[tone]);
    if (r.go && /^\/[a-z0-9/-]*$/.test(r.go)) {
      const go = r.go;
      window.setTimeout(() => { if (go === path) router.refresh(); else router.push(go); }, 900);
    }
  }, [move, path, router]);

  const listen = useCallback(() => {
    const C = Ctor(); if (!C) { input.current?.focus(); return; }
    try { rec.current?.abort(); } catch { /* none */ }
    const r = new C(); r.lang = speechLang(); r.interimResults = true; r.continuous = false; rec.current = r;
    let final = "";
    r.onresult = (e) => {
      let t = ""; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) final = t; }
      setHeard(t);
    };
    r.onerror = (e) => { setPhase("ready"); setNote(e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone is blocked for this site. Type instead, or allow it in the browser." : e.error === "no-speech" ? "I didn't hear anything. Tap the mic and try again." : null); };
    r.onend = () => { rec.current = null; if (final) void send(final); else setPhase((p) => (p === "listening" ? "ready" : p)); };
    setNote(null); setHeard(""); setPhase("listening"); tap();
    try { r.start(); } catch { setPhase("ready"); }
  }, [send]);

  /* open: wave, and listen straight away (the double tap was the "talk to me") */
  useEffect(() => {
    move("Waving");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) box.current?.animate([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" });
    const t = window.setTimeout(() => { if (canListen) listen(); else input.current?.focus(); }, 250);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", key); try { rec.current?.abort(); } catch { /* none */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the card opens
  }, []);

  /* a new reply: a letter flies from the robot's head to where the reply will sit, then opens into it */
  useLayoutEffect(() => {
    const id = fly.current; if (id == null) return; fly.current = null;
    const el = list.current?.querySelector<HTMLElement>(`[data-line="${id}"]`), e = env.current;
    list.current?.scrollTo({ top: list.current.scrollHeight });
    if (!el || !e || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.getBoundingClientRect(), fx = at.x - 14, fy = at.y - at.h * 0.85;
    el.style.opacity = "0";
    e.style.display = "flex";
    const a = e.animate([
      { transform: `translate(${fx}px, ${fy}px) scale(.4) rotate(-12deg)`, opacity: 0 },
      { transform: `translate(${(fx + to.left) / 2}px, ${Math.min(fy, to.top) - 40}px) scale(1) rotate(6deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${to.left + 8}px, ${to.top + 4}px) scale(.9) rotate(0deg)`, opacity: 1 },
    ], { duration: 560, easing: "cubic-bezier(.3,.7,.2,1)" });
    a.onfinish = () => { e.style.display = "none"; el.style.opacity = ""; el.animate([{ opacity: 0, transform: "scaleY(.3)" }, { opacity: 1, transform: "scaleY(1)" }], { duration: 240, easing: "ease-out" }); };
  }, [lines, at]);

  /* beside the robot on a wide screen; a sheet above the tab bar on a phone */
  const [vw, vh] = typeof window === "undefined" ? [1280, 800] : [window.innerWidth, window.innerHeight];
  const phone = vw < 640, W = 360;
  const side = at.x < vw / 2 ? at.x + at.h * 0.4 + 12 : at.x - at.h * 0.4 - 12 - W;
  const pos = phone ? { left: 12, right: 12, bottom: 84 }
    : at.y > 380 ? { left: Math.max(12, Math.min(vw - W - 12, side)), bottom: Math.max(12, vh - at.y), width: W, maxHeight: Math.min(460, at.y - 12) }
    : { left: Math.max(12, Math.min(vw - W - 12, side)), top: Math.max(12, at.y - at.h), width: W, maxHeight: 460 };

  const status = phase === "listening" ? (heard ? "Listening…" : "Listening — say it") : phase === "thinking" ? "On it…" : lines.length ? "Ask me more" : "Tap the mic or type";
  return (
    <>
      <div ref={box} role="dialog" aria-label="Madz" data-madz-card data-madz-state={phase}
        className="fixed z-40 flex flex-col overflow-hidden rounded-[22px] border border-[var(--color-line)] bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-[0_18px_50px_rgba(0,0,0,.35)]"
        style={pos}>
        <div className="flex items-center gap-3 px-4 pt-3 pb-2">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)]", phase === "listening" && "animate-pulse")}><Bot size={18} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold leading-tight">Madz</div>
            <div className="truncate text-[12.5px] text-[var(--color-label-2)]" data-madz-status aria-live="polite">{status}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Madz" className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--color-label-2)] hover:bg-[var(--color-fill)]"><X size={18} /></button>
        </div>

        <div ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-2" style={{ maxHeight: phone ? "42vh" : undefined }}>
          {lines.length === 0 && phase !== "listening" && (
            <p className="text-[13px] leading-snug text-[var(--color-label-2)]">Say or type things like “join table 4 and 5”, “is bill 23 paid?”, “is room 102 clean?”, “open the kitchen” or “what’s happening?”</p>
          )}
          {lines.map((l) => l.who === "me"
            ? <div key={l.id} data-line={l.id} className="ml-auto w-fit max-w-[85%] rounded-[16px] rounded-br-[6px] bg-[var(--color-fill)] px-3 py-2 text-[14px] leading-snug">{l.text}</div>
            : <div key={l.id} data-line={l.id} data-madz-reply={l.tone} style={{ transformOrigin: "top left" }}
                className={cn("w-fit max-w-[92%] rounded-[16px] rounded-tl-[6px] border px-3 py-2 text-[14px] leading-snug",
                  l.tone === "err" ? "border-[var(--color-red)] bg-[var(--color-red-2)]" : l.tone === "ok" ? "border-[var(--color-green)] bg-[var(--color-green-2)]" : "border-[var(--color-line)] bg-[var(--color-bg-3)]")}>
                <span className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-label-2)]"><Mail size={12} aria-hidden />From Madz</span>{l.text}
              </div>)}
          {phase === "listening" && heard && <div className="ml-auto w-fit max-w-[85%] rounded-[16px] rounded-br-[6px] border border-dashed border-[var(--color-line)] px-3 py-2 text-[14px] italic text-[var(--color-label-2)]">{heard}</div>}
          {phase === "thinking" && <div className="flex gap-1 px-1 py-2" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-2 animate-bounce rounded-full bg-[var(--color-label-3)]" style={{ animationDelay: `${i * 0.12}s` }} />)}</div>}
          {note && <p className="text-[12.5px] text-[var(--color-orange)]" data-madz-note>{note}</p>}
        </div>

        <form className="flex items-center gap-2 border-t border-[var(--color-separator)] px-3 py-2.5" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          {canListen && <button type="button" onClick={() => (phase === "listening" ? rec.current?.stop() : listen())} disabled={phase === "thinking"} aria-label={phase === "listening" ? "Stop listening" : "Speak to Madz"} data-madz-mic
            className={cn("grid size-11 shrink-0 place-items-center rounded-full", phase === "listening" ? "bg-[var(--color-red)] text-white" : "bg-[var(--color-fill)] text-[var(--color-label)]")}><Mic size={18} /></button>}
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Type to Madz" aria-label="Type to Madz" data-madz-input
            className="h-11 min-w-0 flex-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] px-4 text-[14px] outline-none focus:border-[var(--color-tint)]" />
          <button type="submit" disabled={!text.trim() || phase === "thinking"} aria-label="Send" data-madz-send className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-tint)] text-[var(--color-on-tint)] disabled:opacity-40"><SendHorizontal size={18} /></button>
        </form>
      </div>
      {/* the letter that carries each reply from the robot to the card */}
      <div ref={env} aria-hidden className="pointer-events-none fixed left-0 top-0 z-40 hidden size-8 items-center justify-center rounded-[8px] bg-[var(--color-tint)] text-[var(--color-on-tint)] shadow-lg" style={{ willChange: "transform" }}><Mail size={16} /></div>
    </>
  );
}
