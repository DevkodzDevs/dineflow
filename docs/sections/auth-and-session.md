# Auth, session and the middleware

**Routes** `/login` · `/signup` · `/join` · `/forgot` · `/account/password`
**Files** `middleware.ts` · `lib/auth.ts` · `lib/supabase/{server,client,middleware}.ts` ·
`app/(auth)/**` · `app/account/password/**` · `components/SignedOutCleanup.tsx`
**Writes** `create_restaurant`, `create_demo_sandbox`, `join_restaurant`, `is_master`,
`request_password_reset`, `reset_password_with_code`, `enforce_temp_password_lockout`,
`request_password_otp`, `request_password_otp_for`, `verify_password_otp`, `clear_password_change_flag`,
`defer_password_change`, `login_gate`, `login_failed`

## What it is

How a person gets in, how the app knows who they are on every request, and which routes need that
at all.

## How it works

### `requireSession()` — one call answers the whole shell

`lib/auth.ts` calls a single RPC, `session_bundle`, which returns who you are, the property you are
standing in, whether its membership is live, and how many tickets are running late for the bell
badge. It is `cache()`d per request, so the layout and the page share one trip to Mumbai.

**There is no separate auth call.** PostgREST verifies the token's signature before the function
runs, so a bundle carrying a `user_id` *is* proof of a valid session.

**A rejected token and an unreachable database look identical from here**, and must not be treated
the same:

```ts
const AUTH_CODES = new Set(["PGRST301", "PGRST302", "42501"]);
const AUTH_WORDS = ["jwt", "token is expired", "not authenticated", "invalid claim", "invalid signature"];
```

Only an answer that actually says "this token is no good" means sign in again. Anything else — a
dropped connection, a timeout, a 500 — is **thrown**, which lands on the error boundary with a Try
again button. Sending an unreachable database to `/login` starts a redirect loop that presents as a
dead app: the middleware finds the token perfectly valid and sends the person straight back to the
page that just bounced them, until the browser gives up with `ERR_TOO_MANY_REDIRECTS`.

### `middleware.ts` — three bands of route

```ts
SESSION_FREE   // returns immediately: no auth work at all  (see guest-facing.md)
PUBLIC_PREFIX  // reachable without a session, but still processed
everything else // needs a session, else → /login
```

`SESSION_FREE` is checked **first**, before any Supabase work. `/attend/` is in it and in `PUBLIC_PREFIX`
(a labourer's punch link has no session; the token is the identity — but `/attendance`, the staff
screen, is not, and the two must not share a prefix match: `"/attendance".startsWith("/attend/")` is false). Cookies are read and written through
`getAll`/`setAll` on `createServerClient` from `@supabase/ssr`.

### Signing in

Three ways: an owner signs up and `create_restaurant` makes a property; a staff member uses a join
code and `join_restaurant`; a staff member uses a login the owner created and is forced through
`/account/password` on first use (`must_change_password`, enforced by
`enforce_temp_password_lockout`). A demo sandbox comes from `create_demo_sandbox` and is swept by
`sweep_expired_demos`.

## Before you edit

- **Sign-in starts on the position's screen (2026-10-17).** After `signInWithPassword`, `startScreen()` reads the
  person's own `profiles.position` (filtered by their id — an owner can read the whole team) and the session bundle,
  works out the sections they hold (`modulesFor`), and redirects to the position's start screen (`positionHome`) — a
  commis to `/kitchen`, a cashier to `/billing` — else `/dashboard`, which the layout turns into the person's own screen
  (`homeFor`) unless they hold the control room (owner, or a manager it was given to). Any error falls back to `/dashboard`, the same way.
  **Since 2026-10-20 staff (everyone but the owner and a manager) go to `/home` instead** — their own My day
  (`landsOnMyDay`, [my-day.md](my-day.md)); the position's screen is one tap away on their bar.
- **Outlets (0106).** `session_bundle` answers the outlet this sign-in chose (`outlet_session` + `outlet_access`):
  `restaurant` is that outlet, `profile.restaurant_id` is that outlet and `profile.home_restaurant_id` the person's own,
  and `outlets` lists them for the switcher (empty for a one-outlet person). `requireSession` passes `outlets` on as
  `Session.outlets`. The membership lock is per outlet; `/membership` shows the switcher. See
  [chain-and-payroll.md](chain-and-payroll.md).
