# Master console, membership and about

**Routes** `/admin` · `/admin/compliance` · `/membership` · `/about`
**Files** `app/admin/**` (~1386 lines) · `app/membership/**` · `app/(app)/about/AboutBody.tsx`
**Reads** `restaurants`, `membership_keys`, `admin_log`
**Writes** `admin_overview`, `admin_property_detail`, `admin_create_property` (since 0195 only through
`admin_owner_email_code` → `admin_owner_email_verify` → `admin_create_property_verified`),
`admin_update_property`, `admin_delete_preview`, `admin_delete_property`, `admin_act_as`,
`admin_stop_acting`, `admin_issue_key`, `admin_set_membership`, `admin_set_contact_email`,
`admin_reset_property_password`, `admin_login_id_available`, `admin_box_status`,
`admin_compliance_overview`, `master_set_modules`, `master_set_password`, `install_sample_estate`,
`sweep_expired_demos`, `redeem_membership`

## What it is

The console you — the vendor — use across every property on the platform. It is not part of a
property's app; it sits above all of them.

## How it works

**Testing** (`/admin/testing`, the fourth tab, `AdminNav`). A self-test console: *Run all tests* and
one *Run* per suite, each a list of checks that pass, warn or fail with what was seen, kept in
`selftest_runs` (0093, master-only) so the page opens on the last result of each. Eleven suites run on
the server (six described here; the five added on 2026-10-25 are under *The deep suites* below) through `POST /api/admin/selftest` (`{ suite, restaurant }`, master only): **Database**
(`selftest_db()` — round trip, migrations, RLS on every table, no bare policy, required functions,
triggers, indexes, integrity: negative stock, orders open > 24 h, paid bills vs payments, properties
without an owner, load, row counts), **Functions** (`selftest_functions(rid)` — 19 report and screen
RPCs for one property, timed, errors caught per call; it sets the master's acting context for the
calls and puts it back), **API & connectivity** (Supabase REST / Auth / Storage, the app's own routes,
the public storefront and queue, Wikimedia, which server keys are set), **Security** (the headers a
scanner grades, anonymous reads of ten tenant tables must be empty, anonymous `admin_overview`
refused, signed-out visits redirect to sign-in, this route without a session is 401, the nightly
sync without its secret is 401, no secret under a `NEXT_PUBLIC_` name, legal facts), **Speed** (server
time per screen and per database call against Lighthouse's lab budget — under 600 ms good, over 1.5 s
failing — property screens only while acting) and **Code checks** (money, dates, the bill, recipes,
the till search, run in place). The twelfth, **Screens & buttons**, runs in the master's own browser
(`TestingClient` → `runBrowser`): every screen in a hidden same-origin frame at 412, 834 and 1280 — crash
card, sideways scroll, images that did not arrive, unnamed buttons, a missing heading, where it
landed — then every internal link those screens offer is fetched; the result is kept through
`recordRun`. Nothing in any suite writes a property's data.

