"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Play } from "lucide-react";
import { cn } from "@/components/ui";
import { IDLE_AFTER, IDLE_DEFAULT, IDLE_EVENT, IDLE_PICTURES, IDLE_STYLES, MADZ_IDLE, isPainting, readIdle, setIdle, showIdle, type IdlePicture, type IdlePrefs, type IdleStyle } from "@/lib/idleScreen";
import { drawIdle } from "@/lib/idleScenes";
import { drawPainting, newPaintState } from "@/lib/idlePaintings";
import { drawMadz, newMadzState } from "@/lib/idleMadz";
import { PET_EVENT, readPet } from "@/lib/petRobot";
import { useFeature } from "@/components/shell/Features";
import treeTile from "@/lib/idle-art/tree-tile.webp";

/** The Autumn tree is a live 3-D scene; its tile is a still of it, not the scene itself (that would mean a WebGL context per tile). */
let treeImg: HTMLImageElement | null = null;
function drawTreeTile(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  if (!treeImg) { treeImg = new Image(); treeImg.decoding = "async"; treeImg.src = treeTile.src; }
  if (!treeImg.complete || !treeImg.naturalWidth) return false;
  const iw = treeImg.naturalWidth, ih = treeImg.naturalHeight, k = Math.max(w / iw, h / ih);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(treeImg, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
  return true;
}

/** A still of a picture, drawn at the tile's size (a painting once it has loaded), in the chosen style. */
function Still({ picture, style }: { picture: IdlePicture; style: IdleStyle }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const st = newPaintState(), ms = newMadzState();
    let retry = 0;
    const paint = () => {
      window.clearTimeout(retry);
      const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, isPainting(picture) ? 3 : 2);
      if (r.width < 4 || r.height < 4) return;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      if (picture === "tree") { if (!drawTreeTile(ctx, c.width, c.height)) retry = window.setTimeout(paint, 150); return; }
      if (picture === "madz") { if (!drawMadz(ctx, ms, r.width, r.height, c.width / r.width, 26)) retry = window.setTimeout(paint, 150); return; }
      if (!isPainting(picture)) { drawIdle(ctx, picture, r.width, r.height, dpr, 26); return; }
      if (!drawPainting(ctx, st, picture, style, r.width, r.height, c.width / r.width, 26)) retry = window.setTimeout(paint, 150);   // still loading
    };
    paint();
    const ro = new ResizeObserver(paint); ro.observe(c);
    return () => { ro.disconnect(); window.clearTimeout(retry); };
  }, [picture, style]);
  return <canvas ref={ref} className="block h-[86px] w-full rounded-[10px]" aria-hidden />;
}

/**
 * Idle screen, on My profile → This device (2026-12-21 — lib/idleScreen.ts): when it comes on (Off, 10 sec, 5, 10 or 20
 * min) and which picture — Calm night, Restaurant, Crimson ronin or Autumn tree (2026-12-23); the two paintings also offer
 * a style, Painting or Letters. Where this device's pet robot is on, its own screen (Madz, 2026-12-24) is offered under the
 * four, as a wide tile. Applies at once and is kept on this device; *Show now* puts the picture up to try it.
 */
