"use client";
import { useEffect, useRef, useState } from "react";
import { useFeature } from "@/components/shell/Features";
import { PET_EVENT, readPet } from "@/lib/petRobot";
import { IDLE_STATE, idleShowing } from "@/lib/idleScreen";

/** no touch for this long and the evening street comes up behind the page (the robot's own quiet time, MadzBubble.tsx) */
export const SCENE_AFTER_MS = 10_000;
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "input"] as const;

/** one coconut palm, its foot at 0,0 */
const Palm = ({ x, y, s, flip }: { x: number; y: number; s: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
    <path d="M-5 0 C -2 -50, 4 -92, 20 -134 L 26 -132 C 14 -92, 7 -50, 7 0 Z" />
    <path d="M23 -134 C 4 -160, -24 -160, -44 -136 C -22 -146, -2 -142, 23 -130 Z M23 -134 C 10 -172, -14 -184, -36 -174 C -14 -170, 4 -156, 22 -131 Z M23 -134 C 26 -174, 48 -188, 70 -178 C 50 -172, 36 -158, 25 -131 Z M23 -134 C 44 -160, 72 -156, 90 -130 C 68 -144, 46 -142, 24 -130 Z M23 -133 C 44 -140, 62 -126, 66 -102 C 54 -120, 42 -128, 23 -129 Z M23 -133 C 2 -138, -18 -124, -24 -100 C -10 -118, 4 -126, 22 -129 Z" />
    <circle cx="17" cy="-126" r="5" /><circle cx="28" cy="-124" r="5" />
  </g>
);

/**
 * The picture itself: a small-town evening. A low moon, two rows of hills, a temple tower far off, palms, a little restaurant
 * with its lights on, an auto-rickshaw going home, fireflies. Every colour is mixed from the theme's own tokens towards the
 * page's colour, so it is a soft picture in all four themes and never competes with a card in front of it.
 *
 * The art is one still drawing; the few things that move (the auto, the fireflies, the windows' glow, the steam) are boxes of
 * their own over it, placed in per cent, moving only transform and opacity.
 */
export function SceneArt() {
  return (
    <div className="scene-stage">
      <i className="scene-moon" />
      <svg className="scene-art" viewBox="0 0 1600 420" aria-hidden>
        <path className="sc-far" d="M0 300 C 120 236, 236 222, 352 262 C 470 208, 600 190, 726 244 C 850 186, 986 176, 1112 238 C 1240 192, 1380 200, 1600 268 V 420 H 0 Z" />
        {/* the temple tower, far off */}
        <g className="sc-mid">
          <path d="M306 322 L 318 214 H 402 L 414 322 Z M326 208 L 332 178 H 388 L 394 208 Z M338 172 L 343 146 H 377 L 382 172 Z M346 140 C 346 124, 374 124, 374 140 Z M358 128 h4 v-14 h-4 Z" />
          <path d="M0 338 C 170 296, 330 306, 500 328 C 690 296, 880 300, 1050 326 C 1230 292, 1420 300, 1600 330 V 420 H 0 Z" />
        </g>
        <g className="sc-gap"><path d="M312 266 H 408 v5 H 312 Z M318 236 H 402 v4 H 318 Z M330 193 H 390 v4 H 330 Z M349 322 v-26 a11 11 0 0 1 22 0 v26 Z" /></g>
        <g className="sc-near">
          <Palm x={150} y={388} s={1.18} /><Palm x={226} y={392} s={0.86} flip /><Palm x={586} y={388} s={1.02} flip /><Palm x={1010} y={390} s={1.24} /><Palm x={1290} y={388} s={0.94} flip /><Palm x={1476} y={392} s={1.2} />
          {/* houses either side */}
          <path d="M1120 388 V 330 L 1168 302 L 1216 330 V 388 Z M1224 388 V 342 H 1264 V 388 Z M430 388 V 338 L 470 314 L 510 338 V 388 Z M0 384 C 420 374, 1180 374, 1600 384 V 420 H 0 Z" />
          {/* the restaurant: tiled roof, wall, chimney */}
          <path d="M672 388 V 296 H 912 V 388 Z M646 300 L 690 246 H 894 L 938 300 Z M850 250 V 222 H 872 V 250 Z" />
          {/* a string of lamps from the roof to the palm */}
          <path className="sc-wire" d="M930 296 C 962 326, 1000 322, 1034 252" />
        </g>
        <g className="sc-gap"><path d="M680 262 H 904 v3.5 H 680 Z M668 279 H 916 v3.5 H 668 Z" /></g>
        <g className="sc-lit">
          <path d="M692 322 h52 v38 h-52 Z M840 322 h52 v38 h-52 Z M770 322 h44 v66 h-44 Z M1156 340 h20 v18 h-20 Z M1236 356 h14 v14 h-14 Z M460 346 h18 v16 h-18 Z" />
        </g>
        <g className="sc-near"><path d="M716 322 h4 v38 h-4 Z M692 339 h52 v3.5 h-52 Z M864 322 h4 v38 h-4 Z M840 339 h52 v3.5 h-52 Z M790 322 h4 v66 h-4 Z" /></g>
        {/* the awning */}
        <g className="sc-awn">{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => <path key={i} data-alt={i % 2 ? "1" : undefined} d={`M${672 + i * 24} 298 h24 v14 a12 8 0 0 1 -24 0 Z`} />)}</g>
      </svg>
      <i className="scene-glow" />
      {[0, 1, 2].map((i) => <i key={i} className="scene-steam" style={{ left: `${53.4 + i * 0.35}%`, animationDelay: `${i * 1.5}s` }} />)}
      {[[59.3, 74], [61, 76.4], [62.8, 73], [64.1, 65.5]].map(([x, y], i) => <i key={i} className="scene-lamp" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * -0.9}s` }} />)}
      {[[38, 80], [46, 70], [55.5, 86], [68, 78], [31, 72], [74, 70], [19, 82], [84, 80]].map(([x, y], i) => <i key={i} className="scene-fly" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * -1.7}s`, animationDuration: `${6 + (i % 4)}s` }} />)}
      {/* the auto-rickshaw, going home along the road */}
      <div className="scene-auto"><svg viewBox="0 0 96 64" aria-hidden>
        <path className="sc-auto" d="M8 50 V 24 C 8 12, 16 8, 26 8 H 56 C 66 8, 70 14, 74 26 L 88 36 V 50 Z" />
        <path className="sc-gap" d="M30 16 H 54 C 60 16, 63 20, 66 28 H 30 Z M13 18 H 25 V 30 H 13 Z" />
        <circle className="sc-near" cx="24" cy="52" r="9" /><circle className="sc-near" cx="76" cy="52" r="9" /><circle className="sc-lit" cx="88" cy="38" r="3.4" />
      </svg></div>
    </div>
  );
}