The page, top to bottom (redesigned 2026-10-12 after the owner found the first dashboard messy): a
**header** with the property picker, *Export PDF* and *Run all tests* (on a phone the picker takes its
own line — in one row *Run all* was squeezed to 46px and scrolled the page 9px, which the Screens suite
caught on its own page); **one overview panel** — while running, a progress bar naming the suite and
the percent (`[data-progress]`); then the health-score ring (a pass counts whole, a warning half, a
failure nothing; skipped not judged) with the verdict, the four totals in divided columns, and every
check as one stacked bar; **one Suites list** (`[data-suites]`) — a row per suite with its status
pill, a pass/warn/fail bar, "12/13 passed · 1 warn", time and age, *Run*, and a chevron that opens its
checks (each with its time) inline; and **Slowest answers** — the ten slowest server, API and database
timings on one axis (0, 600 ms, 1.5 s, max) coloured by budget. The Screens suite's whole-page frame
loads are left out of that chart: the 600 ms server budget does not apply to them and they painted
every bar amber. **Export PDF** (`exportPdf.ts`, `jspdf`, loaded only on press): a dark cover with
the score, the totals, the suite table, then every check in three columns (status chip, name in
165pt, what was seen) with zebra rows and page numbers, saved as `dineflow-self-test-YYYY-MM-DD-HHMM.pdf`;
₹, dashes and arrows become plain text (jsPDF's fonts are Latin-1). Probe `dash.mjs` (7): the
progress bar while running, the overview, 7 rows, the speed chart, a row's checks, a 104 KB 4-page
`%PDF-` file, and the phone layout — measured by element edges, since a mobile viewport widens to
fit and `scrollWidth − innerWidth` reads 0 there.

Added the same day: **Needs attention** (`[data-attention]`) — every warning and failure across the
suites, failures first, each with its suite; a tap opens that suite filtered to its issues. The
overview gains a **health trend** (`[data-trend]`, the score of each Run all — runs within three
minutes are one sitting — over the last twelve, with the change since the previous) and **response
figures** (`[data-latency]`: median, 95th percentile and the slowest of every timed server-side check).
Each suite row carries its **last eight results as dots** (`[data-history]`), and an open suite has a
**Show All / Issues** switch (`[data-filter]`). The page loads the last 200 runs for the history.
Probe `enh.mjs` (7): issue count = warnings + failures, dots on every row, the trend line, the three
figures, an issue tap opening its suite filtered, All restoring every check, nothing past a phone's
edge. It records the run ids that existed before and removes only its own.

**The deep suites (2026-10-25, 0142 — the owner: "upgrade all the testing tools, more master-minded tools").** Twelve
suites in five areas, each area a tile with its own score (`[data-groups]`, `.fill-tiles`; a tap opens its first suite
that is not clear):

| Area | Suites |
| --- | --- |
| Data & money | Database · **Money & data integrity** (`integrity`) · Functions |
| Security | Security · **Database security** (`dbsecurity`) |
| Speed & load | Speed · **Load test** (`load`) · **Database performance** (`dbperf`) |
| Live system | **Live operations** (`ops`) · API & connectivity |
| Screens & code | Code checks · Screens & buttons |

- **Money & data integrity** — `selftest_integrity()`: every paid bill adds up to the paisa by `generate_bill`'s own
  arithmetic (total = subtotal − discount − waived + service + promise fee + CGST + SGST + round-off), CGST = SGST,
  round-off within ₹0.50, bill and invoice numbers unique and the invoice series without gaps (GST rule 46), no zero or
  negative lines, lines added or cancelled after the bill was paid, payments above zero, unpaid bills already covered,
  void bills holding money, loyalty points negative or off their ledger, rooms booked twice for the same nights, stays that
  end before they start, negative rates and charges — and, over **every single-column foreign key between two property
  tables** (99 today, found from the catalogue, so a new table is covered without editing the test), rows that point at
  another property's row.
- **Database security** — `selftest_security()`: SECURITY DEFINER functions without a pinned search_path, master-only
  functions (admin_*, selftest_*, staff_set*, sweeps) anonymous may execute, a `using (true)` policy for anon or public on
  a table with restaurant_id, views without security_invoker, the attendance and support buckets public, key-shaped strings
  (Razorpay, Stripe, Anthropic, a JWT) in any function body, the master still on the password 0011 shipped
  (`master_password_is_default()`), more than three masters. Tables with row security and no policy are listed as the
  locked ones (reached only through functions).
- **Live operations** — `selftest_ops()`: online orders still new after 30 min, accepted and not picked up after 6 h,
  riders out 6 h, guests past check-out, reservations past arrival never marked, failed OTA syncs in 24 h, cash-ups off by
  more than ₹500 in 30 days, orders open and bills unpaid over a day, expired demos not swept — across every property except
  live demo sandboxes (`demo_expires_at` set; 0246, 2026-12-23: a visitor walking a demo left open orders, online orders and
  overstays that made the owner's report look broken — the demos are swept on expiry, so counting them only made noise).
  **Database** skips demo sandboxes the same way for negative stock and orders open over 24 h.
- **Database performance** — `selftest_dbperf()`: table and index cache hit ratios (99% / 95%), foreign keys without an
  index (a warning above 10), tables over 5,000 rows read mostly by scanning, dead rows, unused indexes over 1 MB,
  connections against `max_connections`, sessions idle in a transaction, the five slowest statements in
  `pg_stat_statements` (warning over 1 s on average), the largest tables.
- **Load test** — bursts at once: 20 health checks, 10 sign-in pages, 8 `session_bundle` calls, 6 Master control loads;
  the median, 95th percentile, slowest and errors of each. Light enough for Supabase Micro; it writes nothing. A burst that
  only *warns* on speed is run once more and the better 95th counts (the detail shows both); an error is never re-run away.
  **API** and **Speed** do the same for one slow first answer (a cold Vercel instance or CDN miss) — `first X ms, then Y ms`
  (2026-12-23: the report flagged robots.txt at 699 ms that answers in ~110 ms from cache).
- The older suites grew: **Database** compares the server's and the database's clocks; **API** checks the service worker,
  that the support, grievance and privacy mail domains have an **MX record** (`node:dns`), and every server key the app
  reads (service role, cron, cloud URL, rate-limit secret, mail, Anthropic) — mail counts as on when Gmail
  (`GMAIL_USER` + `GMAIL_APP_PASSWORD`) or Resend is set, by `emailVia()` (2026-12-23: it asked for Resend only and warned
  while mail was going by Gmail); **Security** checks a nonce in script-src,
  16 tables read anonymously, an anonymous **write**, four master functions called anonymously, six signed-out screens,
  signed-out POSTs to /api/assist and /api/box/push, **CORS** (a stranger's origin is not allowed), `DINEFLOW_OTP_ECHO` off
  in production; **Speed** times 14 property screens and a cold and a warm answer; **Code checks** adds lakh grouping, GST
  halves and the IST day turnover; **Screens** adds the iPad width, tap targets under 40px on touch widths — measured as a finger gets them, not as the master's mouse sees them
  (2026-12-23): the invisible `::before` touch ring the Back key, the switch, a dish's + and the Recipe badge carry
  (sized from its insets even where `[@media(pointer:fine)]:before:hidden` hides it), and every size the style sheets
  give under `@media (pointer: coarse)` (`pointer-coarse:h-11`, `.tap`, `.icon-btn`…), read from the sheets because the
  frame has a mouse. Zero-weight `:where()` floors and inline sizes are not counted. Checked against Chrome's touch
  emulation (the only key under 40 there is the 36px Back key inside its ring) and a 20px button still counted as small, script errors
  after load, fields without a label, images without alt, page weight (script KB, element count), 21 property screens and
  80 links.
- **Every warning and failure says what to do** — `Check.fix`, shown under the check (`[data-fix]`), in Needs attention,
  in the copied report and in the PDF ("Fix: …").
- **New and fixed**: `page.tsx` hands each suite's run before the last as name → status (`prev`); a check worse than
  then is **New** (`[data-change-tag=new]`, issues sort new first), better is **Fixed**; the overview says how many
  (`[data-delta]`), and a re-run in the page keeps the run it replaced as the comparison.
- **Tools** (`[data-tools]`): *Find a check* across every suite (`[data-search]`, results `[data-search-results]` with each
  check's suite as a button), **Re-run issues** (only the suites with warnings or failures, `[data-rerun-issues]`), **Copy
  report** (plain text: the score, then every issue with its fix — for a chat or a ticket), **JSON** (every check of the
  last runs).
- The route turns a suite that throws into one failing check ("The suite itself") instead of a 500, and has
  `maxDuration = 60`. The Slowest answers chart leaves out the deep scans (they read the catalogue, not a screen).
- **Before you edit:** keep every suite read-only. The four 0142 functions are master-only (`is_platform_admin()`), pin
  search_path, set their own statement timeout and refuse anon execute. A new check that counts something belongs in the
  SQL function; its words, level and fix belong in the route.


**Acting as.** `admin_act_as` puts a master inside one property; the rest of the app then behaves
exactly as that property's owner sees it, with the amber `MasterBanner` across the top saying so.
`admin_stop_acting` steps back out. **Everything done while acting is real and is logged** to
`admin_log` — that is what makes the feature acceptable at all. **It belongs to one sign-in**
(0095, 2026-10-13, see [data-and-rls.md](data-and-rls.md)). The same Master account can be inside
manoooo on the iPad and inside Tan Resort on a laptop. Open or Back on one never moves the other.
It used to be one value per account, and a menu tap on one device bounced to Master control
whenever another sign-in — a browser test among them — opened or left a property.

**Support** (`/admin/support`, the fifth tab, between Compliance and Testing): every Help & support request from
every property — counters, filters, the thread with replies and internal notes, status and priority, consent, and a
way into the property. The tab carries a red count of requests whose latest word is the property's and unread
(`admin_support_badge`, read in `app/admin/layout.tsx`). See [help-and-support.md](help-and-support.md).

**Add-ons (0175, 2026-11-09 — the owner: "everything the review called unwanted: make each one an option, switched here,
per property, set by the subscription").** Finer than a module: a screen that was never one (Intelligence, Cash & controls,
Audit trail, Outlets, Payroll, Expenses, Checklists, Work records, Staff feedback, the Cleaning board, the Tables screen,
Display lock, Connections, Night audit, the **Bar** — 0222, off by default, any kind of property: [bar.md](bar.md); the **Staff corner** — 0233, off by default, group *Team screens*: [corner.md](corner.md)), a piece inside a screen (the on-time promise, "Goes well with", the receipt's
extras, "Say the order", photo recognition, ID-card reading, the OTA push buttons) or a paid thing (AI help, White label).
The list is `FEATURES` in `packages/shared/src/features.ts`, grouped as the sheet shows it. **Who decides:** the property's
own list (`restaurants.enabled_features`, the Access sheet's *Add-ons* block — *Follow plan* is NULL, *Custom* saves a list,
`master_set_features`), else the plan's (`plans.features`, Keys → Plans & prices → *Included add-ons*, `admin_set_plan_features`;
*Defaults* is NULL), else the defaults (`on: true` in features.ts = `default_features()` in SQL — a unit test keeps them
equal). `session_bundle` carries `plan_features`; `requireSession` resolves the three into `session.features`;
`effective_features()` / `has_feature(key)` answer the same in the database (the scan and assist routes ask it). Off by
default: *ID card reading* (personal data), *Push rates & menu* (the connection is not built), *White label*, *Bar* (a licence matter — the owner switches it on; it needs no change to `default_features()`). **A saved list
is explicit**: an add-on added to features.ts later is off for a plan or property with a saved list until it is ticked;
NULL picks it up. Both columns are the master's: `guard_restaurant_update` refuses them through the API and
`audit_restaurant` records a change. Saving the Access sheet makes two calls (modules, add-ons); either refusal is shown.
See [shell-and-nav.md](shell-and-nav.md) for how the menu and the layout gate a switched-off screen.

**Module switches.** `master_set_modules` sets a property's `enabled_modules`, the third filter in
`modulesFor()` (see [shell-and-nav.md](shell-and-nav.md)). A property that opens a screen it is not
entitled to lands on `/dashboard?locked=1` and gets the "not switched on for this property" card.

**Membership.** `admin_issue_key` mints a key, `redeem_membership` on `/membership` turns it into a
live membership with an end date. `admin_set_membership` sets one directly. Expiry is what the trial
banner and the lockout read.

**Deleting a property** goes through `admin_delete_preview` first — it says exactly what will go —
and only then `admin_delete_property`.

**`install_sample_estate`** builds a whole demo estate; `sweep_expired_demos` clears sandboxes.

**App files → What's new (0197, 2026-11-27).** The first card on App files: Title + "Changes — one per line" with a live preview,
**Publish** (`app_update_publish`) and the last eight with Remove (asks first). These are the words under "New version ready" on
every open DineFlow after a deploy, and under "Updated" after the reload (shell-and-nav.md, 2026-11-27). Publish them before or
just after the deploy — a client sees the notes published after the build their screen came from. **Paste a link** gained a
*What changed* field too: the .exe / .apk notes are what the app's own "New Windows app" banner shows. Hooks: `[data-whats-new]`,
`-title`, `-notes`, `-preview`, `-publish`, `-msg`, `-row`, `-remove`; `[data-app-file-link-notes]`.

**App files by link (0129, 2026-10-20).** Supabase Free caps an upload at 50 MB and the Windows installer is ~78 MB, so
each card also has **Paste a link** (`[data-app-file-link]`, `[data-app-file-link-open]`, `-url`, `-version`,
`-size`, `-publish`): a public https link ending in the platform's extension (the owner keeps the .exe on Cloudflare R2 —
docs/install-builds.md), the version read from the link's file name, an optional size in MB. `app_release_publish_link`
checks Master control, https and the extension; the row has `external_url` instead of `file_path`. The history says
Link or Uploaded; **Make current** works for both. The install screens hand a link out as it is
(`lib/installers.ts`, which reads `select=*` so it works before and after 0129).

**App files (`/admin/app-files`, 0128, 2026-10-20 — the owner: "simple and easy options to update").** The Android
`.apk` and Windows `.exe` every install screen offers. One card each: the current file (version, size, date, Test
download), a drop zone (`[data-app-file-drop]`, `[data-app-file-input]` accepts only that extension, ≤ 100 MB),
Version (read from the file name, must be new — `[data-app-file-version]`), optional notes, **Upload**
(`[data-app-file-upload]`), real progress (`[data-app-file-progress]`) and the result (`[data-app-file-msg]`), and
Earlier uploads with **Make current** (`[data-app-file-rollback]`). The upload goes **from the browser straight to
Storage** (XHR to `/storage/v1/object/app-files/<platform>/<name>` with the master's session — supabase-js reports no
progress, and a Vercel function refuses bodies over 4.5 MB), then the `publishRelease` action calls
`app_release_publish`, which checks `is_master()`, that the object is really in the bucket, the extension and that
the version is new. Storage's refusals are turned into sentences — above all the project-wide **Upload file size
limit** (Supabase → Storage → Settings, 50 MB by default; the Windows file is ~78 MB): raise it to 100 MB once. The
tab is the sixth in `AdminNav` (three across on a phone, six from `sm`). How to build the files:
[docs/install-builds.md](../install-builds.md).

## Before you edit

- **The overview warns while the master login still uses its shipped password** (0098,
  2026-10-13). `master_password_is_default()` bcrypt-checks the caller's own hash against the password
  0011 created it with (that password is in the repository); while true, a red `[data-default-password]`
  notice above the title opens *Change the master password* (stacked under the text on a phone). The
  sheet no longer prints the shipped password. On 2026-10-13 the live master login still used it.
- **`page.tsx` reads in the order it names them.** `access` (restaurants: id, enabled_modules, code)
  and `boxes` (`admin_box_status`) were destructured the other way round, so property codes never
  showed under the names, the Access sheet opened without the property's modules, and the *On a Box*
  filter counted nothing. Fixed 2026-10-13; `sec98.mjs` checks every code is shown.
- **Sample estate passwords** (0099): each new owner gets its own generated password, shown once in
  the sheet (*Copy all logins*); a login that already existed keeps its password and shows *unchanged*.
  They used to share one password printed in the repository's guides.
- **`sweep_expired_demos` is master-only** (0098) — it deletes sign-ins. The overview still calls it;
  "Try a demo" no longer does (`create_demo_sandbox` sweeps itself).

- **On an iPad Master control scrolls in its own frame** (2026-10-13). Its layout is not the app's,
  so the page scrolled and WebKit rubber-banded past the end of every screen: Testing showed a dark
  band under the last card. The root is `.admin-frame`. Under the same `@media` as the app's frame,
  html and body are locked, and the frame is `height: 100dvh; overflow-y: auto;
  overscroll-behavior: none`. It always has a pixel to scroll — an absolute 1px `::after` at
  `top: 100%` — so a short page (Compliance) takes the swipe too. `DeckScroll` (mounted here as
  well) keeps its place on back and forward. The pages' first levels carry `scroll-margin-top:
  100vh`, so a new page opens at its top. A mouse screen still scrolls the page.
  Probe: `fivefix.mjs`.
- **Testing's property screens need the master inside a property.** `/dashboard` and the rest
  redirect a master who is not acting, so Speed and Screens skip them with a note until *Open* is
  pressed; Functions does not — `selftest_functions` sets and restores the context itself. Keep the
  suites read-only: a test that writes tenant data is not a test. The browser suite's frames rely on
  `X-Frame-Options: SAMEORIGIN` / `frame-ancestors 'self'` — tightening either to DENY breaks it.


- **Open and Back are plain form posts, in the same tab.** *Open* posts the property id to
  `/admin/open` (route handler → `admin_act_as` → 303 `/dashboard`; a refusal comes back as
  `/admin?error=…` and shows at the top of the list, `[data-open-error]`). The banner's *Back to
  Master control* posts to `/admin/leave` (`admin_stop_acting` → 303 `/admin`). Both redirect with a
  **relative** `Location` so the browser never changes host. Why: acting-as is per sign-in (since
  0095; before that one value per account), and the tabs of one browser share a sign-in — Open used
  to open a new tab, which silently switched the first tab's property, and Back in one tab broke
  the other; on an installed iPhone app a new tab opened in Safari without the
  app's sign-in. And as onClick handlers both waited for hydration, so a tap in the first second was
  lost — "sometimes it doesn't work". Probe `mc.mjs` (6): five instant-tap round trips, same tab,
  ~0.6–1.0 s each way.


- **Master control's menu is a left sidebar** (2026-11-29, the owner: "the top tabs as a left menu — ultra modern, simple,
  compact, with collapse and open"; it was a row of ten tabs over a brand line). `AdminNav` (client, `usePathname` +
  `useSearchParams` in a `Suspense`) with `AdminNav.module.css`:
  - **From 768px a sticky rail** at the left of `.admin-frame` (the layout is a row there): the brand, the ten sections in
    three groups — *Estate* (Properties, Keys, Compliance, Support), *Checks* (Testing, Flow tests, Security), *Storage* (App
    files, Data, Files) — then the email with sign-out, and **Fold menu**. Open 248px, folded 76px: icons only, a group's
    heading a hairline, Support's count a red dot, and the word shown beside an icon on hover or focus (a tip AdminNav places
    outside the rail, so the list's scroller cannot clip it). Folded or open is decided by the rail's own width (a container
    query), so the words go exactly when the column is too narrow.
  - **The choice is the `df-admin-rail` cookie** (1 folded, 0 open), read by `app/admin/layout.tsx`, so the first paint is
    already folded or open; **no choice → open from 1280px, folded on an iPad** (768–1279). Rows 40px, 44 under
    `pointer: coarse`; the current row lit, with the theme's tint as a bar at the rail's edge (the rail is graphite in every
    theme, `.ink-panel`). The list runs to the rail's edges (margin −12 / padding 12): a scroller clips, and the bar sat
    outside it at first.
  - **Under 768px a slim bar** (the shield, "Master control" over the section you are on, a 44px menu key with Support's dot)
    and the same menu as a drawer (scrim, Escape or a tap beside it closes; a new screen closes it).
  - **The rail and the drawer are `div`s, not `<aside>`**: the app's sidebar rules in globals.css style every
    `aside.ink-panel` and, under 1280px, forced this rail to the app's 76px icon rail — "open" could not open it on an iPad.
  - **One Back button**, at the top of the page (`BackButton home="/admin"`, the page's own tone; the row is `empty:hidden` on
    the list itself). Two would each record every step in the tab's trail.
  Probe `adminnav84.mjs` (scratchpad, on a temporary `/dine-adminnav84` page rendering the real AdminNav in the layout's frame —
  no sign-in, no database): 35/35 — 1920/1440 open with every word, the page beside it, no sideways scroll; Fold → 76, the dot,
  the cookie, the tip; folded in the server's first paint after a reload; open again; sticky while the page scrolls; 1194 and
  834 folded by default with every row and key 44, and open by choice; 412 the bar, a 44 menu key, the drawer with all ten
  (44 each) and sign-out, Escape and a tap beside it close it; paper, royal and ember. **Dev only:** React warns that the inline
  scripts' `nonce` differs (`nonce=""` on the client) on every page since the CSP nonce (649e0f9) — browsers hide a nonce
  from scripts; production does not report it.
- **The console is dense on purpose with a mouse (30–36px); under `pointer: coarse` its tabs, chips,
  search, actions and row Open/menu reach 44px** (`AdminToolbar.module.css`, `RowActions.module.css`).
- **The five figures above the toolbar fill every row** (`AdminToolbar.module.css` `.stats`, `[data-admin-stats]`,
  2026-10-24, the owner: "the bottom card must fill that empty space"). Two across left "Clients' sales today" alone
  beside a hole. Now a phone is 2 + 2 + the last full width, an iPad 3 + 2 halves (a six-track grid), a desktop 5 in a
  row. `pw/view93.mjs` checks each row starts and ends on the grid's edges at all five widths.
- **The estate: a table from an iPad up, cards on a phone, and a Table / Cards switch** (`PropertyCards.tsx`,
  `[data-estate-view]` at the end of the filter row; 2026-10-24, the owner: "ultra modern, user friendly", then "desktop
  to iPad must be the table by default, with a card / table toggle"). With no choice made, CSS picks by width — the table
  from 768px, cards below — so the first paint is right; a choice is kept on the device (`df-estate-view`) and wins at
  every width. The shared DataTable's phone mode (MEMBERSHIP / TODAY in caps down the left) is left for the other
  screens. Each **card**: the type icon in the status colour (a blue mark on its corner when it runs on a Box), the name
  (one line, …), code · type · users (one line, …), the status badge with the days left (red at 2 or fewer), a tray of
  Today / 30 days / Live (open orders, or rooms in use for a hotel or resort), and Open + ⋯ across the foot
  (`RowActions fill`, 44px). 1 across on a phone, 2 from 700px, 3 from 1100px, 4 from 1500px; 20 at a time with Show
  more. Card sums are a glance — ₹48,251, ₹12.8 L, ₹1.2 Cr, the exact sum in the title (`formatINR's whole` only drops
  ".00", so it rounds first). The **table** (`.estateTable`): Open at full strength (not the shared .55-until-hover);
  between 641 and 1179px Live and Users step out and a long name ends in … — with them the row ran 58px past an iPad
  and Open and ⋯ sat behind a sideways scroll. Its own "Search…" is gone: the toolbar's Find and chips filter both views.
  Probes: `pw/cards92.mjs` (52 — the cards in five themes, 360, 412, 834) and `pw/view93.mjs` (68 — the real AdminClient
  bundled with stand-ins for its actions and router, at 1920 / 1440 / 1194 / 834 / 412: the default per width, the
  switch, the choice across a reload, the table fitting with Open on screen).
- **A property's ⋯ menu is a sheet on a phone** (2026-10-24, the owner's iPhone: it hung off the ⋯ half over the next
  card, the name right-aligned and the items left). Under 640px `place()` does nothing and `RowActions.module.css` pins
  it 12px from each side above the home bar, the page dimmed, name and rows on one left edge, rows 56px+. With a mouse
  it is still the 268px menu under the ⋯; `text-align: left` because it renders inside the right-aligned actions cell.
  The rule that sets Delete apart is drawn above it (it was under). Probe: `pw/rowmenu91.mjs` (22 checks — a stand-in,
  as /admin needs the master login).
