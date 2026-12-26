/**
 * Who is using the phone's sound right now, and nothing on the lock screen when nobody is (2026-12-25, the owner: a locked
 * iPhone showed a "Control room · DineFlow" player with a play button — "only notifications and music controls may show
 * once the screen is locked; nothing about the app, not even me talking to the robot").
 *
 * An iPhone puts a page on the lock screen as a player when it plays media: an <audio> element (the silent clip that
 * unlocked the alert tones did exactly that), or Web Audio while the page has asked for a "playback" session. So every
 * sound asks here first — `want(who, kind)` — and lets go when it is done (`want(who, null)`). When nobody wants sound the
 * session goes back to "auto", the media session is cleared, and every registered player is suspended. The Staff corner's
 * music is the one owner that may stay: music controls on the lock screen are wanted. A hidden page lets go of everything
 * but the music.
 */
export type Kind = "playback" | "play-and-record";
type Session = { type: string };

const wants = new Map<string, Kind>();
const sleepers = new Set<() => void>();
let rest = 0;

const session = (): Session | null => {
  try { return typeof navigator === "undefined" ? null : (navigator as unknown as { audioSession?: Session }).audioSession ?? null; } catch { return null; }
};

/** the session the owners ask for together: recording beats playback, nothing is "auto" */
export function sessionFor(kinds: Iterable<Kind>): "auto" | Kind {
  let t: "auto" | Kind = "auto";
  for (const k of kinds) { if (k === "play-and-record") return k; t = "playback"; }
  return t;
}

function apply() {
  const t = sessionFor(wants.values());
  try { const s = session(); if (s && s.type !== t) s.type = t; } catch { /* not this browser */ }
  if (typeof window === "undefined") return;
  window.clearTimeout(rest);
  if (wants.size) return;
  // nobody: off the lock screen — after a breath, so two sounds in a row do not flap
  rest = window.setTimeout(() => { if (!wants.size) quiet(); }, 1500);
}

/** clear what the lock screen shows and put every player to sleep (the music is never here: it has an owner) */
function quiet() {
  try {
    const ms = typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;
    if (ms && !wants.has("music")) { ms.metadata = null; ms.playbackState = "none"; }
  } catch { /* no media session */ }
  sleepers.forEach((f) => { try { f(); } catch { /* already asleep */ } });
}

/** ask for the phone's sound (`kind`), or let go of it (`null`) */
export function want(who: string, kind: Kind | null) {
  if (kind) wants.set(who, kind); else wants.delete(who);
  apply();
}

/** a player to suspend when nobody needs sound (an AudioContext's `suspend`); returns the way to take it off again */
export function onQuiet(f: () => void): () => void { sleepers.add(f); return () => { sleepers.delete(f); }; }

/** for tests */
export const owners = () => [...wants.keys()];

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    for (const k of [...wants.keys()]) if (k !== "music") wants.delete(k);
    apply();
    if (!wants.size) { window.clearTimeout(rest); quiet(); }
  });
}
