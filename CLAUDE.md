# DineFlow — how to work in this repo

DineFlow is a hospitality platform for India: a restaurant POS and a hotel/resort PMS in one app.
Next.js 15 (App Router) · Supabase Postgres · pnpm monorepo (`apps/web`, `apps/mobile`,
`apps/desktop`, `packages/shared`, `packages/db`).

---

## Before you edit anything — read the section note first

1. Open **[`docs/sections/README.md`](docs/sections/README.md)** and find the file that covers the
   path you are about to touch.
2. **Read that note before you open the code.** It says what the section does, what it reads and
   writes, and which specific things have already gone wrong there.
3. Make the change.
4. **If the change makes the note wrong, fix the note in the same commit.** A stale note is worse
   than no note.

The path → note map lives in that README. Shortcuts for the most common ones:

| Path | Note |
| --- | --- |
| `app/globals.css`, `components/ui/**` | [design-system.md](docs/sections/design-system.md) |
| `app/(app)/dashboard/**` | [dashboard.md](docs/sections/dashboard.md) |
| `app/(app)/orders/**` | [orders-and-till.md](docs/sections/orders-and-till.md) |
| `middleware.ts`, `lib/auth.ts`, `app/(auth)/**` | [auth-and-session.md](docs/sections/auth-and-session.md) |
| `supabase/migrations/**` | [data-and-rls.md](docs/sections/data-and-rls.md) |
| anything, before claiming it works | [testing-and-gates.md](docs/sections/testing-and-gates.md) |

---

## Working rules (the owner, 2026-11-30 — after the 2026-11-29 outage and mixed commits)

These come before everything else below. Each one exists because its absence broke something.

1. **One session per area.** Before starting, list the other sessions (`ListAgents`). A second session works in its own
   **git worktree** (own folder, own `.next`, own port), never in the shared folder at the same time — two sessions in one
   tree broke each other's tests, killed each other's dev server and edited `globals.css` at once (2026-11-29).
2. **Staging first.** Build and test against the staging Supabase project; touch the live database only to apply a
   migration that already passed on staging. Until staging exists, a live migration is applied **only** after
   `select count(*) from pg_timezone_names` answers well under a second — a slow disk turned one `create or replace
   function` into a multi-hour outage (PostgREST could not reload its schema; see data-and-rls.md). Never run two heavy
   probe runs against the database at once.
3. **One task = one commit**, by explicit path, with what was wrong / what it is now / how you know (the numbers). Never
   `git add .`; never commit build leftovers (`next-env.d.ts`, `tsconfig.json` changes from a build); never another
   session's files. Never rewrite history that is pushed.
4. **Deploy from Git, not the folder.** Live is what is on the production branch. `vercel --prod` from the working folder
   ships whatever is on disk — half-finished work of other sessions included — and is not done any more. Until Vercel is
   connected to GitHub, deploy only from a clean `git worktree` of a pushed commit.
5. **No secrets in chat, screenshots, commits or logs.** Keys live in Vercel environment variables and `.env.local`
   (never committed). `scripts/check-secrets.mjs` runs before every commit; a screenshot showing a key, password, QR code
   or `.env` is flagged to the owner.
6. **Launch list first.** [`docs/launch.md`](docs/launch.md) is the order of work until DineFlow is on sale. A request for
   a new feature while it has open items is pointed out (not refused) and, if it waits, written under *After launch*.
7. **Decisions are written down.** [`docs/decisions.md`](docs/decisions.md): one line per product decision. Read it before
   changing a screen; a request that reverses a line is said so before it is done, and the line is added.
8. **Small tasks with a clear "done".** A big request is split into tasks, each finished, verified and reported before
   the next.

## Standing rules

**Changes are additive.** Do not disturb a section you were not asked to change. If fixing A
requires touching B, say so before you do it.

**Migrations.** Next number, additive only, RLS policy in the same file. Dry-run inside a
transaction you roll back, then apply with `node scripts/migrate.mjs` — against the live database it needs
`--live` and says so. Never edit or renumber an applied migration.

**Gates, all four, every time:**

