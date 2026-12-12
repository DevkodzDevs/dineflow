"use client";
/* eslint-disable @next/next/no-img-element -- the property's own logo on the storage host, as on the rest of the TV */
import { useEffect, useState, type MutableRefObject } from "react";
import { fmtLength } from "@/lib/signage";
import type { MusicState } from "./useMusic";

/**
 * What a music-only TV shows (0229): white on black like the other notes — the logo or the property's name, the song, what
 * comes next, a progress bar and a few moving bars. The whole block drifts slowly across the screen (burn-in protection on
 * an OLED or plasma). No clock: a TV that is on all day shows nothing that is the same every minute.
 */
export function NowPlaying({ logo, name, title, next, state, posRef }: {
  logo: string | null; name: string; title: string | null; next: string | null; state: MusicState;
  posRef: MutableRefObject<{ pos: number; dur: number | null }>;
}) {
  // the position is read from the player's own ref twice a second; nothing here is read while rendering on the server
  const [p, setP] = useState({ pos: 0, dur: null as number | null });
  useEffect(() => {
    const t = setInterval(() => setP((o) => (o.pos === posRef.current.pos && o.dur === posRef.current.dur ? o : { ...posRef.current })), 500);
    return () => clearInterval(t);
  }, [posRef]);
  const running = state === "playing";
  const pct = p.dur && p.dur > 0 ? Math.min(100, (p.pos / p.dur) * 100) : 0;
  const line = title
    ? null
    : state === "blocked" ? "Waiting for a tap" : state === "idle" ? "No song could be played" : "Getting the music ready…";
  return (
    <div data-now-playing className="absolute inset-0 grid place-items-center overflow-hidden p-10 text-center text-white">
      <style>{`
        @keyframes sgDrift{0%{transform:translate(-3vw,-3vh)}50%{transform:translate(3vw,3vh)}100%{transform:translate(-3vw,-3vh)}}
        @keyframes sgBar{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}
      `}</style>
      <div className="w-full max-w-[80%]" style={{ animation: "sgDrift 240s ease-in-out infinite" }}>
        {logo ? <img src={logo} alt="" className="mx-auto mb-8 max-h-[18vh] max-w-[40vw] object-contain" /> : <div className="mb-8 text-[clamp(28px,4vw,64px)] font-extrabold">{name}</div>}
        <div className="mx-auto mb-6 flex h-[clamp(28px,5vh,64px)] items-end justify-center gap-[clamp(4px,.6vw,10px)]" aria-hidden>
          {[0.9, 1.3, 0.7, 1.1, 1.5].map((d, i) => (
            <span key={i} className="block w-[clamp(5px,.8vw,12px)] origin-bottom rounded-sm bg-white/80"
              style={{ height: "100%", animation: `sgBar ${d}s ease-in-out ${i * 0.13}s infinite`, animationPlayState: running ? "running" : "paused", transform: "scaleY(.25)" }} />
          ))}
        </div>
        <div className="text-[clamp(26px,3.6vw,64px)] font-bold leading-tight" data-signage-note data-now-title>{title ?? line}</div>
        {title && next && <div className="mt-4 text-[clamp(16px,1.8vw,30px)] text-white/70" data-now-next>Next: {next}</div>}
        {title && (
          <div className="mx-auto mt-8 w-[min(60vw,900px)]">
            <div className="h-[clamp(4px,.5vh,8px)] w-full overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-white" style={{ width: `${pct}%`, transition: "width 500ms linear" }} />
            </div>
            <div className="mt-2 flex justify-between text-[clamp(13px,1.2vw,20px)] tabular-nums text-white/60">
              <span>{fmtLength(p.pos)}</span><span>{p.dur ? fmtLength(p.dur) : ""}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