- **Compliance totals are compact rows on a phone** (label left, figure right), cards from `sm`.
- **The full-record sheet** (`PropertyDetail.tsx`) is a header card (type icon, name, type · logins ·
  records, Copy all) then one `Panel` per section — title, "N of M filled in", Edit and Copy in its
  header strip. Each `Row` is its own container: label over value below 28rem of card, side by side
  above. **Values must wrap**: `.num` is `white-space: nowrap` (globals), and a UUID set in it ran 40px
  out of the sheet on a phone — identifiers (id, slug, login, GSTIN, PAN, FSSAI) use the sans face,
  `break-all`, and a copy button; and `font-mono` is Oswald in this theme, not a monospace. Any ISO
  timestamp reads as an IST date; empty reads "Not set". Buttons are 36px, 44px under a finger.
- **The status filter is five tiles on a phone** (`@container (max-width: 560px)` at the end of
  `AdminToolbar.module.css`): one row, `repeat(5, minmax(0,1fr))`, count large over a short name (All
  · Active · Trial · Expired · Box), the colour as a corner dot and a 3px bottom bar on the one that is
  on; the "N properties / N of M shown · Clear" line sits above them. They were wrapping pills, two
  rows over one. Each button carries `aria-label="<full label>, <count>"` because on a phone its full
  label is hidden and the short one is `aria-hidden`. iPad and desktop keep the chips.

- **The membership status line is prose, not a flex row.** As `flex items-center` every text run
  became its own column ("Active / . / Yearly / plan · renews by"). The "2 months free" pill wraps
  under "Yearly" rather than leaving its card.

- **Every admin RPC must check `is_master` inside the function.** The route being under `/admin` is
  not a permission.
- **Acting-as must stay visible.** Never suppress `MasterBanner`, and never let a test leave a
  session acting — every suite here ends with `admin_stop_acting` in a `finally`, **called with the
  suite's own sign-in** (since 0095 it steps out only the sign-in that calls it; a fresh token's call
  steps out nothing), and then signs that sign-in out (`/auth/v1/logout`).
- **A delete is irreversible.** The preview step is required, not a nicety.
- **A master's own password reset for a property (`admin_reset_property_password`) is a serious
  capability.** It is logged; keep it that way.
- **`/about` is the in-app version/credits page**, not marketing. Keep it factual.

