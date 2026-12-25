/**
 * The pet robot, on the page's side (the `pet-robot` add-on — components/shell/PetRobot.tsx imports this file only when the
 * property has the add-on and this device has switched the robot on, so the app carries none of it otherwise).
 *
 * It starts the engine (lib/pet-robot/engine.ts) in a worker of its own where the device can draw 3-D there, and on this
 * thread where it cannot. It tells the engine what it needs: the screen's size, where the text, buttons and cards are
 * (measured only when the page is idle and only after something changed), where the finger is, which screen and outfit.
 *
 * The guard: if the robot ever stops drawing while it should be showing (a frozen worker, graphics reset, repeated errors)
 * it is stopped and started again on a fresh canvas — twice at most; then it rests for this visit and the app carries on.
 * On this thread it steps aside for every tap and key (that frame is all the app's) and for 300 ms after any busy moment.
 */
import { onReturn } from "@/lib/resume";
import { floorOf, type Floor } from "./floor";
import { OUTFITS, type Outfit, type PetPace, type PetSize } from "@/lib/petRobot";
import type { EnginePort, FromEngine, Look, PetEnv, PetFile, PetMode, PetStats, ReactKind, ToEngine } from "./types";
import type { Sky } from "@/lib/weather/sky";

export type PetState = "loading" | "ready" | "resting" | "failed";
export type PetHost = {
  mode: (k: PetMode) => void; wear: (o: Outfit, why?: string) => void; size: (v: PetSize) => void; pace: (v: PetPace) => void;
  react: (kind: ReactKind, x: number, y: number, label?: string) => void; perform: (name: string) => void;
  /** Madz: go to (x, y) (its feet), point; resolves when it is there — or after 4.5 s whatever happens */
  visit: (x: number, y: number, label: string) => Promise<void>;
  /** Madz is listening: stop on the spot and do nothing else (true), or carry on with its day (false) */
  listen: (on: boolean) => void;
  /** the sky over the property (lib/weather/sky.ts): it dresses for it, and the cards catch the rain or the snow; "off" lets it all go */
  weather: (k: Sky, light: boolean) => void;
  stats: () => Promise<(PetStats & { kind: string }) | { st: "loading" | "off"; kind: string }>; pause: (b: boolean) => void; stop: () => void;
};
type Port = { kind: "worker" | "page"; send: (m: ToEngine, tr?: Transferable[]) => void; kill?: () => void };

/** the files the engine loads: one per outfit, under public/robot/ (`v` changes when a file does, so a browser never keeps an old one) */
const FILE_V = 1;
const files = (): Partial<Record<Outfit, PetFile>> =>
  Object.fromEntries(OUTFITS.map((o) => [o.key, { url: new URL(`/robot/${o.key}.glb?v=${FILE_V}`, location.href).href, name: o.name, label: o.label }]));

/* where the text, buttons and cards are: the robot keeps clear of them and sits on top of the cards */
const CONTENT = "button,a,input,select,textarea,label,[role=button],[role=switch],[role=tab],[role=link],h1,h2,h3,h4,h5,p,img,svg,video,th,td,li,.card,.chip";
const PERCH = ".card";
const MAX_RECTS = 1500;