- **`session_bundle` also carries `theme`** (0078) — the caller's saved light/dark choice from
  `user_prefs`, or null. It is per login, so it works for masters, who have no profiles row.

- **A sign-in that cannot be checked for a passing reason gets "Reconnecting…", never /login (2026-12-03, the owner:
  "sometimes it logs out by itself").** Once an hour the middleware renews the access token with the auth server; when
  that failed for a passing reason — the line dropped, a timeout, the auth server answering 5xx or 429 (on the Micro compute
  it shares the database's CPU) — `getClaims()` gave no user and no dead-session code, the cookies were rightly kept, and the
  request **still fell through to the `/login` redirect**: the person saw the sign-in screen. Now `authOutcome()`
  (`lib/authGate.ts`, 10 tests) answers `"reconnecting"`: a typed address or a reload gets a 503 page that says "You are still
  signed in" and retries itself in 3 s (a meta refresh — no script, so the nonce policy is moot; its colours are written
  out, as it has no stylesheet), with *Try now* and *Sign in again*; Next's own fetches (`rsc`, a prefetch, a server action)
  get a bare 503. Nothing is cleared. `DEAD_SESSION` moved there too — one list for both. supabase-js itself retries a
  failed renewal ~8 times first. Proved against `next start` of a build whose Supabase URL is a local relay that fails
  `/auth/v1/token` on command (`auth-blip.mjs`, testing-and-gates.md): 503 → the page, cookies kept; dropped → the page; an
  `rsc` fetch → bare 503; relay back → 200 and a renewed token; a dead refresh token → `/login`, cookies cleared (7 / 7).
