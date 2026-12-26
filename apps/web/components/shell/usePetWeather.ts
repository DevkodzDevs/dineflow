"use client";
import { useEffect, useRef, type RefObject } from "react";
import { useFeature } from "@/components/shell/Features";
import { PET_SKY, type PetSkyFrom } from "@/lib/petRobot";
import type { PetHost } from "@/lib/pet-robot/host";
import { seasonSky } from "@/lib/weather/season";
import { STAY, due, isSky, parseShown, type Shown, type Sky, type WeatherNow } from "@/lib/weather/sky";

/** asked again this often while the app is in front; the server itself asks the forecast far less (lib/weather/met.ts) */
const ASK = 30 * 60_000;
const KEY = "df-pet-shown";
const lightPage = () => document.documentElement.dataset.theme === "paper";   // paper and royal (lib/themeLook.ts)

/**
 * The weather over the property, handed to the robot (2026-12-25). On a work screen a new sky comes at once, stays 75 seconds and eases
 * off, and the same sky waits 40 minutes before it comes again (`due`), so it never sits over the work; on the robot's own idle
 * screen it stays. Nothing is asked without the add-on, offline, or while the app is behind. "See it now" in the settings shows
 * one sky the same way without asking anything. `from` "season": the sky is worked out here from the month and the hour, so it
 * needs no place and no internet, and nothing is asked. `live`: the robot is up, in sight, and this device wants the weather.
 */
export function usePetWeather(host: RefObject<PetHost | null>, live: boolean, idle: boolean, from: PetSkyFrom) {
  const feature = useFeature("pet-weather"), on = feature && live;
  const now = useRef<Sky>("off"), idleNow = useRef(idle), whose = useRef(from);
  idleNow.current = idle; whose.current = from;
  const again = useRef<() => void>(() => undefined), turn = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!on) return;
    const box = host;   // the robot may have been drawn again since: whichever one stands there now is told
    let gone = false, end = 0, asked = 0, seeing = 0, up: Sky = "off";
    const send = (k: Sky) => { up = k; host.current?.weather(k, lightPage()); };
    const hold = () => { clearTimeout(end); end = 0; };
    const ease = (ms: number) => { hold(); end = window.setTimeout(() => { end = 0; if (!idleNow.current) send("off"); }, ms); };
    const show = (k: Sky, stay: boolean) => { hold(); send(k); if (k !== "off" && !stay) ease(STAY); };
    const shown = (): Shown => { try { return parseShown(sessionStorage.getItem(KEY)); } catch { return null; } };
    /* what the sky says now against what is on the screen */
    const settle = () => {
      if (gone || Date.now() < seeing) return;   // a "see it now" finishes first
      const k = now.current;
      if (idleNow.current) { if (up !== k) show(k, true); else hold(); return; }
      if (k === "off") { if (up !== "off") show("off", false); return; }
      if (due(shown(), k, Date.now())) { try { sessionStorage.setItem(KEY, JSON.stringify({ sky: k, at: Date.now() })); } catch { /* this visit only */ } show(k, false); }
      else if (up !== "off" && !end) ease(8000);   // back from the idle screen
    };
    again.current = settle;
    const ask = async () => {
      if (whose.current === "season") { if (!gone && !document.hidden) { now.current = seasonSky(Date.now()); settle(); } return; }
      if (gone || document.hidden || !navigator.onLine || Date.now() - asked < ASK) return;
      asked = Date.now();
      try {
        const r = await fetch("/api/weather", { cache: "no-store" }), v = (r.ok ? await r.json() : null) as WeatherNow | null;
        if (gone || !v || whose.current !== "real") return;
        now.current = "sky" in v && isSky(v.sky) ? v.sky : "off"; settle();
      } catch { /* offline: the last sky stands until it is asked again */ }
    };
    turn.current = () => { asked = 0; now.current = "off"; void ask(); };
    /* the app's own first loading comes first */
    const first = window.setTimeout(() => void ask(), 6000), tick = window.setInterval(() => { void ask(); settle(); }, 60_000);
    const back = () => { if (!document.hidden) void ask(); };
    const see = (e: Event) => { const k = (e as CustomEvent<unknown>).detail; if (!isSky(k)) return; seeing = k === "off" ? 0 : Date.now() + STAY - 500; show(k, false); };
    let was = lightPage();
    const theme = new MutationObserver(() => { const l = lightPage(); if (l !== was && up !== "off") send(up); was = l; });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", back); window.addEventListener(PET_SKY, see);
    return () => {
      gone = true; clearTimeout(end); clearTimeout(first); clearInterval(tick); theme.disconnect(); again.current = turn.current = () => undefined;
      document.removeEventListener("visibilitychange", back); window.removeEventListener(PET_SKY, see); box.current?.weather("off", false);
    };
  }, [on, host]);

  useEffect(() => { again.current(); }, [idle]);
  /* changed from one to the other in the settings (not the first time: the app's own loading comes first) */
  const had = useRef(from);
  useEffect(() => { if (had.current !== from) { had.current = from; turn.current(); } }, [from]);
}
