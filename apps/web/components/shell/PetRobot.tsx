"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useFeature } from "@/components/shell/Features";
import { HEROES, PET_DEFAULT, PET_EVENT, dressForPath, noteSignIn, reactionFor, readPet, signInAllowed, type Outfit, type PetPrefs, type WorkOutfit } from "@/lib/petRobot";
import { TOAST_EVENT } from "@/components/ui";
import { IDLE_STATE, MADZ_IDLE, idleShowing } from "@/lib/idleScreen";
import type { PetHost, PetState } from "@/lib/pet-robot/host";
import { MadzTalk } from "@/components/shell/MadzTalk";
import type { PetMode } from "@/lib/pet-robot/types";
import { usePetWeather } from "@/components/shell/usePetWeather";

/** the scene that goes with each work dress (they differ only in where the robot starts along the bottom) */
const MODE_OF: Record<WorkOutfit, PetMode> = { chef: "kitchen", waiter: "orders", manager: "dashboard", formal: "rooms", staff: "staff" };
/** pages where it waits out of sight: a game, the camera, the guests' QR, the lock page */
const AWAY = ["/corner/play", "/scan", "/pulse/qr", "/lock", "/voice"];
const away = (path: string) => AWAY.some((p) => path === p || path.startsWith(p + "/"));
const HERO_KEY = "df-pet-hero";
const NONE: string[] = [];

/**
 * The pet robot in the app's frame (the `pet-robot` add-on, 2026-12-23 — lib/petRobot.ts, lib/pet-robot/). Nothing of it
 * loads unless the property has the add-on (Master control, off by default) AND this device has switched it on (Settings →
 * Appearance or My profile → This device). Then the engine is fetched and started in a worker of its own.
 *
 * It is drawn on a see-through layer that never takes a tap (pointer-events: none), under the phone's tab bar, every menu
 * and every dialog; on its own idle screen (Madz) it comes up big, in a hero suit; over the
 * four idle pictures it does not show at all (the owner, 2026-12-24) and rests. On Auto its work dress follows the
 * screen (dressForPath); a screen with no job keeps whoever was on duty. If the device cannot draw it, or it stopped
 * three times, it simply is not there for this visit.
 *
 * place="sign-in" (the (auth) layout): no property there, so it shows only where the app noted that this device signs in to a
 * property with the add-on (noteSignIn), only beside the wall (1024 px and wider — on a phone the form is the whole screen),
 * big, in the front-desk dress on Auto, reading along as the login id is typed and looking away from the password.
 */
