"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Play } from "lucide-react";
import { cn } from "@/components/ui";
import { IDLE_AFTER, IDLE_DEFAULT, IDLE_EVENT, IDLE_PICTURES, readIdle, setIdle, showIdle, type IdlePicture, type IdlePrefs } from "@/lib/idleScreen";
import { drawIdle } from "@/lib/idleScenes";

/** A still of a picture, drawn once at the tile's size. */
function Still({ picture }: { picture: IdlePicture }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const paint = () => {
      const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (r.width < 4 || r.height < 4) return;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      drawIdle(ctx, picture, r.width, r.height, dpr, 26);
    };
    paint();
    const ro = new ResizeObserver(paint); ro.observe(c);
    return () => ro.disconnect();
  }, [picture]);
  return <canvas ref={ref} className="block h-[86px] w-full rounded-[10px]" aria-hidden />;
}

/**
 * Idle screen, on My profile → This device (2026-12-21 — lib/idleScreen.ts): when it comes on (Off, 10 sec, 5, 10 or 20
 * min) and which picture. Applies at once and is kept on this device; *Show now* puts the picture up to try it.
 */
export function IdlePicker() {
  const [p, setP] = useState<IdlePrefs>(IDLE_DEFAULT);
  useEffect(() => { const sync = () => setP(readIdle()); sync(); window.addEventListener(IDLE_EVENT, sync); return () => window.removeEventListener(IDLE_EVENT, sync); }, []);
  const set = (q: Partial<IdlePrefs>) => setIdle({ ...p, ...q });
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
      <div className="mt-2.5 grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Idle picture">
        {IDLE_PICTURES.map((s) => { const on = p.picture === s.key; return (
          <button key={s.key} type="button" role="radio" aria-checked={on} onClick={() => set({ picture: s.key })} data-idle-picture={s.key}
            className={cn("min-w-0 text-left rounded-[16px] p-2 border transition-colors", on ? "border-[var(--color-tint)] bg-[color-mix(in_srgb,var(--color-tint)_8%,var(--color-bg-2))]" : "border-[var(--color-separator)] bg-[var(--color-bg-2)] hover:bg-[var(--color-fill)]")}>
            <Still picture={s.key} />
            <span className="mt-2 flex items-center gap-1.5 min-w-0"><span className="text-[13px] font-bold truncate flex-1">{s.label}</span>{on && <Check size={14} strokeWidth={3} className="shrink-0 text-[var(--color-tint)]" aria-hidden />}</span>
            <span className="block text-[11.5px] text-[var(--color-label-2)] truncate">{s.hint}</span>
          </button>); })}
      </div>
      <p className="mt-2 text-[12px] text-steel">{p.after === "off" ? "Off on this device" : "Kept on this device"}</p>
    </div>
  );
}
