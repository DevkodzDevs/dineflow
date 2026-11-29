/**
 * "Update available" (2026-11-27 — components/shell/UpdateNotice.tsx). Two kinds of update reach an installed DineFlow:
 *
 *  - **the site** — every app (Windows, Android, an iPhone's Home Screen, a browser) opens the live site, so a deploy is
 *    the update. The screen carries the id of the build it came from (NEXT_PUBLIC_BUILD_ID, next.config.ts);
 *    /api/version answers with the id now serving. Different → "Update available"; Update reloads onto the new one.
 *  - **the app itself** — a new .exe or .apk on Master control → App files (its icon, its window, its permissions).
 *    The Windows app names its version in its user agent (`DineFlowDesktop/1.2.0`); the Android app in the fragment
 *    of the address it opens (`#app=android-1.0.2`, apps/android-app/app/build.gradle), kept for the visit.
 *
 * Pure functions only, so the decisions are unit-tested (appUpdate.test.ts).
 */

export type UpdateNote = { id: string; title: string; notes: string; at: string };
export type AppFile = { version: string | null; url: string; file: string; notes?: string | null } | null;
export type VersionInfo = {
  build: string; builtAt: string; updates: UpdateNote[];
  apps: { android: AppFile; windows: AppFile; msstore: { url: string; file: string } | null };
};
export type Shell = { kind: "windows" | "android"; version: string };

/** What the Android app's address carries, kept in sessionStorage for the visit (the fragment is on its first page only). */
export const SHELL_KEY = "df-shell-app";
/** Set just before Update reloads: which build it left, so the next page can say "Updated" and show what changed. */
export const UPDATED_KEY = "df-updated";

/** Installs older than the version token: the Windows app before 1.1.1 named no version, the Android app before 1.0.2
 *  carried no fragment. They are treated as the last version that did not — never newer than what is published. */
const BASELINE = { windows: "1.1.0", android: "1.0.1" } as const;

const VER = /^\d+(?:\.\d+){1,3}$/;

/** -1, 0 or 1, number by number: 1.10.0 is newer than 1.9.3. Anything that is not a version counts as 0.0. */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => (VER.test(v) ? v.split(".").map(Number) : [0, 0]);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** DineFlow's own app around this page, and its version — or null in a browser or a Home Screen app (nothing to download). */
export function shellOf(ua: string, androidTag: string | null): Shell | null {
  const d = ua.match(/DineFlowDesktop\/(\d+(?:\.\d+){1,3})/);
  if (d) return { kind: "windows", version: d[1] };
  if (/Electron\//.test(ua)) return { kind: "windows", version: BASELINE.windows };
  const a = (androidTag ?? "").match(/^android-(\d+(?:\.\d+){1,3})$/);
  if (a) return { kind: "android", version: a[1] };
  if (androidTag === "android") return { kind: "android", version: BASELINE.android };
  return null;
}

/** `#app=android-1.0.2` → "android-1.0.2"; anything else → null. */
export function shellTag(hash: string): string | null {
  const m = hash.match(/(?:^#|&)app=(android(?:-\d+(?:\.\d+){1,3})?)(?:&|$)/);
  return m ? m[1] : null;
}

/** A new site build is live: the server's id is known, this screen's is known, and they differ. */
export function siteUpdate(mine: string, info: Pick<VersionInfo, "build"> | null): boolean {
  return !!mine && !!info?.build && info.build !== mine;
}

/** The newer app file for this shell, or null. On Windows with DineFlow on the Microsoft Store, the Store updates the
 *  app itself — nothing to offer. */
export function appUpdate(shell: Shell | null, info: VersionInfo | null): { kind: Shell["kind"]; version: string; url: string; file: string; notes: string | null } | null {
  if (!shell || !info) return null;
  if (shell.kind === "windows" && info.apps.msstore) return null;
  const f = info.apps[shell.kind];
  if (!f?.version || !f.url) return null;
  return compareVersions(f.version, shell.version) > 0 ? { kind: shell.kind, version: f.version, url: f.url, file: f.file, notes: f.notes ?? null } : null;
}

/** The notes published after the build this screen came from, newest first. Without a build time, the latest three. */
export function notesSince(updates: UpdateNote[], since: string | null | undefined): UpdateNote[] {
  const sorted = [...updates].sort((a, b) => b.at.localeCompare(a.at));
  const t = since ? Date.parse(since) : NaN;
  return Number.isFinite(t) ? sorted.filter((u) => Date.parse(u.at) > t) : sorted.slice(0, 3);
}

/** One change per line, blank lines dropped, a leading "-", "*" or "•" taken off. */
export function changeLines(notes: string | null | undefined): string[] {
  return (notes ?? "").split(/\r?\n/).map((l) => l.trim().replace(/^[-*•]\s*/, "")).filter(Boolean);
}