/** `may`: the screens this person's menu reaches, for Madz (lib/madz/may.ts) */
export function PetRobot({ place = "app", may }: { place?: "app" | "sign-in"; may?: string[] }) {
  const signIn = place === "sign-in";
  const feature = useFeature("pet-robot");
  const [noted, setNoted] = useState(false);
  const [wide, setWide] = useState(false);
  const allowed = signIn ? noted && wide : feature;
  const [prefs, setPrefs] = useState<PetPrefs>(PET_DEFAULT);
  const [idle, setIdle] = useState(false);
  /* one of the four idle pictures is up: out of sight, and the drawing paused, until it closes */
  const [behind, setBehind] = useState(false);
  const [state, setState] = useState<PetState | null>(null);
  const path = usePathname() || "/";
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<PetHost | null>(null);
  const lastWork = useRef<WorkOutfit>("manager");
  const hero = useRef<Outfit>("velli");

  /* the app tells the sign-in page whether this device's property has the add-on; the sign-in page reads it, and its width */
  useEffect(() => {
    if (!signIn) { noteSignIn(feature); return; }
    setNoted(signInAllowed());
    const mq = window.matchMedia("(min-width: 1024px)"), fit = () => setWide(mq.matches);
    fit(); mq.addEventListener("change", fit);
    return () => mq.removeEventListener("change", fit);
  }, [signIn, feature]);

  useEffect(() => {
    const sync = () => setPrefs(readPet());
    const store = (e: StorageEvent) => { if (e.key === "df-pet") sync(); };
    sync();
    window.addEventListener(PET_EVENT, sync); window.addEventListener("storage", store);
    return () => { window.removeEventListener(PET_EVENT, sync); window.removeEventListener("storage", store); };
  }, []);

  /* the idle screen: each time it comes on, the next hero suit (remembered on the device, so it is a different one each time) */
  useEffect(() => {
    const nextHero = () => {
      let i = HEROES.length - 1;
      try { const n = parseInt(localStorage.getItem(HERO_KEY) || "", 10); if (n >= 0 && n < HEROES.length) i = n; } catch { /* first time */ }
      i = (i + 1) % HEROES.length; hero.current = HEROES[i];
      try { localStorage.setItem(HERO_KEY, String(i)); } catch { /* this visit only */ }
    };
    const show = (v: boolean) => { const own = v && document.querySelector<HTMLElement>("[data-idle-screen]")?.dataset.idleScreen === MADZ_IDLE.key; if (own) nextHero(); setIdle(own); setBehind(v && !own); };
    const onIdle = (e: Event) => show(!!(e as CustomEvent<boolean>).detail);
    if (signIn) return;
    if (idleShowing()) show(true);
    window.addEventListener(IDLE_STATE, onIdle);
    return () => window.removeEventListener(IDLE_STATE, onIdle);
  }, [signIn]);

  /* the app's toasts: happy when something is saved, cheering for a paid bill, pointing when an order goes to the kitchen,
     surprised at an error. It looks up at the toast (top centre). At most one every 1.2 s, so a burst is one reaction. */
  useEffect(() => {
    if (signIn) return;
    let last = 0;
    const hear = (e: Event) => {
      const d = (e as CustomEvent<{ text?: string; tone?: "ok" | "err" | "info" }>).detail || {};
      const kind = reactionFor(String(d.text || ""), d.tone), now = performance.now();
      if (!kind || now - last < 1200 || !host.current) return;
      last = now; host.current.react(kind, window.innerWidth / 2, 36);
    };
    window.addEventListener(TOAST_EVENT, hear);
    return () => window.removeEventListener(TOAST_EVENT, hear);
  }, [signIn]);

  const on = allowed && prefs.on;
  /* what it should be doing on this screen, in which outfit */
  const work = dressForPath(path);
  if (work) lastWork.current = work;
  const mode: PetMode = signIn ? "sign-in" : idle ? "idle" : path === "/settings" || path.startsWith("/settings/") ? "settings" : MODE_OF[lastWork.current];
  const outfit: Outfit = prefs.dress !== "auto" ? prefs.dress : signIn ? "formal" : idle ? hero.current : lastWork.current;
  const hidden = !signIn && !idle && (behind || away(path));

  /* start it when it is wanted, stop it (and free everything) when it is not */
  const latest = useRef({ mode, outfit, size: prefs.size, pace: prefs.pace });
  latest.current = { mode, outfit, size: prefs.size, pace: prefs.pace };
  useEffect(() => {
    if (!on) return;
    let gone = false;
    import("@/lib/pet-robot/host").then((m) => {
      const el = box.current; if (gone || !el) return;
      const l = latest.current;
      host.current = m.startPetRobot(el, { mode: l.mode, want: l.outfit, psize: l.size, pace: l.pace }, (s) => { if (!gone) setState(s); });
      (window as unknown as { __dfPet?: PetHost | null }).__dfPet = host.current;   // the browser probes read its stats here
    }).catch(() => { if (!gone) setState("failed"); });   // offline before it was ever fetched
    return () => { gone = true; host.current?.stop(); host.current = null; (window as unknown as { __dfPet?: PetHost | null }).__dfPet = null; setState(null); };
  }, [on]);

  useEffect(() => { host.current?.mode(mode); }, [mode, state]);
  useEffect(() => { host.current?.wear(outfit); }, [outfit, state]);
  useEffect(() => { host.current?.size(prefs.size); }, [prefs.size, state]);
  useEffect(() => { host.current?.pace(prefs.pace); }, [prefs.pace, state]);
  useEffect(() => { host.current?.pause(hidden); }, [hidden, state]);

  /* the weather over the property (the pet-weather add-on): never on the sign-in page, never while the robot is out of sight */
  usePetWeather(host, on && !signIn && !hidden && prefs.weather && state === "ready", idle, prefs.sky);

  if (!on || state === "failed" || state === "resting") return null;
  /* Madz (lib/madz/): double-tap the robot on a work screen and it listens — not on the sign-in page, not on the idle screen (a tap there goes back) */
  return <>{!signIn && !idle && !hidden && state === "ready" && <MadzTalk host={host} may={may ?? NONE} />}<div ref={box} aria-hidden data-pet-robot={state ?? "starting"} data-pet-mode={mode} data-pet-outfit={outfit}
    className="pointer-events-none fixed inset-0 h-[100dvh] w-screen" style={{ zIndex: idle ? 9996 : signIn ? 1 : 29, visibility: hidden ? "hidden" : undefined }} /></>;
}