export function startPetRobot(box: HTMLElement, first: { mode: PetMode; want: Outfit; psize: PetSize; pace: PetPace }, onState?: (s: PetState) => void): PetHost {
  const cur = { ...first }; let sky: Extract<ToEngine, { t: "weather" }> | null = null, skyEnd = 0;
  /* weather on the screen, or still melting away */
  const wet = () => !!sky && (sky.k !== "off" || performance.now() < skyEnd);
  let port: Port | null = null, stopped = false, paused = false, drawing = false, lastBeat = 0, restarts = 0, statsWait: ((m: Extract<FromEngine, { t: "stats" }>) => void)[] = [];   // every caller waiting for the next answer (Madz and a probe may ask at once)
  let hearing = false; const errands = new Map<number, () => void>(); let errandNo = 0;   // Madz visits waiting for "arrived"
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  /* a small device (2 GB of memory or less, or two cores or less) starts lighter and keeps fewer outfits loaded */
  const low = !!((nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2));
  const send = (m: ToEngine, tr?: Transferable[]) => { if (port) port.send(m, tr); };
  const setState = (s: PetState) => onState?.(s);

  /* the canvas: a worker takes it over for good, so a restart puts a fresh one in its place */
  /* The picture is shown at exactly the size it was drawn for, in pixels, never "100%" (2026-12-25, the owner saw it squashed only
     some of the time): whatever sizes iOS reports and whenever, there is nothing to stretch it. A picture of another size
     than the box is right in shape, and is drawn again at once (`check`). */
  const size = (c: HTMLCanvasElement, W: number, H: number) => { c.style.width = W + "px"; c.style.height = H + "px"; };
  let drawnW = 0, drawnH = 0;
  const check = () => { if (port && drawing && drawnW && !document.hidden && !paused && (Math.abs(drawnW - (box.clientWidth || innerWidth)) > 1 || Math.abs(drawnH - (box.clientHeight || innerHeight)) > 1)) view(true); };
  const freshCanvas = () => {
    box.querySelector("canvas")?.remove();
    const c = document.createElement("canvas");
    c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:absolute;left:0;bottom:0;display:block;pointer-events:none;object-fit:contain;object-position:0 100%";   // the second guard, for the one frame before "drawn" arrives
    size(c, box.clientWidth || innerWidth, box.clientHeight || innerHeight);
    box.appendChild(c); return c;
  };
  let canvas = freshCanvas(), owed = false, shownAt = -1e9;   // owed: it lost its graphics while hidden and starts again on the return

  /* the phone's tab bar, or a bar standing above it (Send to kitchen): the robot lives on top, never over or behind it */
  const FLAT: Floor = { pad: 0, left: 0, right: 0, bar: false };
  let floor = FLAT;
  const readFloor = (): Floor => {
    if (cur.mode === "idle" || cur.mode === "sign-in") return (floor = FLAT);
    const all = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect());
    return (floor = floorOf(innerWidth, innerHeight, all("[data-tabbar]")[0] ?? null, all("[data-robot-floor]"), all("[data-assist],[data-ready-dock]")));
  };
  const place = () => { const { pad, left, right } = readFloor(); return { pad, left, right }; };
  /* a bar came or went: looked for soon after the page changed, and measured only when there is one, or was one */
  let floorT = 0;
  const checkFloor = (always?: boolean) => {
    floorT = 0; if (!port || document.hidden || (!always && !floor.bar && !document.querySelector("[data-robot-floor]"))) return;
    const was = floor, now = readFloor();
    if (Math.abs(now.pad - was.pad) > 1 || Math.abs(now.left - was.left) > 1 || Math.abs(now.right - was.right) > 1) view();
  };
  const floorSoon = () => { if (!floorT) floorT = window.setTimeout(() => checkFloor(), 160); };
  const env = (): PetEnv => ({ mode: cur.mode, want: cur.want, psize: cur.psize, pace: cur.pace, pet: true, vis: !document.hidden, W: box.clientWidth || innerWidth, H: box.clientHeight || innerHeight, dpr: devicePixelRatio || 1, ...place(), reduce, low, files: files() });

  function hear(m: FromEngine) {
    if (m.t === "load") lastBeat = performance.now();
    else if (m.t === "ready") { drawing = true; lastBeat = performance.now(); setState("ready"); }
    else if (m.t === "beat") lastBeat = performance.now();
    else if (m.t === "drawn") { drawnW = m.W; drawnH = m.H; size(canvas, m.W, m.H); check(); }
    else if (m.t === "lost") restart();
    else if (m.t === "fail" || m.t === "nogl") fail();
    else if (m.t === "arrived") { const f = errands.get(m.id); errands.delete(m.id); f?.(); }
    else if (m.t === "stats") { const fs = statsWait; statsWait = []; fs.forEach((f) => f(m)); }
  }

  function start() {
    if (stopped) return;
    setState("loading"); drawing = false; drawnW = drawnH = 0;
    const canWorker = typeof Worker === "function" && typeof OffscreenCanvas === "function" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
    if (canWorker) inWorker(); else here();
  }
  /* its own thread: the worker loads the engine, then the canvas is handed over to it */
  function inWorker() {
    let w: Worker, up = false;
    try { w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); } catch { here(); return; }
    const fallBack = () => { w.terminate(); port = null; if (up) canvas = freshCanvas(); here(); };
    w.onerror = (e) => { if (up) return; e.preventDefault(); fallBack(); };
    w.onmessage = (e: MessageEvent<FromEngine>) => {
      const m = e.data;
      if (stopped) return;
      if (m.t === "alive") {
        up = true; const off = canvas.transferControlToOffscreen();
        port = { kind: "worker", send: (x, tr) => w.postMessage(x, tr || []), kill: () => w.terminate() }; lastBeat = performance.now();
        w.postMessage({ t: "init", canvas: off, s: env() } satisfies ToEngine, [off]); begin(); return;
      }
      if (m.t === "nogl") { fallBack(); return; }
      hear(m);
    };
  }
  /* the same engine on this thread, for a device that cannot draw 3-D in a worker */
  function here() {
    import("./engine").then((mod) => {
      if (stopped) return;
      const p: EnginePort = { post: hear, on: null }; mod.boot(p);
      port = { kind: "page", send: (x) => p.on?.(x) }; lastBeat = performance.now();
      port.send({ t: "init", canvas, s: env() }); begin();
    }).catch(fail);
  }
  function fail() { if (port) { try { port.send({ t: "kill" }); } catch { /* gone */ } port.kill?.(); } port = null; canvas.remove(); setState("failed"); }
  function restart() {
    if (!port || stopped) return;
    const old = port; port = null; drawing = false;
    try { old.send({ t: "kill" }); } catch { /* gone */ }
    old.kill?.();
    canvas = freshCanvas();
    /* iOS takes the graphics away from a page in the background: that is not the robot's fault, and does not count */
    const background = document.hidden || performance.now() - shownAt < 6000;
    if (!background && ++restarts > 2) { canvas.remove(); setState("resting"); return; }
    if (document.hidden) { owed = true; return; }
    setTimeout(() => { if (!port && !stopped) start(); }, background ? 300 : 1500);
  }
  /* drawing: a frame at least every 12 s; loading: some progress at least every 25 s */
  const dog = setInterval(() => {
    check();
    if (port && !document.hidden && !paused && performance.now() - lastBeat > (drawing ? 12000 : 25000)) restart();
  }, 4000);

  /* on the page's own thread the robot steps aside: right after a tap or a key, and after any busy moment */
  const stepAside = (ms: number) => { if (port && port.kind === "page") port.send({ t: "yield", ms }); };
  const tap = () => stepAside(60);
  let longObs: PerformanceObserver | null = null;
  try { longObs = new PerformanceObserver((l) => { if (l.getEntries().some((e) => e.duration > 50)) stepAside(300); }); longObs.observe({ type: "longtask" }); } catch { longObs = null; }

  const vis = () => { lastBeat = performance.now(); send({ t: "vis", v: !document.hidden && !paused }); };
  const view = (force?: boolean) => { if (document.hidden) return; send({ t: "view", W: box.clientWidth || innerWidth, H: box.clientHeight || innerHeight, dpr: devicePixelRatio || 1, ...place(), force }); snapSoon(); };
  /* Squashed after the app was minimised and opened again (2026-12-25, the owner's iPad). iOS gives the page other sizes while
     it is away and does not always say "resize" when it puts the right one back, so the drawing stayed at the wrong shape
     and was stretched into the box. Now the box itself is watched, sizes are not read while hidden, and after a return (or
     a turn of the device) it is measured again as the page settles — the first times whether or not it seems changed. */
  let settles: ReturnType<typeof setTimeout>[] = [];
  const settle = () => { settles.forEach(clearTimeout); settles = [[0, true], [150, false], [500, true], [1400, false]].map(([ms, f]) => setTimeout(() => view(f as boolean), ms as number)); };
  const onVis = () => { if (document.hidden) { vis(); return; } shownAt = lastBeat = performance.now(); settle(); if (owed) { owed = false; start(); } };
  const onView = () => view(), sizes = typeof ResizeObserver === "function" ? new ResizeObserver(onView) : null;
  let offReturn: (() => void) | null = null;

  /* the measure: after a burst of changes it waits for 350 ms of quiet and at least 1.5 s since the last one, then for an idle
     moment — never between a tap and its frame — and stops early if the moment runs out */
  let snapQ = false, snapT = 0, snapAt = 0;
  const idle = typeof requestIdleCallback === "function" ? (f: (d?: IdleDeadline) => void) => requestIdleCallback(f, { timeout: 900 }) : (f: (d?: IdleDeadline) => void) => setTimeout(f, 120);
  function snapSoon() {
    if (!port) return;
    clearTimeout(snapT);
    snapT = window.setTimeout(() => { if (!snapQ) { snapQ = true; idle(snap); } }, Math.max(350, snapAt + 1500 - performance.now()));
  }
  function snap(d?: IdleDeadline) {
    snapQ = false; if (!port) return;
    snapAt = performance.now(); checkFloor(true);
    const W = innerWidth, H = innerHeight, out: number[] = [], per: { x: number; y: number; w: number; h: number; name: string }[] = [];
    const late = () => !!d && !d.didTimeout && d.timeRemaining() < 1;
    /* on the idle screen there is nothing to keep clear of: the picture is all there is */
    const root = cur.mode === "idle" ? null : document.querySelector("main") || document.body;
    const add = (r: DOMRect) => { if (r.width < 2 || r.height < 2 || r.left > W || r.top > H || r.right < 0 || r.bottom < 0) return; out.push(r.left, r.top, r.width, r.height); };
    if (root) {
      const els = root.querySelectorAll(CONTENT);
      for (let i = 0; i < els.length && out.length < MAX_RECTS * 4; i++) { if (i % 64 === 63 && late()) break; add(els[i].getBoundingClientRect()); }
      const seen = new Set<Element>(), tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n = 0;
      for (let t = tw.nextNode(); t && out.length < MAX_RECTS * 4; t = tw.nextNode()) {
        if (++n % 128 === 0 && late()) break;
        const el = t.parentElement; if (!el || seen.has(el) || !t.textContent?.trim()) continue;
        seen.add(el); if (!el.closest(CONTENT)) add(el.getBoundingClientRect());
      }
      root.querySelectorAll<HTMLElement>(PERCH).forEach((el) => {
        const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > H || r.width < 40) return;
        const name = (el.dataset.t || el.querySelector("h2,h3,h4,b")?.textContent || "a card").trim().slice(0, 40);
        per.push({ x: r.left, y: r.top, w: r.width, h: r.height, name });
      });
    }
    const rects = new Float32Array(out);
    send({ t: "dom", rects, perches: per, roofs: root && wet() ? roofs(root) : [] }, [rects.buffer]);
  }

  /* What the rain and the snow land on (2026-12-25): the outermost panels of the screen, found by how they look — rounded, and with a
     background or an edge — because each screen draws its own kind of panel. Walked from the top and never inside a panel already
     found, so it looks at a few dozen elements; only while there is weather. */
  function roofs(root: Element) {
    const W = innerWidth, H = innerHeight, out: { x: number; y: number; w: number; h: number; name: string; s: number }[] = []; let n = 0, off = 0;
    for (let a: Element | null = root; a; a = a.parentElement) { slid.set(a, a.scrollTop); off += a.scrollTop; }
    const walk = (el: Element) => {
      for (const c of el.children) {
        if (out.length >= 40 || ++n > 400) return;
        const r = c.getBoundingClientRect();
        if (r.width < 100 || r.height < 40 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) { if (r.height < 1 && c.childElementCount) walk(c); continue; }
        if (!(r.width > W * 0.7 && r.height > H * 0.75)) {
          const s = getComputedStyle(c);
          if (parseFloat(s.borderTopLeftRadius) >= 8 && s.opacity !== "0" && s.visibility !== "hidden" && (s.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(s.backgroundColor) || (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none") || s.boxShadow !== "none")) {
            /* a badge that sits on the edge (LATE on a table) stays clear: the snow stops beside it */
            let x0 = r.left, x1 = r.right;
            for (const b of [...c.children, ...(el.childElementCount < 5 ? el.children : [])]) {
              if (b === c) continue; const q = b.getBoundingClientRect();
              if (q.width > 8 && q.width < r.width * 0.6 && q.top < r.top - 3 && q.top > r.top - 40 && q.bottom > r.top && q.left < x1 && q.right > x0) { if (q.left - x0 > x1 - q.right) x1 = q.left - 4; else x0 = q.right + 4; }
            }
            if (x1 - x0 > 40) out.push({ x: x0, y: r.top, w: x1 - x0, h: r.height, name: "", s: Math.round((r.top + off) / 23) % 29 });
            continue;
          }
        }
        walk(c);
      }
    };
    walk(root); return out;
  }
  /* the page scrolled under them: they move with it at once, and are measured again when it rests */
  const slid = new WeakMap<Element, number>();
  function slide(e: Event) {
    const el = e.target === document ? document.scrollingElement : e.target as Element | null;
    if (!el || !("scrollTop" in el) || el.clientHeight < innerHeight * 0.6) return;
    const was = slid.get(el), at = el.scrollTop; slid.set(el, at);
    if (was !== undefined && was !== at) send({ t: "slide", dy: was - at });
  }

  /* the sign-in page: the login id's caret, so it can read along; the password, so it can look away */
  let mctx: CanvasRenderingContext2D | null = null;
  function lookNow() {
    if (!port || cur.mode !== "sign-in") return;
    const el = document.activeElement as HTMLInputElement | null; let v: Look = null;
    if (el && el.tagName === "INPUT") {
      if (el.type === "password") v = "away";
      else {
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
        mctx = mctx || document.createElement("canvas").getContext("2d");
        if (mctx) mctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        const w = mctx ? mctx.measureText(el.value.slice(0, el.selectionStart ?? el.value.length)).width : 0;
        v = { x: r.left + parseFloat(cs.paddingLeft) + Math.min(w, r.width - 12), y: r.top + r.height / 2 };
      }
    }
    send({ t: "look", v, lid: !!el && el.tagName === "INPUT" && el.type !== "password" });
  }
  const lookSoon = () => setTimeout(lookNow, 0);

  /* the finger or mouse: at most one note every 80 ms (the head turns smoothly in between), and the robot only listens */
  let pend: ToEngine | null = null, pendT = 0;
  const flush = () => { pendT = 0; if (pend) { send(pend); pend = null; } };
  const onMove = (e: PointerEvent) => { pend = { t: "ptr", k: "move", x: e.clientX, y: e.clientY, mouse: e.pointerType === "mouse" }; if (!pendT) pendT = window.setTimeout(flush, 80); };
  const onDown = (e: PointerEvent) => { tap(); pend = null; send({ t: "ptr", k: "down", x: e.clientX, y: e.clientY }); lookSoon(); };
  const onLeave = () => { pend = null; send({ t: "ptr", k: "leave" }); };
  const onKey = () => { tap(); send({ t: "key" }); };
  const onScroll = (e: Event) => { if (wet()) slide(e); snapSoon(); };
  const watcher = new MutationObserver(() => { snapSoon(); floorSoon(); });
  let begun = false;

  function begin() {
    lastBeat = performance.now();
    if (!begun) {
      begun = true;
      addEventListener("resize", onView, { passive: true }); addEventListener("orientationchange", settle); addEventListener("pageshow", settle); sizes?.observe(box);
      document.addEventListener("visibilitychange", onVis); offReturn = onReturn(vis, "robot");   // the app first, then the 3-D
      addEventListener("pointermove", onMove, { capture: true, passive: true });
      addEventListener("pointerdown", onDown, { capture: true, passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave, { passive: true });
      addEventListener("keydown", onKey, { capture: true, passive: true });
      addEventListener("scroll", onScroll, { capture: true, passive: true });
      ["focusin", "input", "keyup"].forEach((k) => addEventListener(k, lookSoon, { capture: true, passive: true }));
      watcher.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "open"] });
    }
    view(); vis(); snapSoon(); lookNow(); if (sky) send(sky);
    if (hearing) send({ t: "listen", on: true });   // started again while Madz was listening
  }

  start();

  return {
    mode: (k) => { if (k === cur.mode) return; cur.mode = k; send({ t: "mode", k }); view(); lookSoon(); },
    wear: (o, why) => { cur.want = o; send({ t: "wear", o, why }); },
    size: (v) => { if (v === cur.psize) return; cur.psize = v; send({ t: "psize", v }); },
    pace: (v) => { if (v === cur.pace) return; cur.pace = v; send({ t: "pace", v }); },
    react: (kind, x, y, label) => send({ t: "react", kind, x, y, label }),
    weather: (k, light) => { if (k === "off" && sky && sky.k !== "off") skyEnd = performance.now() + 15000; if (k !== sky?.k) snapSoon(); sky = { t: "weather", k, light }; send(sky); },
    perform: (name) => send({ t: "perform", name }),
    visit: (x, y, label) => new Promise<void>((res) => {
      if (!port) return res();
      const id = ++errandNo, t = setTimeout(() => { errands.delete(id); res(); }, 4500);
      errands.set(id, () => { clearTimeout(t); res(); });
      send({ t: "visit", x, y, id, label });
    }),
    listen: (on) => { if (on === hearing) return; hearing = on; send({ t: "listen", on }); },
    pause: (b) => { if (b === paused) return; paused = b; vis(); if (!b) snapSoon(); },
    stats: () => new Promise((res) => {
      const kind = port?.kind || "none";
      if (!port) return res({ st: "off", kind });
      statsWait.push((m) => { const { t: _t, ...rest } = m; res({ ...(rest as PetStats), kind }); });
      send({ t: "stats" });
    }),
    stop: () => {
      if (stopped) return; stopped = true;
      clearInterval(dog); clearTimeout(snapT); clearTimeout(floorT); clearTimeout(pendT); longObs?.disconnect(); watcher.disconnect();
      removeEventListener("resize", onView); removeEventListener("orientationchange", settle); removeEventListener("pageshow", settle); sizes?.disconnect(); settles.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVis); offReturn?.();
      removeEventListener("pointermove", onMove, { capture: true }); removeEventListener("pointerdown", onDown, { capture: true });
      document.documentElement.removeEventListener("pointerleave", onLeave); removeEventListener("keydown", onKey, { capture: true });
      removeEventListener("scroll", onScroll, { capture: true });
      ["focusin", "input", "keyup"].forEach((k) => removeEventListener(k, lookSoon, { capture: true }));
      if (port) { try { port.send({ t: "kill" }); } catch { /* gone */ } port.kill?.(); port = null; }
      canvas.remove();
    },
  };
}
