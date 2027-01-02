import { createServerClient } from "@supabase/ssr";
import { lockRedirect, LOCK_COOKIE } from "@/lib/displayLock";
import { NextResponse, type NextRequest } from "next/server";
import { isOwnHost, siteForHost, domainRewrite } from "@/lib/siteDomain";
import { secureCookie } from "@/lib/supabase/secure";
import { DEAD_SESSION, authOutcome, isSessionCookie, reconnectingHtml, timedFetch, wantsPage } from "@/lib/authGate";

const PUBLIC = ["/", "/login", "/signup", "/join", "/forgot", "/membership", "/offline", "/get"];
/* The legal pages must answer a stranger. A payment gateway's reviewer, a regulator and someone
   deciding whether to sign up all read them before there is any session to check. */
const PUBLIC_PREFIX = ["/for/", "/blog", "/legal", "/queue/", "/checkin/", "/dine", "/book/", "/record/", "/pay/", "/supply/", "/track/", "/ride/", "/api/webhooks/", "/api/ical/", "/api/ota/", "/api/box/", "/attend/", "/screen/", "/feedback/", "/api/screen/",
  // 0267: a team member's test page — no sign-in, the link is the key
  "/test/",
  // 0185: a property's own website (/site/<slug>) — a stranger's page, like the storefront
  "/site/",
  // 0172: the nightly backup — the scheduler has no sign-in; the route checks CRON_SECRET itself and fails closed
  "/api/cron/"];
/** Pages a signed-in user must always be able to reach, even with must_change_password set. Without
 *  this the password-change screen has no way out: the middleware bounces /login to /dashboard, and
 *  the app layout bounces /dashboard back to /account/password. */
const ALWAYS_REACHABLE = ["/account/password", "/logout", "/join"];

/**
 * The addresses people actually type. "signin" is at least as natural a guess as "login", and a
 * dead end is a poor answer to someone trying to reach their own sign-in page.
 *
 * These are resolved here rather than through next.config redirects because this middleware answers
 * first: for a signed-out visitor the gate below turns every unknown path into /login, so a redirect
 * declared further down the stack never ran and /sign-up landed on the sign-in page.
 */
const ALIASES: Record<string, string> = {
  "/signin": "/login", "/sign-in": "/login", "/log-in": "/login", "/signon": "/login",
  "/sign-up": "/signup", "/register": "/signup", "/create-account": "/signup",
  "/forgot-password": "/forgot", "/reset-password": "/forgot", "/password-reset": "/forgot",
  "/terms": "/legal/terms", "/terms-and-conditions": "/legal/terms", "/tos": "/legal/terms",
  "/privacy": "/legal/privacy", "/privacy-policy": "/legal/privacy",
  "/refund": "/legal/refunds", "/refunds": "/legal/refunds", "/refund-policy": "/legal/refunds",
  "/cancellation": "/legal/refunds", "/cancellation-policy": "/legal/refunds",
  "/contact": "/legal/contact", "/contact-us": "/legal/contact", "/support": "/legal/contact",
  // No /signout alias: /logout only answers POST, by design. Signing someone out on a GET means a
  // prefetch or a stray link can end their session, so a redirect there would be a 405 at best.
};

/**
 * The page's script policy (2026-11-29 — the review's last open item): only a script this response wrote may run. A nonce
 * is made per request; the root layout puts it on its inline scripts, Next puts it on its own (it reads the
 * content-security-policy request header), and 'strict-dynamic' lets those scripts load the rest (chunks, Razorpay's
 * checkout). An injected <script>, an inline handler or a javascript: link has no nonce and does not run.
 * 'self', https: and 'unsafe-inline' are only for browsers too old to know nonces (a browser that does ignores them).
 * The rest is the policy next.config.ts sends on everything else. Every page is therefore drawn per request (the root
 * layout reads the nonce) — the price of a nonce; a page drawn once at build time could not carry one.
 */
const DEV = process.env.NODE_ENV !== "production";
const policy = (nonce: string) => [
  "frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https: 'unsafe-inline'${DEV ? " 'unsafe-eval'" : ""}`,
  // the service worker and the barcode / model workers: this site's own files, never a page's inline code
  "worker-src 'self' blob:",
].join("; ");
const NONCE = "x-nonce";

export async function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = policy(nonce);
  req.headers.set(NONCE, nonce);
  req.headers.set("content-security-policy", csp);   // Next reads it here and stamps the nonce on its own scripts
  const res0 = await gate(req);
  res0.headers.set("Content-Security-Policy", csp);
  return res0;
}

