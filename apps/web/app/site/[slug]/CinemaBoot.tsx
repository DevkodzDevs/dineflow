"use client";
import { useEffect } from "react";
import type { SiteData } from "@/lib/website";

export type CinemaLive = { design: string; order: string | null; reserve: string | null; book: string | null };

/* In order: each needs the one before it. All are this site's own files (public/site7). */
const FILES = ["vendor/gsap.min.js", "vendor/ScrollTrigger.min.js", "vendor/lenis.min.js", "designs.js", "stages.js", "app.js"];

type W = Window & { __c7?: boolean; DATA?: unknown; LIVE?: unknown };

/**
 * Starts the cinematic page (CinemaView) once it has painted: hands it the property's data, then loads its scripts one
 * after another. Its scripts run once per page load, so coming back to it inside the app (the back button) reloads it.
 */
export function CinemaBoot({ data, live }: { data: SiteData; live: CinemaLive }) {
  useEffect(() => {
    const w = window as W;
    if (w.__c7) { location.reload(); return; }
    w.__c7 = true; w.DATA = data; w.LIVE = live;
    let i = 0;
    const next = () => {
      if (i >= FILES.length) return;
      const s = document.createElement("script");
      s.src = `/site7/${FILES[i++]}`;
      s.async = false;
      s.onload = next;
      document.body.appendChild(s);
    };
    next();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page load; the scripts cannot run twice
  }, []);
  return null;
}