## Paying DineFlow online, and the plans (2026-10-29, 0151/0152 — items 8 and 10)

**Plans & prices** (Master control → Keys, under the keys — `PlansCard.tsx`, `[data-plans]`): one row a kind of property —
**Restaurant** (restaurants) and **Hotel & resort** (hotels, resorts) — with a monthly and a yearly price (empty = not sold
online for that period) and an on-sale switch; `admin_set_plan` (master only, logged in admin_log). Seeded at ₹2,499 / ₹24,999
for both — the cheaper restaurant plan is the owner's number to type. /membership (its two cards, "N months free" worked out)
and the public front page (site.md) read them; a key's length is separate (30 / 365 days).

**Online payment** on /membership, on **DineFlow's own** Razorpay account (a guest pays a property on the property's keys —
that is lib/razorpay.ts and /pay): **Pay ₹X** on each card for the owner or a manager when the server has
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` **and** `SUPABASE_SERVICE_ROLE_KEY` (`platformReady()`,
lib/platformPay.ts); without them the page is as before (keys and the support line). `/api/membership/order` →
`membership_checkout_begin` (the price is the plan's, never the browser's) → a Razorpay order for that amount →
`membership_checkout_order`. `/api/membership/verify`: the HMAC of "order|payment", the order is a membership order, the
payment is that order's and captured (an authorized hold is captured first) → `membership_paid` (amount = price; extends from
today or the current end; twice = once). `/api/webhooks/razorpay-platform` (payment.captured, signed with the webhook secret)
is the safety net. **Not run end to end here** — no Razorpay test keys or service-role key on this machine; the database side
is dry-run, the page with prices is `plans151.mjs`. The Plans card could not be opened without the master sign-in. A GST
invoice from DineFlow for the subscription needs the company's GSTIN (legal.md, item 11).

## Verify

```
node audit-isolation.mjs    # acting-as must not widen what a tenant can reach
pnpm --filter @dineflow/web typecheck
```

Act as a property, confirm the banner, do something, confirm the `admin_log` row, stop acting.

## See also

[auth-and-session.md](auth-and-session.md) · [shell-and-nav.md](shell-and-nav.md) ·
[legal.md](legal.md) · [data-and-rls.md](data-and-rls.md)
- **Short copy** (2026-10-23): /membership and /about subtitles and hints cut to a few words.
- **Properties' Table · Cards is the app's ViewSwitch (2026-10-25)** (`[data-estate-view]` holds `[data-view-switch=estate]`;
  `df-view:estate`, the old `df-estate-view` read as pinned). The `.view` / `.viewBtn` rules in AdminToolbar.module.css are
  no longer used.
- **Crashes people saw (2026-10-29, 0149).** Master control → Testing, under the suites (`CrashList.tsx`,
  `[data-crash-list]`): the last 7 days of `client_errors`, newest first — *Crash* (red, a bug) or *Old tab* (amber, open
  across a deploy; it reloaded itself), the error's name and message (or the server's reference), the page with ids folded
  to `:id`, the property (or "a guest page"), the browser and device in a few words, how many times and when last. The same
  error on the same page within a day is one row with a count. Only the master can read the table; anyone's page writes
  it through `report_client_error` alone (30 an hour per person, 2,000 an hour in all; 30 days kept). A tab of its own was
  left out on purpose: the nav's row of seven stays as it is.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **The full record shows only the owner (2026-10-30, the owner: "staff details belong to the owner's and manager's pages").**
  `propertyDetail` keeps only `role = owner` users on the server — staff login IDs, emails and temporary passwords never reach the
  master's browser; a `staff_count` comes instead. The panel is **Owner login(s)** (`[data-owner-logins]`), "N staff logins · in
  the property's Staff screen"; Copy all copies the owner part and the count. **Fixed with it:** `admin_reset_property_password`
  always resets the first owner, but every user card had the reset button — pressing it on a staff card reset the owner's password.
  Only the first owner's card has it now. (The support ticket still shows who raised it — left in place.)
- **Copy one value at a time:** the reissue result, Manage → Owner login → New temporary password and the new-property result copied
  "id / password" together, and pasting into Password put both in. Each now has **Copy password** (`[data-copy-password]`), **Copy
  ID** (`[data-copy-id]`) and a separate, labelled **Copy both** (`[data-copy-both]`, two labelled lines).
- Suspend and the support desk's delete-screenshot / open-anyway now ask in the app's dialog (`ask`).

## Flow tests (2026-11-02, 0161 — the owner: "the testing flow as a complete automatic testing tool")
- **Where:** Master control's top bar → **Flow tests** (`/admin/flow-tests`, `AdminNav`, after Testing). Four ways in
  (`[data-mode]`): **Full application** (every flow, then every page for a restaurant and a hotel — also the head's
  *Start full test*, `[data-start-full]`), **By menu section** (one heading of the menu — its pages and the flows under it,
  `GROUP_FLOWS`), **By flow** (Sign-in & roles · Order · Billing · Cleaning & work · Room booking · Table booking · Guest pages ·
  Security & money — the stages of the *DineFlow — Full Application Testing Flow* document) and **One page** (any app page,
  on a restaurant or a hotel; a page one kind lacks cannot be picked for it).
- **How it runs:** `lib/flowtest/catalog.ts` is the one list (flows, steps, `PAGES` from `sections.ts` `ITEMS` / `freshFor` /
  `endFor` under `MENU_GROUPS`, `planFor(mode)`). The screen calls `POST /api/admin/flowtest` once per step (`{ op: "step", id,
  ctx }`), so no request nears the host's limit and each result shows as it lands; then `finish` (sweep) and `save`
  (`selftest_runs`, suite `flow:<mode label>` — Testing's page leaves `flow:%` out). Each run makes **two throwaway demo
  properties** (`create_demo_sandbox`) and their staff (waiter, chef, cashier, cleaner; front desk, room attendant) through the
  owner's own `staff_create_login`, and works as them through the screens' own functions — `place_order`, the kitchen's
  status writes, `generate_bill`, `void_bill`, `settle_bill`, `issue_credit_note`, `clean_take` / `clean_assign` /
  `clean_auto_assign`, `create_booking`, `check_in`, `post_order_to_room`, `check_out`, `run_night_audit`,
  `reservation_set` — checking each result in the tables (the bill's arithmetic to the paisa, the table freed, the ticket off
  the pass …). Pages are fetched from the same deployment with the demo person's session cookie, redirects followed (HTTP and
  Next's meta refresh), and fail on a 5xx, the error screen or landing somewhere else; over 2.5 s is a warning.
- **The master's part** is `flowtest_admin(op, rid, ref)` (0161): `prepare` (every section on, cleaning and the 5-minute hand-out
  on, named *Flow test · Restaurant/Hotel*), `staff` (no forced password change), `free_table`, `age_job`, `finish` (expire and
  sweep — the logins go too). It refuses anything but a demo property and anyone but the master. A run left midway is swept
  when its demo expires (8 hours); the screen asks before the tab is closed while one runs. Ten demos an hour is the platform's
  limit — a run uses two.
- **Not covered by a flow test:** what happens only in a browser (the client-side sign-in hand-off, layout at widths, gestures) —
  the scratchpad browser suites keep those (testing-and-gates.md); and the live properties' own data, which it never touches.
- **Flow tests and 0166 (2026-11-03):** *Order flow* starts on free tables nobody is cleaning; *A second round on the same table* now
  checks that a second `place_order` is refused ("A busy table takes no second order"), adds the round with `order_add_items` and
  splits it off with `split_order` for Billing's void step. The hotel's meal for the folio picks a table that is not being cleaned.
- **Add-ons on for the test (2026-12-23):** `prepare` opens every module but not the add-ons (`enabled_features`, 0175), and Bar and
  Staff corner are off by default, so *Bar* and *Staff corner* ended on `/dashboard?locked=bar` / `?locked=corner` — the gate
  working, the test wrong. Setup now calls `master_set_features` for its own property with the default add-ons plus every
  `kind: "screen"` add-on (`route.ts` setup, `FEATURES` from @dineflow/shared). No migration.

## Data (2026-11-05, 0172 — the owner: "our own storage, database, files, backups and data handling, linked to Master control, a menu in the top bar; mostly free — anything paid finished with a test")
- **Why:** the live project is on Supabase **Free**, which keeps **no backup at all** (App files' own code says so: "Supabase Free will not
  take 50 MB a file"). DineFlow now keeps its own.
- **Where:** top bar → **Data** (`/admin/data`, `AdminNav`, after App files — eight tabs, four to a row on a phone). Master only:
  `requireAdmin` on the page, `is_master` in `api/admin/data`, and every 0172 function checks for itself.
- **A slow database shows the error screen, not a crash (2026-12-12).** Overview (`page.tsx`) and Backups (`backups/page.tsx`) throw
  *The database did not answer: …* when `data_overview` / `data_settings_get` / `data_servers_get` fail, so `app/error.tsx` offers
  Try again. Before, a statement timeout left `overview` null and the page died on `null.at` (Vercel and the crash log, 12 Dec).
- **Files:** `app/admin/data/page.tsx` reads `data_overview`, `data_server`, `data_settings_get` and `data_backups` (and times those four
  calls — the Server tab's *Answer time*); `DataClient.tsx` (the protection strip, the six tabs, Storage, Server, `BackupNow`),
  `BackupsPanel.tsx` (Backups, Restore), `CarePanel.tsx` (Clean-up, Off-site & plans), `bits.tsx` (`api()`, `when`, `useNow`, Meter, Tile,
  Panel, Note, Spark), `actions.ts` (`saveDataSettings`), `Data.module.css`. The engine is `lib/backup/`: `format.ts` (the file),
  `plan.ts` (restore order, what to prune), `s3.ts` (Signature V4 by hand — no SDK), `supabaseApi.ts` (Supabase's Management API, the plans),
  `providers.ts`, `bytes.ts` (the two a client may import), `run.ts` (server-only: backup, check, prune, delete, off-site, restore).
- **The strip** (`[data-data-guard=ok|warn|bad]`): *Data is backed up* (newest full backup under 30 h and checked) / *Last backup n days ago* /
  *No backup yet* / *The last backup failed its check*; then last backup, nightly, off-site, last download — and **Back up now**.
- **Storage:** database against Free's 500 MB, files against 1 GB, rows, sign-ins; growth from `storage_snapshots` (one row a day, written by
  `data_overview`) with "full in about n days"; the ten biggest tables (*Show all*); each property's rows and its share of each table's bytes;
  the buckets; the largest files; space by schema.
- **Backups:** nightly switch (says *Waits for CRON_SECRET and SUPABASE_SERVICE_ROLE_KEY on Vercel* until both are set), keep the newest
  3–60 (default 14), stored files in or out and how many MB of them; *Download the newest* with a weekly nudge; the list with **Download**
  (a 10-minute signed link; remembered as `last_download_at`), **Check**, **Off-site** (when set up) and Delete (asks); **Export one property**
  (its rows from every table and its own files, with keys, tokens, codes and passwords left out — `SECRET_COLUMN`).
- **The file** (`format.ts`): gzip of newline JSON — header, each table in pages of 2 000, the sign-in list (no password hashes), the stored
  files as base64 (each under the cap, the lot under the cap; the rest listed as *skipped*), a footer with every table's rows and SHA-256.
  The file's own SHA-256 is in `data_backups`. **Check** re-reads the file and proves both. `data_settings` is never exported (its secrets).
  At 2026-11-05: 116 tables, 52 561 rows, 2 files — 21.6 MB of JSON in a **3.5 MB** file, **20 s**. Supabase Free takes 50 MB a file; past
  that the run says so (lower the files cap or turn files off).
- **Restore** brings back **missing** rows only: open a backup, tick tables, *See what is missing* (it adds the tables they depend on, marked
  *needed*), type **RESTORE**, *Bring back n rows*. A row that is there is never changed or deleted. Rows go back with their own ids, numbers
  and dates; the table's triggers are switched off for the call so stock, tickets and totals are not run twice; foreign keys stay checked.
  Never restored: sign-in state, codes, throttles, the migration list, `platform_admins`, the backup tables. Each restore is in `admin_log`.
  A whole-database disaster restore is not this — that is Supabase Pro's dashboard, or a new project from the file.
- **Server:** connections of max, cache hits, answer time, uptime, longest query, deadlocks, rollbacks, temp files, transaction-ID age, unused
  indexes, statement timeout; who is connected; tables with dead rows; the slowest statements (`pg_stat_statements`).
- **Clean-up:** seven rules with a preview count and their own minimums (`data_cleanup`): print jobs (≥ 7 days — 5 132 sat *queued* on
  2026-11-05, 5 038 of them over 30 days), self-test runs, crash reports, scan log, channel sync log, used codes, throttle hits. *Clean* /
  *Clean all* ask first; *Every night* runs a rule after the nightly backup. Never cleaned: bills, orders, payments, invoices, stock, guests,
  bookings, staff, the audit trail, Master control's log.
- **Off-site & plans:** what is free and what is paid (Supabase Free / Pro $25 / point-in-time); the off-site store — Cloudflare R2 or
  Backblaze B2 (free to 10 GB), Amazon S3 (paid) or any S3-compatible — with **Test connection** (writes, reads back and deletes a test file,
  each step timed) and *Copy the newest now*; a Supabase access token with **Test** (`GET /v1/projects/{ref}/database/backups` — on Pro it
  lists the daily backups; a bad token is told apart from no backups). Buying Pro is done in Supabase's dashboard, not here.
- **Before you edit:**
  - **No `toLocaleString` or `Date.now()` in render here.** `when()` builds India time by hand and "ago" counts from `overview.at` until the
    page has mounted (`useNow`) — otherwise the server and the browser write different text and React throws #418.
  - A secret (the off-site key, the Supabase token) is written by `data_settings_set` and read only by `data_secrets` on the server; the page
    gets "set" and its last four. A blank box keeps it; *Forget* / *Remove* clear it. The settings log never holds one.
  - A backup is one request (`maxDuration` 300). If it ever nears that, page it across requests rather than raising the limit.
  - Restore takes the table's lock for its call (500 rows) — fine for a deleted order; do not run a big one in the dinner rush.

## Data → Servers (2026-11-05, 0173 / 0174 — the owner: "three kinds — our own server, my laptop, outside like Supabase; a Server connection button; a warning before the change; add, delete, copy, backup perfect; a dashboard and controls for each; an AI option")
- **The idea.** The live database always stays on Supabase. A *server* is a machine that keeps DineFlow's backups: your own
  server, your laptop, or the cloud (Supabase's own storage). The **Server connection** (top right of every Data page,
  `[data-server-connection]`) says which one Back up now, the nightly and Restore use; picking another asks first (`ask`,
  danger tone) and is logged (`data_server_switch`). Whichever is not connected keeps what it has.
- **Data is now routes, not tabs** (`app/admin/data/layout.tsx` → `DataShell`: a rail on ≥1100px, a chip row below): Overview ·
  Servers · Backups · Records · Restore · Database health · Clean-up · Outside copies & plans · Advisor. `?tab=` is gone.
- **The node** (`public/data-node/dineflow-data-node.mjs`, served at `/data-node/`, with `install-windows.ps1` and
  `install-linux.sh`): one file, Node 20+, nothing to install. It opens no port and never holds the database password — every
  minute it POLLS `data_node_call(token, fn, args)` (anon, by token), takes the commands Master control queued (backup, verify,
  delete, prune, restore, restore_preview, report), does them, and reports back with its inventory and a machine report (host,
  OS, disk, memory, uptime). It backs up straight from the database by token (the same file format as the cloud's — `format.ts`
  ported), writes to its disk (`DINEFLOW_NODE_DIR`, default `./dineflow-backups`), checks the file after writing, runs its own
  nightly at 02:00 on its clock while `nightly` is on and it is not paused, and prunes to its keep count. Settings in a `.env`
  beside it. `--check` says whether it connects. On 2026-11-05 a full backup from this laptop took **9 s** (3.53 MB).
- **Servers** (`/admin/data/servers`, `ServersClient`): three sections — Own server, Laptop, Outside · Supabase — each server a
  card (online/offline/never connected, backups, last backup, disk free with a meter, machine, Dashboard, Connect). **Add** asks a
  name, makes the server and shows the **token once** inside the setup steps (`Setup.tsx`: Node, download, the `.env` to copy,
  the installer command, come back). `?add=laptop|own` opens it (the dialog's Add links).
- **A server's dashboard** (`/admin/data/servers/[id]`, `ServerDashboard`): hero (status, machine, node version), tiles (disk,
  files held, memory, up for), **Controls** (nightly, keep 7–365, pause, name, note), **Actions** (Back up now, Check every file,
  Prune, Fresh report, Restore from here, Rotate token, Setup, Remove — Remove needs `confirm: "REMOVE"` in the route and leaves
  the files on the machine), **Files on this server** (Restore / Check / Delete each), the **Job log**. A job is queued and the
  page polls `command` every 2 s (`useCommand`); an offline server's jobs wait. The cloud's dashboard shows its own controls and
  the database health instead.
- **Backups** shows the connected server's: the cloud's as before; a node's files with Back up now, Check all, Export one property
  (kept on the node), Restore / Check / Delete. **Restore** from a node (`NodeRestore`): the table list comes from the backup
  record's manifest; *See what is missing* queues `restore_preview`, RESTORE queues `restore` — the node reads its own file and
  sends rows through the gateway, which accepts only the tables that command named.
- **Records** (`/admin/data/records`): every backup on every server (`data_records`) — when, what, server, size, rows, state
  (checked / check failed / file gone / outside copy) — with search, server, kind and state filters and a CSV; then **Activity**
  (`data_activity`: the `data_*` rows of admin_log, in words, with who).
- **Advisor** (`/admin/data/advisor`, `lib/backup/advisor.ts` + `advisor-rules.ts`, `api/admin/data/advisor`): findings from
  rules over the whole picture (no backup / stale / check failed; the cloud's nightly off or waiting for Vercel keys; a node
  offline, paused, nightly off, disk under 10%, failed jobs, not seen for two days; backups in one place; no download for a week;
  database past 80% / 95% of Free; over 1 000 rows to clean; damaged records; health — cache, connections, XID age), serious first.
  A question is answered by Claude (`askJson`, effort medium, the facts and findings as the brief) when `ANTHROPIC_API_KEY` is
  set, else from the rules (`rulesAnswer`: safety, servers, space, clean-up, last night, or the findings in order). It only reads;
  every step is a link to a screen. Six suggested questions.
- **Before you edit:**
  - A node refusal is **returned** (`{error}`), not raised — an exception would roll back the hit that counts a wrong token
    (sixty in ten minutes close the door). The node treats `{error}` as a failure.
  - `data_node_call` sets `dineflow.node` for the call and clears it before returning; `_data_caller()` and `data_restore_rows`
    accept it. A node may restore only through a taken restore command naming the table.
  - A deleted or pruned file leaves the inventory and its record at once (the `done` of delete/prune, or 0174's `deleted` in the
    next poll for the node's own nightly prune).
  - Twenty jobs waiting on one server is the cap; a job taken over an hour ago and never finished is failed at the next poll.
  - The nightly on the cloud still needs `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` on Vercel; a node's nightly needs neither.

- **0177 (2026-11-10):** a 24th add-on, `whatsapp` ("WhatsApp messages", Channels, on by default) — Settings → WhatsApp and every
  queued message follow it (`featureOn` in the actions, `has_feature('whatsapp')` inside `wa_queue`). `default_features()` is
  re-created in 0177 with 21 keys; `features.test.ts` reads 0177 now. [settings.md](settings.md), [api-routes.md](api-routes.md).

## Data → NAS (2026-11-22, 0189 / 0190 — the owner: "a NAS section, perfect; backups and photos & documents now, running DineFlow on the NAS next phase; all brands; build the whole process so only the connection step is left when the NAS arrives")
- **The idea.** A NAS at the property (Synology, QNAP, any box that runs Docker, or a Linux / Windows machine with the NAS
  share mounted) is a server of kind `nas` (0173's table, `brand` added) with **two switches of its own**: *Backups on this NAS*
  (0173's nightly + keep count, unchanged) and *Photos & documents on this NAS* (`mirror_files`) — a copy of every stored file
  of the buckets ticked in `mirror_buckets` (Logos `brand`, Dish photos `menu`, Website images `site`, Documents `compliance`,
  Attendance photos `attendance`, Support files `support`; the first four on by default). *Run DineFlow on this NAS when the
  internet is down* is shown as **next phase** — a row with a chip, not a switch. The owner has no NAS yet: everything was
  built and proved with the node run from this machine and inside Docker; only the real box is left.
- **Where:** Data rail → **NAS** (`/admin/data/nas`, `NasClient.tsx`, `NasSetup.tsx`): hero (how many online, last backup,
  files copied), four tiles (backups, files copied, disk free, private files *copy* / *wait*), one panel per NAS (facts, the two
  switches, the bucket chips, the next-phase row, **Back up now** / **Copy files now** (`server-command` op `mirror`) / Connect /
  Dashboard & job log), an empty state that says what a NAS does here, and **Add a NAS** (`?add=1`): brand → name →
  `server-add {kind:"nas", brand}` → the token once + the setup for that brand. Synology / QNAP / Docker get a
  **docker-compose.yml** (`composeFor`: `node:20-alpine`, `wget` of the node from the site, the `.env` as `environment`,
  `<NAS path>:/data` — `/volume1/DineFlow`, `/share/DineFlow`, `/mnt/DineFlow`) and four steps in that NAS's own words
  (Container Manager / Container Station); Linux and Windows get 0173's `Setup` with `DINEFLOW_NODE_DIR` / `DINEFLOW_FILES_DIR`
  pointed at the share. `KIND_ICON.nas` is HardDrive; Servers' Add dialog names the NAS and points here.
- **The node is 1.2.0** (`public/data-node/dineflow-data-node.mjs`): two new settings — `DINEFLOW_FILES_DIR` (default
  `./dineflow-files`) and `DINEFLOW_CLOUD_URL` (the app's own address) — and a **mirror** job: for each bucket in
  `server.mirror_buckets` it pages `data_node_call(token, 'mirror_list', {bucket, after})` (1 000 `storage.objects` a page, only
  a bucket that server was set to copy, `.emptyFolderPlaceholder` skipped), keeps `index.json` (size + updated_at of each copy),
  fetches what is new or changed — a **public** bucket straight from `/storage/v1/object/public/…`, a **private** one through
  **`/api/data-node/object?bucket&name`** with the token in `x-dineflow-node` — writes `files/<bucket>/<name>` (`mirrorPath`
  drops any `..`), and reports `{files, bytes, copied, copied_bytes, skipped_private, failed, note, buckets}`. A file that left
  the cloud stays on the NAS. The nightly runs the mirror after its backup when the switch is on; that result rides in the next
  poll's report as `mirror_last` (there is no job to `done`), a *Copy now* lands in `data_servers.mirror_report` / `mirror_at`
  through `done`; the page shows whichever is newer (`mirrorOf`). `mirrorPlan` / `mirrorPath` / `mirrorStats` are pure and
  tested (`lib/backup/mirror.test.ts`, 6).
- **The private route** (`app/api/data-node/object/route.ts`, GET only): the token is checked by the database
  (`data_node_call … 'auth'` — a wrong one counts against the node throttle), the bucket must be in that server's
  `mirror_buckets`, then the bytes come down with the service role. **Without `SUPABASE_SERVICE_ROLE_KEY` on Vercel it answers
  503** and the node counts the file as waiting (`skipped_private`, the reason in `note`; the NAS page's fourth tile says *wait*).
  Public buckets copy regardless. On 2026-11-22 the key is not set, so documents, attendance and support files wait — like the
  cloud's nightly does.
- **The documents themselves** (0189): a private bucket `compliance` (20 MB, PDF / PNG / JPEG / WebP) with four storage policies
  (owner or manager, own folder `<restaurant_id>/…`), and `compliance_docs.file_path / file_name / file_bytes / file_mime`.
  Tax & compliance → Documents attaches the copy — see [tax-and-compliance.md](tax-and-compliance.md). **0190**
  `nas_keeps_files()` is the one fact a tenant may ask: is a NAS keeping a copy of the documents (kind nas, switch on,
  `compliance` ticked, a finished copy) — the card then says *on the NAS*. Nothing else of `data_servers` reaches a tenant.
- **Before you edit:**
  - `data_server_add` is now three arguments (`p_kind, p_name, p_brand`); the two-argument form was dropped. A NAS without a
    brand is refused; a brand on another kind is ignored.
  - `data_server_command(…, 'mirror')` is refused while `mirror_files` is off. `data_server_set` filters `mirror_buckets` to
    `_mirror_buckets()` — add a bucket there and in `BUCKETS` (NasClient) together.
  - The node polls as **anon**, whose `statement_timeout` is **3 s**: a 2 000-row page of a big table can hit it on a slow moment
    (one container run did, once in two). The node now retries such a page in halves (1.2.0); a job that still fails shows in the
    job log and the next nightly tries again.
  - The compose `wget`s the node from the site at start: deploy the node file with the app, and bump `VERSION` when it changes.


- **Keys → Website plans** (`WebsitePlans.tsx` `WebsitePlansCard`, `[data-website-plans-admin]`, under Plans & prices): the
  four plans a property's **website** can be on — Basic, Standard, Premium, Elite. Each editor (`[data-website-plan-editor]`):
  Name, Monthly ₹ and Yearly ₹ (empty = "Ask us"), a tick for each of the thirteen extras (`role=checkbox`; 44px on touch
  widths, 40 with a mouse), Save → `setWebsitePlanDef` → `admin_set_website_plan` (master only; `admin_log`
  `website_plan.set`). There are four and only four: the key is checked in the table.
- **A property's sheet → Website plan** (`WebsitePlanPick`, `[data-website-plan-pick]`, above Membership control): four radio
  cards with their extras and price; a tap saves (`setWebsitePlan` → `master_set_website_plan`; `website_plan.assign` in
  the log). No row = Basic. **It takes effect at once**: the property's page and Settings ask the database what the plan
  includes on every read. This is separate from the membership plan and from the `website` add-on (which says whether a
  property may have a website at all).
- Not billed: a website plan is assigned by hand; nothing charges for it. [website.md](website.md), *Tenth pass*.

## Data → Cloud Box (2026-12-13, 0230 — the owner, from a video about instabox.sh: "put this server in Master control's server section under its own menu name, perfect, and how to use it")
- **The idea.** A Cloud Box is an InstaBox cloud Linux VM (instabox.sh) running the same data node as a laptop or a NAS: a fifth
  kind of server, `instabox`, for **backups only** — it never runs DineFlow (it pauses itself; tills would stop). Free plan: one
  machine, 4 vCPU / 8 GiB / 20 GiB disk, idle pause fixed at 30 min, a run of 2 h growing with use to 8 h, then a 5–135 min break
  (`409 machine_cooldown`); Pro ($20/month) can turn the pause and the run limit off. **No keep-awake of any kind** — no
  heartbeat, no activity lease, no pool of free accounts (the video's trick; the free plan is one machine per account and
  InstaBox locks machines after a security check). DineFlow wakes a box only for work: Wake, Back up now, the nightly.
- **Where:** Data rail → **Cloud Box** (after NAS; `/admin/data/cloudbox`, `CloudBoxClient.tsx`, `CloudBoxSetup.tsx`): hero,
  **InstaBox account** (the key: Save / Test the key / Forget; shown as set + last four), one panel per box (InstaBox state chip
  from `box_report` with "read n ago", node online/asleep, the machine id — *Find my machines* lists the account's — Nightly + keep,
  **Check now**, **Wake** (asleep only), **Start** (paused by hand / stopped only, asks first), **Back up now** (enabled while
  asleep: it wakes first, then queues), Connect, Dashboard & job log), **Add a Cloud Box** (`?add=1`, the token once inside
  the steps), the six setup steps, and **How to use it** (what each state means and what to do, Back up now, the nightly, free vs
  Pro, never the only copy, no tricks, removing it). A box's dashboard shows the Cloud Box steps (`ServerDashboard`).
- **InstaBox** (`lib/instabox.ts`, server only): four calls with `X-API-Key` — `GET /v1/machines`, `GET /v1/machines/{id}`,
  `POST …/wake`, `POST …/start`; 10 s a read, 50 s a wake or start (InstaBox holds a wake up to 45 s). State is read with GET:
  `wake` on a running machine records activity, so it is sent only to an asleep one. `suspended` with `autoSuspendedAt` is
  *asleep*; without it, *paused by hand* (only Start, never the cron). Errors are fixed sentences; the key is never in an error,
  a log, a response or `box_report`. `INSTABOX_API_URL` (a local stub) is honoured only outside production.
  `lib/backup/cloudbox.ts` (`readBox`, `wakeBox`, `startBox`) is shared by `api/admin/data` (ops `cloudbox-machines`,
  `cloudbox-state`, `cloudbox-wake`, `cloudbox-start`; `server-command` wakes a box before it queues, a failed wake never
  blocks the queue) and the cron; every answer is saved with `data_cloudbox_note`.
- **The nightly.** The box's `.env` sets `TZ=UTC` and `DINEFLOW_NIGHTLY_HOUR=20`. `/api/cron/backup` (20:30 UTC = 02:00 IST) does
  the cloud's part as before (`cloudNightly`), then — whatever that did — sends **one** wake to each box with nightly on, not
  paused, a machine id and not online (`wakeBoxes`); the node's first poll after the wake sees hour ≥ 20 on a new UTC day and
  runs its own backup, prune and copy, then the box sleeps after 30 idle minutes. The JSON gains `cloudbox: [{id,name,wake,state}]`.
  **Until CRON_SECRET and SUPABASE_SERVICE_ROLE_KEY are on Vercel the cron answers 503**, so there is no unattended nightly —
  Wake / Back up now work from Master control today.
- **Asleep is not offline.** `instabox` is left out of the rail's offline badge and the Advisor's node-offline / gone-two-days
  rules. Its own findings: no key (a box exists), key refused, machine missing, no machine chosen, paused / stopped by hand,
  InstaBox says running but the node is silent over 5 min, nightly on with no backup for 36 h.
- **Before you edit:**
  - **The Privacy Policy** names InstaBox as a processor since 2026-12-13 (`app/legal/privacy/page.tsx`, sections 5 and 7):
    a backup copy "may be outside India", because InstaBox picks its own region and its docs name none. When the owner learns
    the country, it replaces that phrase (legal.md). The code ships with no key saved.
  - Times on the page go through `when()` / `ago()` / `useNow()` only (React #418).
  - The label's CSS-module rule outranks Tailwind's `flex-1 min-w-[…]` (utilities are in a lower layer): the key and machine-id
    fields take an inline `flex: 1 1 14rem` or they shrink to their text on a phone.
  - Not yet proved on a real InstaBox machine (the owner has to make the account): whether the node's poll each minute counts
    as activity, the guest clock after a resume, `sudo` finding Node in `install-linux.sh`, the list endpoint's envelope
    (a bare array or `machines` / `items` / `data` is accepted).

## File Manager, and a property's backup before it is deleted (2026-11-23, 0192 / 0193 — the owner: "when Master control deletes a property, back up its important data first, then delete it completely, carefully; a File Manager in Master control holds that backup; new folder, delete, rename, edit, folders inside folders; the File Manager in the owner's section too")
- **Where:** the rail's **Files** (`/admin/files`, `AdminNav` — nine tabs now, three to a row on a phone) is Master control's own
  space of the private `files` bucket; the owner's is `/files`. One component draws both. All of it: [files.md](files.md).
- **The delete** (`deleteProperty`, from Manage → Danger zone or the row's ⋯ → Delete property) now **backs up first**: the
  property's export (Data → Backups, kind *property*, labelled *Before delete: name*) is written to the `backups` bucket, read
  back and copied into File Manager → **Deleted properties** → *name · when*, with an `about.md` (who, when, the counts, how to
  bring it back). If the export, the copy or the folder fails, **nothing is deleted** and the sheet says why. The button reads
  *Back up, then delete*; the sheet ends on *Deleted, backup kept* with the folder's name, the counts and *Open File Manager*.
  The record in Data → Backups outlives the property (`data_backups.restaurant_id` is `on delete set null`), so Restore can
  bring the rows back from either copy.
- **Before you edit:** the *Deleted properties* folder is locked (no rename, move or delete) but **a subfolder inside it is
  not** — the master may remove one old backup on purpose; that removes its rows and objects, not the Data → Backups record.
  A probe cannot sign in as the master — the **throwaway master** recipe is in [testing-and-gates.md](testing-and-gates.md)
  (2026-11-23).

## A new property needs the owner's real email, proved by a code (2026-11-25, 0195 — the owner: "when I create a new property, the owner's real email goes in, a code is emailed to it at once, I type the code here, and only when it verifies is the property created — otherwise no property account")
- **Create a property → "Owner's real email *"** is `OwnerEmailVerify` (`app/admin/OwnerEmailVerify.tsx`): *Send code to this
  email* → `sendOwnerCode` (actions.ts) → `admin_owner_email_code(email)` mints a 6-digit code (bcrypt in
  `property_email_otps`; 1 a minute and 5 an hour per address, 30 an hour per master; not a `@dineflow.local` id) and
  `sendOwnerEmailCode` (lib/email.ts) posts it. The code is **never shown on screen** — the owner reads it out or forwards it.
  Type it → *Verify* → `admin_owner_email_verify(id, code)` (10 minutes, 5 tries; a wrong code is an answer, not a throw).
  Verified, the field locks with *Email verified · Change*; *Create property and login* lights only then
  (`[data-create-property]`, "Verify the owner's email to create the property" under it until then).
- **The database enforces it too:** `createProperty` calls `admin_create_property_verified(otp, …)`, which refuses an
  unverified, used, other-master's, older-than-30-minutes code, or a contact email different from the verified one;
  marks the code used (tied to the property), sets the owner's `profiles.contact_verified_at`, and logs
  `owner_email_verified`. Editing the email after verifying drops the proof; going back to the same address with the same
  code re-confirms it (the code box is kept).
- **No mail, no property.** If `RESEND_API_KEY` + `EMAIL_FROM` are not set, *Send code* answers "Email is off on this
  server…" and nothing can be created — by design (the owner: "otherwise the property account must not be created").
  **Or Gmail** (same day, the owner): `GMAIL_USER` + `GMAIL_APP_PASSWORD` (an App Password — 2-Step Verification on,
  myaccount.google.com/apppasswords) send through smtp.gmail.com:465 with nodemailer; the sender is the Gmail address, ~500 a
  day; Resend wins when both are set (`emailVia()`, `email.test.ts` 5). Gmail errors are named: a refused sign-in (a new
  App Password is needed after the Gmail password changes), a refused address, the daily limit.
  **Neither was set on Vercel on 2026-11-25 (checked with `vercel env ls`).** Resend needs the sending domain verified
  (DNS records) before it delivers to anyone. On a development server only, `DINEFLOW_OTP_ECHO=1` shows the code under
  the box (orange) instead of emailing it — a production build ignores it.
- **After the deploy:** `supabase/pending/after_deploy_property_otp.sql` revokes the old one-call `admin_create_property`
  from signed-in callers, so the verified path is the only way in. Before the deploy the live Master control still calls
  the old one, so it stays callable until then.
- **Not changed:** the public `/signup` (an owner opening their own property) — its email is the Supabase login and
  Supabase's own *Confirm email* setting governs it. *Sample estate* (`install_sample_estate`) makes demo properties with
  no owner email and is unchanged.
- Trust: these RPCs are master-only; a master's own session could read the code from `admin_owner_email_code` directly.
  The step proves the address is real and reachable (no typo, no made-up address), not that the master is honest.
- Probes (session scratchpad): `dry195.mjs` — 26 checks, rolled back (every branch, owner/anon refused, RLS, the
  after-deploy revoke); `otp-ui.mjs` — 24, as a throwaway master on a dev server with the echo: Create off → wrong code
  refused → right code → Create on → Change/back → created; database shows the contact verified; the sheet at 1920 /
  1440 / 1194 / 834 / 412 with no overflow and every control ≥ 44px; put back what it made.
- **Spam (2026-11-25, the owner: "the mails go to the spam folder").** The first live owner code (sent by Vercel through
  Gmail) landed in Spam at the receiving Gmail. Its headers: plain text only, the digits first in the subject, "Give this
  code to the person setting it up" (the hand-over-a-code pattern), and a personal Gmail submitting from an AWS address
  (Vercel, ap-south-1) with a link-local EHLO. Now (`lib/email.ts`): every code email is HTML + text (`renderCodeMail`,
  inline styles — mail clients know no tokens), a subject without digits, wording that says what the code is for and
  "never share it", `Auto-Submitted: auto-generated`, EHLO `www.dineflow.cloud`; `email.test.ts` (8) keeps the wording
  out of that pattern. The sender itself is the rest of the score: a personal Gmail from a cloud server stays suspicious
  to strangers' inboxes — Resend on dineflow.cloud (SPF/DKIM/DMARC at Hostinger) is the full fix, and wins when set.
- **The code email's design (2026-11-25, the owner: "ultra-modern, user-friendly, perfect when opened").** `renderCodeMail`: a
  deep-green header (gradient, solid `#0b4a35` where gradients are dropped) with the app icon from `NEXT_PUBLIC_CLOUD_URL`
  `/apple-touch-icon.png` and an eyebrow pill; the heading and a lead with the property bold; the code large and in ONE
  piece (copies whole, iOS AutoFill can read it — six boxes would copy as six lines); Property / Valid for / Can be used;
  three numbered steps; an amber never-share note; a quiet footer. Tables + inline styles; a `<style>` adds dark mode
  (`prefers-color-scheme`, Outlook.com `[data-ogsc]`) and phone sizes. Probe `mail-shot.mts`: owner email at 390 / 1024,
  light and dark, plus the password and staff emails — no overflow, the code one string; a real send arrived in the
  Inbox.