```
pnpm lint        # 0 errors, 0 warnings (2026-12-12)
pnpm typecheck
pnpm test        # 1321 unit tests in 132 files (2026-12-28)
pnpm build       # note: this clobbers .next and kills a running `next dev`
```

**Verify with evidence, not assertion.** "It looks right" is not a result. Run the suite, quote the
number. If a suite fails, check your probe before you change the screen — the assertion has been
wrong more often than the code. The browser suites are **not committed** — they are written per
session into the scratchpad; [testing-and-gates.md](docs/sections/testing-and-gates.md) records
what each one checks so you can rebuild rather than reinvent it.

**Master control → Testing** (`/admin/testing`) runs the app's own self-test suites against the live
system — database, functions, API, security, speed, code, screens. It is a monitor for the owner, not
a substitute for the four gates and the session probes. [admin-and-membership.md](docs/sections/admin-and-membership.md)

**Tests restore what they touch.** `guests-test.mjs` prints
`put back: "…" restored to how it was found`. Match that.

**Check both property kinds and all four themes.** A resort and a restaurant get different modules,
different tile counts and different flip tiles. Dark, paper, royal classic and ember are all real themes (the two colourful
themes were retired 2026-11-16).

**Check five widths**: 1920, 1440, 1194, 834, 412 — and 44px touch targets on the touch ones.

**Commit only when it is done and verified.** Put the numbers in the message.

---

## Conventions

- `page.tsx` fetches and decides; `XClient.tsx` renders and interacts; `actions.ts` writes.
- A server component cannot hand a function across the boundary — not a callback, not a Lucide
  icon. Pass names and resolve on the client.
- Writes go through `security definer` RPCs with a pinned `search_path` that check the caller
  themselves. The browser does not write tables.
- Colours are tokens (`var(--color-tint)`), never hex. Note that `--color-saffron` and
  `--color-mint` both alias to the green tint in the dark theme — if you want amber, say
  `var(--color-orange)`.
- Money through `formatINR` — `{ whole: true }` for a menu price (₹280, not ₹280.00); a bill total
  keeps its paise. Dates through `todayIST` — the business day is `Asia/Kolkata`. Every date or time **shown** pins
  `timeZone: "Asia/Kolkata"` (`fmtTime` / `fmtDate` do): Vercel renders in UTC, and an unpinned time is 5½ h off and a hydration error.
- Grid tracks are `minmax(0,1fr)`, with `min-w-0` on the item. Plain `1fr` will not shrink below
  its content and pushes things off a phone.
- Scratch files, scripts and screenshots go in the session scratchpad, never in the repo.

## Commit messages

Say what was wrong, what it is now, and how you know. End with:

```
Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
```

PR descriptions end with:

