"use client";
import { useCallback, useEffect, useRef, useState, type ComponentType, type RefObject } from "react";
import type { PetHost } from "@/lib/pet-robot/host";
import type { MadzBubbleProps } from "./MadzBubble";
import { unlock } from "@/lib/madz/sound";
import { whenSettled } from "@/lib/idle";
import { LINK, listen, present, shareSpot, type MadzAsk } from "@/lib/madz/link";

/** where the robot stands, in screen pixels: x and y at its feet, h its height without a hat, top where it ends with one (in heights) */
export type RobotSpot = { x: number; y: number; h: number; top?: number };

/** Is a point on the robot's body? (a narrow box around it, so the screen beside it stays the screen's) */
export const onRobot = (s: RobotSpot | null, x: number, y: number, room = 0) =>
  !!s && s.h > 0 && Math.abs(x - s.x) < s.h * (0.3 + room) && y > s.y - s.h * (0.95 + room) && y < s.y + s.h * (0.05 + room);

const DOUBLE_MS = 420, DOUBLE_PX = 36, PASS_MS = 300;
/** while it listens the double tap that switches it off must never miss (2026-12-25, the owner): more room round a robot that
    may be walking, and more time between the two taps */
const OFF = { room: 0.25, ms: 650, px: 60 };
/** the robot's layer sits at z-index 29: a menu, dialog, sheet or tab bar drawn above it keeps its own taps */
const ROBOT_Z = 29;
const overRobot = (el: Element | null) => {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.position !== "static" && cs.zIndex !== "auto" && Number(cs.zIndex) >= ROBOT_Z) return true;
  }
  return false;
};

/**
 * Double-tap (or double-click) the robot and Madz listens; double-tap it again and it stops (2026-12-23, a switch since 2026-12-24). The robot is drawn on a layer that never takes a tap,
 * so the robot's place is asked a few times a second (a tiny message to its worker) and taps are watched as they go by.
 *
 * A tap that lands on the robot's own body belongs to the robot: two of them in a row switch the listening on or off (it stops
 * where it is at once, before anything has loaded). A single one is handed on, after a short wait, to whatever is under the robot —
 * so a button the robot happens to stand on still works, a moment later. Taps anywhere else are never touched. Nothing else
 * stands in the page's way: MadzBubble is its own chunk, fetched when the page has settled. The finger's lift after a double tap also wakes the sound
 * (lib/madz/sound.ts): a phone lets the page speak later only if a tap started it, and a press down does not count as one.
 *
 * It also tells the Assist panel the robot is here (lib/madz/link.ts): Assist can hand it an ask (the bubble opens and carries
 * it out), ask where its head is (for the spark), and ask it to play a move while Assist thinks or answers.
 */
