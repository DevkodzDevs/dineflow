"use client";
/**
 * A screen open across a deploy must not reload itself in the middle of someone's work (2026-12-01, the owner: "staff are
 * working — an order, a room booking — and suddenly the screen goes loading").
 *
 * Why it happened: every live screen re-reads itself with router.refresh() — on a change (useLive, the order screen), on its
 * timer, when the tab comes back. After a deploy the tab is still the old build; the refresh's answer comes from the new one,
 * and Next answers a build mismatch with a whole-page load (next/dist/client/components/router-reducer/
 * fetch-server-response.js: `getAppBuildId() !== response.b` → doMpaNavigation). Reproduced 2026-12-01 (skew.mjs): build A →
 * build B on the same port, the front desk reloaded three times within 75 s and the half-filled Book a room was gone.
 *
 * Now every background refresh asks first (`/api/version?build=1`, no database): same build → refresh as before; a newer
 * build and nobody busy → one deliberate reload onto it (a kitchen screen keeps receiving tickets); a newer build and someone
 * busy → no refresh: the "New version ready" banner (UpdateNotice) shows at once and the person updates when they are done.
 *
 * "Busy" is said by the screen that has the work, never guessed from a focused input (a kitchen tablet's search box can stay
 * focused all day): the till while its ticket has dishes, Book a room while it is open, the manual bill while it has lines.
 */

const MINE = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
const busy = new Set<string>();

/** The screen that holds unsaved work says so (and says when it no longer does). */
export function markBusy(key: string, on: boolean) {
  if (on) busy.add(key); else busy.delete(key);
}
export const isBusy = () => busy.size > 0;

/** Is a newer (or simply different) build answering now? Asked fresh each time — a cached "no" is where a reload slips in.
 *  Any failure (offline, the route slow, an old server without the fast path) answers "no": the screen refreshes as it did. */
export async function outdated(): Promise<boolean> {
  if (!MINE || typeof fetch === "undefined") return false;
  try {
    const r = await fetch("/api/version?build=1", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(4000) });
    if (!r.ok) return false;
    const j = (await r.json()) as { build?: string };
    return typeof j.build === "string" && j.build.length > 0 && j.build !== MINE;
  } catch { return false; }
}

const RELOADED = "df-reloaded-onto-new-build";
/** One reload onto the new build — never twice within a minute, so a server that keeps answering differently cannot loop. */
function reloadOnce(): boolean {
  try {
    if (Date.now() - (Number(sessionStorage.getItem(RELOADED)) || 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch { return false; }   // no storage, no guard: do not reload by ourselves
  location.reload();
  return true;
}

export type Gate = "refreshed" | "held" | "reloaded";
/** Every background refresh goes through here (lib/liveRefresh.ts calmRefresher, the folio's clock, IntentPrefetch). */
export async function refreshUnlessOutdated(refresh: () => void): Promise<Gate> {
  if (!MINE) { refresh(); return "refreshed"; }   // no build id to compare (a test, a dev build without one): as before, at once
  if (!(await outdated())) { refresh(); return "refreshed"; }
  if (!isBusy() && reloadOnce()) return "reloaded";
  // someone is in the middle of something (or we just reloaded): keep the screen as it is and show the Update banner now
  if (typeof window !== "undefined") window.dispatchEvent(new Event("df-check-update"));
  return "held";
}