- **The design, second pass (same day, the owner: "better still").** The app icon and name above a 28px-radius card; a
  check badge, an eyebrow chip, a centred heading; the code as ONE word in one box (`.df-code`, letter-spaced) that a single
  tap selects whole — `user-select: all` (2026-12-25, the owner: "one click to copy the code"; it was six digit tiles, where
  a tap selected nothing and a double-click was needed — checked with Playwright in Chrome: one click / one phone tap now
  selects `482913`, the tiles selected `""`). An email cannot hold a working Copy button (no mail app runs a script); the
  tip says "Tap the code once to select all of it, then Copy. On iPhone, DineFlow's code box offers it above the keyboard"
  (every code field is `autocomplete="one-time-code"`). The digits stay out of the subject (spam score, above); an expiry chip; three small fact cards;
  the steps in a panel; "Keep it private." note; a footer saying why the address got the email. **Phone-first**: the
  default sizes fit a phone and `min-width:541px` grows them — with the `<style>` block stripped (Outlook, Gmail on another
  provider's account) the first version ran 80px past a 360px screen; now 0 (`mail-nostyle.mjs`). A top gradient strip
  was dropped: it could not follow the card's rounded corners in clients that do not clip.

- **No repeats, and the owner's phone (2026-11-25, 0196 — the owner: "phone, email and user id must never repeat").** Create
  a property now asks **Owner's phone \*** (`PhoneField`, required, flagged at once if another account has it) and calls the
  8-argument `admin_create_property_verified(…, p_owner_phone)`; *Send code* refuses an email any DineFlow account has
  (`_contact_taken`: contact emails, login emails, auth.users). `admin_set_contact_email` refuses a repeat too and
  un-confirms a changed address. The box is the shared `EmailCodeField` now (`[data-email-*]`; `OwnerEmailVerify` wraps it).
  Probe `otp-ui.mjs` 31: a used email refused, a used phone flagged, Create off until both are right, the phone saved.

## 2026-11-29 — Backups carry no secrets (review)
- `lib/backup/run.ts` strips secret-named columns from **every** backup (it did so only for a property's export) and
  `NEVER_EXPORTED` adds temp_passwords, password_otps, contact_otps. A node's `data_export_rows` refuses the settings / codes /
  servers tables and nulls secret-named columns (0200), and a real node's token is never throttled by others' wrong tokens.
  After a disaster restore the payment gateway keys, WhatsApp token and similar must be entered again — on purpose.

## 2026-11-29 — An ended membership stops changes, not only screens (0201)
- `requireSession` sent an expired / suspended property to /membership, but a request straight to the API (or any server
  action that never called it — about 45 files) still saved. Now the database's own gate (`_request_gate`, PostgREST
  pre-request) refuses every write of such a property's staff with "This property's membership has ended. Renew it in
  Membership to make changes." Reading, renewing (`membership_checkout_*`, `redeem_membership`), the session and the password
  chores still work; the master is never stopped. **If renewal grows a new RPC, add it to the gate's allow-list** (0201).

## Security (2026-11-29, 0203 / 0205 — the owner: "a protector so no attacker can do anything")

- **The owner's and manager's Security page** (`/security`, a menu row under *Reports & insights*, not an add-on):
  `security_alerts` for the property, last 90 days, newest first — severity chip, time (IST), who, before → after;
  *Mark all read* (`security_alerts_seen`). New alerts ring the bell (`Notifier`, kind `security`, owner and manager).
- **Master control → Security** (`/admin/security`, AdminNav after Testing): every property's alerts with its name, plus
  the platform's own (a new master, a new data node).
- What raises an alert, and the thresholds: [data-and-rls.md](data-and-rls.md) (0203 / 0205).
- Two-step sign-in for the master: [auth-and-session.md](auth-and-session.md).

## Updates — back up first, then update; and Revert (2026-11-30 — the owner: "an Update option by version; before it updates, back up the current version; a second option, Revert, goes back to it; backups kept 7 days, then erased")

**Route** `/admin/updates` (the rail's *Storage* group, before App files) · **Files** `app/admin/updates/{page,UpdatesClient}.tsx` ·
`app/api/admin/updates/route.ts` · `lib/release/{plan,flow,vercel,status}.ts` (+ `plan.test.ts`, `flow.test.ts`) · `lib/backup/plan.ts`
(`BEFORE_UPDATE`, `isBeforeUpdate`, the 7-day rule in `toPrune`) · `scripts/release.mjs`
**Reads** Vercel's production deployments (`GET /v7/deployments`), `lastAliasRequest` (`GET /v9/projects/{id}?rollbackInfo=true`),
`data_backups` (master) · **Writes** a manual backup labelled *Before update · from → to* (the existing engine, `runBackup` +
`verifyStored`), Vercel promote (`POST /v10/projects/{id}/promote/{dpl}`) and rollback (`POST /v1/projects/{id}/rollback/{dpl}`).
No migration: the backup is a `manual` one with a fixed label.

- **Why not per device** (decisions.md, 2026-11-30): every installed app opens the live site, so a device holds no version to back
  up; an old version on one device would run against the newer database and fail or write wrong data. A version is a Vercel
  production deployment; an update is one put live for every device at once; each open app then shows *Update available*
  (shell-and-nav.md, 2026-11-27) with Update / Later.
- **A version waits staged.** `node scripts/release.mjs` (only a clean, pushed commit — CLAUDE.md rule 4; `--dry-run` checks only)
  runs `vercel deploy --prod --skip-domain`: built, `readySubstate: STAGED`, not live. With Git deploys (A10) the project setting
  *Auto-assign Custom Production Domains* must be off so a push waits too.
- **Back up and update** (asks first): the server re-reads the plan and acts only on the version it picks as staged (never an id
  from the browser), then `runUpdate` (`lib/release/flow.ts`): back up → check the backup → only then promote → tidy. A failed or
  unchecked backup stops it before anything goes live (`flow.test.ts`, 6).
- **Revert to this version** (asks, red): Vercel rollback to the previous version that was live, inside 7 days (Hobby can only go
  back one; Pro any). The data is not touched — the before-update backup stays in Data for a restore by hand. After a rollback
  Vercel stops auto-assigning; the next promote (an update) turns it back on.
- **Live** is the deployment answering (`VERCEL_DEPLOYMENT_ID`); a dev server takes the newest that has been live.
- **7 days:** a *Before update* backup is not one of Data's newest-N (it neither pushes a nightly out nor is pushed out) and is
  deleted after 7 days — by `toPrune` in the nightly job and Data's prune, and by `pruneUpdateBackups` when Updates opens and after
  each update; versions older than 7 days are not shown or offered. Vercel's own retention is the owner's setting (A12, optional).
- **Off until connected:** `VERCEL_TOKEN` + `VERCEL_PROJECT_ID` (+ `VERCEL_TEAM_ID`) as Production environment variables — set by
  `node scripts/release.mjs --setup` (the token typed hidden, checked against the project, never printed or saved; the ids from
  `.vercel/repo.json`). Until then the page shows *Connect to Vercel* with the three steps. The token lives only on the server.
- **Messages are on the page** (`[data-updates-note]`), not toasts: Master control has no `ToastProvider` (only `(app)/layout.tsx`
  mounts one), so a toast there is silence — the first draft's "Updated" and every refusal went unseen (`upd84.mjs` caught it).
- Hooks: `[data-updates=on|off]`, `[data-updates-live|staged|revert|history|backups|how]`, `[data-updates-go]`,
  `[data-updates-revert-go]`, `[data-updates-note]`, `[data-updates-error]`, `[data-updates-job]`, `[data-update-backup]`.
- Verify: `lib/release/*.test.ts` (13) · `upd84.mjs` (scratchpad, a temporary `/dine-upd84` page rendering the real UpdatesClient
  with sample states, no sign-in or database) 19/19 — the three cards, Update asks then a non-master is refused on the page,
  Revert asks and Cancel does nothing, off / none / error / job, 1194 / 834 / 412 in ember, royal, paper, dark with every
  button 44 · `release.mjs --dry-run` refuses an uncommitted tree and an unpushed commit.

- 2026-12-17 — The Try Demo dialog says "The main screens, ready to try for 8 hours. No sign-up." (it said "The full app"; the demo's module list is the slim one of 0052 — decisions.md).

## 2026-12-19 — the nightly tries three times, and one failed night shows in the Advisor
- `app/api/cron/backup/route.ts`: `runBackup` up to three times, 30 s then 60 s apart, within a 150 s budget (the route has 300 s);
  each failed try stays in Records as failed; the answer carries `tries`. On 2026-12-18 one slow minute ("canceling statement due
  to statement timeout") lost the night's copy — every night before took 19–29 s (A-to-Z test F3b).
- `lib/backup/advisor.ts` `records.last_nightly_failed` (the newest finished nightly record failed); `advisor-rules.ts` adds a
  **bad** finding "Last night's backup failed" → Records. It used to warn only at two failures in a week. Test in advisor.test.ts.
  Still not a push or an email: the owner sees it in Master control → Data.

## 2026-12-27 — add-ons Waiter card and Kitchen card (0257)
`waiter-card` and `kitchen-card` (packages/shared/src/features.ts, Extras): off everywhere, not in `default_features()`, switched per property like the others.
`_card_on()` reads the property's list, else its plan's. What they do: orders-and-till.md, kitchen.md.

## 2026-12-28 — add-ons Live and Owner alert (0258, 0259)

`live` (a screen, Insight screens) and `owner-alert` (Extras), both off by default; `default_features()` is untouched. [live.md](live.md)

## Team tests (2027-01-02, 0267 — the owner: teammates without Claude test, the owner gets the results)
- **Where:** Master control → **Team tests** (`/admin/team-tests`, `AdminNav`, under Checks); the tester's page is `/test/<token>`.
  A *round* (name + the property to test in) has *people*; each has one link, 40 random characters, and one part or every part.
- **The steps are code**, not rows: `lib/qa/steps.ts`, Tanglish and English side by side, button names as on the screen (between `*`).
  A step's id (`1-07`) is what the answers are kept under: **never renumber one**; add at the end. `READY_PARTS` comes from what is written.
- **The sums are `lib/qa/score.ts`** (tested), used by the page, the PDF and the Excel: one problem makes the step and its section
  PROBLEM; a section is PASS only when every step passed. *Retest* keeps the note and the screenshots; passed after that, it is
  listed under *Found and fixed* (`was_problem`).
- **The link is the only key.** The public key cannot read or call anything of it: the page reads with the service-role key through
  `qa_open`, writes through `qa_save` and `qa_shot_slot` (counted per link). A closed link, person or round answers the same as a wrong one.
  Without `SUPABASE_SERVICE_ROLE_KEY` the page says it is closed.
- **Screenshots** go from the phone straight to the private bucket `qa-shots` by a signed address (shrunk on the phone first, four a
  step, 200 a person); the owner sees them by an address good for a day. Deleting a round deletes its files: the function answers their paths.
- **Offline:** an answer stays on the phone (`localStorage`) until the server has it; the last steps of Part 1 turn the internet off on purpose.
- The owner's page asks for news every 30 s, only while an open round is on the screen. Nothing of this loads on a property's screens.
- jsPDF's fonts are Latin-1: a note in Tamil or Hindi is drawn as a picture (`report.ts`, `words`).