```
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

## Known open items

- **NAS (0189/0190, 2026-11-22):** Master control → Data → NAS is built and proved with the node run locally and in Docker; the owner
  has no NAS yet — only the connection step is left. Private files (documents, attendance, support) copy with
  `SUPABASE_SERVICE_ROLE_KEY`, which is on Vercel (A3 done); public buckets copy too. Running DineFlow on the NAS is the next phase.
  [admin-and-membership.md](docs/sections/admin-and-membership.md)
- **Every new login needs an emailed code; no repeats (0195/0196, 2026-11-25):** Master control → New property, Staff → Add
  staff, /signup and /join send a code to the email and create nothing until it is verified; an email, phone or login id
  another DineFlow account has is refused (unique indexes on profiles). Mail goes by Gmail (`GMAIL_USER` +
  `GMAIL_APP_PASSWORD`, set on Vercel) or Resend; staff, sign-up and join also need `SUPABASE_SERVICE_ROLE_KEY` (on
  Vercel). The after-deploy lock was applied on 2026-11-29 as migration 0202 (deployed d5187b3).
  [auth-and-session.md](docs/sections/auth-and-session.md) · [staff-and-labour.md](docs/sections/staff-and-labour.md)
- Seven legal facts in `lib/company.ts` are still `null` — blocks launch and blocks subscription
  checkout. [legal.md](docs/sections/legal.md)
- Razorpay subscription checkout is built (0151) and **off until** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
  `RAZORPAY_WEBHOOK_SECRET` (DineFlow's own account) and `SUPABASE_SERVICE_ROLE_KEY` are set on Vercel; the plan prices are set in
  Master control → Keys → Plans & prices. Error reporting is the in-app crash log (0149, Master control → Testing) instead of
  Sentry. [admin-and-membership.md](docs/sections/admin-and-membership.md)
- **Staging:** create a second Supabase project and point everyday work at it; `scripts/migrate.mjs` already refuses the live
  database without `--live`. [data-and-rls.md](docs/sections/data-and-rls.md)
- **Vercel keys (launch.md A3) — done.** `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` and `NEXT_PUBLIC_CLOUD_URL` have been on
  Vercel Production since 2026-10-19 (checked 2026-12-13: `/api/cron/backup` answers 401 without the key; the cloud nightly
  has run every night since 2026-11-22, done and verified). `RATE_LIMIT_SECRET` is not set and is optional — the feedback
  limit falls back to the service-role key; set it so that rotating that key does not reset the limit. [api-routes.md](docs/sections/api-routes.md)
- **Development and production share one Supabase project**: every local server, probe and migration
  touches live data (that is how 0095–0101 reached the live database before their code). Since 2026-12-03 the
  live site deploys from Git: a push to `Dineflow-main` is a production deploy (launch.md A10/B10). A staging
  project is the rest of the fix. support@/grievance@/privacy@dineflow.cloud have no MX record (they bounce); `master@dineflow.in`
  is on a domain that is not registered.
- **Money still open** (the 2026-10-13 review — [billing-and-invoices.md](docs/sections/billing-and-invoices.md)):
  front-desk cash is not in the cash-up. (Fixed 2026-10-29 — 0146: section 9(5), a GST rate per dish, the
  service-charge switch, credit notes, the QR offer reaching the bill; 0150: staff can no longer write prices,
  quantities, order status, room rates, points or shift closes straight through the API.)
- Security, after the 2026-10-13 audit (0098, 0099 — [data-and-rls.md](docs/sections/data-and-rls.md)):
  the master password 0011 shipped with no longer signs in (checked 2026-12-13). Since 2026-12-14 there is one master
  login, with two-step: the old `@gmail.com` master lost its rights (launch.md A7). The two after-deploy files were applied on
  2026-10-19 as migrations 0120 (control room is the owner's) and 0121 (partner API keys and the old password-code call). The nonce-based `script-src` CSP is on since 2026-11-29 (middleware.ts — [shell-and-nav.md](docs/sections/shell-and-nav.md)). Per-visitor limits on every public write
  are live since 2026-12-17 (B3b, 0231): the guest pages write through the app, which counts a keyed daily hash of the
  address (`lib/visitor.ts`, `visitor_gate`) and calls the function with the service-role key; the public key can no longer
  call those fourteen functions — [guest-facing.md](docs/sections/guest-facing.md). Still open: membership
  expiry is enforced only in the layout; Supabase's *Secure password change* and minimum length 8 were switched on by the owner
  2026-12-13 (not readable from here); *Leaked password protection* waits on Supabase Pro (A4).
  [admin-and-membership.md](docs/sections/admin-and-membership.md)
- **Speed (2026-10-13 — [shell-and-nav.md](docs/sections/shell-and-nav.md), speed):** the live stalls were
  cold starts; both `vercel.json` files now set `"fluid": true` — check Vercel → Settings → Functions shows
  Fluid compute on after the next deploy. The database is Supabase **Micro** (shared CPU, spiky under load); a
  larger compute size is the owner's call. Never add `router.refresh()` after an action that revalidates.
- **Backups (0172–0174, 2026-11-05):** Supabase Free keeps none; Master control → Data keeps DineFlow's own, on the cloud, your own
  server or your laptop (the data node, `public/data-node`). The cloud's **nightly** needs `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`
  on Vercel (both set; it runs at 20:30 UTC and has every night since 2026-11-22); a node's nightly needs neither. [admin-and-membership.md](docs/sections/admin-and-membership.md)
- The browser suites are rewritten every session and never committed; `scripts/verify.mjs` carries
  paths from another machine and does not run.
  [testing-and-gates.md](docs/sections/testing-and-gates.md)