- **A hung auth server ends in 8 s, not at Vercel's 25 s (2026-12-12).** In the database stall of 12 Dec (08:16 UTC) a renewal
  never answered and Vercel stopped the middleware: *"did not return an initial response within 25s"*, a bare error page.
  The middleware's Supabase client now fetches through `timedFetch(8000)` (`lib/authGate.ts`; AbortController + setTimeout only,
  as the middleware runs on the Edge runtime). An aborted renewal is `AuthRetryableFetchError` → `isPassing` → the Reconnecting
  page above. `authGate.test.ts` 7 → 10 (gives up in time; a caller's signal still wins; a quick answer passes through).
- **`AuthApiError: Invalid Refresh Token` in the server log is not a bug.** A browser presenting a
  dead refresh token already gets redirected to `/login` with the stale cookie cleared — the trace
  is `@supabase/auth-js` logging a condition we handle.
- **`@supabase/auth-js` is stock — there is no hand-edit any more.** A local edit once softened
  those logs to `console.warn`; checked 2026-10-10, the installed 2.112.4 is byte-identical to the
  npm tarball (`npm pack` + `diff -r`: no differences), so a past `pnpm install` removed it. Decided:
  keep it stock and accept the log line — it is harmless and the same on Vercel. If it is ever
  wanted quieter, do it with `pnpm patch`, never by editing `node_modules`.
- **Adding a public route means both lists.** See [guest-facing.md](guest-facing.md).
- **Never widen `AUTH_CODES`/`AUTH_WORDS` to "be safe".** Every extra word is another outage that
  presents as a sign-out loop.
- **The session payload is the whole `restaurants` row except `box_token`** (0098 — it reached every
  signed-in browser, and a Box token rewrites the menu). A column added in [settings.md](settings.md)
  ships on every request; a secret added there must be taken out here too.

## Verify

```
node stale.mjs           # presents a dead refresh token: /dashboard and /orders must 302 to
                         # /login and clear the auth cookies; no cookie at all does the same
node legal-shot.mjs      # public paths make no auth call
pnpm --filter @dineflow/web build
```

## See also

[guest-facing.md](guest-facing.md) · [staff-and-labour.md](staff-and-labour.md) ·
[shell-and-nav.md](shell-and-nav.md) · [data-and-rls.md](data-and-rls.md)

- **A voluntary password change checks the emailed code first** (`changePassword`): it used to set the
  new password and check the code afterwards, so a picked-up session could change it without the
  code. A forced first-time change still needs no code — the temporary password is the proof.
- **`DINEFLOW_OTP_ECHO` works only on a development server** (`otpEcho()` also requires
  `NODE_ENV !== "production"`). Shown on screen, a reset code lets anyone who knows a login id take the
  account; a production build — Vercel, a Box in the building — ignores the variable.

### Since 0098 (2026-10-13) — see [data-and-rls.md](data-and-rls.md) for the database side

- **Failed sign-ins are counted** (`login` in `app/(auth)/actions.ts`): `login_gate(id, ip)` before
  trying, `login_failed(id, ip)` after a failure — ten for one typed id or thirty from one address in
  15 minutes and the form answers *Too many sign-in attempts. Wait 15 minutes and try again.* It counts
  what was typed, so an id that does not exist behaves the same. The address is `x-forwarded-for`'s
  first entry, which Vercel sets itself. **It needs `SUPABASE_SERVICE_ROLE_KEY`**, like the
  forgotten-password flow; without it (a dev machine) the form signs in as before. Supabase's own
  per-address limits still apply to direct calls to its sign-in endpoint.
- **Temporary passwords** come from the cryptographic generator: Dine + a word (32) + six digits + a
  symbol, about 160 million — was about 500,000 from `random()`. The four-day lockout checks each stale
  one once and clears it from the vault; it used to bcrypt-check every stale one on every attempt.
- **A wrong code is an answer, not an error.** `verify_password_otp` and `reset_password_with_code`
  return `{ok:false, error}` for a wrong code or too many tries — raising rolled the try counter back,
  so the five-tries limit never counted. `verifyCode` and `resetPassword` show `error`.
- **The password-change code is minted by the server** — `request_password_otp_for(user.id)` with the
  service role, for the user the session proves (falls back to the session's own
  `request_password_otp` where there is no service role). The session's RPC handed the plain code to
  whoever held the session; 0121 (2026-10-19) closed it, so the fallback is gone — **the code needs
  `SUPABASE_SERVICE_ROLE_KEY` on Vercel**.
  Still true: Supabase's *Secure password change* (Auth settings) decides whether a session can change
  its password through the Auth API without signing in again — turn it on.
- **Where the reset code goes, said on the screen (2026-12-25).** The owner asked for a code for `manoh@dineflow.in` and read
  "If manoh@dineflow.in has an email on file, a code is on its way" as the code going to the login id. It never does:
  `request_password_reset` sends to `profiles.contact_email`, the person's own address given when the login was made (live,
  2026-12-25: no account's contact address is its login id or on a DineFlow domain). That login is `manoh@dineflow.cloud`, so
  nothing was sent at all. Now: `loginCandidates` reads our name on another ending (`@dineflow.in`, `.com`, `.co.in`)
  as typed first, then as the house id — **as typed must stay first: the master login is on `@dineflow.in`**, and until
  2026-12-26 it was rewritten to `@dineflow.cloud` and refused with "Invalid login credentials"; the screen says the code goes "to the person's own email, the one given when the login was made.
  Not to the login ID", plus "Nothing in a minute? Look in spam, and check the login ID: ours end in @dineflow.cloud" — the
  same words for every id, so it still never says whether a login exists. Most staff logins made before 0196 (248 of 258 on
  2026-12-25, mostly demo and test properties) have no contact address and so cannot reset by email; Master control resets them.
- **Forgot password says "mail is not set up" up front, for every id alike.** It used to say so only
  after finding a real account, which told a stranger which ids exist. A send that fails for a real
  account is logged and answered like any other request.
- **"Try a demo"** no longer calls `sweep_expired_demos` (Master control's only, since it deletes
  sign-ins); `create_demo_sandbox` sweeps expired sandboxes itself.
- **"Install on this phone"** sits under the form on sign-in, Join and Open a restaurant (`InstallRow`,
  see [shell-and-nav.md](shell-and-nav.md)): one tap where the browser has offered its install, otherwise the
  install sheet for the device. It is the first screen on a new device, and installing before signing in is
  the right order — on an iPhone the Home Screen app keeps its own sign-in. Hidden once installed.

- **New sign-in ids end in `@dineflow.cloud` (0130, 2026-10-20 — the owner: "don't add @dineflow.local").** The house
  domain is `DINEFLOW_DOMAIN` in `packages/shared/src/login.ts` and the database's `to_login_address` /
  `admin_create_property` agree. The six logins issued before on `@dineflow.local` are untouched and still sign in:
  `loginCandidates(raw)` turns a bare id into `[id@dineflow.cloud, id@dineflow.local]`, and the sign-in action and both
  forgot-password steps try them in that order (a full address is tried once, as typed). 0130 refuses a new id whose name
  already exists on the old domain, so a bare id never means two accounts. Tests: `lib/login.test.ts`.
- **Short copy** (2026-10-23): /account/password hints cut to a few words (the 10- and 15-minute limits kept).

- **The Login ID placeholder** (2026-10-23, the owner): "Login ID or email" (Forgot: "Your login ID") instead of a sample
  `dine-htl-mano-00001`, which read as something to copy. Hints shortened.

- **`/logout` also deletes `df-theme-saved`** (2026-11-29) — what this device last saved to the leaving person's login; the
  device keeps its look (`df-theme`). design-system.md, *Dark by default; a chosen theme stays*.
- **POST route handlers check where the request came from (2026-10-25 audit).** `/logout`, `/admin/open` and `/admin/leave` are
  plain route handlers, so they do not get Next's cross-site check that server actions have; they relied on the sign-in
  cookies being SameSite=Lax. `lib/sameOrigin.ts` `crossSite(req)` refuses (403) a request the browser marks
  `Sec-Fetch-Site: cross-site`/`same-site`, or whose `Origin` host is not this request's host.
- **Sign-in waits on fewer trips (2026-10-29).** `login` asks `login_gate` and `enforce_temp_password_lockout` together (both
  before the attempt, neither needs the other), and `is_master` together with `startScreen` — a trip fewer each. Most of
  sign-in's time is Supabase checking the password, and a cold function (shell-and-nav.md, speed pass 2026-10-29).
- **`/` is the public front page (2026-10-29, site.md).** `app/page.tsx` no longer redirects to /login. The middleware still sends
  a signed-in person on `/` to their screens, and now sends the **Windows app** (user agent `DineFlowDesktop/`) to /login when
  signed out. `/for/` and `/blog` joined `PUBLIC_PREFIX` and `SESSION_FREE`.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **A pasted "id / password" is split (2026-10-30).** `app/(auth)/pasteLogin.ts` `splitPastedLogin` (7 tests,
  `pasteLogin.test.ts`) reads "id / password", a tab, two lines or labelled lines ("Login ID:", "Temporary password:"; a "DineFlow
  code:" line ignored) and splits only when the first part looks like a login (no spaces, 3+ characters, at most one @). Pasted into
  **Password**: the ID goes to Login ID only if that is empty or the same login; pasted into **Login ID**: the password moves to
  Password if that is empty. On the device, at paste time — sign-in, the throttle and the log are unchanged. shots157 checks it.

## 2026-11-01 — into the app by a full page load
- **The owner's iPad: "after signing in — with a temporary password, Continue or Save — *Application error*; closed and
  reopened it is fine."** Reproduced on the live site and on a local build in WebKit: the page reached /home, then Next's
  router re-committed `/home` every 30–50 ms with no request (186 `history.replaceState` calls) until Safari threw
  `SecurityError: … replaceState() more than 100 times per 10 seconds`. A client-side move that starts outside the app's
  layout (/login, /account/password) and meets the layout's own `redirect()` (/dashboard → /home for staff) loops; a full
  load takes the same redirects as HTTP ones.
- So `login`, `signup`, `join` and `changePassword` **return `{ go }`** instead of calling `redirect()`, and AuthForm /
  PasswordClient go there with `window.location.replace` (the button stays "One moment…" / "Saving"); *Continue with
  temporary password* does the same instead of `router.push("/dashboard"); router.refresh()`. **Do not put a `redirect()` or
  a `router.push` from these screens into the app back.** Checked: `r159.mjs` (login, three paths), `live159b.mjs`.

## 2026-11-02 — the wall's live board; Join's placeholders
- **The owner's iPad: "the section under the clock is empty — ultra modern, 3D, animated; don't touch the flap clock."** On a touch
  screen from 768px the frame is `align-items: flex-start` (globals.css, the no-bounce frame), so the wall was only as tall as its
  words and `justify-between` spread nothing — the bottom half sat empty. The wall is now `lg:self-stretch` and a flex column: the
  logo, then the clock + headline + line + **the live board** (`Showcase.tsx` / `Showcase.module.css`, `[data-auth-showcase]`)
  taking what is left, then the tagline at the foot. The board: a glass panel tilted in perspective, four tiles (Kitchen, Front
  desk, Pantry, Till) with one lifting toward the viewer every 5.2 s (was 2.8 s; slowed 2026-12-17), a bar chart, a grid floor and a soft orb. Pure CSS motion,
  still for reduced motion. Under 960px tall it drops the chart and the small labels and tilts less (at 834 its near corner
  reached the tagline; at 1440×900 the full board made the wall 978px and the page scrolled); under 700px it is hidden. The
  flap clock is untouched. shots49: at 1194×834 dark/royal, 1366×1024 paper, 1440×900, 1920×1080 the wall is the screen's
  height, the tagline 48px from the foot, the board clear of it, no sideways scroll.
- **Join's placeholders** read as what to type, not samples to copy (the owner: "placeholder not good"): *Your full name* (also on
  Open a restaurant), *Code from your manager*, *Your email address* — were `Priya Kumar`, `dine-res-mano-00001`, `you@restaurant.in`.

- **The wall's board fits the room it is given (2026-11-02, the owner's iPad: "screen design breaking" — the board ran onto the
  tagline and, in Safari with its bars, off the screen).** The 960/700px *screen*-height steps could not see what the clock, the
  headline and the line had left. `.stage` is now a size container (`container: board / size`) filling the slot (the slot's `pt-4`,
  stretch, not centred), and the board steps by **its own** height: full (> 400) · compact, no chart or small labels, less tilt
  (`driftLow` — keyframes nested in a container query are not honoured by Safari) · one row of two tiles (≤ 218) · none (≤ 180).
  shots163: 1194×834 four compact tiles 515–725 with the tagline at 769; 1180×820 one row; 1194×744, 1024×768, 1280×720 none;
  1366×1024, 1440×900, 1920×1080 clear of the tagline; 834 and 412 have no wall. Never under the tagline, never past the foot.