export function IdlePicker() {
  const [p, setP] = useState<IdlePrefs>(IDLE_DEFAULT);
  useEffect(() => { const sync = () => setP(readIdle()); sync(); window.addEventListener(IDLE_EVENT, sync); return () => window.removeEventListener(IDLE_EVENT, sync); }, []);
  const set = (q: Partial<IdlePrefs>) => setIdle({ ...p, ...q });
  const allowed = useFeature("pet-robot"), [robot, setRobot] = useState(false);
  useEffect(() => { const sync = () => setRobot(readPet().on); sync(); window.addEventListener(PET_EVENT, sync); return () => window.removeEventListener(PET_EVENT, sync); }, []);
  const madz = p.picture === MADZ_IDLE.key;
  return (
    <div className="mt-6" data-idle-picker>
      <div className="mb-2 flex items-center gap-2">
        <span className="flex-1 text-[13px] font-semibold text-[var(--color-label-2)]">Idle screen</span>
        <button type="button" onClick={showIdle} className="inline-flex items-center gap-1.5 h-11 px-3.5 rounded-full text-[13px] font-bold text-[var(--color-tint)] hover:bg-[var(--color-fill)]" data-idle-show>
          <Play size={14} aria-hidden />Show now
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1 rounded-[16px] bg-[var(--color-fill)] p-1" role="radiogroup" aria-label="Idle screen after">
        {IDLE_AFTER.map((a) => { const on = p.after === a.key; return (
          <button key={a.key} type="button" role="radio" aria-checked={on} onClick={() => set({ after: a.key })} data-idle-after={a.key}
            className={cn("min-w-0 min-h-11 rounded-[12px] px-1 text-[13px] font-bold whitespace-nowrap transition-colors", on ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
            {a.label}
          </button>); })}
      </div>
      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Idle picture">
        {IDLE_PICTURES.map((s) => { const on = p.picture === s.key; return (
          <button key={s.key} type="button" role="radio" aria-checked={on} onClick={() => set({ picture: s.key })} data-idle-picture={s.key}
            className={cn("min-w-0 text-left rounded-[16px] p-2 border transition-colors", on ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_8%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]")}>
            <Still picture={s.key} style={p.style} />
            <span className="mt-2 flex items-start gap-1.5 min-w-0"><span className="text-[13px] leading-tight font-bold line-clamp-2 flex-1 min-w-0">{s.label}</span>{on && <Check size={14} strokeWidth={3} className="shrink-0 text-[var(--color-tint)]" aria-hidden />}</span>
            <span className="mt-0.5 block text-[11.5px] leading-tight text-[var(--color-label-2)] line-clamp-2">{s.hint}</span>
          </button>); })}
        {((allowed && robot) || madz) && (
          <button type="button" role="radio" aria-checked={madz} onClick={() => set({ picture: MADZ_IDLE.key })} data-idle-picture={MADZ_IDLE.key}
            className={cn("col-span-full min-w-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 text-left rounded-[16px] p-2 border transition-colors", madz ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_8%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]")}>
            <span className="relative block min-w-0"><Still picture="madz" style={p.style} />
              {/* eslint-disable-next-line @next/next/no-img-element -- a small still of the robot, as in Robot controls */}
              <img src="/robot/dress-vaanam.webp?v=1" alt="" className="absolute bottom-0 left-[56%] h-[66%] w-auto" draggable={false} loading="lazy" /></span>
            <span className="min-w-0"><span className="flex items-start gap-1.5 min-w-0"><span className="text-[13px] leading-tight font-bold flex-1 min-w-0">{MADZ_IDLE.label}</span>{madz && <Check size={14} strokeWidth={3} className="shrink-0 text-[var(--color-tint)]" aria-hidden />}</span>
              <span className="mt-0.5 block text-[11.5px] leading-tight text-[var(--color-label-2)]">{MADZ_IDLE.hint}</span></span>
          </button>
        )}
      </div>
      {isPainting(p.picture) && (
        <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-[16px] bg-[var(--color-fill)] p-1" role="radiogroup" aria-label="Picture style" data-idle-styles>
          {IDLE_STYLES.map((y) => { const on = p.style === y.key; return (
            <button key={y.key} type="button" role="radio" aria-checked={on} onClick={() => set({ style: y.key })} data-idle-style={y.key}
              className={cn("min-w-0 min-h-11 rounded-[12px] px-1 text-[13px] font-bold whitespace-nowrap transition-colors", on ? "bg-[var(--color-bg-2)] text-[var(--color-label)] shadow-sm" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
              {y.label}
            </button>); })}
        </div>
      )}
      <p className="mt-2 text-[12px] text-steel">{p.after === "off" ? "Off on this device" : "Kept on this device"}</p>
    </div>
  );
}