async function gate(req: NextRequest): Promise<NextResponse> {
  req.headers.set("x-pathname", req.nextUrl.pathname);
  /* A client's own web address (0185 websites.domain — lib/siteDomain.ts): on www.anjappar.com the front door is that
     client's website. Asked only for a host that is not one of ours, kept a minute per host, and never a reason to fail:
     a lookup that does not answer serves the app as usual. Every other path on that host is this app's own. */
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (!isOwnHost(host)) {
    const slug = await siteForHost(host), to = slug ? domainRewrite(req.nextUrl.pathname, slug) : null;
    if (to) { const url = req.nextUrl.clone(); url.pathname = to; return NextResponse.rewrite(url, { request: req }); }
  }
  const alias = ALIASES[req.nextUrl.pathname.replace(/\/+$/, "").toLowerCase()];
  if (alias) return NextResponse.redirect(new URL(alias, req.url));
  const path = req.nextUrl.pathname;

  /**
   * Routes where nobody's session is consulted, so nobody's session is fetched.
   *
   * getClaims() can cost a round trip to the auth server, and on a cookie whose refresh token has
   * died it costs a doomed refresh and a stack trace in the log. Both were being paid on pages that
   * never look at a user: the storefront a guest opens at the table, a pay link sent over WhatsApp,
   * the booking page, the install page, the legal documents. Those are precisely the pages loaded
   * by someone with no account, on a phone, on a restaurant's wifi.
   *
   * This is an allowlist rather than the inverse on purpose. Being wrong in this direction means a
   * page loads a little slower; being wrong in the other means a signed-in person is not recognised.
   * /login, /signup, / and /membership stay out of it — each one does read the session, to send a
   * signed-in person where they belong.
   */
  const SESSION_FREE = ["/for/", "/blog", "/legal", "/dine", "/book/", "/queue/", "/checkin/", "/record/", "/pay/", "/supply/", "/track/", "/ride/", "/get", "/offline", "/attend/", "/screen/", "/feedback/", "/api/screen/", "/site/", "/test/"];
  if (SESSION_FREE.some((x) => path === x || path.startsWith(x))) return NextResponse.next({ request: req });

  /* Display lock (0141): a device pinned to one page goes back to it from anywhere else — a typed address, a bookmark,
     Back. The cookie is httpOnly and only the lock's server actions set or clear it (lib/displayLock.ts). */
  const locked = lockRedirect(req.cookies.get(LOCK_COOKIE)?.value, path);
  if (locked) return NextResponse.redirect(new URL(locked, req.url));

  let res = NextResponse.next({ request: req });
  /**
   * What the auth client asks us to write back: a freshly rotated token, or the cleared cookie of a
   * session it has given up on. These are set on `res` as usual — but they are also kept here,
   * because two of the three ways out of this function build a *new* response (a redirect), and a
   * cookie set on `res` does not travel with it. A refreshed token dropped that way is not lost
   * data, but it does mean the browser keeps presenting the old one and pays for another refresh
   * on the very next request.
   */
  const pending: { name: string; value: string; options?: Record<string, unknown> }[] = [];
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    ...secureCookie(req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol),
    // a hung auth server ends in 8 s as a passing failure (the Reconnecting page), not Vercel's 25 s stop (lib/authGate.ts)
    global: { fetch: timedFetch(8000) },
    db: { retry: false },   // as in lib/supabase/server.ts: a database that is down is not asked four times
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (all: { name: string; value: string; options?: Record<string, unknown> }[]) => { pending.push(...all); all.forEach(({ name, value }) => req.cookies.set(name, value)); res = NextResponse.next({ request: req }); all.forEach(({ name, value, options }) => res.cookies.set(name, value, options as never)); },
    },
  });
  /**
   * getClaims() verifies the token's signature against the project's public keys, which it caches, so
   * on a project with asymmetric keys this gate costs no network call at all — where getUser() asked
   * the auth server on every single navigation. Projects still on a shared secret fall back to exactly
   * that call inside getClaims(), so this is never slower and never less checked.
   */
  /* getClaims() reports a refused refresh either way depending on the path it took — returned in
     `error`, or thrown out of the call. The server log for this one carries a stack trace, which is
     the thrown shape, and a handler that only reads `error` would never run. Both are caught here;
     neither is worth a stack trace, because being signed out is not a failure. */
  type AuthFail = { code?: string; message?: string };
  let claims: Awaited<ReturnType<typeof supabase.auth.getClaims>>["data"] = null;
  let authError: AuthFail | null = null;
  try {
    const got = await supabase.auth.getClaims();
    claims = got.data;
    authError = (got.error as AuthFail | null) ?? null;
  } catch (e) {
    authError = e as AuthFail;
  }
  const user = claims ? { id: claims.claims.sub } : null;

  /**
   * A refresh token the auth server will not honour — revoked, rotated away, or simply older than the
   * session it belonged to. Being signed out is an ordinary state, not an error, but the cookie that
   * proves it has to go: left in place the browser sends it again on the very next request, the auth
   * server refuses it again, and the console fills with
   *
   *     AuthApiError: Invalid Refresh Token: Refresh Token Not Found
   *
   * once per request, for as long as that browser lives. It costs a round trip to Supabase every time
   * and buries anything that matters underneath it.
   *
   * Only these codes clear the session. A network failure reaching the auth server must never sign
   * anyone out — that is the same distinction the app makes when the database cannot be reached.
   *
   * "validation_failed" belongs here too, and its absence was the whole of this bug: a token the
   * server has simply never heard of comes back refresh_token_not_found, but one that is *malformed*
   * — truncated by a botched copy, half-written by a crashed tab, left over from another project —
   * comes back validation_failed, which nothing matched. The cookie therefore survived, the browser
   * presented it again on the next request, and the console filled with the same refusal forever.
   * It can only be reached here after a refresh was attempted and refused, so there is nothing else
   * it could mean; a connection that never arrived is an AuthRetryableFetchError and is not in this
   * set.
   */
  // DEAD_SESSION lives in lib/authGate.ts now (2026-12-03) — one list for this and for authOutcome() below
  const sessionIsDead = !user && !!authError && DEAD_SESSION.has((authError as { code?: string }).code ?? "");
  /**
   * Everything the auth client wanted written, applied to whichever response is actually going back
   * — and, for a session that is past saving, the cookie removed so the browser stops offering it.
   */
  const finish = (r: NextResponse) => {
    for (const { name, value, options } of pending) r.cookies.set(name, value, options as never);
    if (!sessionIsDead) return r;
    for (const c of req.cookies.getAll()) {
      // supabase-js splits a large token across sb-<ref>-auth-token.0, .1, …
      if (/^sb-.+-auth-token(\.\d+)?$/.test(c.name)) r.cookies.set(c.name, "", { path: "/", maxAge: 0 });
    }
    return r;
  };
  const isPublic = PUBLIC.includes(path) || PUBLIC_PREFIX.some((x) => path.startsWith(x));
  /* The sign-in could not be checked just now (2026-12-03, the owner: "sometimes it logs out by itself"): renewing the
     hourly token failed for a passing reason — the line, a timeout, the auth server busy or down. It used to fall through
     to /login with the cookies kept, so the person saw the sign-in screen and believed they were signed out. Now: a short
     503 that retries itself (a typed address or a reload), or a bare 503 to Next's own fetches. Nothing is cleared, and
     the next try renews the token. A sign-in the auth server refused still goes to /login below (lib/authGate.ts). */
  const outcome = authOutcome({ user: !!user, error: authError, hasSessionCookie: req.cookies.getAll().some((c) => isSessionCookie(c.name)), isPublic });
  if (outcome === "reconnecting") {
    const headers = { "Cache-Control": "no-store", "Retry-After": "3" };
    return wantsPage(req.headers)
      ? new NextResponse(reconnectingHtml(path + req.nextUrl.search), { status: 503, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } })
      : new NextResponse(null, { status: 503, headers });
  }
  if (outcome === "login") return finish(NextResponse.redirect(new URL("/login", req.url)));
  // the public front page is for strangers (2026-10-29, item 18); the Windows app opens dineflow.cloud itself and must
  // land on sign-in, as it always did — it says who it is in its user agent (apps/desktop/main.cjs)
  if (!user && path === "/" && (req.headers.get("user-agent") ?? "").includes("DineFlowDesktop/")) return finish(NextResponse.redirect(new URL("/login", req.url)));
  if (user) {
    /* 0204 · two-step sign-in: a session whose person turned it on and has not entered the code goes to the code first (the
       database refuses it everything else meanwhile). Read from the session itself — no call to the auth server. A token that
       already says aal2 needs no look at all. The factor list comes from the session cookie: getClaims() above has verified the
       token, and the list only decides where to send the person — the database gate reads auth.mfa_factors itself — so the
       library's "user from getSession() may not be authentic" warning (once per request in the log) is answered and silenced. */
    if (claims?.claims.aal !== "aal2" && !path.startsWith("/login/verify") && path !== "/logout") {
      (supabase.auth as unknown as { suppressGetSessionWarning: boolean }).suppressGetSessionWarning = true;
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") return finish(NextResponse.redirect(new URL(`/login/verify?next=${encodeURIComponent(path + req.nextUrl.search)}`, req.url)));
    }
    // A signed-in user on /login, /signup or / is sent where they belong.
    // But NOT if they are on a page they must always be able to reach (password change, sign out).
    const reachable = ALWAYS_REACHABLE.some((p) => path.startsWith(p));
    if (!reachable && (path === "/login" || path === "/signup" || path === "/")) {
      /* 0260: a sign-in that was ended elsewhere (Sign out, on this or another copy of it) still has a valid token for up to
         an hour. The database says it is gone: the cookie goes too and the page they asked for shows — sending them on
         would only bring them back here. A database without 0260: the old question. One that is down: on to the dashboard,
         as before, without asking it twice. */
      const home = await supabase.rpc("session_home");
      if (!home.error && home.data === "gone") {
        const names = req.cookies.getAll().map((c) => c.name).filter(isSessionCookie);
        for (const n of names) req.cookies.delete(n);       // the page is drawn as for a stranger
        const gone = path === "/" ? NextResponse.redirect(new URL("/login", req.url)) : NextResponse.next({ request: req });
        for (const n of names) gone.cookies.set(n, "", { path: "/", maxAge: 0 });
        return gone;
      }
      const master = !home.error ? home.data === "admin" : home.status >= 400 && home.status < 500 ? (await supabase.rpc("is_master")).data : false;
      return finish(NextResponse.redirect(new URL(master ? "/admin" : "/dashboard", req.url)));
    }
  }
  return finish(res);
}
export const config = { matcher: ["/((?!_next|api|.*\\..*).*)"] };
