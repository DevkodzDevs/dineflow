/**
 * What the middleware does with a request whose sign-in it could not confirm (2026-12-03, the owner: "sometimes it logs
 * out by itself").
 *
 * Once an hour the access token is renewed with Supabase's auth server. If that call fails for a passing reason — the
 * line dropped, the auth server answered 5xx or 429 (on the Micro compute it shares the database's CPU, so a busy minute
 * is enough) — `getClaims()` gives no user and an error that is *not* one of the dead-session codes. The middleware kept
 * the cookies in that case (rightly) but still fell through to its redirect to /login, so the person saw the sign-in
 * screen and believed they had been signed out. The next request usually renewed fine and bounced them back — or they
 * typed their password again.
 *
 *   "pass"         a user, or a public page: carry on as before
 *   "login"        no sign-in at all, or one the auth server refused (DEAD_SESSION) — the sign-in screen, as before
 *   "reconnecting" a sign-in cookie is there and the check failed for a passing reason — a short 503 page that retries
 *                  itself; the next try renews the token and the screen comes back where it was. Nothing is cleared.
 */
export type AuthFail = { name?: string; code?: string; status?: number; message?: string } | null;

/** The auth server refused this sign-in for good — the only answers that clear the cookies (middleware DEAD_SESSION). */
export const DEAD_SESSION = new Set(["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "validation_failed"]);

/** A failure that says nothing about the sign-in itself: the network, a timeout, the auth server busy or down. */
export function isPassing(e: AuthFail): boolean {
  if (!e) return false;
  if (DEAD_SESSION.has(e.code ?? "")) return false;
  if (e.name === "AuthRetryableFetchError") return true;          // supabase-js: the request never got an answer
  const s = e.status;
  return !s || s === 408 || s === 429 || s >= 500;                // no answer, a timeout, rate limited, or a server error
}

/** fetch that gives up after `ms` (2026-12-12). On 12 Dec, in a database stall, the token renewal hung and Vercel stopped the
 *  middleware at 25 s ("did not return an initial response") — a blank error, not the Reconnecting page. Aborted, supabase-js
 *  reports AuthRetryableFetchError, which isPassing() calls passing, so the person gets the page that retries itself. A signal
 *  the caller passed is kept alongside, so either one ends the request. */
export function timedFetch(ms: number, base: typeof fetch = fetch): typeof fetch {
  // AbortController + setTimeout only: the middleware runs on the Edge runtime, where AbortSignal.any/timeout may be missing
  return (input, init) => {
    const c = new AbortController(); const outer = init?.signal;
    const timer = setTimeout(() => c.abort(new Error(`no answer in ${ms} ms`)), ms);
    const onOuter = () => c.abort(outer?.reason);
    if (outer?.aborted) onOuter(); else outer?.addEventListener("abort", onOuter, { once: true });
    return base(input, { ...init, signal: c.signal }).finally(() => { clearTimeout(timer); outer?.removeEventListener("abort", onOuter); });
  };
}
export function authOutcome(o: { user: boolean; error: AuthFail; hasSessionCookie: boolean; isPublic: boolean }): "pass" | "login" | "reconnecting" {
  if (o.user || o.isPublic) return "pass";
  if (o.hasSessionCookie && isPassing(o.error)) return "reconnecting";
  return "login";
}

/** The supabase-js auth cookie, whole or in chunks (sb-<ref>-auth-token, .0, .1 …). */
export const isSessionCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

/** A screen request (a link, a typed address, a reload) gets a page; Next's own fetches (a screen's data, a prefetch, a
 *  server action) get a bare 503 — the app then tries again or falls back to loading the page, which lands on that page. */
export const wantsPage = (h: Headers) => !h.get("rsc") && !h.get("next-router-prefetch") && !h.get("next-action") && (h.get("accept") ?? "").includes("text/html");

/** The page: says what happened, tries again by itself in 3 s (a meta refresh — no script, so the nonce policy is moot),
 *  in the dark theme's own values written out (the middleware sends it with no stylesheet, so the tokens do not exist here),
 *  and offers both ways out. Same colours in light and dark (it has no theme of its own). */
export function reconnectingHtml(again: string): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const href = esc(again);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="3;url=${href}"><meta name="robots" content="noindex"><title>Reconnecting… · DineFlow</title></head>
<body style="margin:0;min-height:100dvh;display:grid;place-items:center;background:#0f1013;color:#f4f4f6;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
<main style="max-width:360px;padding:32px 24px;text-align:center" data-reconnecting>
<div aria-hidden="true" style="width:44px;height:44px;margin:0 auto 20px;border-radius:50%;border:3px solid #2a2c33;border-top-color:#4cd964"></div>
<h1 style="margin:0 0 8px;font-size:20px;font-weight:600">Reconnecting…</h1>
<p style="margin:0 0 24px;color:#a1a3ab;font-size:14px">The connection to DineFlow dropped for a moment. You are still signed in — this page tries again by itself.</p>
<p style="margin:0;display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
<a href="${href}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:12px;background:#4cd964;color:#06120a;font-weight:600;text-decoration:none">Try now</a>
<a href="/login" style="display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:12px;background:#1c1d22;color:#f4f4f6;text-decoration:none">Sign in again</a></p>
</main></body></html>`;
}
