/**
 * Where a "Back" key on a public page goes (2026-12-13: the booking page and the install page had none).
 *
 * Those two pages sit outside the app's shell, so there is no top bar and no BackButton (components/shell/BackButton.tsx, which
 * keeps its own trail of the app's screens). This is the small rule they share: go back the way the browser would when the
 * entry behind is this site's own; otherwise open the one fixed place that makes sense (the property's website, the app's
 * home, the public front page) — or none at all. Never out of the site: a back that left to a search engine or a chat app
 * would strand a guest who only wanted the page they came from.
 */
export type BackFacts = {
  /** this page's own origin, e.g. https://dineflow.cloud */
  origin: string;
  /** this page's own path, so "the page behind is this page" is not a way back */
  path: string;
  /** `document.referrer` of the page load ("" when there is none) */
  referrer: string;
  /** `history.length` */
  historyLength: number;
  /** the url of the entry behind this one where the Navigation API can say; `null` = nothing behind; `undefined` = the browser cannot say */
  behind?: string | null;
  /** the last screen the app's own trail holds (sessionStorage `df-trail`), if the page may use it */
  trailLast?: string | null;
  /** the fixed place to go when nothing is behind, or null for none */
  fallback: string | null;
};

export type BackPlan = { kind: "history" } | { kind: "go"; href: string } | { kind: "none" };

const sameSite = (url: string, origin: string, path: string): boolean => {
  try {
    const u = new URL(url, origin);
    return u.origin === origin && u.pathname !== path;
  } catch { return false; }
};

export function planBack(f: BackFacts): BackPlan {
  if (f.behind !== undefined) {
    // the browser knows what is behind: take the step only when that is this site's
    if (f.behind && sameSite(f.behind, f.origin, f.path)) return { kind: "history" };
  } else if (f.historyLength > 1 && f.referrer && sameSite(f.referrer, f.origin, f.path)) {
    return { kind: "history" };
  }
  if (f.trailLast && f.trailLast.startsWith("/") && !f.trailLast.startsWith("//") && f.trailLast.split(/[?#]/)[0] !== f.path) return { kind: "go", href: f.trailLast };
  return f.fallback ? { kind: "go", href: f.fallback } : { kind: "none" };
}

type Nav = { entries?: () => { url: string | null }[]; currentEntry?: { index: number } | null };

/** What this browser can say about where it is. Browser only. */
export function readBackFacts(fallback: string | null, useTrail: boolean): BackFacts {
  const nav = (window as unknown as { navigation?: Nav }).navigation;
  let behind: string | null | undefined;
  if (nav?.entries && nav.currentEntry && typeof nav.currentEntry.index === "number") {
    const i = nav.currentEntry.index;
    behind = i > 0 ? nav.entries()[i - 1]?.url ?? null : null;
  }
  let trailLast: string | null = null;
  if (useTrail) {
    try { const t = JSON.parse(sessionStorage.getItem("df-trail") || "[]"); if (Array.isArray(t) && typeof t[t.length - 1] === "string") trailLast = t[t.length - 1]; } catch { /* private window: no trail */ }
  }
  return { origin: location.origin, path: location.pathname, referrer: document.referrer, historyLength: history.length, behind, trailLast, fallback };
}

/** Run a plan: step back, or open the place. */
export function goBack(plan: BackPlan, push: (href: string) => void) {
  if (plan.kind === "history") history.back();
  else if (plan.kind === "go") push(plan.href);
}
