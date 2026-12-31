# Security checklist — the 19 points (2026-12-01) and the 18 holes (2026-12-18)

The owner shared a "Don't get hacked" checklist for vibe-coded apps (19 points) and asked for every one to be checked
against DineFlow and anything missing fixed. This is the result: what each point means here, its state, the evidence, and
what only the owner can do. Re-run the checks before a launch or after a big change; the commands and probes are named so
they can be rebuilt (scratchpad scripts are not committed — testing-and-gates.md).

**State on 2026-12-01:** 17 done, 2 done in the code with an owner step left (8, 4 — see *Owner*). Fixed today:
5409a86 (dependencies), 6aa6784 (COOP header, download route), a842c40 (0212, public text caps, applied live), 11cb1ec
(the never-applied 0191 removed). **Deployed** by the owner from a clean worktree of d3ff5f5 (`dpl_CojpTY5d…`, built
2026-12-01 05:05 UTC). Live checks after the deploy: COOP on every page beside the rest of the headers; deep health 3/3;
seven public pages load in Chrome with no page error; `twostep.mjs` 14/14 (the code page fits at 1440×900),
`csp.mjs` 22/22 (the till, manual bill, settings, a print window, injected scripts refused), `b4b-probe.mjs` 5/5 (a room
booked through zod 4's bookingSchema, its cash advance in the drawer), the manual-bill probe 68/69 (orders and F8 payment
through zod 4 — the one miss is the kitchen / order-page hydration warning, below); nodemailer 10 signs in to
smtp.gmail.com:465 (`verify()`, nothing sent). Every throwaway property removed by id.