## 2026-11-03 — the wall's headline, redesigned
- **The owner's iPad (royal): "upgrade this marked section — ultra modern, unique, user friendly"** — the headline *Orders, rooms
  and stock on one board.* and its grey line under the clock. Now `Headline.tsx` / `Headline.module.css` (`[data-auth-headline]`,
  a server component, pure CSS): three glass word tokens — **Orders · Rooms · Stock**, in the live board's hues (kitchen orange,
  front desk blue, pantry violet) — on a wire a light runs along, each token lighting as it passes; then **All on one board.** in
  a slow sheen (the theme's own display face — royal's serif, dark's condensed); then what it does as two chips, *Phone orders
  reach the kitchen at once* and *Stock updates by itself*. Still for reduced motion. The h1 keeps the full sentence for screen
  readers (`sr-only`; the tokens and the line are `aria-hidden`).
- **Each visible phrase is one text node** so the whole-app Tamil / Hindi pass translates it whole; do not split a phrase into
  spans. Under `html[data-lang-all]` the line and chips step down (wider glyphs), so the live board keeps its room: at 1194×834
  in Tamil the board shows (two tiles). A short wall (`max-height: 860px`) is tighter too. The flap clock is untouched.
- Probe `head.mjs` (WebKit, production build on :3171): five themes × 1920×1080, 1440×900, 1194×834, 1366×1024, 1180×820 — the
  headline above the tagline, the board between them, the wall the screen's height, no sideways scroll, no page errors; 834 and
  412 have no wall; Tamil reads *எல்லாம் ஒரே போர்டில்.*; reduced motion stops every animation. 208/208.
- **Large screens: the empty band (2026-11-03, the owner at 1920: "that spacing gap is not good looking").** The clock, headline
  and board stood in a 560px column of a 1006px wall (a ~400px empty band before the card), and the 384px form sat in a 902px card.
  From **1800px wide** the frame is `minmax(0,1fr) clamp(560px,37vw,760px)` (with `!` — Tailwind v4 emits `min-[1800px]:` before
  `lg:`, so without it the `lg:` columns won), the wall's middle is a grid — the clock and headline on the left, centred, and the
  board beside them, centred, its slot capped at 34rem tall so the grid floor stays under it — and the form is 26rem. Below 1800 the
  layout is as before; the board's stage may now grow to `clamp(640px, 34vw, 880px)` (was 560) so it fills a wider single column.
  `head.mjs` adds 2560×1440, 1800×1000, 1680×1050 and 1536×864 and checks the band on the wall's right (≤ 16% of the wall), the
  form's margins (≤ 0.6 × its width) and the board's width (≥ 380): at 1920 the band is 49px, the card 698, the board 530.
  483/483, five themes.

- **`/api/cron/` is public (2026-11-05, 0172).** Added to `PUBLIC_PREFIX` (not `SESSION_FREE`) for the nightly backup — Vercel Cron has no
  session. The route itself refuses without `CRON_SECRET` (api-routes.md).

- **A client's own domain (2026-11-17, 0185 `websites.domain`).** The first thing `middleware.ts` does, before the aliases:
  for a host that is **not one of ours** (`lib/siteDomain.ts` `isOwnHost` — dineflow.cloud and its subdomains, dineflow.in,
  `*.vercel.app`, localhost, an IP address, `NEXT_PUBLIC_CLOUD_URL`'s host) it asks `website_by_domain(host)` (one fetch,
  2.5 s at most, kept a minute per host on a server; a failure means "not a client's domain") and rewrites **only `/`** to
  `/site/<slug>`. Every other path on that host goes on through this middleware exactly as before — so `/login` on a
  client's domain is still DineFlow's sign-in page, and nothing about sessions changes. On our own hosts the branch is a
  string test and nothing more. website.md, *Ninth pass*.

## 2026-11-25 — /signup and /join prove the email with OUR code; Join with code was broken (0196)
- **Why:** both used `supabase.auth.signUp` with Supabase's *Confirm email* ON (`mailer_autoconfirm: false`), and Supabase's
  built-in mailer delivers only to the project's own team — a new owner never got the mail and could not open a property.
- **Now** (app/(auth)/actions.ts): the form asks for the phone (sign-up: required) and the email, *Send code* →
  `publicSendCode` → `public_email_code` (service role; refuses an email or phone any DineFlow account has; 1 a minute / 5 an
  hour per address, 300 an hour for all sign-ups, 8 an hour per visitor address in the server) → `email_code_reveal` →
  `signupMail` / `joinMail` → type it → `publicVerifyCode`. The submit (`[data-auth-submit]`) stays off until verified.
  `signup` / `join` then call `public_account_create` (a CONFIRMED login for the verified address, password ≥ 8), sign in,
  run `create_restaurant` / `join_restaurant` as before, and `account_finish` (the verified email becomes the contact —
  confirmed, so Forgot password works for self-signed-up owners, which had no contact email before — and the phone).
  A signed-in person joining another property skips the code (their email was proved already).
- **Join with code was broken on the live database** until 0196: `join_restaurant`'s variable `code` clashed with
  `invites.code` / `restaurants.code` ("column reference "code" is ambiguous") — every join failed. Renamed `v_code`.
- **Needs SUPABASE_SERVICE_ROLE_KEY** (on Vercel). Without it Send says "Email codes are off on this server…".
- Probe `forms-nokey.mjs`: /signup at 412 and 1440, /join at 412.

## 2026-11-29 — two-step sign-in (0204)

- **Turn on:** My profile (`/me`, `components/security/TwoStep.tsx`) → *Turn on* → Supabase Auth TOTP (`mfa.enroll`): a QR
  and the key, then the 6-digit code (`challengeAndVerify`). Master control shows `MasterTwoStep` (an orange notice with
  the same card) while the master has no verified factor. *Turn off* unenrolls every factor.
- **Signing in with it on:** the password gives an `aal1` session; `middleware.ts` sends it to **`/login/verify`**
  (`VerifyClient.tsx`, `next` kept to a local path) until the code lifts it to `aal2`. The middleware reads the level from
  the session cookie — `getClaims()` has verified the token, and a token already at `aal2` needs no look — with
  `suppressGetSessionWarning` set, because the library's "user from getSession() may not be authentic" warning otherwise
  filled the server log once per request. **The database is the real lock:** `_request_gate` (0204) refuses every request
  of an `aal1` session whose person has a verified factor — a stolen password alone opens nothing, straight to the API too.
- **"The code does not work" (the owner, 2026-11-29):** every *Turn on* makes a new key, and the old entry in the
  authenticator app never matches it — the owner's code fitted no time of the key on screen. Now each new key's entry is
  labelled with the date and time (`issuer: "DineFlow 29 Nov, 21:46"`), the card says to delete older DineFlow entries,
  an unfinished set-up is cleared from a fresh factor list, and `mfaError.ts` turns the auth server's codes into words
  (`mfa_verification_failed` → "That code is not from this QR…", expired, too many tries, no connection).
- Probe `twostep.mjs` 14/14 (production build): Security alert → page → mark read; turn on (a code from another key
  refused with the new words); password alone straight to the API refused; aal2 answers; /login/verify asks, refuses a
  wrong code, opens with the right one; turn off.
- **The code page fits the screen (2026-11-30, the owner at 1920×923: "the screen breaks, it goes off the screen").**
  `VerifyClient` is a child of the (auth) layout, whose right panel already fills the screen and centres its child — but
  it wrapped itself in `min-h-dvh` + padding, so the panel was a screen *plus* the footer tall: the page scrolled
  129–141 px and the left wall slid down. Its root is now sized like `AuthForm` (`w-full max-w-sm`, 26rem from 1800px).
  **A page under (auth) must not set its own full-screen height.** Probe `verify-fit.mjs` (the component on a temporary
  public page under the same layout): 0/20 → 20/20 fit (four themes × 1917×923, 1440×900, 1194×834, 834×1194, 412×915;
  no scroll, the card and the legal footer on screen, 52/61 px targets). Seen, not changed: the sign-in layout logs a
  hydration attribute mismatch in dev (on /login too).

## 2026-12-06 — sign-in passes Lighthouse accessibility and SEO (100 / 100)
The form side of `(auth)/layout.tsx` is the page's `<main>` (was a `<section>`; "no main landmark"), so pages under it draw
a `<div>`, never a second `<main>` (verify's wrapper changed for that). The Password box is labelled through `Field`
(PasswordInput.fieldControl). The description is in `<head>` (next.config `htmlLimitedBots`, shell-and-nav.md). Measured
on the build: /login desktop 96 / 100 / 100 / 100, mobile 93 / 100 / 100 / 100 (was 97/93/100/92 desktop, 75 mobile).

## 2026-12-17 — the wall's motion, slowed (the owner: "the card animations are too fast")
Every loop on the sign-in wall now runs about half as fast, nothing else changed: the live board's lit tile moves every
**5.2 s** (was 2.8) and glides in 1.2 s (was 0.7); the bar sway 8 s (4), the Live and pill dots' ping 2.8 s (1.6), the floor
16 s (6), the orb 16 s (9), the board's drift 18 s (10). The headline's light along Orders · Rooms · Stock runs a 7.2 s
loop, 2.4 s a token (was 3.6 / 1.2). Still for reduced motion.

## 2026-12-17 — Try Demo was broken for everyone (0232)
- **Since 13 Dec 23:59 IST every Try Demo answered "update or delete on table "ingredients" violates foreign key constraint
  "purchase_items_ingredient_id_fkey""** and made no demo. `create_demo_sandbox` sweeps expired sandboxes first; the two
  demo-video sandboxes (Malligai Kitchen, Neelam Hills Resort) expired then, and they hold stock purchases —
  `purchase_items.ingredient_id` is NO ACTION, so the restaurant's cascade could reach an ingredient before its purchase line,
  the sweep raised, and the raise rolled back the visitor's demo with it. Found walking the live login as a client would.
- **0232:** the sweep runs in its own block inside `create_demo_sandbox` (a sweep that fails never stops a demo), and
  `_sweep_expired_demos` deletes purchase lines, bills and bookings (the NO ACTION keys) before the property, each demo in its
  own block. Dry run on live in a rolled-back transaction: 2 expired demos swept, 0 left, a new demo made.
- The two video sandboxes' `demo_expires_at` moved to 31 Dec 23:59 IST (2026-12-17) so the fixed sweep does not delete them
  before the owner says the training videos are done (memory: delete by id once approved). **Deleted by id on 2026-12-17 (evening)** — 2 properties, 19 logins,
  437 bills, 15 bookings, 159 purchase lines; 0 rows left (decisions.md, the reversal).
- **The global limit is 10 demos an hour** — a browser probe that signs in through Try Demo uses one each run; a walk of 10
  runs locks Try Demo for everyone for the rest of that hour ("Too many demo requests"). Probe with few runs, not in a loop.

## 2026-12-23 — The pet robot beside the sign-in wall
- `app/(auth)/layout.tsx` draws `<PetRobot place="sign-in" />` after `<SignedOutCleanup />`. It shows only when this device was
  last signed in to a property with the add-on (`localStorage` `df-pet-signin`, written by the app frame), the device's own
  switch is on and the screen is ≥ 1024 px; z 1, `pointer-events: none`, never over the form. `/login`'s first load is unchanged
  (189 kB); it asks the database nothing. [pet-robot.md](pet-robot.md)
- `SignedOutCleanup` keeps `/robot/` in the caches (`KEEP = /^\/(_next|fonts|robot)\//`): the robot's files are the same for
  everyone, and dropping them would fetch ~3 MB again after every sign-out.

## 2026-12-27 — The work area: staff work near the property, the owner anywhere (0256)

- **Rule (owner):** orders, bookings, the till, bills and the office open for staff only within 500 m of the property; the owner always; only
  the owner lets a manager (a General Manager's role is manager) work, or look, from outside. **Punching in is not compulsory**:
  `work_punch` is a separate switch, off to start, and works with the lock on or off; a manager is never asked (they open the day).
- **Off for every property until its owner turns it on** (`restaurants.work_lock`: off · watch · on). *Watch* stops nobody and lists who
  opened the app outside. It needs the property's location (`attend_lat/lng`, the one attendance uses).
- **The lock is the database's.** `_work_level()` answers all · view · check · outside · punch for a session; `_request_gate` refuses with
  **code PT403** — not 42501, which `lib/auth.ts` reads as "signed out" and sends to /login. `view` passes what runs in a
  read-only transaction. `_work_open` lists what stays open anywhere (My day, attendance, leave, payslips, chat, profile,
  password): **a new thing on those pages must be added there and, for a page, to `openWhenLocked` in `lib/workLock.ts`.**
- `session_bundle.work` carries the level (asked only while a lock or a punch rule is on); the layout then gives the menu, bell, outbox,
  Assist and robot no modules, and `WorkGuard` draws why. `WorkGuard` tells `/api/work/here` where the device is: on opening, on coming
  back, every 5 minutes in view, never with the app closed. Only the **distance** is kept, one row a session (`work_presence`).
- **No false locks:** the phone's doubt up to 150 m is given it; a reading too rough to tell changes nothing; a session seen inside in the last 30
  minutes locks on the second reading outside, 45 s or more after the first. A look is good for an hour.
- **It opens by itself:** on the locked page (not on My day) `WorkGuard` follows the GPS while the page is in view, moves the dot of
  `RangeRing` (a drawing, no map is loaded) and asks the server only when the device reads itself inside. Settings draws the same ring.
- **Computers have no GPS:** the owner marks one while sitting at it (cookie `df-work`, httpOnly; `work_devices` keeps the hash).
- **Offline** the device judges by its own GPS and covers the page; the outbox waits, no try counted, until it is back inside.
- **Known limits:** a browser cannot prove a GPS reading is real; Realtime and Storage do not pass the gate; `apps/mobile` does not report a
  location, so its staff are refused at a property with the lock on.

## 2026-12-31 — signed out means signed out, on every copy (0260, launch.md B24)

- `session_bundle()` answers null when the token's session is no longer in `auth.sessions` (`_session_alive()`, one primary-key
  look). `requireSession` already reads null as "sign in again", so a copied cookie stops at the next screen, not an hour later.
- **The gate must know it too.** On `/login` the token still verifies, so the middleware asks `session_home()` (`gone` / `admin` /
  `dashboard` — it took the place of `is_master()` there, still one request). `gone` drops the cookie and shows the form. Without
  it `/login` and the screen send the browser back and forth.
- **The code goes live first, then 0260.** The code asks `is_master()` when `session_home` is missing; the other way round loops.
- "Sign out" ends every device of that login (Supabase's global sign-out, as before) — they now leave at their next screen
  instead of within the hour. Two people on one login therefore sign each other out: give each their own.
- The sign-in cookie is `Secure` on https (`lib/supabase/secure.ts`), not on plain http (this computer, a Cloud Box).
- Still open: the database API itself honours a copied token until it expires; a shorter JWT expiry narrows that. The check is
  not in `auth_restaurant_id()` on purpose: every table read and every live update would pay for it.
