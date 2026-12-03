/** useLive's timer rule (2026-12-03) — its own file so the tests need no browser client. lib/useLive.ts says why. */

/** With the socket joined, the timer refreshes only if nothing has for this long (see the note in the effect). */
export const SAFETY_MS = 5 * 60_000;
/** A join (or re-join) later than this after the last render may have missed changes: one refresh catches up. */
export const JOIN_GRACE_MS = 3000;

/** Should the timer refresh now? Pure, for the tests. */
export function timerShouldRefresh(o: { visible: boolean; joined: boolean; sinceLast: number }): boolean {
  if (!o.visible) return false;
  return !o.joined || o.sinceLast >= SAFETY_MS;
}