| # | Point | State | Evidence (2026-12-01) |
|---|---|---|---|
| 1 | Hide API keys | done | The browser bundle (`.next/static`) holds no key: no JWT with a role, no `sk-ant-`, Razorpay, Resend, Gmail or private-key pattern — only the *names* of variables in Master control's help text. Server keys live in Vercel env / `.env.local` (git-ignored). |
| 2 | Check env variables | done | Every `NEXT_PUBLIC_*` is public by design (Supabase URL + anon key, site URL, download links, build id). `.env*`, `.dineflow.env`, `packages/db/.env` are in `.gitignore`; no env file is tracked. |
| 3 | Hide admin routes | done | `/admin` is behind `requireAdmin()` (layout), and two-step sign-in once the master turns it on (A7); **all 55 database functions Master control calls refuse anyone but the master** (`is_platform_admin()` / `_data_caller()`), checked in the live database — the server actions cannot be used around the pages. Hiding the URL itself would add nothing. |
| 4 | Proper authentication | done in code · owner step | Supabase Auth (bcrypt), optional two-step (TOTP, 0204) enforced by the database gate, emailed codes for every new login (0195/0196), 8+ characters on every app path (10+ for the master). **Owner:** see *Owner* — Supabase's own minimum and two switches. |
| 5 | Users only reach their own data | done | RLS on every table; tenant walls + module walls on every table a signed-in login can write (0209, 0211 — dry runs 58/58); a stranger reading all 81 sensitive tables through the live API gets **0 rows** (only `role_modules` and `app_releases`, public by design, answer). |
| 6 | Sanitise forms | done | Server-side zod schemas on the main forms; every one of the 29 functions a stranger may call that writes rows cuts stored text to length and is rate-limited — the last two uncapped fields fixed by **0212** (queue note 140, review 500 / name 60). |
| 7 | Protect against XSS | done | Nonce `script-src` CSP on every page (2026-11-29); React escapes; the five raw-HTML spots escape every value (`lib/print/html.ts`, the QR cards, the code emails, JSON-LD `ldJson`); React 19 blocks `javascript:` links. |
| 8 | Rate limiting | done in code · owner step | Per phone / per place / per table limits in the database on every public write (`_hit()`), one review per bill, Assist and scan limited; Vercel's firewall challenges a burst from one address (seen 2026-12-01: `X-Vercel-Mitigated: challenge` after ~10 fast requests). Per visitor (B3b, 0231, 2026-12-17): the public writes are the service role's only and the app counts a daily fingerprint of the address first (`lib/visitor.ts`); the keys are on Vercel (A3). |
| 9 | Secure API endpoints | done | Each of the 33 `app/api` routes checks a session, the master, `CRON_SECRET` (timing-safe), a signed webhook (Razorpay signature, WhatsApp token) or a per-link token; the seven without one are a ping, the public download list, TV feeds keyed by a 16–64 hex key and signature-checked payment results. The download route answers only its own file names since 6aa6784. |
| 10 | Check CORS | done | No route sends `Access-Control-Allow-*` — a browser on another site cannot read DineFlow's answers. |
| 11 | Security headers | done | Live: CSP (nonce script-src, frame-ancestors, object-src none, base-uri, form-action), HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy; **Cross-Origin-Opener-Policy added** (6aa6784, `same-origin-allow-popups` — print windows still work). |
| 12 | Debug mode off | done | Production build; browser source maps off; `X-Powered-By` off; no `console.log` in shipped code and no secret in any log line; guests see plain words, never database text (B3, `lib/guestError.ts`). |
| 13 | Update dependencies | done (deployed) | `pnpm audit --prod`: **0 advisories left on the web app and the shared packages** (was 22 incl. 2 critical — Next.js unauthenticated RCE in the image optimizer, jsPDF file inclusion). next 15.5.29, jspdf 4.2.1, nodemailer 10.6.2, zod 4.6.7, drizzle-orm 0.45.4, postcss ≥ 8.5.34. **Left:** 79 in the phone app's Expo CLI / Metro build tools (they run on a developer's machine, not in the app people install) — an Expo upgrade is its own task. |
| 14 | Remove what is not needed | done | Every runtime dependency is used (`@zxing/library` is the scanner's peer); no test or debug page is reachable (Try Demo and Master control's suites are intended); the never-applied migration 0191 removed (11cb1ec) — 209 files, all applied. |
| 15 | Exposed files | done | Live, slow probe: `.env*`, `.git`, `.vercel`, migrations, scripts, `*.sql`, source maps → 404/403; `/debug` → sign-in. Public on purpose: the data-node script, the manifest, the Android app-link file, the user manual. |
| 16 | Secure database access | done | No table without RLS; no definer function without a pinned `search_path`; no TRUNCATE/TRIGGER/REFERENCES for the API roles (0187); 73 of 514 definer functions callable by a stranger — the public pages' own (menu, booking, queue, feedback, pay link, check-in, tracking). |
| 17 | Hash passwords | done | Passwords are Supabase Auth's (bcrypt). DineFlow's own codes are bcrypt (`password_otps`, `contact_otps`, `property_email_otps`), the data-node token is a hash. **By design (0048):** a new owner's or staff member's *temporary* password stays readable by Master control for 7 days (master-only functions, never exported, blanked on first change or expiry, forced change at first sign-in). |
| 18 | Check Git for secrets | done | `node scripts/check-secrets.mjs --all` and `--history` (every commit on every branch): nothing found. The pre-commit hook runs it on every commit. |
| 19 | Full security audit | done | This page. Before it: the 2026-11-09, 11-17 and 11-29 reviews (data-and-rls.md, full-review notes). |

## The 18-hole list (2026-12-18)

