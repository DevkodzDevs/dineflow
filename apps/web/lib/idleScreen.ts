/**
 * The idle screen (2026-12-21, the owner: "when the screen is idle, show a picture like this video — with an option for
 * when: off, 5, 10 or 20 minutes", then "add 10 seconds" and "put it in profile settings"; shown first as an artifact and
 * approved). Per device, like the menu style: localStorage `df-idle` holds `{ after, picture }`. Off until someone picks
 * a time, so no device changes on its own after the update.
 *
 * IdleScreen (components/shell/IdleScreen.tsx) counts from the last touch, key, scroll or mouse move and draws the picture
 * over the page (the two paintings: lib/idlePaintings.ts; Restaurant, drawn: lib/idleScenes.ts); the first touch only wakes it.
 * The paintings (2026-12-21, approved as an artifact) come in two styles, the picture itself or the picture as letters.
 * The Autumn tree (2026-12-23, approved as an artifact) is a moving point cloud drawn with WebGL (lib/idle-tree/): its code
 * loads only when it comes on, its points are built in a worker, and a device that cannot draw it shows Calm night. It never shows over the pages below, an open dialog,
 * a view-locked device or a hidden tab, and a new alert closes it at once (`wakeIdle`, from the Notifier).
 * Madz's own idle screen (2026-12-24): a clock, the robot and a courtyard at dusk behind it (lib/idleMadz.ts). It is offered
 * on a device whose pet robot is on; the four pictures are as they were.
 */
export const IDLE_AFTER = [
  { key: "off", label: "Off", ms: 0 },
  { key: "10s", label: "10 sec", ms: 10_000 },
  { key: "5m", label: "5 min", ms: 5 * 60_000 },
  { key: "10m", label: "10 min", ms: 10 * 60_000 },
  { key: "20m", label: "20 min", ms: 20 * 60_000 },
] as const;
export type IdleAfter = (typeof IDLE_AFTER)[number]["key"];

/** `painting`: a picture with two styles (lib/idlePaintings.ts); Autumn tree is drawn in 3-D (lib/idle-tree/); Restaurant in letters (lib/idleScenes.ts). */
export const IDLE_PICTURES = [
  { key: "calm", label: "Calm night", hint: "Moonlit lake", painting: true },
  { key: "kitchen", label: "Restaurant", hint: "Handi on the flame", painting: false },
  { key: "ronin", label: "Crimson ronin", hint: "Red maple, moon", painting: true },
  { key: "tree", label: "Autumn tree", hint: "A red tree in the wind", painting: false },
] as const;
/** The robot's own screen: not one of the four pictures above, offered beside them only where the robot is on. */
export const MADZ_IDLE = { key: "madz", label: "Madz", hint: "The robot, a clock and a courtyard at dusk" } as const;
export type IdlePicture = (typeof IDLE_PICTURES)[number]["key"] | typeof MADZ_IDLE.key;
export const IDLE_STYLES = [
  { key: "paint", label: "Painting" },
  { key: "letters", label: "Letters" },
] as const;
export type IdleStyle = (typeof IDLE_STYLES)[number]["key"];
/** Whether a picture is one of the paintings (and so has a style to choose). */
export const isPainting = (p: IdlePicture): p is "calm" | "ronin" => IDLE_PICTURES.some((q) => q.key === p && q.painting);

export type IdlePrefs = { after: IdleAfter; picture: IdlePicture; style: IdleStyle };
export const IDLE_DEFAULT: IdlePrefs = { after: "off", picture: "calm", style: "paint" };
const KEY = "df-idle";
export const IDLE_EVENT = "df-idle";
export const IDLE_WAKE = "df-idle-wake";
export const IDLE_SHOW = "df-idle-show";
/** Sent by the idle screen each time it comes on or goes off (detail: true / false) — the pet robot listens (2026-12-23). */
export const IDLE_STATE = "df-idle-state";
/** Whether the idle screen is showing right now (for a part mounted after it came on). */
export const idleShowing = () => typeof document !== "undefined" && !!document.querySelector("[data-idle-screen]");

/** What a stored value means; anything unknown or broken is the default (off). */
export function parseIdle(raw: string | null | undefined): IdlePrefs {
  if (!raw) return IDLE_DEFAULT;
  try {
    const v = JSON.parse(raw) as Partial<IdlePrefs>;
    const after = IDLE_AFTER.some((a) => a.key === v.after) ? (v.after as IdleAfter) : IDLE_DEFAULT.after;
    const picture = v.picture === MADZ_IDLE.key || IDLE_PICTURES.some((p) => p.key === v.picture) ? (v.picture as IdlePicture) : IDLE_DEFAULT.picture;
    const style = IDLE_STYLES.some((p) => p.key === v.style) ? (v.style as IdleStyle) : IDLE_DEFAULT.style;
    return { after, picture, style };
  } catch { return IDLE_DEFAULT; }
}
export const idleMs = (after: IdleAfter): number => IDLE_AFTER.find((a) => a.key === after)?.ms ?? 0;

/**
 * Pages the idle screen never covers: the kitchen screens and the order board (they are watched, not touched), the
 * guests' QR, scanning, voice, a game in the staff corner, the lock page, and a bill being taken (/billing/<id>).
 * The guest pages, the TV, the queue board and the kiosk are outside the app's frame and never mount it at all.
 */
const NEVER = ["/kitchen", "/pulse/qr", "/scan", "/voice", "/corner/play", "/lock"];
export function idleAllowedOn(path: string): boolean {
  if (NEVER.some((p) => path === p || path.startsWith(p + "/"))) return false;
  if (/^\/billing\/[^/]+/.test(path)) return false;
  return true;
}

export function readIdle(): IdlePrefs {
  try { return parseIdle(localStorage.getItem(KEY)); } catch { return IDLE_DEFAULT; }
}
/** Save this device's choice; the idle screen and every picker on the page follow at once. */
export function setIdle(p: IdlePrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* applies for this visit */ }
  window.dispatchEvent(new CustomEvent(IDLE_EVENT, { detail: p }));
}
/** A new alert, order or bell: close the idle screen now (the Notifier calls this). */
export function wakeIdle() { try { window.dispatchEvent(new Event(IDLE_WAKE)); } catch { /* not in a browser */ } }
/** Show it now, to try a picture (the button on My profile). */
export function showIdle() { try { window.dispatchEvent(new Event(IDLE_SHOW)); } catch { /* not in a browser */ } }