/**
 * The page's own quiet picture (2026-12-24, the owner: "when it is idle the background is just plain — put a nice one"). With
 * the pet robot on this device, ten seconds without a touch bring the evening street up BEHIND the page's cards, where the
 * robot is walking about; the first touch fades it out. It is never in front of anything (the first box in main.deck-card,
 * under the content), takes no tap, and is not on the page at all without the robot. The full idle screen
 * (IdleScreen.tsx) is another thing: it covers the page, with its own pictures.
 */
export function IdleScene() {
  const feature = useFeature("pet-robot");
  const [robot, setRobot] = useState(false), [on, setOn] = useState(false), [there, setThere] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    const sync = () => setRobot(readPet().on);
    const store = (e: StorageEvent) => { if (e.key === "df-pet") sync(); };
    sync(); window.addEventListener(PET_EVENT, sync); window.addEventListener("storage", store);
    return () => { window.removeEventListener(PET_EVENT, sync); window.removeEventListener("storage", store); };
  }, []);
  const wanted = feature && robot;
  useEffect(() => {
    if (!wanted) { setOn(false); return; }
    let last = Date.now(), shown = false;
    const show = (b: boolean) => { if (b !== shown) { shown = b; setOn(b); } };
    /* a mouse resting on a shaking table is not a touch: a move counts only when it goes somewhere */
    let mx = 0, my = 0;
    const bump = (e: Event) => {
      if (e.type === "pointermove") { const m = e as PointerEvent; if (Math.hypot(m.clientX - mx, m.clientY - my) < 6) return; mx = m.clientX; my = m.clientY; }
      last = Date.now(); show(false);
    };
    const tick = window.setInterval(() => show(!document.hidden && !idleShowing() && Date.now() - last >= SCENE_AFTER_MS), 1000);
    const covered = (e: Event) => { if ((e as CustomEvent<boolean>).detail) show(false); };
    for (const e of ACTIVITY) window.addEventListener(e, bump, { capture: true, passive: true });
    window.addEventListener(IDLE_STATE, covered);
    return () => { window.clearInterval(tick); for (const e of ACTIVITY) window.removeEventListener(e, bump, { capture: true }); window.removeEventListener(IDLE_STATE, covered); };
  }, [wanted]);
  /* it leaves the page once it has faded, so nothing runs while somebody works */
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (on) setThere(true); else timer.current = window.setTimeout(() => setThere(false), 450);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [on]);
  if (!wanted || !there) return null;
  return <div className="scene-hold" aria-hidden="true"><div className="scene-box" data-idle-scene={on ? "on" : "off"}><SceneArt /></div></div>;
}
