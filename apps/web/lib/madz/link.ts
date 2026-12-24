/**
 * Madz × Assist (2026-12-24, the owner: "how does the AI chat box work together with Madz"). The robot's bubble
 * (components/shell/MadzBubble.tsx) and the Assist panel (components/assist/Assist.tsx) talk through window events, so neither
 * imports the other and neither loads the other's code.
 *
 *  - Typed or spoken into Assist, an ask the robot understands by its own rules goes to Madz: a question about the house
 *    (a bill, a room, a table, "what's happening") is answered by Madz inside the chat; one that changes the screen (open a
 *    screen, press a button, join or create tables) is handed to the robot, the panel steps aside and the robot does it.
 *  - Said to Madz, an ask it does not understand goes to Assist: the bubble says so, a spark flies to Assist, Assist opens
 *    with the question.
 *  - While Assist thinks, the robot thinks; when Assist answers, the robot is pleased.
 */
import { parse, type Lang } from "./commands";

export const LINK = {
  /** Assist → robot: do this ({ id, text }) */
  madzAsk: "df-madz-ask",
  /** robot → Assist: what Madz said in the end ({ id, say, tone, lang }) */
  madzSaid: "df-madz-said",
  /** robot → Assist: please take this one ({ text }) */
  assistAsk: "df-assist-ask",
  /** either side: the robot should play this move ({ name }) */
  mood: "df-madz-mood",
  /** either side came or went */
  presence: "df-link-presence",
} as const;

export type MadzAsk = { id: string; text: string };
export type MadzSaid = { id: string; say: string; en: string; tone: "ok" | "info" | "err"; lang: Lang };
export type AssistAsk = { text: string };

type Spot = { x: number; y: number; h: number } | null;
type W = Window & { __dfMadz?: number; __dfAssist?: number; __dfMadzSpot?: () => Spot };
const w = () => (typeof window === "undefined" ? null : (window as W));

export function send<T>(name: string, detail: T) { w()?.dispatchEvent(new CustomEvent(name, { detail })); }
export function listen<T>(name: string, f: (d: T) => void) {
  const h = (e: Event) => f((e as CustomEvent<T>).detail);
  window.addEventListener(name, h);
  return () => window.removeEventListener(name, h);
}

/** say that one side is on the page (a count, so a remount never leaves it wrong); returns the "gone" call */
export function present(who: "madz" | "assist") {
  const win = w(); if (!win) return () => {};
  const key = who === "madz" ? "__dfMadz" : "__dfAssist";
  win[key] = (win[key] ?? 0) + 1; send(LINK.presence, null);
  return () => { win[key] = Math.max(0, (win[key] ?? 1) - 1); send(LINK.presence, null); };
}
export const madzHere = () => (w()?.__dfMadz ?? 0) > 0;
export const assistHere = () => (w()?.__dfAssist ?? 0) > 0;

/** the robot tells Assist where its head is (for the spark) */
export function shareSpot(f: () => Spot) { const win = w(); if (!win) return () => {}; win.__dfMadzSpot = f; return () => { if (win.__dfMadzSpot === f) delete win.__dfMadzSpot; }; }
export function madzHead(): { x: number; y: number } | null {
  const s = w()?.__dfMadzSpot?.();
  return s && s.h > 0 ? { x: s.x, y: s.y - s.h * 0.85 } : null;
}

/** Which of Madz's commands an ask is: "say" = Madz answers in the chat, "do" = the robot does it on the screen, null = Assist's */
export function madzKind(text: string): "say" | "do" | null {
  const k = parse(text).k;
  if (k === "bill" || k === "room" || k === "table" || k === "summary") return "say";
  if (k === "go" || k === "press" || k === "join_tables" || k === "create_tables") return "do";
  return null;
}

/** what Madz says when it passes a question on to Assist */
export const TO_ASSIST: Record<Lang, string> = {
  en: "Ooh, that's one for Assist. Asking now!",
  mix: "இது Assist-க்கு தான் தெரியும், இதோ கேக்குறேன்!",
  ta: "இது Assist-க்கு தான் தெரியும், இதோ கேக்குறேன்!",
};

const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
export const centreOf = (el: Element | null) => (el ? centre(el.getBoundingClientRect()) : null);

/**
 * A spark that flies from one point to another along an arc, with two smaller sparks behind it — the hand-over made visible.
 * Only transform and opacity move (the compositor does it); it removes itself. With reduced motion it does nothing.
 */
export function spark(from: { x: number; y: number } | null, to: { x: number; y: number } | null, ms = 620): Promise<void> {
  if (!from || !to || typeof document === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const lift = Math.min(140, Math.max(50, Math.hypot(to.x - from.x, to.y - from.y) * 0.28));
  const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
  const at = (p: { x: number; y: number }, s: number) => `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%) scale(${s})`;
  const bits = [0, 1, 2].map((i) => {
    const el = document.createElement("span");
    el.className = "link-spark"; el.dataset.linkSpark = String(i); el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    const k = 1 - i * 0.3;
    const a = el.animate([
      { transform: at(from, 0.3 * k), opacity: 0 },
      { transform: at(mid, 1.15 * k), opacity: 1, offset: 0.5 },
      { transform: at(to, 0.55 * k), opacity: 0.9, offset: 0.92 },
      { transform: at(to, 0.2), opacity: 0 },
    ], { duration: ms, delay: i * 70, easing: "cubic-bezier(.5,0,.3,1)", fill: "both" });
    return a.finished.catch(() => undefined).finally(() => el.remove());
  });
  return Promise.all(bits).then(() => undefined);
}

/** a short pulse on the element the spark reached */
export function land(el: Element | null) {
  if (!(el instanceof HTMLElement) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ transform: "scale(1)" }, { transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(.3,1.6,.5,1)", composite: "add" });
}
