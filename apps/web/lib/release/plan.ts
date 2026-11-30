/**
 * Master control → Updates (2026-11-30, the owner: "every upgrade I deploy shows as Update on the installed apps; before it
 * updates, the current version is backed up; a second option, Revert, goes back to it; backups kept 7 days"). Pure rules,
 * tested in plan.test.ts; the Vercel calls are lib/release/vercel.ts.
 *
 * Every installed app opens the live site, so a version is a Vercel production deployment and an update is that deployment
 * put live for everyone at once. A new version is deployed *staged* (scripts/release.mjs: `vercel deploy --prod
 * --skip-domain`) and waits; Update now backs the data up and then promotes it; Revert rolls the live site back to the
 * previous version. Never per device: a device holds no version of its own, and an old version against the newer database
 * breaks (docs/decisions.md, 2026-11-30).
 */
import { BEFORE_UPDATE, UPDATE_KEEP_DAYS } from "@/lib/backup/plan";

/** A deployment as GET /v7/deployments returns it (the fields this uses). */
export type Deployment = {
  uid: string; url: string | null; createdAt: number; readyState: string; readySubstate?: string | null;
  target?: string | null; isRollbackCandidate?: boolean | null; meta?: Record<string, string | undefined> | null;
};
export type Version = {
  id: string; url: string | null; at: number; /** the commit's first line, or a short id */ title: string; sha: string | null;
  state: "live" | "staged" | "earlier";
};
export type ReleasePlan = {
  live: Version | null;
  /** the newest ready version newer than the live one that has never been live — what Update now puts live */
  staged: Version | null;
  /** the version Revert goes back to: the newest earlier one that was live, inside the 7 days */
  previous: Version | null;
  /** every production version inside the 7 days, newest first */
  history: Version[];
};

const DAY = 86400000;
export const shortId = (id: string) => id.replace(/^dpl_/, "").slice(0, 7);
const titleOf = (d: Deployment) => {
  const msg = d.meta?.githubCommitMessage?.split("\n")[0]?.trim();
  return msg || `Version ${shortId(d.uid)}`;
};
const toVersion = (d: Deployment, state: Version["state"]): Version => ({
  id: d.uid, url: d.url, at: d.createdAt, title: titleOf(d), sha: d.meta?.githubCommitSha ?? null, state,
});

/**
 * Sort Vercel's production deployments into live / staged / previous / history. `liveId` is the deployment answering this
 * request (VERCEL_DEPLOYMENT_ID) — the truth even after a rollback; without it (a dev server) the newest one that has been
 * live is taken. Only READY deployments count; anything older than the 7 days is left out (the owner's 7-day rule — and
 * a version older than that is not offered to go back to).
 */
export function releasePlan(all: Deployment[], liveId: string | null, now = Date.now(), keepDays = UPDATE_KEEP_DAYS): ReleasePlan {
  const ready = all.filter((d) => d.readyState === "READY" && (d.target ?? "production") === "production").sort((a, b) => b.createdAt - a.createdAt);
  const wasLive = (d: Deployment) => d.readySubstate !== "STAGED";
  const liveDep = (liveId ? ready.find((d) => d.uid === liveId) : undefined) ?? ready.find(wasLive) ?? null;
  const inWindow = (d: Deployment) => now - d.createdAt <= keepDays * DAY;
  const stagedDep = liveDep ? ready.find((d) => d.createdAt > liveDep.createdAt && d.readySubstate === "STAGED") ?? null : ready.find((d) => d.readySubstate === "STAGED") ?? null;
  const prevDep = liveDep ? ready.find((d) => d.uid !== liveDep.uid && d.createdAt < liveDep.createdAt && wasLive(d) && d.isRollbackCandidate !== false && inWindow(d)) ?? null : null;
  return {
    live: liveDep ? toVersion(liveDep, "live") : null,
    staged: stagedDep ? toVersion(stagedDep, "staged") : null,
    previous: prevDep ? toVersion(prevDep, "earlier") : null,
    history: ready.filter((d) => inWindow(d) || d.uid === liveDep?.uid).map((d) => toVersion(d, d.uid === liveDep?.uid ? "live" : d.readySubstate === "STAGED" ? "staged" : "earlier")),
  };
}

/** The label of the backup taken before an update — `isBeforeUpdate` (lib/backup/plan.ts) keys its 7-day rule on it. */
export const backupLabel = (from: Version | null, to: Version) => `${BEFORE_UPDATE} · ${from ? shortId(from.id) : "first"} → ${shortId(to.id)}`;