export function MadzTalk({ host, may }: { host: RefObject<PetHost | null>; may: string[] }) {
  const [again, setAgain] = useState(0);
  const [on, setOn] = useState(false), onRef = useRef(false);   // the ears: open between two double taps
  const [Bubble, setBubble] = useState<ComponentType<MadzBubbleProps> | null>(null);
  const [asked, setAsked] = useState<MadzAsk | null>(null);
  const spot = useRef<RobotSpot | null>(null);
  const subs = useRef(new Set<(s: RobotSpot | null) => void>());
  const watch = useCallback((f: (s: RobotSpot | null) => void) => { subs.current.add(f); return () => { subs.current.delete(f); }; }, []);
  const turn = useCallback((b: boolean) => { onRef.current = b; setOn(b); }, []);
  const close = useCallback(() => { setAgain(0); setAsked(null); turn(false); }, [turn]);
  const open = useCallback(() => {
    setAgain((n) => n + 1);
    if (!Bubble) import("./MadzBubble").then((m) => setBubble(() => m.MadzBubble)).catch(() => { close(); host.current?.listen(false); });
  }, [Bubble, close, host]);
  /* fetched once the page has settled, so the first double tap finds it here (2026-12-25: "it must answer faster") */
  useEffect(() => {
    if (Bubble) return;
    return whenSettled(() => { import("./MadzBubble").then((m) => setBubble(() => m.MadzBubble)).catch(() => { /* the double tap asks again */ }); });
  }, [Bubble]);
  /** the double tap */
  const flip = useCallback(() => {
    setAsked(null);
    if (onRef.current) { turn(false); host.current?.listen(false); return; }
    turn(true); host.current?.listen(true); open();
  }, [host, open, turn]);

  /* Madz × Assist: here, where the head is, asks handed over, moves asked for */
  useEffect(() => {
    const gone = present("madz"), unshare = shareSpot(() => spot.current);
    const offMood = listen<{ name: string }>(LINK.mood, (d) => { try { host.current?.perform(d.name); } catch { /* restarting */ } });
    return () => { gone(); unshare(); offMood(); };
  }, [host]);
  useEffect(() => listen<MadzAsk>(LINK.madzAsk, (d) => { if (!d?.text) return; setAsked(d); open(); }), [open]);
  useEffect(() => { if (asked && !on) return; if (!on && again && !Bubble) close(); }, [again, asked, Bubble, close, on]);   // switched off again before it had loaded

  /* where the robot is now: asked 5 times a second while the page is on screen */
  useEffect(() => {
    let live = true, busy = false;
    const ask = () => {
      const h = host.current; if (!h || busy || document.hidden) return;
      busy = true;
      h.stats().then((st) => {
        if (!live) return;
        spot.current = "h" in st && st.h ? { x: st.x, y: st.y, h: st.h, top: st.wearing === "chef" ? 1.24 : 1.06 } : null;
        subs.current.forEach((f) => f(spot.current));
      })
        .catch(() => { spot.current = null; }).finally(() => { busy = false; });
    };
    ask();
    const t = window.setInterval(ask, 200);
    return () => { live = false; window.clearInterval(t); };
  }, [host]);

  useEffect(() => {
    let first: { t: number; x: number; y: number } | null = null, pass: number | null = null, eat = { t: -1e9, x: 0, y: 0 }, wake = 0;
    /* hand a single tap on the robot to what is under it, as if the robot were not there */
    const handOn = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y);
      if (!el || el === document.body || el === document.documentElement) return;
      if (el instanceof HTMLElement && el.matches("input, textarea, select, [contenteditable='true']")) el.focus();
      if (el instanceof HTMLElement) el.click();
      else el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }));
    };
    const down = (e: PointerEvent) => {
      if (e.button > 0 || !e.isPrimary) return;
      const s = spot.current, x = e.clientX, y = e.clientY, open = onRef.current;
      /* the second tap belongs with the first even if the robot has just stepped away from under it */
      const second = !!first && e.timeStamp - first.t < (open ? OFF.ms : DOUBLE_MS) && Math.hypot(x - first.x, y - first.y) < (open ? OFF.px : DOUBLE_PX);
      if ((!second && !onRobot(s, x, y, open ? OFF.room : 0)) || overRobot(e.target as Element | null)) { first = null; return; }
      e.preventDefault(); e.stopPropagation(); eat = { t: e.timeStamp, x, y };   // the robot's tap: nothing under it sees it now
      if (second) {
        first = null; if (pass) { window.clearTimeout(pass); pass = null; }
        wake = e.timeStamp; flip();
        return;
      }
      first = { t: e.timeStamp, x, y };
      if (pass) window.clearTimeout(pass);
      pass = window.setTimeout(() => { pass = null; first = null; handOn(x, y); }, open ? OFF.ms : PASS_MS);
    };
    /* the click (and double-click) that the browser makes from a robot tap is the robot's too */
    const swallow = (e: MouseEvent) => {
      if (!e.isTrusted || e.timeStamp - eat.t > 900 || Math.hypot(e.clientX - eat.x, e.clientY - eat.y) > DOUBLE_PX) return;
      e.preventDefault(); e.stopPropagation();
    };
    /* the lift (or the click) of the double tap: the moment a phone lets the page's sound be woken */
    const lift = (e: Event) => { if (wake && e.timeStamp - wake < 1500) unlock(); if (e.type === "click") wake = 0; };
    const opt = { capture: true, passive: false } as const;
    for (const k of ["pointerup", "touchend", "click"]) window.addEventListener(k, lift, { capture: true, passive: true });
    window.addEventListener("pointerdown", down, opt);
    window.addEventListener("click", swallow, opt);
    window.addEventListener("dblclick", swallow, opt);
    window.addEventListener("mousedown", swallow, opt);
    window.addEventListener("mouseup", swallow, opt);
    return () => {
      if (pass) window.clearTimeout(pass);
      for (const k of ["pointerup", "touchend", "click"]) window.removeEventListener(k, lift, { capture: true });
      window.removeEventListener("pointerdown", down, opt);
      window.removeEventListener("click", swallow, opt);
      window.removeEventListener("dblclick", swallow, opt);
      window.removeEventListener("mousedown", swallow, opt);
      window.removeEventListener("mouseup", swallow, opt);
    };
  }, [flip]);

  if (!again || !Bubble) return null;
  return <Bubble host={host} spot={spot} watch={watch} on={on} again={again} onClose={close} asked={asked} may={may} />;
}