A second reel ("18 Security Holes in Vibe-Coded Apps", with Cloudflare's `security-audit-skill`). Fourteen of the 18 were
already covered by the 19 points above: SQL injection (no raw SQL in the app — no `sql.raw`/`.unsafe`; no database function
builds a command with `||`), XSS (7), SSRF (the OTA feed fetch takes only public https hosts, checks every address the name
resolves to and never follows a redirect — `api/ota/sync`; the share card loads pictures from Wikimedia and DineFlow's own
public storage only), CORS (10), remote code execution (13), exposed keys (1, 18), unauthenticated endpoints (9), mass
assignment (5 + 0150), unverified webhooks (9), input validation (6), file uploads (every bucket has a size limit and a type
list), excessive AI rights (Assist reads through the person's own sign-in and never writes; its fixes run only when tapped),
privilege escalation (0200, 0242), authentication bypass (3, 4, 5).

The other four were tested live on 2026-12-18 with `sec18-probe.mjs` (testing-and-gates.md): **33 passed, 5 failed** —
one throwaway demo property, removed by id afterwards.

| # | Hole | Result on live | Evidence |
|---|---|---|---|
| 3 | Cross-site request forgery | **holds** | The sign-in cookie is `SameSite=Lax`. In Chrome, a form posted to `/dashboard` from another site arrived **without** the cookie and landed on `/login`; a plain link from the same site arrived with it (the control). A server action with another site's `Origin` → 500 (Next's check), the same fake action from DineFlow's own origin → 404 "Server action not found", so the origin check is what refused it. `/logout` posted cross-site → 403 (`lib/sameOrigin.ts`). |
| 7 | Prompt injection | **not testable on live — Assist is down** | Every Assist question on live answers *"My link to Claude isn't set up"*: the `ANTHROPIC_API_KEY` on Vercel (Production, set) is refused by Anthropic (an authentication or permission error — `say()` in `api/assist/route.ts`). Owner step A13. What was proved: a guest name and note planted in the queue changed nothing, no other property's name came back, no *mark as left* action was offered. Re-run `--only=ai` once the key works. |
| 8 | Session hijacking | **closed in the app by 0260 (2026-12-31)**; the database API still honours a copied token until it expires | *As found on 2026-12-18:* A copied cookie stops working fully only when its access token expires: after sign-out (`/logout`, every session ended), the refresh token is refused (400) and the auth server refuses the access token (403), but the **app's pages still open with the copied cookie (`/dashboard`, `/settings` → 200)** and the database API still answers it, until the token's hour runs out (lifetime 3,600 s). The middleware checks the token's signature only (`getClaims`), and pages trust the signature too (`session_bundle` — lib/auth.ts). The cookie is also not `Secure`; HSTS (`max-age=31536000; includeSubDomains`) and the http → https 308 make that low risk. Fix: B24. |
| 13 | Public storage buckets | **holds** | All 10 buckets (app-files, brand, menu, signage, site public; attendance, backups, compliance, files, support private): a visitor with no sign-in lists **0** entries in every one, and another property's signed-in owner lists **0** entries of anyone else's. A public bucket's file opens only by its full address. |

## Owner — only you can do these

1. **Vercel → Environment Variables** (launch list A3): `SUPABASE_SERVICE_ROLE_KEY` and `RATE_LIMIT_SECRET` (any long
   random string). Until then the sign-in throttle and per-address limits on the public pages are off (point 8); Supabase
   Auth's own per-address limit on sign-ins still applies.
2. **Supabase → Authentication → Providers → Email** (A8, point 4): *Minimum password length* **8** (Supabase's default 6
   lets someone signed in set a 6-character password straight through the Auth API, around the app's own rule);
   *Secure password change* **on**; *Leaked password protection* **on** (Pro plan).
3. **Master login** (A7): change the shipped password, then turn two-step on.
4. **Anthropic key** (A13, 2026-12-18): Assist is down on live because Anthropic refuses the key on Vercel. Make a new
   key in the Anthropic console (check the account has credit), replace `ANTHROPIC_API_KEY` on Vercel (Production), then
   redeploy.

## Later

- ~~The kitchen and order-page hydration warning~~ — **fixed 2026-12-01 (9253427)**: every time shown pins India time; 0
  hydration errors on 43 pages with a UTC server (testing-and-gates.md).

- The phone app: upgrade Expo (52 → current) to clear the 79 build-tool advisories; then `pnpm audit` again.
- Third-party credentials stored for properties (`payment_gateways.key_secret`, `wa_settings.access_token`, channel API
  keys — all empty today) could be kept encrypted with Supabase Vault before the first property fills them in.
