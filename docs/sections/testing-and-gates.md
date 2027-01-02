# Testing and the gates

> Nothing is "done" because it looks done. It is done when something measured says so.

## The gates — all four, every time

```
pnpm lint          # 0 errors, 0 warnings (the 13 old ones cleared 2026-12-12)
pnpm typecheck     # clean
pnpm test          # 411 unit tests in 54 files on 2026-11-16 (touches.test.ts (8): the money flow's layout and till slots, the star tone, the seam's needle, the bell's rule, the import's progress; themeLook.test.ts (6): four themes — royal on paper, ember on dark, the picker's order, the cookie reads each and the retired colour/bright read as follow-device; screenFeed.test.ts (7): a TV asks the database's API and not the app when that answers, null is a rotated key, a failed direct call falls back to the route and rests five minutes, both down is unreachable not gone, a bad key asks nobody, 15 s when the board is empty; keepFor.test.ts (6): the public menu's 30 s keep — one read inside the limit, visits together share it, a missing place and a failed read are not kept, at most its limit of keys; tables.test.ts (6) covers 0180: the smallest table that fits, a same-zone pair with the fewest seats nearest first, 6 + 4 over three 4s, a triple, never across zones or past three; queueBoard.test.ts (8) covers 0179's board: which numbers were just called, the sentence in en/ta/hi, a Tamil or Hindi board also says English, the wait text, how much of a told wait is left, the median wait a newcomer hears; whatsapp.test.ts (11) covers 0177: every template's {{n}} count in en/ta/hi, waPhone, the Graph payloads, the Meta signature check, the status parser; the list below is older and partial; features.test.ts (6) covers the add-ons of 0175) — lib/security.test.ts (7: CSV formulas, print HTML escaping, privateAddr for the OTA feed fetch) + offline outbox, options, rates, print route, dish photos, till search, wa, room suggest, marketing, bar, schema.org, upi, recipes, install (10: the device, browser and install plan for ~30 real user agents; the Edge, Chrome and WhatsApp links), say (4: every floor word — Dining, and since 0109 Expenses, Checklists, Payroll, Outlets, Staff — has English, Tamil and Hindi; no second line for English or a word that is the same; the cookie; category pictures), service (3: a table's state and LATE), screen (5: TV pages pack short categories, cut long ones, skip empty; which tokens glow), xlsx (5: CRC-32, column letters, Excel's sheet-name rules, the zip records, a workbook's cells and escaping), positions (5: unique keys, real departments and roles, each kind's ladder top-down with the brigades in order, which departments each kind has, a Restaurant Manager's level, the suggested role never above the appointer's), tally (10: every voucher balances, other income and over-payment, expense lines, the file's sign rule and escaping, the masters file; a stay voucher — room, food and services to their ledgers, what is owed to debtors, a discount, the payment way read from words, DF-R-<invoice>)
pnpm build         # a real production build
```

`pnpm build` **clobbers `.next`**, which kills a running `next dev`. Run the browser suites first,
build last, and restart the dev server if you need more screenshots.

**Secret check (2026-11-30, CLAUDE.md working rule 5).** `.githooks/pre-commit` runs `node scripts/check-secrets.mjs` on
the files staged for each commit and refuses the commit if one holds a key, password, private key, service-role token or
database URL with a password — matches are printed **masked**. Turn the hook on in a fresh clone with
`git config core.hooksPath .githooks`. `--all` checks every tracked file, `--history` every blob ever committed (about
five minutes). The first full audit (2026-11-30): **nothing real** in the code or in any commit — the 8 matches were the
guides' and `.env.local.example`'s placeholders, AWS's published sample key and the unit tests' made-up keys, now in
the script's `KNOWN_FAKE` list. A deliberate example elsewhere is let through with `secret-check: allow` on its line.
Supabase's anon key is public by design and is not reported; a `service_role` JWT always is.

## The browser suites

> **These are not in the repo.** They are written per session into the working scratchpad and
> thrown away with it. The table below is the record of what each one checks so the next session
> can rebuild it rather than reinvent it — and so a claim like "24 toolbar checks passed" in a
> commit message can be read. **Committing them to `scripts/` or `tests/` is an open decision**;
> until then, expect to write the one you need.

They drive headless Chrome over the DevTools Protocol against a dev server on **port 3141**, signing
in by injecting the chunked `sb-<ref>-auth-token` cookie and calling `admin_act_as` to stand inside
a property.

| Suite | Checks | Covers |
| --- | --- | --- |
| `pw/rail-shot.mjs` | 5 looks | The Ember menu in every look (0186, 2026-11-16, after the owner circled the rail): rail at 1194 and 834, float-rail, dock and compact on a resort demo — the hamburger, the letter key, every pill and the foot’s avatar on one centre line (0px spread), rail pills 44 × 44 and 4px from both tray edges, the key inside its card, the avatar inside its card, no sideways overflow in the aside; 2× crops of the rail. Needs a login whose theme was never saved (a Dark click in the theme menu saves it, and without 0186 that saved choice wins on the next page). |
| `pw/app-walk.mjs` | 180 visits | The whole-app walk (2026-11-17, the owner's "all working? any damaged screens?"): two **fresh** Try Demo logins (a demo expires the next day — yesterday's all bounced to /membership, correctly), the sidebar's own links plus a fixed list, 1440 and 412 in dark, then the public pages (/, /login, /signup, /dine, /feedback, /book, /legal, /get, /offline, /blog, /for, /queue): HTTP status and where it landed, console and page errors (hydration), failed requests, sideways scroll, an error boundary, an empty main; `app-walk.json` beside the log. First run: 7 hydration failures — the till's mic button (`canHear` read in render) and the top bar's framer-motion entrance (opacity 0 / translateY in the SSR HTML, an attribute mismatch whenever hydration came late) — both fixed; after a **clean dev-server restart** (a stale SSR cache fakes mismatches after an edit) 14 targeted loads and the re-walk's 180 visits had none that repeats (one /controls message on its first compile, 0 in four loads after). The 28 "landed on /dashboard" are the demo's slim module set; `/book/<restaurant>` has no `<main>`, the page itself is whole. |
| `security-sweep.mjs`, `security-sweep-2.mjs` | read-only | The 2026-11-17 security sweep over the live database: tables without RLS (0), RLS with no policy (13 internal), policies open to anon (2: app_releases, role_modules — by design), anon grants, writes granted to authenticated (~100 tables under `tenant_all`), definer functions without a pinned search_path (0), the 90 functions anon may call (all token/slug-gated public flows and trigger helpers), views, TRUNCATE grants (45 → 0187). Headers checked with curl: X-Frame-Options, frame-ancestors CSP, nosniff, Referrer-Policy, Permissions-Policy. Findings and what was fixed: data-and-rls.md (0187, 0188). |
| *(gate note, 2026-11-17)* | — | **`eslint.config.mjs` ignores `.next-build*/**` as well as `.next-dev*/**`**: a `next build` into a private `NEXT_DIST_DIR=.next-build-<session>` linted its own minified output (hundreds of `no-require-imports`) and failed at the lint step; the dev folders were already ignored. |
| `pw/touch-probe.mjs` | 266 of 266 | The six touches (2026-11-16) on the real screens, four themes × 1920 / 1440 / 1194 / 834 / 412 (two Try Demo logins, a restaurant and a resort): **Reports** — the money flow card is there, fits its column, ribbons from 40rem of card and bars under it (one of the two, unless the window is empty), the Sales tile's sparkline when the window has days; **Checklists** — starter lists if none, duty rows ≥ 56px / 44px on touch, the first duty ticked burns (`[data-burning]`) and the burn ends, then unticked; **the bell** — two rows seeded in sessionStorage → the badge, no ring on load (a reload must not ring), the panel with its *n new* pill fitting the screen; at 412 / 834 and in dark everywhere: **the guest page** — the sky in the card, five taps ≥ 44px, four stars light with three lines in blue and "Good" and the tags appear, two stars go coral; **Book a room** — the seam at the top, four 44px dots, the needle on Room then on Guest once a room is picked, a tap on Payment scrolls it as high as the sheet allows. Two demo orders are paid first (`settle.mjs`, cash and UPI) so the flow has something to draw. |
| `pw/orbit-probe.mjs` | 39 of 39 | The menu import's orbit on a temporary harness page (no local AI key opens the real sheet; the page is deleted after): dark / paper, royal and ember by cookie, 1440 / 834 / 412 — the zone fits the sheet, the two ways in ≥ 44px, royal's solid colour over the sky; two photos → two moons, 0 %, two scanning rows; both settled (here as *could not read*, AI off) → no moons, 100 %, two rows. |
| `pw/four-probe.mjs` | 140 | The four-theme set (2026-11-16, the owner's "keep these four only"): a Try Demo login, then dark / paper / royal / ember by cookie at 1440 / 834 / 412 on `/dashboard`, `/orders`, `/me`: `<html>` wears the theme (and its palette for royal / ember), no sideways scroll, nothing on the page wears `data-theme=colour` or `data-palette=bright`, `--color-tint` is the theme's own; on `/me` the picker has exactly five cards in order (dark, paper, royal, ember, system) with the current one pressed and the top-bar menu the same five; an old cookie `df-theme=colour` on a dark device falls to dark and `bright` on a light device to paper, no palette; then the real path — royal, paper, dark picked in the menu each change `<html>` at once and hold on a fresh page (they save to the login; ember's save needs 0186). Run 2026-11-16 on a private `next dev`: 140 of 140. Screenshots `theme/four-resort/<theme>-<width>-<screen>.png` and `<theme>-1440-menu.png`. |
| `pw/ember-probe.mjs` | 121 + 121 | The Ember theme (0186, 2026-11-16) on a private dev server (`NEXT_DIST_DIR=.next-dev-<session>`, its own port): Try Demo as a resort and again as a restaurant (`node ember-probe.mjs resort login`), the `df-theme=ember` cookie, then `/dashboard`, `/orders`, `/frontdesk` (restaurant: `/kitchen`) and `/settings` at 1920 / 1440 / 1194 / 834 / 412 (touch from 1194 down): `<html data-theme=dark data-palette=ember>`, no sideways scroll; from 1280 the walnut menu (`.deck > aside` with the SVG grain), a gold chip over every tray, rows that fold (Tables no longer standalone), 46px pills, the clock reading HH:MMss, the greeting and the avatar pill; at 1194 / 834 the rail with no chips and no clock, and at 834 the drawer with chips, folds and a 44px fold button on a coarse pointer; at 412 the tab bar and no menu. On the dashboard: Orders’ chevron opens the tray (All orders, Tables, New order, Phone order at 40px), a sub row navigates and stays lit, Settings shows five cards with Ember pressed and the menu five choices (seven before the two colourful themes went the same day). Last — because it writes the login’s saved theme — Dark from the menu takes the shape away at once (flat menu, no clock, no greeting), Ember brings it back, and a fresh page is still Ember; **that last check needs 0186 applied** (`set_my_theme` refuses the name until then, so the earlier Dark save wins). Screenshots per width and screen, the drop-down, the sub page, the theme menu, the drawer. Run 2026-11-16 against `next start` of a private build (a `next dev` in the shared tree reloads open pages on other sessions’ saves and wedges Playwright): resort 120 of 121, restaurant 120 of 121 — the one failure each time is that last check, because 0186 was not applied. |
| `dashcheck.mjs` | 6 | the control room at 1920/1440/1194/834/412 |
| `board.mjs` | — | prints every dashboard band's top/height; `RAGGED` = misaligned |
| `statflap.mjs` | 3630 | the control room's stat tiles on flaps (2026-11-16), on a temporary `/dine-probe` page that renders `Overview` with made-up numbers inside a stand-in shell (256px rail, the real `main` padding) — no sign-in. 6 themes × 4 sets (resort, restaurant, a busy day, a ₹12 lakh floor) × 1920/1440/1280/1194/834/768/412: no figure wider than its card, one tile height per row within 30–52px, each figure on flaps or in plain type (never both, never neither), cards in a row end level, the page does not spill. `bump` (652 with three sets × three widths × two themes) changes the numbers and checks the flaps shuffle, stop, and read what the screen reader is told; `cal` prints each part's real width in tile-heights beside `figure()`'s estimate |
| `qa/p.mjs` | 45 | Team tests (2027-01-02, 0267) on local staging, a **production build**, one browser: a throwaway master (an owner given a `platform_admins` row, taken back) makes a round and two people; a phone with no login passes, reports with two screenshots, keeps a half-written note over a reload, answers with the line cut (two wait, both arrive); worst first, PDF and Excel, retest then *Found and fixed*; 5 widths × 4 themes, 44px; the public key, a login and a waiter refused on the functions, the links and the screenshots; a closed link; deleting the round empties the bucket. |
| `update-ui.mjs` | 45 | "Update available" (2026-11-27) on a private dev server: a throwaway master (a demo sandbox made master), two notes inserted; `/api/version` answered with another build by `page.route` (and `df-check-update` to ask at once): banner, What's new, Later for the visit (reload after clearing it — the screen keeps it), Update's steps + reload, "Updated" (set `df-updated` only after the reloaded screen has read its own — wait 4 s), 5 widths × 44px, 4 themes; Windows UA `DineFlowDesktop/1.0.0` and Android `#app=android-1.0.1` against newer files; the Store case; App files → What's new publish / remove. Puts back the notes, sandbox and master row by id. Sign in by `button:has-text("Sign in")` — the button has no `type` attribute. `dry197.mjs` 22 rolled back |
| `manual-ui.mjs` | 69 | Manual billing + the keyboard (2026-11-27), on two throwaway demo sandboxes (restaurant, resort; `enabled_modules = null` — the demo is slim and has no Staff). Off: no button, no Custom item, the page says so, F6 nothing. On (ticked by a JS click — the panel scrolls smoothly — saved by Ctrl Enter, audited): F6 → Manual bill, typed by keyboard only, draft kept, an unfinished row refused, F10 → the bill page, Ctrl Enter bills, F8 full cash, F8 paid (poll the database — the cold action compiles), Esc back; chips; the till's F7 Custom item, joined lines, sent; Audit's Typed price; F1, Ctrl K, G E, A, G A, /, F3, ↓, Esc, A, Tables, Audit noOpen, F2; a waiter sees none (Billing sends them to /home); 5 widths without sideways scroll; 4 themes; the resort's G Y → folio → Esc, A, Rooms. Run it on a **production build** (`NEXT_DIST_DIR=.next-build-c5 next build` + `next start -p 3157`): the dev server restarts itself near its memory limit mid-run. `touch198.mjs` 6 — the 44px targets measured with `hasTouch` (pointer: coarse; under a mouse the kit is 40px by design). `dry198.mjs` 47 rolled back |
| `offline199.mjs` | 21 | The line cut in a real browser (2026-11-27, 0199), on a throwaway resort (`enabled_modules = null`, manual billing on): `chromium.launch` with `headless: false, args: ["--headless=new"]` and a **production build** (`next start`); the worker in charge, six screens visited online, then `context.setOffline(true)`: the Manual bill opens from the device, Make bill → `/billing/local?c=`, paid; an expense, a cash out, an **available** room marked dirty (room 101 is occupied in the demo — it has no Dirty), then **66 s on Room status offline with no reload** (it reloaded twice before the useLive fix); a duplicate expense job planted in IndexedDB; online → the outbox empties; in the database: the order dated when typed, one bill numbered on the server and paid, one expense (not two) dated when typed, one cash out, the room dirty at its time; no page errors (it found Room status's #418). `dry199.mjs` 31 rolled back |
| `desk228.mjs` | 25 | The front desk with the line cut (2026-12-12, 0228 / B6b), on a throwaway resort (three stays made through `create_booking` / `check_in` as its owner): a **production build** on a private dist dir, Chrome `headless: false, --headless=new`, `context.setOffline(true)`; offline A checked in from its folio, a ₹300 line on B (Check out & invoice off, still off after a reload with *On this device, not sent yet*), C checked out by UPI through the confirm, a booking from the board's form (*Confirm — kept on this device*, the toast); four jobs in IndexedDB each with a client id and time, none on the server; 20 s later online — the outbox empties and **the database** has each once, dated when typed (`checked_in_at`, the line's `created_at`, `checked_out_at`, the payment, the booking), one UPI payment of the balance, one stay invoice; no page errors. Postgres.js: pass jsonb as `tx.json(obj)` — a stringified object arrives as a JSON string and the guest's name is null |
| `desk228-look.mjs` | 80 | B6b's two folio notes in dark / paper / royal / ember at 1920 / 1440 / 1194 / 834 / 412: a `folio_charge` job written straight into the outbox with `nextTry` an hour away (drawn, never sent); the theme set on the **login** (`user_prefs`) as well as the `df-theme` cookie — the cookie alone loses to the login's saved theme (`settleTheme`) and every page drew dark; one sign-in, `storageState` reused. Both notes show, nothing past the edge, the note 12.0–12.6:1 on its tint blended over the page, the small line 6.1–7.9:1 |
| `music-probe.mjs` | 46 | Music on the TVs (2026-12-13, 0229 / B20), on a throwaway restaurant, a **production build** on a private dist dir: two 6 s WAVs (one sent as `audio/x-wav`) and a PNG uploaded through the page (kind audio, 6000 ms, mime audio/wav); Music mode → New music loop → both songs → save; a song tile offers only *Add to music*; the TV card's Sound → the loop. The TV (`--autoplay-policy=no-user-gesture-required`): plays, Now playing, next song by itself, joins its private line; the Remote: joined, marks the TV's song, pause/play/next/jump each ~150 ms, volume 70 → 50 kept, repeat one holds a song 9 s, each song fetched once, offline plays on, reload resumes at 50; a picture loop + music together. A TV that refuses sound — **headless Chrome plays without a tap whatever the flag**, so `play()` is stubbed to reject `NotAllowedError` until a gesture: the banner, the Remote's notice, one tap → playing, the Remote follows. 4 themes × 5 widths with `?remote=`; touch widths in a `hasTouch` context (the 44 px floors are `pointer: coarse`). Make the picture loop with its own id — the page has already made an empty *Main loop* |
| `walk.mjs` | 242 visits | Every screen in the menu + a fixed list, restaurant and resort (`enabled_modules = null`, manual billing on), 1440 and 412 (touch): status, redirects, page / console errors, failed same-origin requests, error boundaries, sideways scroll, empty main (2026-11-29: 1 issue — a 404 on Tomorrow once, not reproduced). Wait after sign-in, and **retry a load once when it is interrupted** — a page that redirects on the client cascades every later visit otherwise. Run it in the background, never under `timeout`: a cut-off run leaves its two sandboxes (delete by id). `dry200.mjs` 31 rolled back; the reviews' notes are in the full-review memory |
| `csp.mjs` | 18 | The nonce script policy (2026-11-29) on a production build: the header on /login, /, /legal/privacy, /blog, /offline; a new nonce per request; every JS `<script>` on /login carries it; the theme boot ran; `page.addScriptTag` (an injected script) does not run; signed in — dashboard, till, Manual bill, Settings draw, F1, a client navigation; the service worker takes charge; Pulse's queue-QR print window opens with its sheet; **no `Content Security Policy` / `Refused to` console line anywhere** (the walk catches the same on every screen). Chrome `headless: false, --headless=new` |
| `offline.mjs` | 35 | offline Step 2, end to end (2026-11-22). A throwaway demo restaurant (`create_demo_sandbox`, `enabled_modules = null`, removed in `finally`), **`next start` of a private build** behind a small proxy in the script that can drop every connection (the line), headless Chrome through playwright-core (`headless: false` + `--headless=new`; the Edge channel would not start), `window.print` stubbed. (1) signed in, the worker is v23 and `/orders`, `/orders/new`, `/billing/local` are on the device **with every build file their HTML names**; (2) an order online on one table, and the device's copy of the floor (`snap:floor`) has it; (3) the line cut and `setOffline(true)`: the floor opens, the pill says offline, *Take order* opens the till for that table, the order is in the outbox with its dishes and prices, the table shows it with *On this device*, its bill opens provisional, *Add items* adds to it, the bill grows, Full cash → Mark paid, the table is free again; the online table's order opens on the offline bill, takes a dish, is paid by UPI; five jobs wait and the server has none of it; (4) the line back: the outbox empties and **the database** has two orders (the offline one once, on its table, two kitchen tickets each), both billed, two paid bills whose totals are what the device showed, cash and UPI as taken, **consecutive bill numbers**; (5) the line cut with the browser still "online" and Supabase blocked (Wi-Fi with no internet): the app starts offline because the page came from the device, the till opens for the table, the order is kept and goes by itself when the server answers; no script error anywhere. Start the browser **before** the demo is made, and give every wait a timeout — a first version hung on `navigator.serviceWorker.ready` and left a demo behind. Do not pipe its output through `tail`: nothing shows until it ends |
| `offline-look.mjs` | 264 | the offline bill (open and paid) and the floor's *On this device* card in dark / paper / royal / ember at 1920 / 1440 / 1194 / 834 / 412. The device's work is written straight into the outbox as **held** jobs (drawn, never sent), so the pages render online with each theme's cookie and no order reaches the database. Nothing past the edge, the theme is the one asked for, every control at least 44px on the touch widths (Split / Full cash / Full UPI were 40), the total reads, the pill is inside its card and not the same colour as its ground |
| `navarrow.mjs` | 156 | Ember's menu draws an arrow only on a row that opens (2026-11-23). A throwaway demo restaurant and a demo resort, `next start` of a private build, the `df-theme=ember` cookie, `/orders` at 1920 / 1440 / 1280 / 1194: no plain row (31 in a restaurant, 35 in a resort) draws anything in `::after` or carries a chevron; there is exactly one arrow button per row that opens (6 and 7), on the button and not on the link, shown in the open menu and hidden on the icon rail; an open row lists at least two screens; at 1440 the arrow opens a closed row to its screens and closes it again; no sideways scroll. **A closed row's screens are not in the page** — count them only on an open row (the first version counted zero everywhere and blamed the menu) |
| `harness34.mjs` | 309 | the `StatTile` card (2026-11-11) on a **temporary harness page** — `apps/web/app/dine-probe34/page.tsx`, a client page under the `/dine` public prefix so it needs no sign-in and no database, **deleted before the commit** — Tomorrow's 2×2 drivers (one "15%"), a five-across front-desk row (counts, a good and an alert tone, a captionless card, "6/14") and a four-across reports row (three figures up to "₹1,23,45,678.90" and a "92%"), at 1920/1440/1194/834/412 in dark, paper, colour, bright and royal: in every row the number bands and the numbers start on one pixel, the cards end on one pixel, the foot rules sit on one line and the captions end together; nothing past a card, no caption clipped, no sideways scroll; the percentage cards' rule is filled to the value. Shoots the page and a 2× crop of the drivers. **Why a harness:** the master's shipped password was refused on 2026-11-11 (presumably changed, as Master control asks), and a throwaway demo is refused by the auto-mode permission classifier as a write to the shared database; the component is the same code on all twelve screens. |
| `cal.mjs` | 6 | the month grid at 4 widths + an empty month |
| `toolbars.mjs` | 24 | six chip rails × four widths |
| `design-test.mjs` | 21 | the till, the invoice pane, the phone sheet |
| `responsive.mjs` | — | menu/pantry/add-ons dialog at 5 widths |
| `guests-test.mjs` | 17 | the guest sheet; **restores the guest it edits** |
| `legal-shot.mjs` | 18 | the legal pages; public paths make no auth call |
| `dialog-audit.mjs` | 35 | every dialog, 0 with two scrollbars |
| `audit-isolation.mjs` | — | tenant isolation |
| `stale.mjs` | — | what a dead refresh token actually gets |
| `spill.mjs` | — | names the element hanging off the right edge |
| `gest.mjs` | 10 | pull-to-refresh and edge swipes at 412 with real `Input.dispatchTouchEvent` drags: a full pull fetches RSC once and keeps a typed field; a 50px pull, a pull while scrolled, and a browser-tab edge swipe do nothing; in the installed app a left-edge swipe goes back, a right-edge one forward, a 54px or mid-screen swipe stays put. **Chrome cannot emulate `display-mode: standalone`** (`setEmulatedMedia` ignores it) — shim `matchMedia` with `Page.addScriptToEvaluateOnNewDocument`, using `q.includes('standalone')` (a `\s` inside the template string is lost), and print `matchMedia(...).matches` so a false pass is visible |
| `nt.mjs` | 10–11 | notifications: Sign out on the Settings title row (vertical overlap with the h1, 44px, POST); the card's 4 devices and 6 tones all ≥44px; a tone tap plays (counts `createOscillator` via an init script) and saves to `df-notify`; then **inserts a real `reservations` row** and expects the tone, a toast (poll — a toast lives 3.2s), the bell's count, the panel line, the *Sound & alerts* sheet, read-on-close, and on a phone the wordmark → /dashboard. **Deletes the probe reservation in `finally`** (`put back: probe reservation "Probe Notify" removed`). The settings sheet's labels are CSS-uppercased, so match them with `/i`. |
| `logo.mjs` | 15–16 | the logo upload: the URL box is gone; a 6 MB file, an SVG, a GIF and a 64 px PNG are each refused in words with nothing saved; a 1200 px PNG made in the page is shrunk to 512 px WebP and saved (logo_url = the `brand` file, served publicly, < 1 MB); the bucket itself refuses another property's folder, a 1.1 MB file and an SVG sent straight to the Storage API; Replace leaves one file; Remove clears both; at 1440+ the sidebar shows the new logo. **Restores `logo_url` and removes probe files through the Storage API.** |
| `props.mjs` | 8–10 | Settings → General's cards: titles in order (7 for a hotel, 6 for a restaurant), Property details holds only type/name/phone/address, Kitchen only `kds_*`, Rooms & stays the check-in/out and inspection; no sideways scroll; the save bar on screen mid-page, above the bottom nav, not under the Assist button; a Save that edits four cards writes exactly those columns and nothing else (24 columns compared). **Restores all 24 columns.** |
| `diag3.mjs` | every route | `diag2` plus page errors: `Runtime.exceptionThrown`, console errors and any 4xx/5xx document/fetch/script/image, one line per page (`ok` / `ISSUE` + reasons). `CDP` from env so several can run; driven by `sweep2.sh` (one property per call). **Run properties one after another, not in parallel** — every probe signs in as the same master, and `admin_act_as` is per user, so parallel runs switch each other's property and produce false 404s (`/billing/<id>`, `/frontdesk/<id>`). |
| `walls.cjs` | 27 | database security (0084): as a low-role login and as an owner, through `set local role authenticated` + JWT claims in a transaction that is always rolled back — self-promotion, UPI change, free membership, deleting payments/invoices/the property, writing invites, editing bill or invoice totals, low role changing GSTIN, anon calling `box_apply`/`box_export`/`demo_user`/`seed_storefront`, reading `v_low_stock` — all refused; and what the app does (owner Settings/Tax, staff Neighbours, invoice bill-to, `create_invite`, `staff_login_domain`, `network_demand`, `forecast_day`, `session_bundle`, staff list) still works. `DRY=1` applies the migration inside each transaction first. | **Its "void an unpaid bill" case is stale since 0087**, which closed every direct bill update ("a bill can only be changed from the till"): expect it refused. 27 checks, 26 pass on 2026-10-13 after 0095; the one fail is that case.
| `t0085.cjs` | 7 | a box token cannot rewrite another property's menu item but still updates its own; anon and signed-in cannot call the OTA functions, the service role can; one `pay_…` ref cannot settle two bills, cash refs may repeat. |
| `testorder.mjs` | 3 | Channels → Send test order reaches this server's own webhook and records one order; **removes it**. |
| `perf.mjs` / `perf2.mjs` | 26 screens | load speed, laptop and phone (4× CPU, 9 Mbps, 60 ms): server time, DCL, LCP warm and cold, CLS, JS kB; `perf2` also prints FCP and the LCP element — **check that element**: once it was the error screen ("Nothing you entered has been lost"), which reads as a slow page. |
| `five.mjs` | 15 | four phone layouts at 412/834/1440, dark and paper: Neighbours' tabs an even 2×2 ≥44px (chips in one row above); the OTA card checks are superseded by `otalist.mjs` (the cards became a list); Reports' speed tiles equal height with one-line labels; Tax → Returns' stepper bar with the month centred, CSV full width under it, the card-title note under its title, no table for an empty month. Reads only. |
| `otacards.mjs` | 15 (dark) · 12 (paper) | Channels → OTA channels as cards at 1920/1440/1194/1080/834/412 (hotel `manoooo` and resort `Tan Resort`): 3 across at 1920/1440/1194 (a touch iPad's 1042px list), 1 across at 1080/834/412; each row of cards one height; the footer strip edge to edge (left, right and bottom within 1.5px) in 4 equal sections, icon over word under a 26rem card and beside it from 26rem, 44px or more on touch, every icon 15px; no label cut; the name on one line with the Live/Draft chip beside it; the link fields at one height along a row; the link's last 12 characters in view, left of Copy; Copy ≥44px on touch; the field beside the name only on a card from 48rem (1080); nothing past a card; no sideways scroll. Presses Copy ("Copied" on that card only, the clipboard holds the full `https://` link, back to "Copy" after 1.8s) and Sync on a channel with no feed (spins, a toast, no reload: a window marker and the scroll position survive). Paper is forced with the `df-theme` cookie **and** the attribute: ThemeKeeper puts the cookie's theme back. Writes nothing. Supersedes `otalist.mjs`. |
| `taxstrip.mjs` | 19 (dark) | Tax → Calendar, Documents and Returns at 1920/1440/1194/834/412 (hotel `manoooo`: 13 filing cards — 2 filed, 2 overdue, 9 due — and 10 documents): every card ends in its strip, edge to edge (left, right, bottom within 1.5px), equal sections, no label cut, icons 15px, ≥44px on touch; the cards of a row one height; every link section opens a new tab on an http(s) address; nothing past a card; no sideways scroll. At 1194 and 412 it presses *Mark filed* (the date — today — and the ARN open inside the card, the strip reads "Cancel · Save as filed" and stays on the card's foot), then *Cancel* (back to "Mark filed · Open portal"), and *Edit* on a document ("Edit document" with its title filled in) and Escape. Saves nothing. Paper: `PAPER=1`, which sets the `df-theme` cookie and the attribute. |
| `labicons.mjs` | 5 per pass | Labour → Today at 1920/1440/1194/834/412: every card's *Pay* square (and *Punch link* with `PHONE=1`) is exactly the height of *Mark present* / *Mark absent* beside it — 40px with a mouse, 44px on touch — square, with a 20×20 icon centred on a grey fill; the row on one line inside the card; no sideways scroll. `PHONE=1` turns `selfie` on for the property for the run with a direct update and prints `put back: attendance_methods [...] restored to how it was found`. `PAPER=1` for paper. Passes 2026-10-13: hotel 5/5, resort +selfie 5/5, paper 5/5. |
| `fivefix.mjs` | 25 | Five fixes of 2026-10-13, hotel `manoooo`; `PART=labour|audit|folio|admin|select` runs one.
- **Labour, 3 checks** (1194, 412, 1440): every card has its month calendar by default; the *Month calendar* switch hides them all (354px cards become 178px); a reload keeps them hidden; switching it on shows all. Puts `df-labour-cal` back as found.
- **Audit, 5 checks** (1194, 1366, 834, 412, 1440, touch where real): the chips box holds every chip; one arrow tap reaches the end with the last chip fully in view, clear of the arrow; the next tap goes back. The scroll is compared within 1px, since the browser stops at 351.x of 352.
- **Folio, 5 checks** (1920, 1440, 1194, 834, 412): the folio comes out of the printer; the machine fits its column (sides 22px, or 8px in the 344px column at 834), centred on the paper; "Front desk · READY", FOLIO-0024.
- **Master control, 4 checks:** on /admin/testing at 1194 and 834 touch the frame scrolls (overscroll none, html hidden) and the last card is ≤30px off the bottom at the end; at 1440 with a mouse the page scrolls as before; /admin/compliance at 1194 touch has ≥1px to scroll.
- **Selects, 8 checks** (1194, 834, touch), with base-select hidden from JS: New room → Type opens the list exactly the field's width, 6px under it, 44px rows, the chosen one ticked, the field marked open and not focused; a pick sets the field and closes the list; a tap outside closes only the list. Tax → *What is it* runs the screen's onChange.
- **Chrome with a mouse, 1 check:** the styled list opens; `select-picker-1440.png` shows it at the field's width.

Writes nothing. |
| `navline.mjs` | 4 per property | The sidebar's group lines at 1194 and 834 (icon rail, touch) and 1440 and 1920 (full menu). Every `.nav-group` but the last has a 1px `::after`, 36px wide on the rail and 200px in the full menu; the last group has none; there are 23px (rail) or 27px (menu) from a group's last item to the next group. 2026-10-13: hotel 4/4 (5 groups), restaurant 4/4 (4 groups), resort in paper 4/4. `DARK=1` forces dark in the test browser only: the Master login has paper saved (set 11:19 IST 2026-10-13 with the theme button, not by a probe), and `ThemeSync` applies it on every page. |
| `dry95.cjs` | 19 | 0095 dry run in a rolled-back transaction, as two real sign-ins of the master (`set local role authenticated` + `request.jwt.claims` with their `session_id`). A opens manoooo; B opens Tan Resort and goes Back; A stays inside manoooo throughout. The Functions self-test puts each sign-in back. RLS reads follow the sign-in. A call with no session id uses the old row and leaves A alone. Owner, anon and a non-master Open behave as before. A direct write is refused. An ended sign-in's row is tidied on the next Open. Leaves no table behind. |
| `assist49.mjs` | 21 | Assist, the keyless path (2026-10-21), two throwaway demos: the API refuses a stranger (307); the empty panel's two tools and the privacy line, the panel inside the screen at 1440/834/412. **Seeds faults on the demo** (an order open 6 h, an ingredient at −3, a party waiting 3 h) and *Check for problems* finds each as a card with what/Why/Fix and a short line above the cards; *Mark … as left* really sets `walkins.status = 'left'` and the card reads *Fixed*. An owner's PDF chips (13 for a restaurant, no rooms); the Collections PDF downloads (`Page.setDownloadBehavior`), starts `%PDF`, holds the Summary, key figures, Day by day and Bills paid (jsPDF text is uncompressed — grep it, `—` prints as `-`). A resort's "complete documentation about staff, pantry and room details" is one PDF with Staff/Pantry/Rooms & stays tables. With the demo owner's role set to waiter: chips without collections/payroll/staff, and "PDF of collections and salaries" is refused with no PDF — **the role is put back** (`put back: … role restored to owner`). `dropdemos.cjs` after. `sample.mjs` + `seedbills.cjs` make a 7-page sample report from a demo with 72 seeded bills. |
| `roles50.mjs` | 22 | Each login loads its own data (2026-10-21): owner (resort), housekeeper (resort), waiter and chef (restaurant) — the demo owner's role switched and **put back** — on a phone, landing then one screen, **a blank page between logins** (the last login's warm-up loop otherwise lands in the next one's count). Counts every browser→database call: no whole tables copied to the device; `support_unread` for the owner only; the housekeeper's warm-up only /rooms /housekeeping, the waiter's only floor screens; Assist's snapshot (timed, five calls) tells a housekeeper and a chef nothing of money, kitchen or stock even when the panel claims /billing. Then, as an owner, Menu, the till, Customers, Reports, the kiosk (tap *Tap to start*; its welcome is under 200 characters) and, for a resort, Night audit and Reports render with their dishes. `dropdemos.cjs` after. |
| `check51.mjs` | every page | `allaudit.mjs` plus runtime health (2026-10-22): page exceptions, console errors, ≥500 responses and 4xx on documents/own fetches, and the error screen, over every page × 5 widths dark + 1440/412 paper, `KIND=restaurant|resort`, `PORT`. 2026-10-22: 0 error screens; resort 0 runtime errors; restaurant one React #418 on the till (minutes-ago text across a minute — fixed with `suppressHydrationWarning`). Known non-faults it reports: text under the fixed phone bar at 412 (the bar is opaque; pages pad past it), the kitchen order board drawn over the shell, Settings' floating save bar over a card title, the Assist button measured mid-spring. **Never run `dropdemos.cjs` while it runs** — it deletes the sweep's demo and every later cell is a redirect. |
| `flows52.mjs` | 29 | The 2026-10-21 changes driven: Tables + its sheet; Pantry POs 3 across, 4 remembered, Order again (closed POs only — seed one `received`); New dish at 412 with header/footer in view and on top, also scrolled; the phone bar (the capsule since 2026-10-22: 6 items, round ends, 12px off; More opened by `[data-tab=more]`) and More's headings; the till's ADD → stepper and CHOOSE; Pulse: *Seat* opens the picker, a table seats them (`walkins.status = 'seated'`); Orders' `[data-clean]` card; Menu's tools after *More tools*; Reports, Expenses, Payroll, Proof, Pantry tabs; resort Reservations (no Today chip on today; it appears a day ahead), Facilities, Housekeeping (`[data-add-task]`, `[data-hk-done]`), Rooms; no page exceptions. Seeds on the demo only. |
| `back53.mjs` | 24 | Back (2026-10-22): 20 screens × 1920/1440/1194/834/412/360 dark, 1440/412 paper — first in the top bar, inside it, no clash, no overflow, ≥44px on touch, "Back" from `sm`, hidden on home. Behaviour: Menu → Back → Orders → Back → home; Orders → Billing → Orders (menu) → Back → Billing; five Backs walk a trail home; opened straight onto /orders/new → /orders → home, /settings/printers → /settings; after a reload still the screen before; the till has no Back of its own (`:not([data-back])` — the top bar sits inside `main`); a housekeeper's My day has none, Housekeeping → My day. **Retries `create_demo_sandbox`** (it is rate-limited; two runs in a row crashed on it). |
| `online56.mjs` | 16 | Dishes online (0132): owner — the card, the sheet (all dishes), a switch off written to the database, the Off online filter, Turn all on; Menu's photo-corner button off → `online_available = false` and the card says Not online; the website for delivery shows *not online* with no Add, at a table (`?t=`) the same dish adds; a Swiggy order with it warns *Off online*; 412 sheet and rows; a chef puts it back from Menu; a cashier read-only; a supervisor_2 with Online orders switches it. Targets a dish **by its id and the visible card** (`[data-dish=id]` + `offsetParent`) — by name it picked a hidden row or a combo — and polls the database. Role put back. |
| `dialog57.mjs` | 28 | Dialog footers (2026-10-22): seven dialogs (Dishes online filtered to one dish and all, New dish, a PO, a table, New booking, New customer) × 1440/412 × dark/paper — the footer bar (its 14px reach included) clear of what is above it at rest, inside the dialog scrolled to the end and back, 20px off the bottom. |
| `drag58.mjs` | 9 | Drag down to close (2026-10-22), real `Input.dispatchTouchEvent` at 412: a swipe inside New dish scrolls it and the dialog stays put; back down while scrolled scrolls back; a short pull from the top springs back; a long one closes; the grabber dragged down closes; a sideways swipe on Dishes online's chip rail stays open; a tap on a switch inside still switches. 1440: a click outside closes, inside does not. |
| `reload59.mjs` | 16 | Every way of moving stays in the page (2026-10-22): a mark on `window` must survive — phone 412 tab bar (3), More tiles (3), Back; tablet 834 touch rail (4), Back; laptop 1440 menu (4). It caught the tab bar reloading the whole document (13/16 before the fix). |
| `trace60.mjs` | — | A Chrome trace of a phone tab-bar move (412, 4× CPU): main-thread time by style / layout / paint / composite / script, click → screen, and 4 s idle (busy ms and style/paint passes; `IDLEAT=/orders` measures there). Variants switch one cost off by injected CSS (`noblur`, `noanim`, `noshadow`, `nofilter`, `noam`, `nopage`, `notrans`) or delete rules (`nohas`). Noisy on a busy machine — run a variant between two `base` runs. |
| `idle61.mjs` | — | Every animation running on an idle screen (name, properties, FOREVER or not, element) and every repeating timer / rAF loop by caller, per screen. |
| `img62.mjs` | 2 | Image bytes a phone downloads for the till and Menu with the 25 real Wikimedia photos (`photos.json`), cache off, scrolled to the end; every visible photo drew. `BLOCK=1` blocks every smaller thumbnail — each photo must fall back to the stored one. |
| `pill64.mjs` | 43 | The phone bar as a floating capsule (2026-10-22, the owner's picture): 412/390/375/360 dark, 412 paper/colour/bright/royal — 12px off the foot and both sides, round ends, 6 slots (4 sections · More · the avatar), each ≥44×44, named, with no background/border/shadow of its own (the global `.group` card once boxed them), icons only, one pill behind the open section, the avatar → /settings or /me; /orders scrolled to its end clears the capsule; a Kitchen tap moves in place and the pill follows; More opens the sheet. Close-ups `s64/<theme>-412-bar.png`. |
| `staff67.mjs` | 29 | Staff as cards or a data grid (2026-10-22); the department rail from md — one row, 36px chips with a mouse and 44 on touch, the next arrow slides it and a back arrow appears, the phone keeps its row, read-only on manoooo as its General Manager (from `staff-logins.txt`; signed out after): the default — the grid at 1920/1440/1194/834 (touch), the cards at 412, the switch lit to match, search ≥200px, no sideways scroll; 11 rows under job bands whose counts add up; Group by job off; sort by name both ways; a department chip and the search filter the grid; a row click and Enter open the person (card with its facts panel, Today, Can open); the card's Access closes the details and opens Access (nothing saved); Cards at 1440 kept after a reload; Table on a phone scrolls inside itself. **Probe trap:** the app scrolls smoothly — scroll with `behavior: 'instant'` and wait before reading a target's position, or the press lands on whatever slid under it. |
| `shots68.mjs` | 30 | Three phone areas the owner marked (2026-10-22), manoooo as its General Manager, read only, signed out after; dark and paper at 412/375/360, and 834/1440 to prove iPad and desktop unchanged: Orders' cleaning card (the phone who row, the time pill whole, the move's words not trimmed, a solid frame; dashed and one line from md), the Tables filters (one row, 44px chips, the zone pill; the old chips from md), Pulse (one card with Join by QR inside, no figure clipped; the tiles and the header button from md); no sideways scroll anywhere. |
| `twosign.mjs` | 10 | The same on the running app: the browser's sign-in opens manoooo. A second sign-in of the account opens Tan Resort, then goes Back. The browser taps /rooms, /housekeeping, /labour, /frontdesk, /orders and /tax and reloads; every time it lands where it tapped, with the banner still "viewing manoooo". Steps both out with their own tokens and signs both out. |
| `openback.mjs` | 6 | Open on the manoooo row → `/dashboard` inside it, then Back to Master control → `/admin` and out; three rounds at 1194 touch, ~1.5 s each way. |
| `dry96.cjs` | 26 | 0096 in a rolled-back transaction, each caller played by role + JWT claims:
- A housekeeping login raises; manoooo's owner sees it; Tan Resort's owner sees nothing and cannot answer.
- Master control lists it (unread, badge) and replies, which moves it to waiting and stamps the first response; an internal note is added.
- The raiser sees the reply, not the note, and the unread count goes 1 → 0 once opened. Their answer reopens it.
- A screenshot attaches in its own folder; another folder or property is refused.
- Sorted, rated 5, access taken back. The owner cannot rate. Privacy is due in 15 days.
- A direct update and anon are refused; the eleventh request in an hour is refused.
- Leaves no table or bucket behind. |
| `dry97.cjs` | 4 | 0097: Master control takes a screenshot off a message (the thread says so), the property cannot, a wrong path is refused, the delete policy is masters-only. |
| `supportflow.mjs` | 14 | Help & support end to end at 1194 (and 1440, 412, 834):
- **Raise:** the form (3 contacts, 6 kinds, side by side); filled with a screenshot via `DOM.setFileInputFiles` → *Sent*, the screenshot loaded; stored with the device and the file in its folder.
- **Master control:** the badge, 8 counters and the row marked unread; the full request (consent "allowed", where they were, 4 quick replies); a reply (→ waiting, an event) and an internal note.
- **The property:** "1 new reply" and a list mark; the thread shows the reply, not the note; opened, the badge clears; *This is sorted*, rated 5.
- **Master control again:** the rating; removing the screenshot deletes the file. Phone and iPad upright: two tabs, kinds 2 / 3 across.
- **Clean-up:** deletes the request, its messages, its admin_log lines and the file, and restarts the numbering if no other request exists.

`DARK=1` forces dark (the master login has paper saved). Passes 2026-10-13: paper 14/14, dark 14/14. |
| `dry98.cjs` | 63 dry · 57 live | 0098, all in ONE transaction that is always rolled back, each case in its own savepoint as the role + JWT claims PostgREST would use (`DRY=1` applies the migration first; without it, the live database as it is — before 0098, 33 cases showed OPEN). Property A = a hotel with tables, dishes and a housekeeping login; B = a resort with a guest in house; throwaway waiter/cashier logins made inside the savepoint. **Stranger:** `accept_online_order_for`, `next_number`, `sweep_expired_demos`, `dine_review`, `quote_wait(2, property)` → *permission denied*; a direct table insert refused; the definer functions anon may run are exactly the public list + RLS helpers (28). **Across properties:** B posts A's open order to its in-house guest → *order not found or already settled*; place_order / reservation_set on another's table → *table not found*; create_booking another's room / guest → *room / guest not found*; set_rate_inventory another's room type → *room type not found*; staff_login_domain → *not your property*; direct rows on another's room / dish / room type → *belongs to another property*; the 68 FKs covered by 38 triggers. **Codes:** one wrong password-change code leaves attempts = 1; five wrong reset codes, then the right one refused. **Secrets:** staff `select box_token` denied; session payload without it; the owner still reads the other columns; temp password / code shapes; 12-hex invite; `master_password_is_default`. **Walls:** housekeeping cannot reprice, add a 100% offer, move printers or add a channel, can add a dish from Scan; a cashier can map a dish, not reprice it. **Still works:** orders by owner and waiter, the resort's own booking and rates, `quote_wait(2)`, Staff's login domain, session_bundle, the master's demo sweep and menu inside a property, a table order by a guest (accept inside), the 11th order an hour from one number refused, the 4th queue join, the 11th track miss, the storefront, a room booking on /book (it had failed for everyone), the 4th booking a day, a 60-night stay refused, "Try a demo" with 16 dishes, the sign-in gate (10 failures close that id only; strangers cannot call it), the lockout scrambling once. **Grants:** signed-in lost only `dine_review`, `next_number`, `quote_wait(int,uuid)`, `accept_online_order_for`. Count rows with `reset role` — RLS hides `password_otps` and a demo's dishes from the API roles (both were probe bugs on the first run). |
| `dry99s.cjs` | 8 | 0099 as the master, rolled back: an existing sample owner on the old shared password is scrambled; `install_sample_estate` builds six properties (102 dishes, 4 145 bills, nothing across properties) with 0098's triggers in place; five new owners each get their own generated password that signs in; the existing login keeps its own (null). |
| `dry99.cjs` | 10 | `0121_after_deploy_secrets.sql` (was `pending/`) on top of 0098 (`LIVE99=1` once 0098 is live): the owner cannot select either channel's `api_key`, `select *` is refused (why it waits for the deploy), the new Channels columns read, saving and writing a new key still work, a session cannot call `request_password_otp`, the service role can call `request_password_otp_for`, the OTA sync still lists feeds. |
| `selftest98.cjs` | 19 + db | the app's own self-test as the master, before and with 0098: `selftest_functions` 19/19 both; `selftest_db` — no table without RLS (88 with `rate_hits`), no bare policy, nothing missing. |
| `sec98.mjs` | 9 per run | at 1440 paper, 1194 dark, 834 and 412 paper: Master control's default-password notice (44px button, no sideways scroll; stacked on a phone), every property's code under its name (the swapped `access`/`boxes` reads), the password sheet does not print the shipped password; `/channels` and `/online-orders` inside manoooo carry no partner `api_key` (only `has_api_key` — match `[^_]api_key`, or `has_api_key` reads as a leak). |
| `throttle.mjs` | 2 | the sign-in form signed out with a made-up id: ten wrong passwords, then the eleventh *Too many sign-in attempts*. **Needs `SUPABASE_SERVICE_ROLE_KEY` on the server** — the form skips the gate without it, and this machine's `.env.local` has none, so locally the eleventh is still "Invalid login credentials" (the gate itself is proven in `dry98.cjs`). `throttleclean.cjs` removes its counter rows. |

| `dry100.cjs` | 27 | 0100 in one rolled-back transaction as manoooo's owner (or anon): a 2-night ₹4,000 stay with ₹1,000 off — folio ₹7,350, check-out, invoice ₹7,350 "paid", tax on the discounted room, the folio after check-out (paid, balance 0, payments not discounts); the same with a posted order and a ₹1,000 extra (folio = invoice, lines' GST = CGST + SGST); no GSTIN (no tax row, no GST, no rate); a dining bill with 10% off and 5% service charge (header adds up, lines' GST and taxable = the bill's, a service-charge line); −10% discount, a voided bill's payment, staff resetting `counters`, room GST default; a lapsed property's table order, queue, room booking, storefront and discovery; photo credits; "Push" says not sent. Without DRY the same cases show today's functions — 11 of them failed before 0100. Dishes sit under `menu`, not `categories` (a probe bug on the first run). |
| `dry101.cjs` | 4 | `queue_place`: a stranger gets a listed live place's name; an unknown slug, an unlisted place and a lapsed one get nothing. |
| `fullsweep.mjs` | 775 visits | every app screen at 1920/1440/1194/834/412 for a hotel (dark, + Master control + every public page signed out), a resort (paper) and a throwaway demo restaurant (deleted after by `dropdemo.cjs`): error card, not found, sideways scroll, past the edge, script errors, where it landed. One error card: a session check that hit the 8 s statement timeout while three sweeps ran at once — a capacity signal, not a code fault. Uses `headp.mjs` (`CDP`, `PROFDIR` from the environment, so sweeps run side by side). |
| `ready100.mjs` | 12 | Online orders' reject dialog (Keep it leaves the order; a reason rejects it and the aggregator's note and fee survive — it creates one online order and deletes it), the bill's service charge and an 18% tax summary on Tan Resort, an invoice renders, storefront photo credits, the queue's privacy line, the Contact page, Channels' sync wording, Settings' labels tied to fields, the toast live region. |
| `scan84.mjs` | 80 | The Scan console (2026-11-11): two throwaway demos made with `create_demo_sandbox` (restaurant dark at 1920/1440/1194/834/412; resort in paper, colour, bright and royal at 1440 and a touch width), `enabled_modules = null` so Scan is on (a demo's list leaves it out): no sideways scroll; 3 modes for a restaurant and 4 with Room, 44px on touch (40 with a mouse); the code button 44/40; 4 or 5 lanes at 44px with nothing cut; on the phone the code field on its own full-width line; the stage dark in every theme; the code input draws no box of its own; picking *Vegetable / product* turns `--hue` orange; *Open camera* on Chrome's fake camera (`--use-fake-device-for-media-capture`) → `data-mode=camera`, the Live tag and the sweep, Close → idle; typing room 101 on the resort opens the room card, the hue blue, the stage a band under 300px reading "Room"; reduced motion: nothing on the stage animates. **Removes both demos in `finally` by direct SQL** (`sweep_expired_demos` is master-only since 0098). |
| `public.mjs` | 9 | every public page as a stranger, by content not just by load: discovery lists the place, the menu has prices, the table and room booking forms, the queue's join form (it said "not taking a queue" to everyone, live too) with its privacy line, a pay link, privacy, sign-in. |

> **The probes sign in as `master@dineflow.in` with the password 0011 shipped with** (`head.mjs`'s
> `token()`). Once the owner changes that password — Master control asks them to — `token()` needs the
> new one from the owner, or a session minted with the service role; never write it into a file in
> the repo.
| `staffrow.mjs` | 26 (hotel) · 16 (restaurant) | Staff rows at 1920/1440/1194/834/412, dark and paper, on a hotel (`manoooo`) and a restaurant with Staff enabled (`Tanvi's` — `Demo Restaurant` has no Staff module and redirects to /dashboard): avatar, name and buttons centred on one line; the chips under the name, 28px, one ink colour, inside the row; at most two lines at 412; buttons 40×40 with a mouse, 44 on touch, both square on a phone; no sideways scroll. Reads only. |
| `rails.mjs` | 51 (hotel) · 19 (Demo Restaurant) | every `Rail` at 1920/1440/1194/834/412, dark and paper — Rooms by state (hotel/resort), Order line, Categories, Goes well with (taps "One more Appam with stew" on screen only; nothing is sent): an arrow exactly when something is past the edge, 40×40 with a mouse and 44×44 on touch, centred on the items, opacity .8; taps until the end show everything with the last item clear of the arrow, which turns to "Back to the start"; one more tap returns to 0. Order line cards: one height, meta on one line, chip inside, `data-steps` matching the state, ready ones washed green. Reads only. |
| `kpr.mjs` | 9 | the order page's kitchen printers at 1920/1440/1194/834/412, dark and paper, hotel and restaurant: as many printers as tickets (`[data-unit]`), each slot's left/right equal to its paper's, the paper tucked 4px under its machine, no torn tops, the machine painted above the paper (hit-tested only where the machine is clear of the floating top bar and the bottom nav), one column on a phone and two from `sm`, no sideways scroll; the two-ticket case takes one line of the order off its KOT for the run (an UPDATE of `kot_id` only, which no trigger watches) and **puts it back**; the kitchen board's tickets all torn, no machine. |
| `clock.mjs` | 26 | the Control room's analog clock at 1920/1440/1194/834/412, dark and paper, hotel and restaurant, plus reduced motion at 412 and 1440: 64px on a phone and 76 from `md`; 12 hour bars and 48 dots; each hand's computed angle against the time in India (hour ±1°, minute ±1.5°, second ±12°) and the `aria-label` time; the second hand moves 6–18° in two seconds — **also under `prefers-reduced-motion`**, where a CSS-animated hand would stand still; the weekday and date beside it, clear of the property name; face and ring different colours; no sideways scroll. Reads only. Its date regex lives in plain Node code — single backslashes, not the doubled ones a page-side template string needs. |
| `deck.mjs` | 23 | the frame scroller at 1194/1180/834 with touch (and 1440 mouse, 412 phone unchanged), dark and paper, hotel (Tomorrow, Rooms dialog) and restaurant (Reports, Menu → Add-ons): the frame scrolls with overscroll none and the page is the screen's height; at the bottom the card ends 12px above the edge and `window.scrollY` stays 0; top bar and rail stay stuck; a sidebar tap opens the next page at 0; back lands where you were; pull to refresh at the top only; a dialog freezes the frame and closing frees it at the same place. **On an iPad-size touch screen a probe must scroll `body .deck`, not the window** — `window.scrollTo` does nothing there; `scrollIntoView` still works. |
| `hk.mjs` | 31 | Housekeeping's wide room card at 1920/1440/1194/834/820 (and the phone card at 412), dark and paper, every floor open, with rooms 102 → inspected and 106 → pickup for the run (`condition` and `condition_at` only; **puts them back**): 4 columns at 1920, 3 below; every card one height; the actions as small pills in one row, 30px to the eye, and a press 5px above, 5px below and 1px beside each still lands on it (a 44px target); every pill's word inside its pill (measured on the text node — the `::before` widens `scrollWidth`) and inside the card; at most one filled pill; icons only on ≥15rem cards; the condition pills distinct; no sideways scroll. `dock.mjs` covers only the phone card (390, 600). |
| `joinqr.mjs` | 15 | Pulse's Join by QR card at 1920/1440/1194/834/412, dark and paper, on a listed property (`manoooo`; `Demo Restaurant` is not listed and shows the off state): a loaded 148px PNG code on white for the queue link; nothing past the card, no sideways scroll; Print poster (with `window.open` stubbed) writes a sign holding the code image, the property name and "Join the queue". |
| `till.mjs` | 16 | the till scrolled 700px at 1920/1440/1194/1180 (and 834/412 unpinned), paper and dark, hotel and restaurant: the ticket rail starts 12px under the top bar, its Dine in button answers a tap there, Send to kitchen stays on screen; the title-and-search row stays under the bar and the category chips never behind it; no sideways scroll. **`design-test.mjs` has 6 stale checks** (the invoices month strip, row pane and phone sheet from before 1bdcb74; the till "plus has not moved", which Goes well with now moves) — they fail with and without the sticky change. |
| `note.mjs` | 16 | the till's Cooking request at 1440/1194/834/412 (phone via Review), paper and dark: the dialog opens on screen with the note focused, 8 quick chips, 200 max; chips add ("No onion · Jain") and take away; Done closes it and the chip shows the note; Clear empties it. Nothing is sent. |
| `invdlg.mjs` | 20 | Invoices at 1920/1440/1180/834/412, paper and dark: a tap on an invoice row (`tr[aria-label^="Open INV"]` — **not** `tbody tr`, the month chart has a hidden table first) opens the pane from 1280 and a dialog below, for that invoice; the headline matches the Total line; charge lines present; Open invoice and Print are real buttons ≥44px on touch; nothing past the edge; the dialog on screen. |
| `speed.mjs` | 20 | Reports (30 days) at 1920/1440/1194/834/412, paper and dark, on `manoooo` (`Tanvi's` has no tickets and shows the sentence; `Demo Restaurant` no longer exists): Speed of service's three tiles one height with every label and figure whole; the chart beside them only on a ≥52rem card, otherwise under them at full width; On target has its bar; nothing past the card; the four Rooms tiles whole. |
| `sweep.mjs` | every page × press | **The whole app, with writes blocked.** Every in-app route (41 on the hotel incl. one order, bill, invoice and stay page; 37 on a resort and a restaurant) at 1920/1440/1194/834/412: uncaught errors, 5xx / 404 documents, sideways scroll. Then at 1194 and 412 with touch, every visible button, tab, radio and summary in `main` is pressed (the Master banner skipped — its form submit reloads the page) and every in-app link fetched: a press that throws, a dialog that does not fit or will not close (Escape, then its close button), an error page. **Writes are blocked in the browser**: CDP `Fetch` fails every non-GET request except auth, and every `/api/` request (the OTA sync is a GET that writes); `confirm` returns false; print/open/alert do nothing. `snap.cjs` fingerprints 20 tables before and after — unchanged. `MODE=load|click|all`, `ROUTES=/a,/b` (set `MSYS_NO_PATHCONV=1` in Git Bash), `CW=` one width, `VERBOSE=1`. 2026-10-11: 279 loads clean; 1,615 presses / 192 dialogs → 5 issues (two shares, the clipboard, two file inputs), fixed; re-run clean. |
| `att.mjs` | 21 | attendance in the app, on `manoooo` (server on 3142, built): Settings → Attendance shows 4 ways with switches for the owner; turning on fingerprint + selfie, "Use this device's location" (CDP `Browser.grantPermissions` + `Emulation.setGeolocationOverride`) and 100 m saves through `set_attendance_settings`; fits at 1920/1194/834/412 with no button under 40px (a switch counts its 7px `::before`); Labour *Mark present* writes `method_in = manual` through `labour_mark` and *Mark absent* removes it; every card has a 44px punch link whose sheet holds the QR and `/attend/<token>`; Manual off hides the buttons **and** `labour_mark` refuses; `/attend/<token>` opens with no session (here: the no-service-key message); Staff → *Attendance today* Present / Undo through `staff_mark`, fits at 4 widths; `/scan?code=df:staff:<code>` punches IN by QR. **Restores the settings and deletes every attendance row and punch it made** (direct SQL via `packages/db/.env`, since the API refuses those deletes). Without a service key it cannot run a fingerprint or selfie punch end to end — with one, add a `WebAuthn.addVirtualAuthenticator` (ctap2, internal, `isUserVerified`) on `localhost` and `DOM.setFileInputFiles` after `Page.fileChooserOpened`. |
| `wa.mjs` | 5 | the fingerprint ceremony exactly as `lib/attendance.ts` runs it, with no database: a tiny server on `localhost:3177` using `@simplewebauthn/server` with the same options, the browser bundle, and Chrome's virtual platform authenticator — registration verifies; the public key stored as base64url text and read back verifies an assertion; a second punch verifies with a rising counter; a replayed assertion is refused; the haversine distance (0.045° = 5004 m). |
| `dry87.cjs` | 33 | migration 0087 inside a rolled-back transaction (`as(uid, …)` sets JWT claims + `set local role authenticated` in a savepoint): direct order/line cancel and bill void refused for an owner; a kitchen bump still direct; `cancel_line` needs a reason, a housekeeping login may cancel a pending dish but not one the kitchen started; `cancel_order` role + reason, exactly one audit row; `generate_bill` with a discount → `discount.give`; `void_bill` role/reason/unpaid-only, order reopened, `bill.void` row; `cash_move` role, `shift_expected.cash_drawer = cash + in − out`, `shift_close` variance against it and its summary; `close_day` on a synthetic bill paid 400 cash + 600 UPI → 1000 (was 2000); `menu.price`, `settings.change` (changed keys only), `staff.access` rows; RLS (owner reads, housekeeping 0; insert and delete refused); `menu_engineering` (classes, plate-cost arithmetic), `exceptions_summary`, `day_compare` shapes; a low role refused the margin RPC. |
| `newmenu.mjs` | 36 (hotel) · 29 (restaurant) | the New menu in the browser (server on 3142, built): the sidebar group and the More sheet; Intelligence (4 tiles, briefing lines, a row per active dish, the Dog chip filters), Cash & controls (a ₹120 "Petty expense" cash out through the form, shown in the list and the tile), an order built by SQL: a dish cancelled through the `ReasonDialog` (5 chips, confirm off until a reason), then the whole order; a bill raised and voided with "Wrong table" — the order open again; the Audit trail (today) holding cash.out, line.cancel, order.cancel, bill.void, the Orders chip, the search; every screen at 1920/1440/1194/834/412 with no sideways scroll, nothing past a card and no button under 40px on touch; the scoreboard 4 across (2 × 2 under 900) with one cell height and the period control full width under 640; the audit filter bar one row from 1024 (three under, search and period full width on a phone) with the six kinds on one line. **Deletes the probe's orders, lines, bill, cash movement and audit rows in `finally`** (direct SQL — the API refuses those deletes by design). |
| `dry88.cjs` | 5 | 0088 rolled back: `dine_storefront` carries `image_url`, the rest of the payload unchanged, the `menu` bucket's limits, its four policies, anon still executes the storefront. |
| `photos.mjs` | 14 | dish photos on `manoooo` (server on 3142): a card's photo strip opens the sheet, Wikimedia photos load (≥3) and a tap saves one with its credit and source; the new-dish form picks the Masala dosa photo by itself as the name is typed, the picker fits at 834/412 (4 square photos a row) and closing saves nothing; *Find photos* fills the dishes without one; each card carries a 64–72px square photo (or its dashed placeholder) beside the name, cards in a row one height, at 1920/1194/834/412, none broken; the storefront at 412 shows the photos with no sideways scroll. **Restores every dish's photo fields as found.** Needs the internet (Wikipedia/Commons). |
| `cam.mjs` | 7 | *Take a photo* on a dish (Chrome with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`, `Browser.grantPermissions videoCapture`): at 1440 the live preview opens with frames, *Capture* uploads to the `menu` bucket and saves it, the preview closes; at 412 a **real tap** (`Input.dispatchTouchEvent` — a `Runtime.evaluate` click opens no chooser) opens the `capture="environment"` input, the file is shrunk to WebP and saved; the two buttons share a row at 44px. **Restores the dish's photo and deletes the test uploads through the Storage API.** Make sure no older `next start` holds 3142 — a stale one answered a whole run once. |
| `tillnew.mjs` | 13 | the till for order takers on `manoooo` with photos borrowed through *Find photos* (restored after): dishes are 64px rows (tallest ≤ 84px, photos 40px — was 286px), 10 on a 1440 screen, "/" focuses the search, "cb" puts Chicken biryani first and **Enter** adds it and clears the box, "but" finds both butters, Popular shows ≤ 12, Request opens a sheet whose chips toggle ("Less spicy · Jain" → "Jain") and Done leaves the line ≤ 120px with the request under the name, Ctrl+Enter sends (a dine-in with no table asks for one), 1920/1194/834/412 no sideways scroll. **Places no order.** Read the ticket from the aside that says *Order details* — the first `aside` is the sidebar. |
| `pw/ipadapp143.mjs` | 19 | The installed iPad app under its status bar (2026-10-25). WebKit as an iPad (1194×834, 834×1194, touch); "installed" stood in by `navigator.standalone = true` before the page runs (lib/splash.ts then sets `html[data-app]`), the status bar by `--sat: 24px` and a painted 24px band with the clock. The frame from 24 to the bottom of the screen, the card under the status bar and — with the page's content hidden — one frame less 23px tall, ending 11px above the bottom; the sidebar filling the frame; the top bar below the status bar at rest and pinned right under it once scrolled; the rail look's drawer from 24 to the bottom; a browser tab on the iPad and an installed phone unchanged. A real iPad's status bar cannot be emulated: this checks the geometry the inset feeds. |
| `pw/views143.mjs` + `pw/estate143.mjs` | 90 + 13 | The 2026-10-25 ViewSwitch-everywhere round. A demo restaurant and a demo resort (an invoice, a guest and a labourer seeded so each list is a list — an empty one shows its empty card and no switch; a second run reuses the demos, since creation is rate limited). Orders, Staff, Menu, Invoices, Wages, Guests and Pantry at 412 and 1194: the switch lights the screen's own default for the width with nothing pinned, that view shown and the other hidden, a tap shows the other, nothing past the right edge (scroll tracks — `.toolbar-group`, `.chip-rail`, `.overflow-x-auto` — excepted), a reload goes back, the pin survives a reload and sets `df-view:<key>`; the old `df-orders-view` and `df-staff-layout` read as pinned. **estate143** does Master control the same way on the bundled AdminClient (admin93), with `df-estate-view`. WebKit. |
| `pw/testing142.mjs` + `t142/run-route.mjs` | 33 | The 2026-10-25 Testing upgrade (0142). **run-route.mjs** bundles the real `/api/admin/selftest` route for node with only the Supabase server client and NextResponse stood in: every database call is the master's, inside a transaction that is rolled back, and the run is not written to selftest_runs. It runs all eleven server suites against a running app (169 checks; Speed's /admin is a 307 there — no master cookie). **testing142.mjs** serves the real TestingClient (t142/ui, bundled) with those real results at /__testing in the app's CSS: five area tiles with scores, twelve grouped suites, every issue in Needs attention with its fix, New and Fixed against a made-up run before, Find a check, an area tile opening its suite filtered, Copy report (19 issues each with its fix), JSON, a 177 KB PDF, Re-run issues, the Screens suite run for real in frames (15 at 412/834/1280 plus links), and five widths × five themes with nothing past the edge. WebKit. |
| `pw/design141.mjs` | 34 | The 2026-10-24 iPad design round. A demo restaurant with its open orders cancelled and its jobs, expenses and labourers deleted, so the owner's empty screens show. At 1194×834 Royal classic: Orders' empty floor with Parcel and Phone order; the till's Parcel and Delivery panel (Send to kitchen inside the screen and the panel, the time one row, packing one row, "Customer name" measured against its field, four dishes added and Send still on screen); Phone order's Call (off before ten digits, `tel:+91…` in the field and on the card); Categories (icons, Rename on every row, Add inside one field, a rename saved and put back); `Empty` on Expenses, Labour and Invoices drawing the icon and no ◌; Cleaning's four flap tiles (86px) and icon columns; Work's empty columns; Work records' range control (1 day, then 7) and five flap tiles; Labour's QR labels. At 412×915 the phone's old forms on each. No sideways scroll on eight screens at 1920 royal, 1440 dark, 834 colour, 1194 paper and bright. WebKit, one browser. Two runs each had one shared-database timeout; the third was 34/34. |
| `pw/conn140.mjs` | 38 | The 2026-10-24 Connections round: a demo restaurant (its `enabled_modules` nulled first — the sandbox ships without Online orders), a manager and a rider made with `demo_user()`. Connections' blocks and health strip; Swiggy connected (or the seeded one used) with its webhook and Copy; Test order → Online orders → Accept → Cooking tab → Food ready → **Send out** (the staff rider chip, 25 min) → two links with two WhatsApp buttons → the customer's page before pickup (ready, rider named, no position) → the rider's page (the drop, *Paid online*, Navigate; Share my location with a mocked GPS → "Sent"; Picked up) → the customer's page (on the way, the map, Call) → Delivered → the customer's page (delivered, map gone). Reports: 10 departments for a restaurant, Income · Outgoings · Net, the charts (or their empty states), Sales open, Sales → Excel (one sheet) and PDF, Export all → Excel (20 sheets) and PDF, a chip opens Expenses. Staff → Access: the two switches on the manager, Reports switched on and saved. The manager: opens Reports, is sent away from Connections, has no Connections row. A demo resort: the Room booking sites block, Booking.com connected with the calendar link, 13 departments. WebKit, one browser, paced. |
| `pwa.mjs` | 11 | installing: Chrome's own `Page.getInstallabilityErrors` empty on `/get` and `/dashboard`, the manifest and the apple-* tags in `<head>`, the service worker `active` (Chrome's `ServiceWorker.workerErrorReported` is how the CacheStorage failure was found); the manifest's id, standalone, 4 shortcuts and maskable icon; the sidebar's Install entry → `/get`; `/get` with the browser's offer swallowed (as real Safari) under an Android, iPhone, iPad (MacIntel + touch) and Windows Edge user agent shows that device's steps and never "Not published yet"; with the offer, Android and Windows get the one-tap button; the More sheet's Install entry ≥44px. |
| `install-probe.mjs` | 54 | installing (part 5 uses the top bar's install button since the sidebar's Install row went, 2026-10-13), on every kind of device (server on 3143, built; signs in with a throwaway Try-Demo restaurant and deletes it after). (1) Chrome's own verdict: `Page.getInstallabilityErrors` and the manifest's errors empty on `/get` and `/login`; a description for restaurants and hotels, 3 wide + 3 narrow screenshots each loading at its declared size, `related_applications`; the `<head>` catcher. (2) `/get` under 19 user agents with the browser's offer swallowed: iPhone Safari, Chrome, Edge and Firefox (the drawn steps, the first screen per browser), Chrome on iOS 16.1 (→ Safari), inside Instagram on an iPhone (→ Open in Safari + Copy), an iPad that says Macintosh with 5 touch points, Mac Safari (Add to Dock) and Firefox, Windows Edge and Chrome (their menus) and Firefox (`microsoft-edge:` + the address), Android Chrome, Samsung Internet and Firefox, inside Instagram (`; wv)`) and UC (`intent://…package=com.android.chrome…browser_fallback_url…`), Linux Firefox, a Chromebook — each with nothing sideways and 44px targets; then every ringed target and its label inside the drawing, 4 steps × Safari, Chrome, Edge, iPad (the `animate-ping` ring is left out — it grows to twice its size on purpose — and the step is read by `[data-step-screen="n"]`, not the first one, which may be the one leaving). (3) Headless Chrome's real offer → the one big button at 1440 and 412; pressed, with a stand-in answering *accepted* → the browser's prompt ran once, "Installed on this phone", `df-app`; a later tab says so, *Install again* → the menu; a fresh offer clears the note; `navigator.standalone` → "You're in the app". (4) The sign-in row: Android 48px (no offer → the sheet; with the offer → one tap, no sheet), iPhone, PC. (5) The top bar's button on an iPhone (the drawn steps, nothing covering them), the sidebar on Mac Safari (the sheet in place) and on Windows Chrome with the offer (one click, no sheet), Settings. (6) `/get` dark and paper at 1920/1440/1194/834/412 — 1440, 1194 and 834 with the offer swallowed (Edge before its offer; an iPad's Safari never offers, though headless Chrome does under any user agent). `/get` hands out `NEXT_PUBLIC_CLOUD_URL` when `.env.local` sets it (it does), so the Edge/Chrome links are checked against that, not 127.0.0.1. Run one part: `node install-probe.mjs manifest|get|oneTap|signin|app|widths`. |
| `manifest-shots.mjs` | — | retakes the manifest's six screenshots into `apps/web/public/screenshots/` (server on 3143): two Try-Demo properties (a restaurant and a resort), dark theme, 1440×900 and 412×915 at 2×, the till with a few dishes picked; `dropdemos.cjs` deletes both after (it refuses anything that is not a demo sandbox). **Rebuild after** — `next start` serves only the `public/` files that were there at build time. Look at every image before keeping it: they are public. |
| `perfx.mjs` | — | how fast it answers a person, on a throwaway Try-Demo property (`dropdemos.cjs` deletes it — and never empty `demo_ids.txt` before that reports 0 left): `nav` (a menu tap → the new screen, first visit and again, plus *fully on screen*: the page card at opacity ≥ .95 and in place), `taps` (the browser's Event Timing — INP — for buttons that only change the screen), `actions` (Send to kitchen → the order's screen, with every page and action request), `idle` (long tasks while a live screen sits 20 s), `load` (server time, FCP, JS per screen). `node perfx.mjs <parts> restaurant|resort laptop|phone [base]`; `HOVER=150` (the mouse rests before the click) and `TAPMS=90` (a finger is down) for human timing; `NOINTENT=1` turns IntentPrefetch off (the page sees Save-Data) for an A/B on one build; works against the live site too. Scroll with `behavior: 'instant'` — the app scrolls smoothly, and a rectangle read straight after `scrollIntoView` is still the old one. |
| `actcheck.mjs` | 5 | the buttons that lost `router.refresh()`: an order from the till, a dish cancelled (the order's realtime listener may add one refresh), Generate bill and Mark paid (cash), a ₹10 cash move in Controls (use the *visible* form — Controls renders one per layout) — each screen changes from the action's answer with one action request and no page request. |
| `sweep84.mjs` | ~640 loads | the whole app before a demo (2026-11-29): `create_demo_sandbox` resort + restaurant made in Node with `@supabase/ssr`'s `createServerClient` (its `setAll` hands back the exact auth cookies for CDP), `enabled_modules = null`, every `app/(app)` route + one order / bill / invoice / booking / help page, 1920 / 1440 / 1194 / 834 / 412, a production build on its own distDir and port; **iPad widths need `mobile: true` + touch or `pointer: coarse` never matches**. Flags: error card, console, HTTP ≥ 400, sideways scroll, spill outside a scroller, text over text (visible part only), blank bands, empty panels, tail, touch < 44. Deletes both demos by id in `finally`. design-system.md has what it found. |
| `upd84.mjs` | 19 | Master control → Updates (2026-11-30) on a temporary `/dine-upd84` page rendering the real `UpdatesClient` with sample states (`?s=on|off|none|error|job`) — no sign-in, no database, no Vercel: the three cards, Update asks first and a non-master's refusal shows on the page (Master control has no ToastProvider — the probe caught a silent toast), Revert asks and Cancel does nothing, the four other states, 1194 / 834 / 412 × ember / royal / paper / dark with every button 44 and nothing sideways. The logic is `lib/release/*.test.ts`. |
| `motioncheck.mjs` | 10 | every screen reached by a tap ends fully drawn — opacity 1, no transform, nothing faded or blurred, nothing sideways — restaurant (dark) and resort (paper) at 1920 / 1440 / 1194 / 834 / 412, screenshots. |
| `navfoot.mjs` | 18 | the sidebar after Settings and Help & support became the menu's last group: restaurant (dark) and resort (paper), as the demo owner and as the master acting as the demo (steps out and ends its sign-in), at 1920 / 1440 / 1194 / 834 — the last group reads *Settings + Help & support* (`a[data-help]`), *Manage* no longer has Settings, it follows the group before it directly (one hairline between, no gap) and scrolls with the menu; no Install row and no Help row in the foot; the foot 68px (owner) / 112px (Master control, full menu — the rail hides it as before); the top bar's install button shown; the rail's drawer lists the group too; sidebar crops. |
| `keyscheck.mjs` | 17 | the keyboard with real key presses on a Try-Demo restaurant (one bill generated on its demo order; deleted after): Ctrl K → Go to with the cursor in it, "kit" → Kitchen; the top bar opens it; G O, G B, N; ? on the till (On Till, Everywhere, Go to — headings are upper-case, match case-blind); the till → highlights, Enter ×2 → 2, Backspace → 1, letters typed in its search do not navigate; Orders ↓ ↓ Enter (tables first, not the New order button); Billing ↓ Enter, Ctrl Enter → Generate bill; Reservations ] → next day; Pulse ↓; Customers / → search; Menu ↓ → Enter → Edit dish; Pantry ↓ ↓ Enter → Edit ingredient; with a window open G B does nothing; nothing sideways. Run at 1440 dark and 1194 paper. |
| `svcshots.mjs` | — | Simple Service pictures on a Try-Demo restaurant given states (T2 cooking and late, T7 food ready, T4 reserved, four bookings — one late, one seated — three guests waiting, two channels and four online orders, six customers; Online orders switched on): `node svcshots.mjs <routes> <themes> <widths> [ta\|hi]`, `VIEW=1` for screen-height phone shots; the Next dev badge is hidden; prints anything wider than the screen (a sideways-scrolling tab row shows up there too). Deleted after by `dropdemos.cjs`. **`create_demo_sandbox` is rate-limited** ("Too many demo requests. Try again in a few minutes." after a run of probes): the three probes retry every 30 s for up to 10 minutes rather than dying on an undefined demo id. |
| `svcflow.mjs` | 23 | the first group by hand: the till's title and steps, two taps → 2 on the photo and − + in place of Add, Send to kitchen → the order; the floor (Ordered, Cooking, a free card takes the order, the Cooking chip filters); Billing (its own design): the bill page's Generate bill → Take payment, Full UPI → Mark paid → Paid, the database says billed / paid / upi, the table leaves Ready to bill; Kitchen Food ready → Ready column; the phone bar's Send with no table opens the picker and says why; Tamil under Take order. |
| `audit.mjs` | 190 cells | Every screen added or changed on 2026-10-17 (Staff ×3 views, Outlets, Payroll, Expenses, Checklists, Payouts, Phone order, Orders, Kitchen, Reports, Tax → Tally, Settings → Screens, Customers → Feedback, Kiosk, TV, guest feedback, the table card) on a resort demo with every section on, seeded with people, expenses, lists, feedback, pay, a payout and a second outlet, at 1920 / 1440 / 1194 / 834 / 412 in dark and paper: no sideways scroll, no text over text (measured on the line box — a tall display font's text box reaches past its line, Oswald 36px: 53px in a 38px line), and no tappable control under 44px on the touch widths. Prints only the problem cells and saves their shots in `audit/`. |
| `posaccess.mjs` | 15 | Position-based access on a resort demo: Add staff as a Commis II (Chef, Kitchen + Scan as far as they are switched on), a Cashier (Billing, no Kitchen) and a Front Office Associate (frontdesk role, its front-office sections) — each stored with role and sections; the cards say *position access*; Access → Matches, ticking Menu → custom with Use these → Matches; the guide opens Commis II to Control room · Kitchen · Scan; the Commis and the Cashier sign in through the real form and land on /kitchen and /billing with only their sections in the sidebar; Cashier on a phone. The slip is read only once its temporary password is on it — told from the login id by its shape (`Dine` + word + six digits + one symbol), never by "contains @": the symbol is sometimes `@`. |
| `staffpos.mjs` | 34 | Staff positions (0107) on a resort demo then a restaurant demo (Staff switched on for them): the guide's departments, Management first with the GM at 1, the kitchen and service brigades in order; Add staff as a Sous Chef → *Supervisor (2nd level)* suggested → stored with position and department; the owner's own position with a title of their own; reports-to through Access; the row's title line; department chips filter; the header's four figures, the L3 badge, search; the chart's reporting tree (the Sous Chef under the owner) and its levels; all three views at 1920, 1194 and 834 with no sideways scroll; 412 for all three (no sideways scroll, 44px tabs); a restaurant's guide has no front office, its Restaurant Manager at 2, delivery riders. |
| `batch3.mjs` | 25 | Batch 3 (0106) on a throwaway demo (its demo flag cleared for the run and restored; the outlet it opens is deleted after): one outlet and no switcher → *Open outlet* "Anna Nagar" with the menu → same chain, trial, menu, eight tables → a ₹1,050 bill there shows on its live card → the switcher → Anna Nagar → Orders shows its tables → a second sign-in of the owner is still home → back, a price raised, *Send menu* → the price is at Anna Nagar; 412: no sideways scroll, the outlet replaces the wordmark with nothing overlapping; Payroll — PF and ESI on, a ₹12,000 rate, a ₹500 cash advance (drawer), *Work out pay* → the expected net, a ₹300 bonus, PF/ESI to deposit, Finalise, Pay by UPI → a Salaries expense, the advance recovered, payslip PDF, Excel; paper shots. |
| `batch2.mjs` | 40 | Batch 2 (0105) on a throwaway demo (Online orders and Tax switched on for it): Expenses — a cash expense leaves the drawer, UPI with GST does not, strike out → cash back in, Excel is a real workbook; Checklists — starter lists, tick 2 → 2/7 with names in the db, untick, 56px rows; Payouts — website channel not offered, Swiggy last week 2 orders → should pay ₹1,200, ₹1,150 → *Short by ₹50* → saved −₹50; Phone — the caller's card, Same again → till with delivery, name, address and dishes → order saved with the address → *Deliver to* + token; Reports — new panels, Excel sheets, PDF; Tally — vouchers XML with the Gas payment, ledgers XML, company name saved. 412 / 1440, paper shots; downloads land in `b2-dl/` and are removed. |
| `batch1.mjs` | 44 | Batch 1 (0103) on a throwaway demo: guest Bill please → floor badge → answered → *On the way*; a second tap sends nothing; no card on the plain storefront; 2★ feedback with tags → stored → Customers → Feedback (avg 2.0) → Mark read; Settings screen link + feedback QR; kiosk two dishes → token, name → kitchen "Takeaway · Token 1" → TV Preparing → Ready + glow; every TV dish on screen; New link → old 404; paper badge; anon cannot answer a call or read feedback. Widths 412/1194/1440/1920; shots in `b1/`. |
| `svcflow2.mjs` | 15 | the second group: Reservations (late first, chip counts, the day strip, Seat now → T6 → at table), Pulse (add a guest, Table ready → called), Online orders (Accept takes one off New), Menu (a dish off → Sold out chip → back on), Pantry (Add stock and Waste open their sheet, Enough filters), Customers (Regulars, a phone search), Hindi under Seat now. |
| `ctl.mjs` | 26 | The control room is the owner's: the owner has it; a manager, a captain, a steward and a cleaner added through Staff each sign in to their own screen, have no Control room link, and are sent home from `/dashboard`; the owner's Access has the Control room switch only on the manager — on, the manager has it; off, gone again, other sections untouched; a supervisor with `dashboard` written into their ticks is still sent home; the Staff guide no longer lists it for a commis. |
| `langtheme.mjs` | 80 | The three colourful themes and the whole app in Tamil / Hindi (theme half 62 with `ONLY=theme`, language half 18 with `ONLY=lang`; `THEMES=colour,bright,royal`, `KINDS=resort,restaurant` narrow it). Theme half, for **Colourful dark** (`data-theme=colour`), **Colourful light** (`data-theme=paper` + `data-palette=bright`) and **Royal classic** (`data-palette=royal`): six cards in Settings and six in the menu; for Royal also **no surface on any section blends two colours** (printed materials and the theme swatches aside — a fade tiled to 2px counts as solid); the choice on `<html>`, in the cookie and `user_prefs`, after a reload; its card and tint tokens (the build writes #ffffff as #fff); every section at 1440 / 834 / 412 with no sideways scroll and no text under 3:1 — the background is the first solid colour behind the text, a pill drawn by an absolutely-placed layer up to four levels out, a gradient's first stop, `color(srgb …)` read as well as `rgb()`, or the page's `--color-bg`; back to dark with no palette left. Earlier wording, kept for the language half: one throwaway demo per property kind with every module on (`enabled_modules = null`), as its owner. Theme: four cards in Settings and four in the top-bar menu; Colourful sets `data-theme`, the cookie and `user_prefs`, survives a reload, wears `--color-bg-2` #211650 / `--color-tint` #ff5ca8; every section at 1440 / 834 / 412 with no sideways scroll (re-measured after 1.5 s — a chart sizing itself is not an overflow) and no text under 3:1 against its background (a gradient's first stop counts as the background; `--color-on-label` / `--color-on-tint` text is skipped — it always sits on its own pill); back to dark. Language: the menu's five choices in two groups; Tamil sets `lang=ta` and a Tamil heading; the menu keeps "English" in English; every section at 1440 and 412 with no overflow and **no React hydration error** (#418) on any full load; whatever is still in Latin letters per section goes to `lt/<kind>-ta-left.json` (names, dishes, rooms, zones and amounts are data and stay); Hindi the same at 412; English puts back the exact English heading; a guest/legal page stays English on a Tamil device. |
| `dry119.cjs` | 6 | 0119 rolled back: the same six checks, for `royal`. |
| `dry118.cjs` | 6 | 0118 rolled back: the same six checks as `dry117t.cjs`, for `bright`. |
| `dry117t.cjs` | 6 | 0117 rolled back: a signed-in person saves `colour`; dark/paper/system still save; an unknown theme is refused by `set_my_theme` and by the column check; `session_bundle` carries it; anon cannot call it. |
| `dry117.cjs` | 11 | `0120_control_room_owner.sql` (was `pending/`) rolled back: has_module('dashboard') and dashboard_figures for the owner and a ticked manager only — not an unticked or default manager, a ticked supervisor or chef, or a waiter (refused through the API); other sections unchanged. |
| `dept.mjs` | 36 | Work by department (0116), three devices at once via `cdp2.mjs` — a Floor Supervisor (tablet), a Room Attendant and a Plumber (phones, nothing preset), another attendant through the API: a room to clean rings the attendant and the supervisor, not the plumber, and is on their boards only; the other attendant takes it → the supervisor hears *… took Room n*, the alert leaves the first attendant's bell and her board within 10 s, the supervisor's board shows who since when; finished → *Room n is clean*; a repair rings the plumber only; he takes it — nothing reaches the housekeeping supervisor; she cannot open Work records nor sees its menu; the owner's records: both jobs with takers and times, by person, by department, the department filter, Excel (three sheets), the Records link, five widths and two themes. |
| `work.mjs` | 51 | Work (0113–0115) on a throwaway resort demo, two browsers (`cdp2.mjs`; the staff phone with nothing preset): a Plumber, a Shift Engineer, a Commis and a receptionist added through Staff, a labourer on the books. The plumber lands on `/work`, Work first on his bar, his board on Engineering with no Give to; the owner raises *Tap leaking* (repair, a room, High, a guest waiting) → *High · Tap leaking* on the plumber's phone; the card's pills and *raised by*; take → *Done with a note* → the owner's bell *Done · Tap leaking*, the done row with the note; *Water the lawn* every day given to him → *Given to you*, done → tomorrow's under Coming up; *Clear the drain* given to the labourer, finished *for* him; a job past its target → Late 1, red, *1 late* on the chip; a room out of order → *Repair · Room n*, done → back on sale; the commis lands on Kitchen, taps Start → the ticket names him, Today by person counts the ticket; the receptionist's New job has no Give to, the sheet at 412 fits, a guest request goes to Housekeeping; the owner's board at five widths and two themes; Tamil and Hindi on the plumber's phone; the Cleaning board still stands. |
| `cleaner.mjs` | 43 | The cleaner's and the housekeeper's side (0111 + 0112), two browsers via `cdp2.mjs` (the cleaner's with **nothing preset** — the app's own alert defaults): a restaurant Cleaner added through Staff signs in on a phone → lands on Cleaning, Cleaning is the first tab, no Rooms filter; six seconds later the owner pays a table → *T1 to clean* on the cleaner's phone; take, done, *Done by you*. A resort that inspects: the Staff guide starts a Room Attendant on Cleaning; the attendant lands there on Rooms with the arrival-today room first; the Floor Supervisor gives it to her → *Given to you · Room 102* on her phone; she cleans it → *Room 102 is clean* on the supervisor's; To inspect (cleaned by, arriving today) → Fail with a reason → a re-clean given back to her, her phone again, the reason on her card → clean → Pass → inspected by the supervisor; Done today *Failed by / Passed by*; Today by person *2 done*; on Housekeeping her colleague's task says whose, no Start or Done, and the function refuses her; the supervisor's board at five widths and two themes; Tamil and Hindi at 412 with no word cut. |
| `cleaning.mjs` | 43 | Cleaning (0111) on a throwaway resort demo (Staff, Housekeeping and Rooms switched on for it) with **two browsers**: the owner in one; a Busser, a Room Attendant and a Floor Supervisor added through Staff → Add staff, each signing in through the form in the other. A table ordered, billed and paid through the RPCs → a job; the owner's bell *T1 to clean*; the floor's Cleaning card and chip; the owner gives it to the Busser → *Given to you · T1* on **his** screen; the Attendant refused (take and done); he takes it, finishes it on the floor at 412; *Done today* says who, took, waited, given by; the Floor Supervisor gives a room to the Attendant, who takes and finishes it on her board → the room is clean and Housekeeping says *by Meena Attendant*; seated again before clean; Not needed; a waiter cannot assign; the board at 1920 / 1440 / 1194 / 834 / 412 in both themes with no overflow and 44px targets on touch; Tamil at 412 with no word cut. |
| `limits.mjs` | 57 | The seven known limits closed (0109 / 0110) on a throwaway restaurant demo (its demo flag cleared for the run and restored; the outlet it opens deleted): feedback — five notes from one visitor (`x-forwarded-for` set with `Network.setExtraHTTPHeaders`; the server needs `RATE_LIMIT_SECRET`), the sixth refused, another visitor taken, six 64-hex hashes and no address in `feedback_ip_hits`; a delivery order taken with the browser offline (`Network.emulateNetworkConditions`) reaches the database only once back online, with its address, name and phone, and the order page shows *Deliver to*; payroll — PF on shows the 50% rule ticked, ₹20,000 at 40% basic: PF wage half the pay with the rule and 40% without, the sheet's *on ₹…*, 12% of it, Excel's PF wage column, the Basic % box at 412; Tally's four totals and the day book's Stays sheet; a new outlet gets an add-on group, its add-ons and both dishes, *Send menu* carries a new group with its price and dish; the card's *Trial · n days left* and a 44px *Switch it on* that lands on `/membership` in that outlet; Tamil under the main button of Staff, Payroll, Outlets, Expenses and Checklists at 412 and Hindi on all five — **every visible second line measured for an ellipsis** (a button-width test passed "பணியாளர் …"); English shows none. |
| `tallyreal.mts` | 8 | The Tally stay export on real invoices, read-only (`node --experimental-strip-types`): `tally_days` a quarter at a time as each owner in a rolled-back transaction — every stay/facility invoice of the year present, every voucher balanced, CGST equal to the invoice's, one DF-R/DF-F voucher each (manoooo 23, Tan Resort 22). |
| `dry113.cjs` · `dry114.cjs` | 34 | 0113 (and 0114 on top) rolled back on a live property with four throwaway people and a labourer: a repair from the front desk → Engineering, P2 due in 2 h, the room's name, the raiser, guest impact; a receptionist refused to give it out; P1 30 min and P4 3 days; take and done with a note; the two-argument done; a cleaning job given to the attendant — the plumber refused; a grounds job given to a labourer, refused to the front desk, finished for him; a daily job → tomorrow's opens; drop refused to a stranger, done by the raiser; a ticket started and readied by the chef's login; the board — department, names, note, the labourer, the cooks, rooms and tables, a room repair as Engineering's, taken and done with a note; no direct writes, anon nothing, another property nothing. |
| `dry116.cjs` | 22 | 0116 rolled back with nine throwaway people: a room clean seen by both housekeepers (one by role), their supervisor and a manager, not the plumber, the engineering supervisor or a waiter; a department-less supervisor sees it; the plumber refused; taken → gone from the other housekeeper, the supervisor sees who and when; a repair seen and read (RLS) by Engineering only, gone from the second plumber's board once taken but still readable for his bell; a table for Service and Housekeeping; `work_log` for the manager and owner with every name and time, refused to a supervisor and past three months. |
| `dry115.cjs` | 2 | `session_bundle` carries department and position, and everything it said before. |
| `dry112.cjs` | 14 | 0112 rolled back with inspection switched on: the attendant cleans, her board has no To inspect, the room job says arrival today; the supervisor's board lists it cleaned by her; Fail → the clean is marked failed by whom and when, a re-clean given back to her with the reason; a waiter can neither take it nor sign off; clean → Pass → inspected; the board's two inspections with names; an inspection with no clean on record still works. |
| `dry111.cjs` | 36 | 0111 rolled back on a live property with rooms and tables (four throwaway people inside the transaction): occupied → free opens a job named for the table, seated again closes it, one job a table, a 13-hour-old job swept; take / refuse ("Ravi Busser is already on it") / assign (back to waiting, by whom, when) / "given to Kumar Steward" / done; give back; not needed; the switch; a room task carries its number and the old screens' direct updates are stamped with who; the board's names; a waiter refused, direct writes refused, anon and another property see nothing. |
| `dry109.cjs` | 17 | 0109 rolled back: feedback — the sixth note in an hour from one visitor refused, another visitor taken, the visitor table unreadable from the API, only the hash kept; PF wage — ₹20,000 at 40% basic is ₹10,000 with the 50% rule and ₹8,000 without, whole pay capped at ₹15,000, Basic % saved, 0% refused, the line's PF 12% of the PF wage either way; `tally_days` returns stay invoices with lines and payments and no dining invoice; a new outlet gets the add-on groups and which dishes use them; `admin_match_chain_membership` done for Master control, refused to an owner; `chain_overview` carries the end dates. |
| `dry110.cjs` | 1 | 0110 rolled back: the four stay ledger names are kept, an unknown key is still dropped. |
| `dry102.cjs` | 5 | 0102 rolled back: every property's `table_pulse_for` and each owner's `table_pulse()` identical before and after (one transaction, one `now()`), faster, the helpers out of anon/authenticated reach. |
| `pgstat2.cjs` · `pgsnap.cjs` · `fntime.cjs` | — | the database's own view: time per app function since the stats were reset; a before/after diff around one run (shared with production traffic); the heavy functions timed as an owner inside a rolled-back transaction (subtract the ~27 ms round trip from India). |
| `ttfb.mjs` · `par.mjs` · `onepage.mjs` · `cpuprof.mjs` | — | server time of whole pages one at a time and N at once (the cold-start test); every request one page load makes; a CPU profile of one cached tap on a 4× phone (`callers.cjs` names who called a native function — that is how the sidebar's forced layout was found). |

Every suite is checked at **1920, 1440, 1194 (iPad landscape), 834 (iPad portrait) and 412 (phone)**,
and asserts **0 touch targets under 44px** on the touch widths — WCAG 2.5.5 and Apple HIG. An inline
text link is exempt from the width rule but not the height rule.

**Running near midnight IST:** `svcflow2.mjs` seeds bookings at *now + 30* and *now + 60* minutes as today's date. Within an
hour of midnight they wrap to just after 00:00 *today*, which the app correctly counts as late (1 coming · 2 late instead of
2 · 1). Not a fault; run it at another hour. **Git Bash does not know `Asia/Kolkata`** — `TZ=Asia/Kolkata date` prints UTC.
Use `node -e "console.log(new Date(Date.now()+5.5*3600e3).toISOString())"`.

## Rules for the suites themselves

- **A test that touches data puts it back.** `guests-test.mjs` prints
  `put back: "…" restored to how it was found`. Match that.
- **A failing assertion is as likely to be the test as the code.** Assertions that have been wrong
  here: CSS-uppercased labels compared against source case; `blur()` without focus; `innerText` on
  a `<tr>` joining cells with tabs; `aside.sticky` matching the nav sidebar; vertical centring read
  as wrapping; scrolled-away chips counted as "cut off"; `\d` collapsing to `d` inside a JS template
  literal; a backtick inside a template literal ending it early. **Check the probe before
  "fixing" the screen.**
- **Content inside a horizontal scroller is not page spill.** Walk up the ancestors for
  `overflow-x: auto | scroll | hidden` before reporting an overflow.
- **A stagger animation on 42 nodes is a real cost on a tablet.** Fade the block.
- **Time-dependent suites rot.** Demo invoices age out of a 30-day window; pin the window
  (`?days=365`) rather than widening the screen's default.
- **Flakes happen** — the dialog audit has printed 29 once and 35 another time. Report that
  honestly as a flake and re-run; do not record a pass you did not see.
- **Throwaway demos share the live site's Try-Demo allowance.** `create_demo_sandbox` refuses once 10 demo properties
  made in the last hour still exist — counted across everyone, and the dev and live sites are one database. A session of
  probes used it up on 2026-10-22, so a visitor's Try Demo would have been refused. Run `dropdemos.cjs` between batches
  (deleted demos stop counting at once), and a probe that loops on "Too many demo requests" is the sign.

## What *is* in the repo

`scripts/` holds `migrate.mjs` (apply migrations), `check-live.mjs` (what a stranger's phone sees at
your public address), `print-bridge.mjs`, `box-agent.mjs`, `flow.mjs`, `pulse.mjs`, `run.mjs`,
`set-app-url.mjs`.

**`scripts/loadtest.mjs` — the concurrent-load test (launch list B15, 2026-12-02). Staging only:** it refuses the live
project (by the database URL or the API URL) and has no override. It makes R throwaway restaurants (`create_demo_sandbox`,
`enabled_modules = null`, `created_at` set back past the 10-an-hour guard), opens D realtime "devices" per restaurant
(the Orders screen's tables, filtered to its `restaurant_id`; each event → a calm re-read of orders/tables/tickets ≥ 2 s
apart), and runs visits through the till's own RPCs as the property's owner: `place_order` → `order_add_items` →
`order_items` ready → `generate_bill` → `settle_bill` (cash). It prints each step's p50/p95/max and errors, realtime
delivery (every order reaching every device of its restaurant), its delay, and **leaks** (a device hearing another
restaurant's row — must be 0; this is the proof for B14), and deletes what it made, by id, in `finally` and on Ctrl-C
(`put back: …`). Defaults 25 × 10, 10 min, 4 orders/min each; smoke first with `--restaurants 3 --devices 2 --minutes 1`;
`--out result.json`. Supabase Free allows 200 realtime connections — 25 × 10 is 250, so on a Free staging project the
join count itself is a finding. Checked 2026-12-02 without staging: syntax, and it refuses the live project both ways.

**`scripts/verify.mjs` does not run on this machine.** It carries absolute paths from another
environment (`/tmp/node_modules/...`, `/home/claude/dineflow/supabase/migrations`). It replays every
migration into an in-memory PGlite instance, which is a genuinely useful check — but it needs its
paths fixed first. Do not cite it as a passing gate until it does.

## Web Push (0239, 2026-12-17) — what is tested and what is not

Unit tests in the repo: `lib/webpush.test.ts` (13: the VAPID JWT is ES256, verifies with the public key, fails when tampered, `aud` is the endpoint's origin, `exp` is 12 h or less; the request headers; 404/410 remove a device, 5xx/429 retry, 8 failures remove it), `lib/pushEvents.test.ts` (who hears what: the bell's visibility, security to owner/manager only), `lib/pushClient.test.ts` (key bytes, `sameKey`, the switch's states), `lib/swPush.test.ts` (8: `public/sw.js` is loaded into a `vm` sandbox with a fake `self` — push shows the lines the endpoint returns, a generic notice when it answers nothing, nothing while a focused window is open, `notificationclick` never leaves the origin). Dry run `0239`: 52/52 in one rolled-back transaction (own-only rows, keys unreadable, anon refused, cap of 10 devices, once-only hand-over, cascades, nothing left behind). Gates on the worktree: lint 0/0, typecheck, 88 files / 805 tests, build.

**Not provable here:** a real delivery needs the VAPID keys on the server, 0239 applied and a phone. Until the owner has switched it on and pressed *Send a test* on a real device, the result is "built and unit-proved", not "works".

## Two sessions on one machine — measured 2026-10-07/08

Two Claude sessions worked the same request at once without knowing it, and four kinds of shared
state turned good code into failing numbers. Run `ListAgents` before you measure or build; if a
peer is busy, message it and agree who owns which files and who runs the build.

- **`apps/web/.next` has one owner.** A `next build` and a `next dev` writing it at once gave
  `ENOENT …_buildManifest.js.tmp.*` in the dev log, `PageNotFoundError: Cannot find module for
  page` during *Collecting page data*, and a 15-minute build with no `BUILD_ID`. The same tree,
  same command, alone: green in 1m04s. Take the dev server down before anyone builds — and
  remember `Start-DineFlow.bat → launcher.mjs local` builds too, so the owner can be the third
  writer.
- **The master account's acting-as state is shared.** `admin_act_as` / `admin_stop_acting` from
  either session stomps the other, and a suite then measures `/admin` and reports nonsense —
  "gauge false", "no toolbar", `0 passed · 0 failed`. Re-assert `admin_act_as` immediately
  before every `Page.navigate`.
- **Port 3141 is shared.** Five Chrome suites against one dev server produced
  `8 passed · 2 failed`; the same suite alone passed 21/21. Run suites one at a time when a
  number looks wrong.
- **A build is verified by its artefacts, not a piped exit code.** `tail` reports its own
  status, not turbo's. Read `apps/web/.next/BUILD_ID` plus `prerender-manifest.json` and
  `routes-manifest.json`, and only trust them if nothing has started a dev server since — a
  dev start rewrites `.next` and removes `BUILD_ID`.
- **Commit by explicit path**, never `git add -A`, while a peer has uncommitted work in the
  tree; check `git diff --stat HEAD` for files you did not touch first.

## Devices and properties

Test data lives in five properties: `Mass` (hotel), `Tan Resort` (resort), `manoooo` (hotel),
`Tanvi's` (**restaurant**), `Jeevi's` (resort). **Check both a resort and a restaurant** — the tile
counts, the modules and the flip tiles all differ, and a bug that only exists for one kind of
property is easy to ship.

## Before you say it is done

1. Four gates green.
2. The suites that touch your section, with their numbers in the message.
3. Screenshots at 1440 and 412, **in both themes** if you changed anything visual.
4. Your own assertion checked against what the screen actually does.
5. **After a deploy, before saying it is live:** `/api/version` names the new build, and `/` and `/login` on www answer **200**
   (`curl -s -o /dev/null -w "%{http_code}"`), and Vercel shows no runtime errors since it went live. A 500 on those two with
   *TypeError: T is not a function* is the build flake, not the code: roll back to the last good deployment at once, redeploy the
   same commit, check `/` and `/login` on the new deployment's own URL (`web_fetch_vercel_url` — it has production's env; after a
   rollback it is not given the domain by itself), then promote it. Section below, 2026-12-12. **`/api/version` naming an older
   `dpl_…`, or "FULL TURBO" / "cache hit, replaying logs" in the build log, means the build did not run** — an old build was
   replayed; redeploy it the same way.

## See also

[data-and-rls.md](data-and-rls.md) · [design-system.md](design-system.md) · [README.md](README.md)

## Audit of 2026-10-10 — every screen, every width

- **Sweep:** 1,127 page loads (hotel, resort, restaurant × dark at 412/834/1194/1440/1920 + paper at
  412/1440, ~55 routes each). **0 page errors, 0 console errors, 0 failed requests** (the only 404s
  were the parallel-acting race above). Fixed: 44px targets for card-title and dashboard "All →",
  legal links (footers and `/legal/*`), Reports range, Tax tabs, Leak-finder and order-track back links,
  order/invoice back buttons (were shrinking to 23–29px), Night audit (back, date stepper, room rows,
  "Open housekeeping"), queue party chips, kitchen-board close; invoice "Reverse charge" line and the
  Channels webhook example now wrap; Proof "Seal new months" no longer clipped. Known false positives
  left: the kitchen board overlay "overlapping" the page under it, and pinned bars (Settings Save,
  till cart) "overlapping" what scrolls beneath them.
- **Speed (production build, after `FirstPaint`):** laptop — worst warm LCP 504 ms, worst cold 720 ms,
  CLS 0. Phone (4× CPU, 4G) — worst warm LCP 760 ms, cold under 1 s on every screen but sign-in for a
  signed-in master (1.24 s: it is a redirect to /admin), CLS ≤ 0.005. Before: phone warm up to 1.2 s
  (5.5 s on one outlier), cold up to 1.97 s.

## Whole-app design review — 2026-10-12

`shots.mjs` (every in-app route × 1440/834/412, full-page JPEG into `review/<property>-<theme>/`, with
`side` / `past` / `small` / `cut` per page) and a look at all 123 pictures. Everything was consistent
except three things, fixed and checked by `reviewfix.mjs` (4): empty report charts, the order line's
cancel target, the pantry's stock figure on a phone — measured with a Range over the text, because
the figure's block box is as wide as the name cell and that cell runs under the scrolled-off actions.
A look at the 834 pictures found a fourth: Menu's five toolbar actions (~730px) were wider than the
682px column, so the chip rail collapsed and *New dish* ran off the page. `tb.mjs` (12) measures the
Menu toolbar at 834 / 1024 / 1183 / 1184 / 1194 / 1280 / 1363 / 1366 / 1440 / 1920 / 412 — stacked
under the rail in the two ranges, one row beside ≥300px of rail outside them, never a button past
the column — and that Pantry's two actions keep their row beside the tab rail at 834.
Two more the owner marked afterwards, checked by `tmr.mjs` (11): Tomorrow's adjust block at 1440 /
1194 / 834 / 412 — four moods in one control the width of the card (36px, 44 on touch), the lit
mood matching the count, a 44px slider filled to `--pct`, no label cut, nothing past the column;
Busy → ×1.25 and Reset shown, the slider between moods lights none, Reset puts it back — and
Reports' KPI row flat at 1440 / 834 / 412 (one height per grid row, ≤136px, band 0px, no figure
cut) while Pantry's mixed row keeps its band.
Then `pm.mjs` (7): Pulse at 1920 / 1440 / 1194 / 834 / 412 — three tiles in one row inside the card
and ≥8px apart, *Frees next* under them, the two cards side by side with ≤60px under the quote form
(21px; it was a 600px tile column beside a half-empty card), no sideways scroll — and Menu opened
in a fresh session finds photos by itself (0 → 22 of 28 for manoooo; **kept**, that is the fix),
the other dishes drawing an outline glyph, none the old dashed box.
Then `ph.mjs` (12), from the owner's iPhone screenshots: at 375 / 412 / 834 — Audit's four
periods on one line at one height, none wrapped; Cash reasons in an even 2-column grid, 44px, none
cut, a tap ticks one and leaves the free-text box empty; the till's cart bar absent on an empty
ticket and, with a dish, ≥6px above the tab bar (12px) with the assistant button ≥6px above it.
`more.mjs` (10): at 375×667 and 412×915, More opened from /audit, /controls, /settings and /reports
shows that section in view (within 15px of the sheet's middle, or as far as the list can scroll); a
section high in the list (Kitchen) is in view too — on a short phone that means a 257px scroll, not
the top, which the first version of the probe wrongly expected.
**Speed and scale — 2026-10-12.** `perf.mjs` times every in-app route twice (server TTFB and ready)
on the production build; `dq.mjs` times each Control room request alone. Before: Control room ~490 ms
(one request, the last six paid bills, ~450 ms — RLS called `auth_restaurant_id()` per row). After
0089–0091: Control room ~200 ms, every other screen 80–230 ms. `MSYS_NO_PATHCONV=1` is needed to pass
`ROUTES=/a,/b` from Git Bash, or it rewrites them into Windows paths. `mc.mjs` (6) — Master control
round trips; poll with a 1.5 s timeout per question, as a page being replaced never answers.
**Pantry from the kitchen — 2026-10-12.** `dry92.cjs` (14): as manoooo's owner in a rolled-back
transaction, a dish ×2 sent to the kitchen draws exactly −2× its recipe; start → ready → served draws
nothing more; cancelled while pending (through `cancel_line`) is credited back to net 0; cancelled after
Start cooking keeps its consumption; 'cook' mode draws only on Start and once; a property switched
cook → ticket mid-service still draws its pending lines; a line sent then billed draws once; a made-up
mode is refused (23514, inside a savepoint — a refused statement poisons the transaction otherwise);
Tomorrow lists an ingredient pushed under its reorder level with `why = reorder` and
`buy = need + 2×level − shelf`; every line says why; the migration is idempotent. `stk.mjs` (10): Menu →
Recipes shows "25 of 28 have recipes" with 28 rows (25 mapped, 2 the library knows, 1 by
hand); a mapped dish prints its plate in cook's units; one press sets the 2 up (27 in the database, 10
ingredients added — all put back); no sideways scroll at 412; Settings → Kitchen shows the switch with
the saved value, choosing *Start cooking* writes `stock_draw = cook`; Tomorrow tags "Tender coconut"
*below reorder level · reorder at 405.36 · 608.04 pcs* at 1440 and fits 412; the Pantry strip names it
and says the 10 level-less ones are not on the list; *Draft a purchase order* opens the Orders tab.
Restores the reorder level, the mode, the 41 recipe lines and removes the 10 added ingredients.
`apps/web/lib/recipes.test.ts` (7) is in `pnpm test` — 66 now.
`cb.mjs`: every checkbox and radio on 12 screens at 412 (touch) and 1440 — 24×24 and 22×22, the mark
drawn when checked (`::after` width > 0). It pushes one ingredient under its reorder level so
Tomorrow has a row, and puts it back. Before the fix: Tomorrow's box 8×24, Booking page 8×24,
Settings' radios 13×13 native.

## The self-test console — Master control → Testing (2026-10-12)

The app now tests itself from inside: `/admin/testing` runs seven suites and keeps every run in
`selftest_runs` (0093/0094). What each checks is in [admin-and-membership.md](admin-and-membership.md);
the budgets are the trade's — server answer under 600 ms good / over 1.5 s failing (Lighthouse's lab
TTFB figure), the header set a scanner such as securityheaders.com grades, anonymous reads of every
tenant table must be empty, signed-out visits must be sent to sign in. It is a monitor, not a
replacement for the gates and the probes here: it runs read-only checks against the live system, and
the browser suite reads what a frame shows (crash card, sideways scroll, missing image, unnamed
visible button, a link that errors) — it does not press buttons.

- `dry93.cjs` (10) — selftest_db's report; selftest_functions' 19 calls for manoooo with no failure
  and the master's acting context put back (none → none, and a set context → the same property); an
  owner refused by both (`42501 master only`; roll back to a savepoint before `reset role`, or the
  reset's own "transaction is aborted" error hides the refusal); the results table visible to the
  master and empty for an owner; anon cannot execute; idempotent.
- `tst.mjs` (10) — the Testing tab; the page with 7 suites, Run all and 7 Run buttons; one suite alone;
  Run all outside a property: every suite answers in 12–16 s, "89 passed · 5 warnings · 0 failed · 2
  skipped" (the warnings: 14 orders open over 24 h in the sample data, three server keys unset
  locally, legal facts). A closed menu's items keep their boxes while `visibility: hidden`, so the
  browser suite judges a button by `checkVisibility()` and names it by `textContent` — `innerText`
  is empty for a hidden element and three named items read as unnamed until that was fixed;
  8 runs kept; inside manoooo, Screens & buttons loads 14 property screens at 412 and 1280 (29 checks,
  none failing) and Speed times them (17 checks); the phone layout. It removes the runs it wrote.
  Wait on a single suite's own Run button, not Run all — the first version read the previous run. The `small` count flags `role=switch` (31px with a
7px `::before`) and the housekeeping pills (30px with a 44px hit area) — not real; `past` on
`/kitchen/board` is its own fixed overlay.

## Speed — 2026-10-13

The owner: "if loading is slow, make it fast; fix lag and hanging; a button or link should open in a fraction
of a second." Measured first, on the live site and on a local production build (phone = 4× slower CPU, 9 Mbps,
+60 ms), with the probes above.

- **Live, before:** one request at a time every screen answered in 110–290 ms (functions are in `bom1`, beside
  the database), but the first request after a quiet spell took 0.76 s and **six at once took 0.65–1.2 s**; one
  Reports load took 6.3 s — cold starts, a new instance for each request that arrives while another runs. A menu
  tap's first visit: laptop median 579 ms (Billing 1.2 s), phone 580 ms. Buttons that only change the screen:
  24–56 ms. Live screens left open: no long tasks.
- **Fixed:** Fluid compute (`vercel.json`, from the next deploy); IntentPrefetch; the offline warm-up at most
  every 30 minutes; the sidebar's forced layout on phones; 160 ms entrances without animated blur; no second
  render after eight revalidating actions; the pulse's history read once (0102). See shell-and-nav.md,
  design-system.md and data-and-rls.md.
- **After, local build (same machine, same database):** laptop menu tap, first visit click → screen median
  **160 ms** (p90 282; 443 / 1,540 with IntentPrefetch off), **fully on screen 204 ms** (was 456), a revisit
  116 ms (was 391); phone first visit **420 ms** (561 off), fully on screen 502 ms (was 636), revisit 295 ms
  (was 484). Buttons: median 40 ms on a laptop, 104–144 ms on the phone; the More sheet 176–336 ms on the
  throttled phone, the same on the old live build (296 ms) — its blur was tested and is not the cost.
  Generate bill, Mark paid, a cash move: one request each where there were two. `actcheck.mjs` 5/5,
  `motioncheck.mjs` 10/10, `install-probe.mjs` 54/54, 82/82 unit tests.
- **Still open:** Fluid compute is measured only after a deploy; the database is on Supabase's Micro compute
  (shared CPU — the same call 5 ms in one run and 52 ms in the next); every server action that revalidates still
  re-renders the page it was pressed on (Start cooking's request takes ~800 ms locally behind its optimistic
  screen); a realtime refresh can follow a change the page already shows.

## Found 2026-10-18, not fixed (outside the change that found it)

- **Outlets (`/chain`) logs React #418 on some first loads, in English too** — a server/client text mismatch in the
  screen itself (measured: 1 of 3 English loads at 412, 0 of 3 Tamil). `langtheme.mjs` reports it with the page name;
  it is not the whole-app language layer. Likely a date or count formatted differently on the server and in the
  browser — look there first.
- **Online orders: the Swiggy header is white on Swiggy's orange (#fc8019, 2.55:1) in every theme.** The probe skips
  the two aggregator brand colours so it does not mask a theme regression; the header itself still needs darker ink.

- **2026-10-23**: `round69.mjs` (38) drives the owner's eighteen on a throwaway resort demo with four `demo_user()` staff and
  three customers: Back an icon only (36px at 1440 and 412); Set up tables → Settings#tables; the customer and pantry grids by
  default, a row opening its dialog, the pantry pin kept; the sidebar's default, fold, all six looks (width, floating offset, no
  sideways scroll), 834 icons, 412 untouched; the till (a tap adds, Choose opens, the ring over the photo, even cards, the
  phone's pills); Group by job off; Attendance three across, two pinned and kept, the register; the profile card; the
  emergency fields; the long select clipped; OTA across; online orders off → on (a real write, on the demo); Top dishes.
  **The seeded manoooo staff logins (2026-10-18) have expired** — 3-day temporary passwords; they land on /account/password.
  Do not change them on the live database: use a demo with `demo_user()` staff, or the app's own grace (`temp_access_until`,
  set and put back). **`dropdemos.cjs` went missing from the scratchpad on 2026-10-23** and was rebuilt (demos only:
  `demo_expires_at` set). **`pnpm lint` lints any `apps/web/.next-*` folder** (only .next is ignored): a second session's
  `next dev` distDir gave 1616 errors; `.next-dev` (2026-09-20) is still there, nobody's.
- **`pw/phone144.mjs` (20)** — the 2026-10-26 phone round on a throwaway demo resort (two expenses and a checklist seeded), WebKit
  412×915 dark: Payroll (PF's one-line title, the offs stepper under the words with its flap, + moving it — not saved), Labour
  (three tabs on one row on screen, the badge field its own row), Every expense (cards, amounts whole), New job (the chip row
  picks Kitchen and sets For), Cleaning (four 76px flaps), a checklist (one-line name, the flap and the bar, no ring), a guest's
  stays (rows and the three figures), nothing past the right edge on each; then 834 keeping Payroll's, Labour's and Expenses'
  forms.
- **`pw/qr147.mjs` (32)** — the 2026-10-27 table-QR round on a throwaway demo restaurant (`pw/demo147.mjs` makes it: a slug, a
  table code, a 10% dining offer; the probe gives one dish two sizes and two dishes a library photo). A guest at 412 (paper)
  and the owner on /orders at 412 (dark) at once: + only and drawn plates, a dish with sizes opens the chooser, the basket bar,
  the sheet (44px steppers, the offer, the pinned button, the quick notes), privacy → "Back to the menu" → the menu with the
  basket, sheet and name kept (and the browser's Back too), Place order → the live card in ~1.5 s with the server's discount
  matching, sticky while scrolling; the staff card and the floor bar inside the card; Accept → a KOT and "In the kitchen";
  dishes preparing / ready / served → the card follows; Water → a call card and a bar; On my way → the tile On the way, then
  plain a minute later; nothing past the right edge at 412 and 1440. Screens in `s147/`.
- **`pw/qr148.mjs` (20)** — a table's QR order from the order to the paid bill, on a fresh `demo147.mjs` demo: the cleaning
  card's wait on the name's row; a compact dish card (104px picture, the chip on the price's row); order with two quick
  notes → the banner steps aside; a staff page opened *after* the order still rings the card (the read); Accept from the
  card → the note on the dish and on the kitchen screen; the other phone's card leaves; ✕ → tab → back, a swipe tucks it,
  a new stage brings it out, served tucks it in 20 s; a second round joins the same ticket (2 KOTs); bill → "Your bill is
  ready", paid → "Paid · thank you!". Screens in `s148/`.
- **`pw/busy149.mjs` (14)** — a loader on every tap that waits (Busy.tsx), on a fresh `demo147.mjs` demo, with the
  server's answers held back 1.5 s by a Playwright route (**service worker blocked**, or the route never sees screen
  fetches): a tab-bar link rings on itself from ~330 ms, exactly its size, the bar runs, all gone when the screen arrives;
  More (opens a sheet, no request) shows nothing — also while the warm-ups run; a More-sheet link rings; "I'll take it"
  (a server action) gets a ring in its own colours, aria-busy, and still does its work; the same on paper; a table card
  gets the chip in its middle; the 1440 sidebar row gets it at its end; the guest + shows nothing and Place order keeps its
  own spinner; nothing left behind on four pages. Times are from the real click (a capture listener), not from the
  watch's start — Playwright's retries (a call card over the button) land in between. Screens in `s149/`.
- **`twotap.mjs` (12, 2026-12-05)** — two menu taps 400 ms apart (Busy.tsx), desktop 1440, a fresh `create_demo_sandbox`
  owner deleted by id, service worker blocked, every screen fetch held 2 s by a route: at +900 ms exactly one ring and one
  `[data-df-busy]`, on the second link; the top bar still on; the second screen arrives; nothing left behind. Three pairs
  (/menu→/reports, /staff→/inventory, /expenses→/customers). Live before the fix 9/12, the fixed build 12/12.
  `pfcost.mjs` beside it replays a captured screen fetch / link prefetch N times and counts the database statements each
  costs (`pg_stat_statements`, roles authenticated + authenticator). `PAGE=/orders N=6` replays one screen: /orders live
  29.3 statements per open, the 0214 build 9.3 (2026-12-05).
- **`dry0215.mjs` (37), `dry0216.mjs` (13), `dry0217.mjs` (11), `same.mjs` (38), `samescreen.mjs` (36) — 2026-12-08,
  0215–0217.** dry*: each migration inside a transaction rolled back — counts equal to the direct reads as a demo owner
  (restaurant and resort for 0215), the embedded objects' key sets, only that property's rows, anon refused, gone after
  rollback; each refuses to run DDL if pg_timezone_names is slow. same: live, through the API, a fresh demo owner per kind
  made busier (a paid bill with a payment, a started and a served ticket; deleted by id after) — `dashboard_board`,
  `kitchen_board`, `billing_board` each deep-equal to the old separate reads (timestamps as epoch ms, unordered lists
  sorted). samescreen: /dashboard, /kitchen, /billing on live (old code) and the local build (new) as the same owner, 1440
  dark and 412 paper — renders, no console errors, `<main>` text equal but for three known differences (a ticket's running
  timer, two orders created in the same instant swapping places, the resort's Room status now right). pfcost
  `PAGE=/dashboard|/kitchen|/billing`: 36 → 6, 18 → 6, 15 → 6.
- **`dry0214.mjs` (12), `cmp0214.mjs` (8), `floorsame.mjs` (14) — 2026-12-05, 0214 `orders_floor()`.** dry0214: the
  migration inside a transaction rolled back — each list's count equal to the direct read as a demo owner, only that
  property's rows, anon refused, the function gone after rollback. cmp0214: live, through the API as a fresh demo owner
  (deleted by id after), with a call, a cleaning and a QR order added — each of the seven lists equal to the seven separate
  reads (ids, fields, order). floorsame: the old build (live) and the new build (local :3177) side by side as the same
  owner — the 12 table cards' state and words, the QR order, the alerts and the whole floor text equal, plus ten other
  screens 200 with no page error on the new build. Run them one at a time (CLAUDE.md rule 2).
- **`lh/lhauth.mjs` — Lighthouse on signed-in screens (2026-12-06).** `npm i lighthouse@13` in `scratchpad/lh`; a fresh
  `create_demo_sandbox` owner (deleted by id after), the session cookie put into a real Chrome profile through Playwright
  (`launchPersistentContext` with `--remote-debugging-port`), then Lighthouse drives that Chrome — it keeps cookies across
  its storage reset. `node lhauth.mjs <base> desktop|mobile /dashboard /orders` prints the four scores, FCP/LCP/TBT/CLS
  and every audit under 0.9. Public pages: `npx lighthouse <url> [--preset=desktop]`. Against localhost, Best practices
  can lose HTTPS/HSTS points the live site has; TBT moves ±1 s between runs on this machine (the local server shares
  the CPU) — run twice before believing a TBT number.
- **`pw/crash150.mjs` (4)** — "This screen did not load", on a fresh `demo147.mjs` demo, `MODE=before|after`. A Playwright
  route aborts (`internetdisconnected`) or re-labels (an unknown action id — an old tab) every server action for a few
  seconds: the guest table page opening (menu stays, no card), a staff call card's *On my way* (the card says No
  connection, no card), the floor's *I'll take it* (Connection lost inside the frame, then the floor by itself, ~2.3 s).
  Before the fix: Reconnecting… then the card on the guest page; the whole app reloading from the call card. Screens `s150/`.
- **`pw/side150.mjs`** — the sidebar's groups at 1440 dark, 1920 paper, 1194 Classic, Compact, Floating: every group's
  title, where its words start against the rows' icons, the gaps between groups (`TAG=before|after`); `side150b.mjs` the
  menu's foot, the icon rail (no headings, nine hairlines) and its drawer (ten headings), paper and royal.
- **`pw/money151.mjs` (11)** — Stage 1 money on a fresh `demo147.mjs` demo (registered, 5%, 10% service charge): a dish set
  to 18% + HSN in the editor; a QR order with the 10% offer — basket = quote = preview = bill; a till order with the switch
  on, a 5% + 18% tax table, switched off billed without service charge; a Swiggy order — 9(5), no GST; paid, then ₹100 cash
  and the rest by UPI refunded — two credit notes = the bill, cash out of the drawer, the refund link gone; Tax → Returns
  rows; 412 paper fits. Screens `s151/`. **Note:** a dish card is drawn twice on the menu (phone list + grid) — wait with
  `state: "attached"` and click `:visible`. `lib/billing.test.ts` (8) pins `computeBill` to the database's answers.
- **`pw/pay152.mjs` (7)** — items 13 and 12 on a fresh `demo147.mjs` demo. 13: a QR order billed at the counter → the guest's
  card shows "Pay ₹X" = the bill and stays out 24 s → the pay page is the bill's own link with "Back to the menu" → the
  counter takes it → the page says Paid by itself → back at the table "Paid · thank you!", the table free, its cleaning job
  pending. 12: a network drop on the floor's *I'll take it* → no client_errors row; the same button with an unknown action
  id (an old tab) → one row, kind stale, path /orders. Screens `s152/`. Card through Razorpay needs a connected test account
  and was not run here.
- **Speed probes, 2026-10-29** (all on a fresh `demo147.mjs` demo, `BASE=` for the live site): `pw/perf153.mjs` — each
  screen cold and warm by the browser's own clocks (first byte, first paint, load, script bytes, requests); `signin153.mjs` —
  every request from Enter to the first screen; `tap153b.mjs` — one tap taken apart **timed inside the page** (Playwright's
  click adds ~0.5 s of its own); `flood153.mjs` — screen requests in the 6 s after the Control room loads (20–22 live →
  12 after the menu links stopped prefetching).
- **`pw/fence150.mjs` (3)** — 0150 from the screens: the kitchen's Start cooking → Food ready → Served writes each line's status
  with no refusal; the resort folio's charge posts with a `charge.add` audit line (demoResort.json — a resort demo; the folio
  has three "Post" buttons, scope the tap to the charge's own box). `pay152` and `money151` also pass with the fences on.
- **`pw/plans151.mjs` (3)** — /membership: the Restaurant plan's prices from the database, a price changed in the plan shows at
  once, a resort sees the Hotel & resort plan; the prices are put back as found.
- **`pw/site154.mjs` (9)** — the public site (site.md). Once in five runs the Tamil check failed and passed on the rerun (the
  dictionary has 2.5 s to arrive).
- **Migrations:** `node scripts/migrate.mjs` refuses the live database without `--live` (data-and-rls.md).
- **`pw/conn155.mjs` (4)** — the links wait, then work (connections.md): the delivery webhook's GET names a real channel
  (200) and 404s a mistyped one, an order POSTed there lands as `new`; on the resort, connecting a room site with a pasted
  calendar syncs on save and the toast says so — on this machine "Channel sync is not available on this server." (no
  service-role key), which the check accepts. It picks a site not yet connected (an earlier run takes one) and nulls the
  demo's `enabled_modules` first. Webhook tokens stay in memory, never printed. Restaurant demo147.json, resort demoResort.json.
- **`pw/links156.mjs` (24)** — the hand-offs between sections, as each demo's owner through the screens' own calls (no browser):
  POS → kitchen (Start → Ready → Served) → bill → cash → table free + cleaning job → cleaned; the bill's phone becomes a customer;
  stock drawn by recipe; a phone booking for ten minutes ahead with no table → held (0154) → seated → its order; a Swiggy order in →
  accepted → a kitchen ticket. Resort: booked today → Arriving; a booking whose day has come → Arriving on the next draw (0154);
  check-in → occupied; a takeaway charged to the room; check-out → cleaning + housekeeping job + invoice. **Read the folio balance
  as the owner** (`folio_totals` reads the signed-in property — over the plain database connection it is null and check-out is
  refused, which is right). `m/gst156.mjs` gives one dish 18% and charges it to a room: before 0155 the folio said ₹18, the bill
  ₹64.80; `m/gst156b.mjs` after: ₹64.80. demo147.json, demoResort.json; signs out.
- **`pw/shots156.mjs` (7)** — after the shorter copy and 0154, in WebKit: 18 restaurant and 9 resort screens open at 1440 and
  412 with no crash card and no console error; a phone booking for 15 minutes ahead, 4 people, Table *Auto* → a table held
  (reserved) and named on its card (`[data-res-table]`); Settings, Reservations and Connections in Tamil with no English left
  but data. **Let the landing page settle (3 s) before walking** — leaving it mid-load reports its half-loaded chunk as a page
  error; WebKit also reports a request cut off by navigation as "access control checks" / "Load failed" — filter those, not
  real errors. **After a rebuild, stop the old `next start` by its command line** (the npx parent and the next child):
  stopping only the listener on the port left it serving the old manifest, and every screen crashed on 400 chunks.
- **`pw/shots157.mjs` (15)** — the owner's 16 points in WebKit, failing on any native dialog: the table sheet without the QR block;
  the POS at a table with no type tiles, prices hidden then shown, the capsule stepper, Preview; "Jain" on the kitchen ticket
  (`[data-kot-note]`); the bill's Discount / Guest folded and opening; the rail's ☰ → ✕ with the full list and no fold row (set
  `df-sidebar` = rail first, remove it after); the folio's Check out asking in `[data-ask]` and Cancel leaving the guest in; the
  phone profile's Sign out asking first (open it with `[data-tab="me"]:visible` — there is a hidden copy); a pasted "id / password"
  split on /login (a `ClipboardEvent` with a `DataTransfer`). `pw/empty157.mjs` takes a **demo's** tables away to photograph the
  Tables empty state at 1194 and 412. Unit tests: 218 (7 new, `pasteLogin`).

- **`r157.mjs` (2026-10-30, scratchpad, WebKit at 1194x834 and 834x1194 — 39 checks):** a restaurant and a hotel demo; a waiter, a
  busser, a cleaner and a room attendant made with the owner's `staff_create_login` (a `.invalid` contact address) and deleted after.
  Cleaning tile: owner Assign → sheet → given to the busser → busser takes it; waiter sees Waiting to clean; the board for cleaner,
  owner, waiter. Selects: no top/bottom padding (Tables' zone, Work records). Till: Choose beside − / +, the guest key. Attendance
  1/2/3 across at 1194, three not offered upright. Labour: Calendar | Compact + pin across a reload; Pay ₹560, 1 week ₹3,920,
  editable. Hotel: Room status in the menu and head, an attendant sent away; New booking's Room fills the name, saves booking_id,
  the card and the front desk show the room; the in-house Table key opens New booking with it. `next dev` ran out of memory under
  it twice — run it against a production build (`NEXT_DIST_DIR=… next build`, then `next start`).
- **`pw/shots159.mjs` (9)** — the owner's 7 points of 2026-10-31 in WebKit: the folio slip's name ≥18px below the slot with no shade;
  print media on the folio and an invoice (0 boxes outside `[data-print-root]`, no sidebar); Room status Fail → `[data-ask-text]` with
  reasons; Guest book cards equal height per row (**switch to Cards first — wide screens open on Table, the cards measure 0**); the POS
  head's table on one line at 1194 and 1366 with the guest fields open; the waiting list after two `queue_join`s and Call next → `called`.
  Earlier runs check the resort demo's guests out — the probe checks a reserved one in first (demo rows only).

## 2026-11-01 — the owner's round (0158), scratchpad
| Suite | Checks | What |
| --- | --- | --- |
| `dry158.mjs` | 21 | 0158 rolled back on manoooo: the stuck tickets closed, a running ticket cancelled whole closes; `_clean_fits` for a Room Attendant, a housekeeping role, a Steward, the bosses, an Electrician; `clean_take` refusals and the given-to-you case; `clean_auto_assign` from a waiter's device for a table and a room (cleaners freed first — it skips the busy), the guard still refusing the waiter's own write, the switch off, `clean_auto_save` owner-only; `clean_board.people[].position`. |
| `r159.mjs` | 26 per theme (dark, paper) | WebKit, production build, two demos and five staff made through `staff_create_login`: sign-in with a temporary password → Continue / Save (installed app and tab) lands with ≤ 1 `replaceState` and no error (**wait 10 s** — the loop began ~1 s after arriving, a 3.5 s wait missed it); the till keeps its ticket across Orders and back, another table starts empty, sending clears it; a ready order cancelled whole leaves no Ready ticket; the ready dock's card and a Served that stays; no order button on a cleaning table; Who cleans lists only the cleaner and the busser; Assigned column; owner Assign / cleaner I'll take it / waiter nothing; the 5-minute hand-out from a waiter's open device; Work: electrician takes, supervisor 2 does not, Give to… only Engineering, 1194/834/412 columns; the rail's head gap and the installed app's drawer height. `ONLY=login,pos,ready,clean,work,rail`. The hotel demo for `rail` can hit the Micro database's statement timeout — run `ONLY=rail` again. |
| `live159b.mjs` | — | the sign-in flow against a base URL (`LIVE=`), counting `history.replaceState` calls and their callers — 186 on the live site before the fix, 1 after. |
- A server left over on the port answers from a deleted build (chunks 404, the action 500): kill every node on the port before restarting.

- **`pw/shots160.mjs` (12)** — assign is a supervisor's and above (0159/0160), on a phone in WebKit. The resort demo's owner makes
  three sign-ins through `staff_create_login` (Executive Housekeeper = supervisor, Floor Supervisor = supervisor_2, Room Attendant =
  housekeeping; position set in SQL, `must_change_password` off), then rooms to clean (one given to the attendant), a room to inspect
  (`hk_inspect_required` on) and two Work jobs. Per person: Give to… / Assign / New job / New task / I'll take it / Start / To inspect on
  Cleaning, Work and Room status (**tap the Tasks segment first on a phone**; a Room Attendant has no Room status — /home), then the API
  refuses the Floor Supervisor's `clean_assign` and allows the supervisor's. dropdemos removes the demo and its sign-ins.

## 2026-11-03 — Pulse: a waiting guest holds a table (0164)
- `dry164.mjs` (17, rolled back — data-and-rls.md, *0164*).
- `pulse164.mjs` (WebKit, production build on :3164, a fresh demo restaurant as its owner, deleted after; `THEME`, `WIDTHS`): Add from
  the screen (type until Add is live — a name typed before hydration is lost) → the smallest free table that fits, in the database and
  on the card; Table → another table → refresh → still hers; Reserved shows *Held · Asha*, Free does not; every free table held → the
  next guest *No table yet*, none held twice; Table ready → *Seat at T10* → refresh → In use · *just seated* (the reported bug); a guest
  leaves → the tableless guest gets theirs; an order cancelled → the next tableless guest gets that table; Join by QR — How guests use it
  above the code and the list, no picker, no No-show, Call next → the first guest holding a table; every width without sideways scroll,
  every card button 44px on touch, no page errors (WebKit's "access control checks" / "Load failed" for a fetch cut off by a reload are
  not counted).

## 2026-11-02 — Master control → Flow tests
- The app now runs the testing flow by itself (admin-and-membership.md, *Flow tests*): the owner presses *Start full test* or
  picks a section, a flow or a page. It is a monitor, like Testing — not a substitute for the gates or the browser suites.
- `dry161.mjs` (9, rolled back): `flowtest_admin` prepares, frees a table, ages a job and sweeps a demo; refuses a real property,
  the demo's owner and a stranger.
- `t161/` (scratchpad). Probes have no master login, and running the route as the master against the live database is not
  allowed from here, so: `run162.mjs` bundles the real route with `supabase-stub2.ts` — `is_master` answered yes and
  `flowtest_admin` answered by the same statements 0161's function runs, demo properties only — and runs a whole plan against
  the app at :3163 (`MODE=full | flow:<key> | group:<title> | page:<r|h>:<href>`). Everything else goes through the demo owner's
  and staff's own sessions, as live. 2026-11-02: **full — 117 steps, 164 checks passed, 0 warnings, 0 failed, 30 s**, both demos
  and their logins swept. `ui/build.cjs` bundles the real `FlowTestsClient`; `ui161.mjs` serves it in the app's CSS at `/__flow`
  and answers its calls with that route in-process (`REAL=1`) or made-up answers (`MOCK=1`): five widths, the four modes, a
  one-page run, the Room booking flow, the *Orders & kitchen* section and (`FULL=1`) the whole application. Through the screen
  (dark and paper, 2026-11-02): all four pass; the full run read 162 passed · 2 warnings · 0 failed — the warnings are pages
  over 2.5 s (`/tax`, `/staff`, once `/orders`) on a local `next start` talking to the Micro database. A slow page is a warning,
  never a fail, and the probes accept it.
- Found by the first real run: the billing steps ran Paid before the second round was cancelled, so its open order kept T1 in
  use — `settle_bill` frees a table only when no order on it is open (correct). Void-and-cancel now runs before Paid. A cleaner
  (employee) holds no section of their own; the roles check expects that and opens their Cleaning board instead.

- **`pw/shots162.mjs` (11)** — each person's checklists (0162). Resort demo with four lists (Housekeeping, the Room Attendant
  position, Kitchen, everyone). The owner adds a Room Attendant through Add staff at 1440: the chips start from the position, two taps
  → "Changed", saved as one `people` and one `people_off`; Checklists shows `[data-list-people]` on 2 cards; she signs in (412): her
  Checklists and My day, and the API refuses her tick on the list she was taken off and her own `staff_checklists_set`; the owner's
  Access on a phone (chips ≥44px) → Reset → Save clears both; 834 paper; a supervisor reads "Sees every checklist". **At 834 the
  Staff screen opens on Table — tap `[data-view-pick="cards"]` before "Access for …".** Add staff's slip regexes as `cleaner.mjs`.

- **`pw/shots163.mjs` (29)** — the owner's iPad round of 2026-11-02. Sign-in at 11 sizes and 3 themes: the board's drawn
  rect (transforms included) between the line and the tagline − 8, inside the window, or hidden; the installed-iPad stand-in (lift the
  `data-app` rules out of `(any-pointer: coarse)` — headless WebKit never matches it — set `--sat`/`--sab-gap` 24px and measure
  **`body .deck`**: `<body>` itself carries `.deck`, so `.deck` alone measures the body); the loader's sw.js v21; Front desk on a
  demo resort with one arrival (then the guest checked in): heads level, empties filling their row; Kitchen heads one line, empties.
  **After a rebuild, stop the old `next start` by its PID before starting another** — a second one fails on the port and the old one
  serves the new HTML with the old CSS names (every layout check fails at once).

- **`pw/shots164.mjs` (15)** — a channel order's reference on its kitchen ticket (0163). Resort demo: a Swiggy and a table-QR
  online order inserted, then accepted through `accept_online_order` with the owner's own token (signed out after), and a till order
  with notes "Jain". DB: no note, tickets linked. Kitchen at 1194 dark / 1440 colourful dark / 412 paper: `[data-kt-ref]` "Swiggy·123456"
  (title "Swiggy · TEST-123456") and "QR·2fee", no `[data-kot-note]` on them, "Jain" kept, chips 24px. **Wait ~2.5 s after sign-in before
  going to /kitchen** — on a phone the post-sign-in redirect interrupts the navigation.

- **`pw/shots165.mjs` (10)** — *Add items* joins the open order (0165). Resort demo, `stock_block` off; the first order through
  `place_order` with the owner's token (signed out after). Order page `[data-add-items]` → till `[data-adding]` (on 834 open the ticket
  with "See the ticket") → **tap the dish card by its name** (`main` getByText — the old `[data-tile] button.more` no longer matches the
  cards) → `[data-send]` / `[data-bar-send]` → back on the order; DB: one open order on the table, 2 tickets, total grew by the dish.
  `[data-adding-off]` → a separate order is still a new one.

- **`pw/shots165.mjs` now 11** (2026-11-03, after 0166): step 2 checks a table's strip has no `[data-adding-off]`, then a takeaway
  (placed with the owner's token) opened with `?add=` — *Separate order* lets go and Send makes a new order, the first parcel unchanged.
- **shots166.mjs + dry166.cjs (2026-11-03, dineflow-31 — 0166, a table or room only once it is free).** `dry166.cjs` (41, rolled
  back): see data-and-rls.md 0166. `shots166.mjs` (64) makes a Try-Demo resort (id in `demo_ids.txt`, `drop49.cjs` deletes it),
  switches on Reservations and Housekeeping for it, gives table A an order through `place_order`, opens a cleaning job on table B, makes
  room 1 dirty, room 2 out of order, room 3 ready, and adds one table booking; checks through the API that a second order on A, an order
  on B and B's QR are refused; then at 1440 dark · 1194 paper · 834 bright · 412 royal · 1920 colour: the till on A adds to its order
  (`[data-adding]`, no `[data-adding-off]`), the till on B chooses no table and its picker leaves B out, Tables' B sheet has
  `[data-take-blocked]`, Seat now disables A and B (`[data-busy]`, keys ≥ 44px on touch), the order's Move has B disabled, New booking
  today has room 1 disabled "Being cleaned", room 2 absent, room 3 pickable, and in three days room 1 pickable; no sideways scroll. Puts
  back the booking and the cleaning job; the demo goes with drop49.

- **`pw/offline168.mjs` (8)** — offline Step 1. **Runs in Microsoft Edge** (`chromium.launch({ channel: "msedge" })`): in Playwright's
  WebKit every navigation through the service worker while `setOffline(true)` fails with "WebKit encountered an internal error", and
  `page.route` does not see requests the worker sends — use Edge for anything with the service worker. "No internet" is stood in inside
  the page (an init script makes POSTs and `/api/health` reject with `TypeError("Load failed")` while `window.__cut`). Checks: the
  warm-up keeps pages and build files (v22); Send with no internet → "Saved on this device", the pill and its list; line back → sent once
  (one open order, outbox 0); offline the kitchen and the till (`?table=…&add=…`) open from the device. `tap168.mjs` times taps from
  inside the page (live: `BASE` default; `W`, `PATHS`).
- **`lib/offline/sendOrQueue.test.ts` (6)** — isNetworkError, the narrowed "already", sendOrQueue's three paths. Unit tests 236.

- **`pw/room170.mjs` (19)** — order from the room, Edge, :3143, a fresh demo resort (`create_demo_sandbox`, its id in
  demo_ids.txt — run dropdemos after; the demo's login is `login_email`). Guest at 412: banner, no tabs, the sheet asks 4 digits,
  "On your room bill", a wrong try refused, the right one placed (auto-accept on) → "The kitchen has it as order #n", Order more →
  "Confirmed for this stay" with no digits; DB one room-service order, two tickets; an empty room says so at 834. Staff at 1440:
  the kitchen chip "Room", served → the folio's "Room service #n" + GST, the room QR sheet a card per room, Settings' link.
  Page errors are tagged by step (React #418 seen at the 834 step in 2 of 5 runs — open). `hyd170`, `guest170`, `fresh170` hunt it.

- **`pw/book171.mjs` (51)** — Book a room, Edge, :3143, a fresh demo resort (demo_ids.txt; dropdemos after) with a VIP returning guest.
  1440 dark: Rooms' ready card shows Book and opens the sheet with that room picked; four steps; the button says *Add the guest's name*;
  the nights counter moves check-out; "3 nights · 3 guests"; "Pri" offers the guest, Use fills her; total = nights × rate + GST by
  `roomGstFor`; the *1 night* advance → *Due*; Phone; a note; Confirm → the folio, and the row has the guest (no duplicate), dates, rate,
  adults, source, note and the advance; closing clears `?new`; no page errors. 1920/1440/1194/834/412 dark and 834 paper/colour/bright,
  412 royal: the foot on screen at rest, no sideways overflow, every sheet control ≥ 44px on touch, 0166 rooms disabled with a why, one
  night offers no separate Full stay. (shots166's "New booking" button is now *Book a room*, `[data-fd-new-booking]`.)

## 2026-11-04 — `pw/s172.mjs` (scratchpad): the owner's 16 points, 114 checks
- A fresh demo resort, seeded: a returning guest with a phone only; six stays in house; a stranger's dine-in order, a till room-service
  ticket for one room, a printed unpaid bill, a merge (T4 into T3, `merged_into`), a table booked at 19:30.
- Flow at 1440 dark: the Tables tile and its numbers; In house 1 full + 5 compact; Book a room — the five fields, the button's order,
  "+91 98765 43210" → 9876543210, 14 typed digits keep ten, a half-typed phone rings red, Aadhaar's last 4 digits only, the saved guest;
  a returning guest asked only email + ID, the record updated, no duplicate; the folio — Front desk link, stay pill, charge picker (list,
  own words, keyboard), Laundry ₹150 posted, the payment follows the balance and Check out is ready, no stranger's order, Another order,
  the room's own ticket on its folio, *Used here* with "₹150 last time"; check out → `?done=checkout` banner, Print in view, Front desk
  link, after `afterprint` Back is the main key; Rooms — every occupied room *Occupied*, no pencil, a free room keeps it; Room status — no
  room with a guest on the board, Give to… above Done, three tabs, New task's form; Reservations — the 19:30 table not offered at 19:30;
  Tables — "+ T4" on T3, bill out → Add items disabled; the order page "T3 + T4" and *Merged · 2 tables*, a printed bill's Add items
  blocked; no page errors.
- Layout: front desk, folio, invoice, rooms, room status, tables at 1920/1440/1194/834/412 dark and 834 paper/colour/bright/royal — no
  sideways scroll, the new keys ≥44px on touch. Shots in `s172/`.
- **The probe's own mistakes, so they are not made again:** `innerText` returns CSS upper-case ("USED HERE"), so compare text without
  case; the merged order's head puts "T3 + T4" in the `h1` and *Merged · 2 tables* in `[data-merged-head]`.
- A React #418 (hydration) showed twice on the first page after sign-in at 1440 dark across three full runs; 27 targeted reloads of
  /frontdesk and /dashboard gave none. Same open item as the storefront room page's.

## 2026-11-05 — Master control → Data (0172)
| Probe (scratchpad) | Checks | What |
| --- | --- | --- |
| `dry172.mjs` | 51 | 0172 in a rolled-back transaction as master / owner / anon / service role (`LIVE=1` runs the same on the live database without applying). Pass params as `$1::text::jsonb` — postgres.js JSON-encodes a string bound to jsonb a second time (the first run's 11 failures were that, not the migration). |
| `lib/backup/backup.test.ts` (committed) | 16 | the file round trip and every way `verifyBackup` fails, secrets stripped, file names; restore order with a cycle, parents, pruning; **AWS's own Signature V4 example** (`f0e8bdb8…`), path-style keys, Test connection against a stand-in store; Supabase's backups list and a refused token. |
| `eng/engine172.test.ts` (own vitest config, `server-only` stubbed) | 6 | `lib/backup/run.ts` on the live data in ONE rolled-back transaction as the master's claims; storage an in-memory map. Full backup (116 tables, 52 561 rows, 2 files, 3.5 MB, 20 s), Check passes and catches one flipped byte, Restore's contents, a deleted order with its lines and tickets back (12 rows, stock ledger unchanged), one property's export (its rows only, no secrets, no sign-ins), keep-1 pruning. In one transaction `now()` stands still — age the first backup before pruning. |
| `pw/e172.mjs` | 24 | signed out: every op 401, the page → /login, the nightly route 503 without CRON_SECRET; a demo owner: every op 403, the page → /dashboard, the 0172 functions refused by the database with their own token, the backups folder lists nothing and refuses a write, `data_settings` unreadable. |
| `pw/n172.mjs` | — | the nightly route with a one-off CRON_SECRET (`pw/start172.mjs`): a wrong key 401; then **503 "SUPABASE_SERVICE_ROLE_KEY is not set"** — the development machine has no service-role key, so the scheduled run cannot be exercised here; it is the same on Vercel until the key is set. |
| `pw/d172.mjs` | ~90 | the screens as Master control at 1920/1440/1194/834/412 and four more themes: Back up now, download and read the file, Check, export a demo and restore a deleted row from it, Server, Clean-up (preview only), Off-site (an unreachable store, a refused token), sideways scroll and 44px keys, then deletes its backups and puts `data_settings` back. **Needs the master's sign-in**: `MASTER_EMAIL` and `MASTER_PASSWORD` set in the owner's own terminal (never printed). Not run on 2026-11-05 — the password 0011 shipped with no longer signs in (changed), and making a throwaway login a platform admin for the run was refused. |

## 2026-11-05 — Data → Servers (0173 / 0174)
| Probe (scratchpad) | Checks | What |
| --- | --- | --- |
| `dry173.mjs` | 53 | 0173 + 0174 in one rolled-back transaction (`LIVE=1` against the live database): the list, add (token shape, hint, logged), a wrong token refused and counted, poll → report, version, online; a queued command handed out once; log start/done as the node (server_id set, no actor); rows, tables, users by token; inventory with the backup's figures; restore refused without a command, with the wrong table, never inserting on a preview, inserting on a real one, logged against the master; delete clears inventory and record; 0174's self-prune; the Server connection switch and its log; settings, rotate, records, activity; an owner refused 7 ways, anon refused, the cloud not pausable or removable. Each case in its own savepoint — an expected refusal must not abort the transaction. |
| `pw/node173.mjs` | 18 | the real node (`public/data-node`) against the live cloud with a real server row: poll, backup (52 566 rows, 3.53 MB, 9 s), verify, report, a demo's export, restore preview and restore of a deleted row from the node's own file, prune to 1, delete (a `..` name ignored), a wrong token over HTTPS. Put back: the server (cascade), its records forgotten, the demo swept, the scratch folder removed. |
| `lib/backup/advisor.test.ts` (committed) | 11 | the findings over a healthy set-up, no backup, stale + keys + download, an offline/paused/full node, space and clean-up thresholds, ordering; the rule answers for the six questions, with the real figures. |
| `pw/shots173.mjs` | 30 shots | every Data screen from a figure-driven preview page (deleted after) at 1440/412 dark, 834 paper, 1920 royal, 1194 colour, 834 bright — no sideways scroll, no key under 44px on touch. The screens as the real master are still unverified (no master sign-in available to the probes). |

## 2026-11-22 — Data → NAS, the node 1.2.0, the documents' stored copy (0189 / 0190)
| Probe (scratchpad) | Checks | What |
| --- | --- | --- |
| `dry189.mjs` | 17 | 0189 in a rolled-back transaction (`--live` applies and records): kind + op checks, the compliance bucket (private, 20 MB) and its four policies, the file columns; as master — a NAS without a brand refused, add with token, the three-argument `data_server_add` for an own server, `data_servers_get` with brand / switches / default buckets, `mirror` refused while the switch is off, `data_server_set` keeping only real buckets, a mirror queued; as the node (anon) — `auth`, `poll` carrying brand / switch / buckets and the job, `mirror_list` of brand (public), attendance and site refused; `done` leaving `mirror_report` / `mirror_at`; the policy fences by folder and role. **Applied live 2026-11-22.** |
| `dry190.mjs` | 5 | `nas_keeps_files()` as a tenant: false with no NAS copy, data_servers itself still permission-denied, unchanged with the switch on but no finished copy, true once `mirror_at` is set, anon refused. **Applied live 2026-11-22.** |
| `lib/backup/mirror.test.ts` (committed) | 6 | `mirrorPlan` (new, changed, unchanged, gone from the cloud), empty / missing index, `mirrorPath` keeps folders and drops `..`, `mirrorStats`, the node is 1.2.0. |
| `nas-e2e.mjs` | 18 | **the whole flow with no NAS**: a throwaway owner puts a PDF in the private bucket through the storage policy (another property's folder refused); as master a NAS "E2E Synology" with both switches and a Copy now; the real node imported with env pointing at a scratch folder and `DINEFLOW_CLOUD_URL` = the dev server; the route's fences (no token 400, wrong token 403, a bucket not for this NAS 403, right token → **503 "needs SUPABASE_SERVICE_ROLE_KEY"** because this machine has no key, as the live site has none); one `tick()`: poll → the brand logo copied from the public bucket, the document counted as waiting with the reason, report on the row, the node known as 1.2.0, the file on disk byte for byte, `index.json`; a second copy copies nothing; the nightly (hour 0) backs up (122 tables, 53 089 rows, 3.58 MB, 6.8 s) and mirrors, and the next poll's report carries `mirror_last`, `files_dir`, `mirrored`; `nas_keeps_files()` true; `data_servers_get` online with the report. Puts back: the NAS row, its jobs and records, the demo property, its object. |
| `docker-e2e.mjs` | 7 | **the NAS recipe itself, in a container** (Docker Desktop on this machine): the page's `docker-compose.yml` for QNAP with a scratch folder as `/data` and the dev server as the site; `node:20-alpine` `wget`s the node from `/data-node/`, starts 1.2.0, connects by token and reports Linux + `/data/files`; a Copy now from Master control reaches it and the logo lands in `files/brand/<property>/…`; the NAS page's report; a Back up now lands in `backups/`. First run 6/7 — the backup hit **anon's 3 s `statement_timeout`** on one row page; second run 7/7. The node now retries a timed-out page in halves. |
| `pw/tax-docs.mjs` | 24 | Tax → Documents with a stored copy (see tax-and-compliance.md, Verify) at dark 1440 and paper 412 — no page errors, no sideways scroll. |
| `pw/nas-shots.mjs`, `nas-shots4.mjs` | 23 shots | the NAS page from the harness `app/get/nas-probe` (deleted before commit; it rendered NasClient with sample data for `?what=one|empty|wait|add|setup|setup-qnap|tax`) at 1920 / 1440 / 1194 / 834 / 412 in all four themes — no errors, no overflow. Real-screen shots of Tax → Documents came from `pw/tax-docs.mjs`. |

Gates on the result: lint 0 errors, typecheck clean, **433 unit tests in 57 files**, build clean (into a private dist).

## 2026-12-02 — Chat (0213): `dry213.mjs` (74) and `chat-probe.mjs` (122), scratchpad

- **`dry213.mjs`** — applies 0213 inside one transaction on the live database and always rolls back: two throwaway
  properties (A, B) and nine people (A: owner, manager, supervisor, 2nd-level supervisor, waiter, chef, a switched-off chef;
  B: owner, waiter) made by direct SQL (`auth.users` + `profiles`), each acted as with `set local role authenticated` +
  `request.jwt.claims` inside a savepoint. Checks grants, definer + search_path on all 10 functions, the realtime
  publication, pairs private (a manager and the owner read 0 of two others' messages), cross-property sends refused, the
  replay, the board's people and unread, read marks, the top three only, Seen by and its readers, remove (author or owner),
  outlet access, the add-on off (refused, `chat_unread` 0/0), anon refused, 40 a minute. Time the disk first (rule 2).
- **`chat-probe.mjs`** — playwright-core (`channel: "chrome"`, installed in `<scratchpad>/shots`) against a private
  `next dev` (`NEXT_DIST_DIR=.next-dev-chat`, port 3157). A demo restaurant (`create_demo_sandbox`) plus a manager, a
  waiter and a chef by direct SQL; sign-in with `signInWithPassword` and the `sb-<ref>-auth-token` cookie (`base64-` +
  base64url, 3 180-character chunks). `navigator.vibrate` is wrapped in an init script to record each pattern. Two
  browsers (owner 1440, waiter 412 touch): the announcement banner and its 3-long buzz on another screen, the key's count
  in orange, NEW from the banner, Seen by 1 of 3 and who, a message card + 2-pulse buzz on the dashboard, ✓✓ live, no buzz
  on the open conversation, a manager cannot read the pair; then 5 widths × 4 themes — **the theme actually worn**
  (`<html data-theme / data-palette>`): set `df-theme` **and** `df-theme-saved` to another value, or `settleTheme` follows
  the login's saved theme and every context is dark — no sideways scroll, the box in view, 44 px taps on touch, Send clear
  of Assist. Console errors fail it, except the dev-only hydration warning whose every diff line is the root layout
  script's `nonce` (Chrome hides it from the DOM; seen on /home and /dashboard too). `finally` deletes the property's logins
  and the property by id and prints what is left (0 / 0 / 0).

## 2026-12-08 — TV signage (0218): `dry0218.mjs` (54) and `signage-probe.mjs` (25), scratchpad

- **`dry0218.mjs`** — applies 0218 in one transaction on the live database and rolls back: two throwaway properties made
  by direct SQL, an owner, a manager and a waiter, each acted as inside a savepoint (`set local role` + claims; the
  savepoint goes *inside* the act-as helper, or a refused call aborts the whole transaction). The stored object's own size
  and type, bad paths refused, the 250 MB / 50 MB / 100-item caps, the feed's answers (same, changed, wrong key, new link,
  no loop), another owner and a waiter refused, no direct writes, anon, the storage policies, the add-on off.
- **`signage-probe.mjs`** — playwright-core (`channel: "chrome"`) against `next start -p 3218` of the worktree's own build.
  A demo restaurant and a demo resort; uploads a 3000×2000 PNG (4.3 MB → 1920×1280 WebP) and a short WebM; a loop of
  both; the TV page goes round three times with **each file fetched once** (counted on the network), Cache Storage holds
  them, the page plays on with the network cut, Play once stops on the last step, portrait turns the frame within one
  poll, a new link switches the old TV off, the feed polls every 30 s. Then 2 kinds × 4 themes × 5 widths of the settings
  page: no sideways scroll, no error, 44 px taps on touch (the shell's Back button is skipped — 36 px with a 44 px ring).
  `finally` removes the storage objects and the properties by id and prints what is left (0).
- **Times (0219), added to `signage-probe.mjs` (39 checks in all; `dry0219.mjs` 33 for the database):** a Breakfast loop
  of a third, new picture; a time set **two minutes ahead** (one minute is too close — the TV's next ask may come after
  the time has started, and the offline check then proves nothing); the TV must ask once and keep 3 files while still on
  its own loop; then offline, it changes to Breakfast at its minute, plays it from a `blob:` copy, and changes back at
  the end — all with no internet. Then the page: Add time → Every day, from 5 min ago to 20 min on → saved, the card
  lists it and says *Now playing: Breakfast*, the TV follows within the poll; an overlapping time is refused with a
  message; deleting the loop takes its time. Wait for Cache Storage with a node loop: `waitForFunction` with an async
  check returns at once (a promise is truthy). The TV's loop is read from `data-signage-loop`.

## 2026-12-12 — the B6b deploy: 500 on `/` and `/login` (a build flake), and one #418 that did not repeat

- **What happened:** the push of 9a8afa0 built from a restored build cache (dpl_3hZy). Its `/` and `/login` answered 500 —
  *TypeError: T is not a function* in `doRender`, 15 + 15 log lines, nothing on any other path — from about 17:34 to 17:40 UTC,
  so nobody could open the sign-in page. Every gate and the local production build were green; the same commit built
  again (redeploy, `forceNew`) served both with 200. The same error as the 2026-12-03 prerender flake and the 2026-12-08 reused
  `.next` — a build fault, not the change.
- **What was done:** instant rollback to the previous production deployment (both pages 200 within seconds), redeploy of the
  same commit, both pages checked on its own URL, then promote. Rule 5 above comes from this.
- **The #418:** the first live run of `desk228.mjs`, started a minute after the promote, saw one React #418 (24/25); four later
  runs were 25/25. `h418.mjs` (scratchpad, 2026-12-12 version): the board and two folios kept by the worker at :48 of a minute
  and opened offline in the next minute, twice — no error, and the kept HTML and the hydrated page differ only in the offline
  note and the pill (drawn after hydration). Taken as the minute after a promote, when pages of the old and new builds can still
  meet; run a probe two or more minutes after a promote.
- **The second 500 — the docs push (3079c3b), about 18:44:45–18:50 UTC:** its build took 19 s. The log said `@dineflow/web:build:
  cache hit, replaying logs` and "FULL TURBO", and `/api/version` named **dpl_3hZy**: Turborepo's remote cache had handed back
  the broken 3hZy `.next`. A docs-only commit does not change `apps/web`'s inputs, so the task hash was the same. The build id
  (`NEXT_PUBLIC_BUILD_ID` ← `VERCEL_DEPLOYMENT_ID`, next.config.ts) is baked in at build time and was not part of the hash. It was
  handled like the first: rollback, redeploy (a real 4-minute build), own URL checked, promote — dpl_CXPM. **Fix:** the
  `build` task in `turbo.json` lists `VERCEL_DEPLOYMENT_ID` and `VERCEL_GIT_COMMIT_SHA` under `env`, so every deployment has its
  own hash and really builds (dry run: two ids → `193d198f…` / `cd2e6b77…`). Do not take them out to get faster builds.

## 2026-12-17 — the flake's cause: webpack's cache, restored by Vercel

- **What happened:** the push of f1eb46a (dpl_8bQd) gave `/` and `/login` 500 *T is not a function* in `doRender` from
  15:33:38 to 15:34:05 UTC. It was handled by rule 5 above: rollback to dpl_6STn, rebuild with `forceNew`, check `/login` on
  the deployment's own URL, then promote dpl_29XH.
- **The difference between the two logs:** both builds compiled for real (turbo `cache miss`, so this is not the 12-12
  replay). The broken one said *Restored build cache from previous deployment (BFrA…)*. The good one said *Skipping build
  cache, deployment was triggered without cache*. dpl_3hZy (12-12) was also a restored-cache build. Every rebuild without the
  cache served 200.
- **The cause:** Vercel's build cache brings back `apps/web/.next/cache`, and webpack's persistent cache lives in it. A build
  that compiles on top of that cache can produce a server entry whose exports do not line up.
- **The fix:** `next.config.ts` sets `webpack(cfg, { dev })` → `cfg.cache = false` for every production build. The dev server
  keeps its cache. The pnpm store and `node_modules` are still restored, so only the compile runs from scratch.
- **Proof (local, f88194d + this change):**
  - The production build passed (exit 0).
  - `.next/cache` then held `eslint`, `fetch-cache` and `swc`, and no `webpack` folder.
  - On `next start`, `/` and `/login` answered 200 and `/dashboard` answered 307, with no "is not a function" in any page.
  - The proof on Vercel is the next push: its log may still say "Restored build cache", but the compile no longer reads it.
- **Rule 5 still stands:** if *T is not a function* ever comes back, roll back first, then look.

## 2026-12-03 — `h418.mjs` / `h418dev.mjs`: which page throws React #418, and on what text

- A demo owner (`create_demo_sandbox`) posts one announcement (`chat_announce`); each page (`PAGES=`, default chat, news, dashboard,
  home, orders, kitchen, billing) is opened in a fresh context at 1440 and 412, `REPS=` times (default 2), with `timezoneId:
  Asia/Kolkata`. `h418.mjs <base>` prints every page error with its page (the live site's #418 is minified: no text).
  `h418dev.mjs <base>` against a private `next dev` (`TZ=UTC NEXT_DIST_DIR=.next-h418`) prints the differing lines (+ browser,
  − server) and skips the dev-only nonce-only notice. **`SLOW=1` is what reproduces the live race** (CDP: 250 ms, 200 kB/s down):
  without it a local server answers too fast for a minute to pass between the two draws, and every page is clean. Deletes the
  announcement, the logins and the property by id. 2026-12-03: live ~1 in 3 loads → Kitchen + Billing 16/16 clean after the fix.

## 2026-12-13 — Cloud Box (0230): `dry230.mjs` (45) and `pw/cloudbox-shots.mjs` (184), scratchpad

| Probe | Checks | What |
| --- | --- | --- |
| `dry230.mjs` | 45 | 0230 in one rolled-back transaction (data-and-rls.md): master add / set / note; the key never in settings or the log; blank keeps, clear removes, malformed refused; a node gets no key and cannot note; the service role can; anon and a non-master refused on all seven functions; nothing left after. |
| `lib/instabox.test.ts` (committed) | 26 | every machine state → `boxView`, every wake answer → `wakeOutcome`, the timeout, the key never in an error or a report, the production base-URL lock. |
| `lib/backup/advisor.test.ts` (committed) | +9 | an asleep box is not offline; the seven Cloud Box findings and their order. |
| `pw/cloudbox-shots.mjs` | 184 | the Cloud Box screen from the harness `app/dine-cloudbox-probe` (deleted before commit; CloudBoxClient with eight sample boxes — running, asleep, paused by hand, stopped, on a break, node silent, not found, never read — and `?what=add|nokey|empty|one`) at 1920 / 1440 / 1194 / 834 / 412 in all four themes: no page or console error, the theme on `<html>`, no sideways scroll, 44 px targets on touch widths (the shared switch measured by its `::before` tap area, 59×45; a link inside a sentence is text), eight panels, Wake only on asleep, Start on the two by-hand states, the silent warning once. It found the phone-width squeeze of the key and machine-id fields. |

Not run: the API ops and the cron against the database (0230 went live just before the push; the ops need a signed-in master) or a real InstaBox machine — see admin-and-membership.md.

## 2026-12-17 — a refund takes back points (0237): `dry0237.mjs` (48), scratchpad

| Probe | Checks | What |
| --- | --- | --- |
| `dry0237.mjs` | 48 | Times `pg_timezone_names` three times a round and stops unless, in one of two rounds, the slowest is under 800 ms and the median under 300 ms; reads the live `issue_credit_note` (must equal 0226's file) and its grants; in one transaction it builds a throwaway property by hand (3 logins, a property with loyalty at 5 %, six guests, paid bills through `settle_bill` — not `create_demo_sandbox`, whose sweep of expired demos is heavy) and takes every answer of the OLD function in a savepoint it rolls back; applies 0237 and checks body, grants, overloads, `void_bill` / `bill_void_loyalty` untouched and the line diff to 0226 (2 changed, 20 added); then partial, closing and thirds notes, a guest short of points, no customer, redeemed points, a liquor note, the void path, the five refusals (as the throwaway cashier / waiter via `set local role authenticated` and JWT claims; anon) and points = sum(ledger). ROLLBACK; then the live body is 0226's and no probe property or login is left. Data-and-rls.md → 0237. |
| `lib/tally.test.ts` (committed) | +2 | a bill refunded in two notes undoes its Sales voucher ledger by ledger; the file's sign rule on both sides. |

## 2026-12-17 — part-paid bills (0238): `dry0238.mjs` (64), scratchpad

| Probe | Checks | What |
| --- | --- | --- |
| `dry0238.mjs` | 64 | 0238 in ONE rolled-back transaction (data-and-rls.md, 0238), run as `node dry0238.mjs <main checkout with .dineflow.env> <worktree>`; it times `pg_timezone_names` three times first. A throwaway property (logins for owner, cashier, waiter and chef, and a second property with its owner; tables; a loyalty guest; a gateway row with a fake key; bills written straight in) is made inside the transaction, so nothing outlives the rollback. Read-only part first: each live body diffed against the file (only the marked lines differ) and the live payments checked (none on an unpaid or void bill, none taken on another day than the bill's paid day). Then the old functions' answers, the migration, and the same calls again: a part payment recorded (who, when, by method) with the bill unpaid and its table occupied; a replay takes 0; money covering the balance refused; a second part, then `settle_bill` for the balance only (table freed, points once); an offline-style settle (`p_client_id` + a line client id) on a part-paid bill, replayed; void refused with the part-paid words; `shift_expected` and `close_day` by method with the balance as unpaid; a waiter, a chef, anon, ₹0, an empty list and another property's bill refused; the pay link's `due` and `pay_link_settle` recording the balance; the self-test invariants 0; after ROLLBACK every function as it was. |
| `lib/partpay.test.ts` | 10 | `paidSoFar`, `balanceDue` (never below 0, paise dust), `isPartPaid`, `payAgainst` (cash over the balance is change, last cash row first; non-cash sent as typed; short reported), `partPayAllowed` (the roles 0238 lets take a part payment). |
| `lib/payqr.test.ts` | +1 | `qrCredit` settles on the balance of a part-paid bill, a smaller credit is a claim, `due` absent = the total. |
| `lib/offline/local.test.ts` | +2 | a queued `bill_settle` on a bill part-paid meanwhile settles for the balance; short of it the job is held with the balance message (the first wording said "already paid" and the outbox deleted the job — `alreadyDone`). |

Not run: a browser walk (five widths × four themes, restaurant and resort) — 0238 is not applied and the database is live and shared. To run once it is applied: the bill page's part-pay button and confirm, the *Paid · Balance* block, Mark paid on the balance, the void refusal, Ready to bill / Today's bills / Tables / Bar tabs chips, Close shift's line, `/pay/<token>`, and the offline label.

## 2026-12-17 — the combined dry run (0237 + 0238 + 0239 + 0241): `dry-combined.mjs` (110), scratchpad `t6`

| Probe | Checks | What |
| --- | --- | --- |
| `dry-combined.mjs` | 110 | The four pending files applied **in order, exactly as they are**, in ONE transaction on the live database, rolled back; run as `node dry-combined.mjs <main checkout with .dineflow.env> <worktree>`. Times `pg_timezone_names` three times a round and stops unless, in one of two rounds, the slowest is under 800 ms and the median under 300 ms. Read-only part: none of the four recorded as applied; each live body equal to what its file re-makes but the marked lines (0237 ↔ 0226; 0238's seven; 0241 ↔ 0072 — one ledger line out, five `-- 0241` lines in); `loyalty_adjust` is 0077's (refuses below zero, so 0241 leaves it); the live payments (2 930 — none on an open or void bill, none on another day); no push tables; the highest credit note on live (1). Then it builds the throwaway data by hand inside the transaction (0237/0241's property: 3 logins, 12 guests, 19 bills; 0238's two: 5 logins, 4 tables, 7 bills; 0239's two: 3 logins) and takes every OLD answer in a savepoint it rolls back: the refund that left 70 points, CN-12345's cash note and audit label cut to "CN-1234", the void that left balance 0 against ledger sums of −30 / −50 / −10, the refused part payment, the old `close_day` and pay link. It applies the four, timing each, checks every body, grant, owner and overload, and re-runs the essential checks of `dry0237`, `dry0238` and `dry0239` in the one transaction, plus: a part-paid bill refused a credit note (the new words) and a void; notes 9999, 10000 and 12345 → CN-9999 / CN-10000 / CN-12345 in the cash note, the audit label and the ledger note, CN-0007 still padded; a void that stops at 0 writes what it took (held 100 → −50, 20 → −20, 0 → no row, 10 with 30 redeemed → +30 then −40); `loyalty_adjust` −41 of 40 refused; a bill paid in four parts, ₹105 refunded → 5 points back; points = sum(ledger) for all 13 guests, none below zero. It prints the lock window (first DDL to ROLLBACK — 0238's `alter table day_closes` and 0239's foreign keys hold their locks that long). After ROLLBACK every live function is as it was and no throwaway property or login is left. Run 2026-12-17: disk 74 / 72 / 65 ms; 0237 52 ms · 0238 86 ms · 0239 178 ms · 0241 36 ms; lock window 21.6 s; **110/110** (data-and-rls.md → 0241). |
| `app/(app)/tax/tallyDays.test.ts` | 4 | `tallyDays`' packing & delivery read against a mocked client that answers 1,000 rows a call: all 1,501 bills counted (₹15,000 + ₹25; pages 0–999 and 1,000–1,999, no `limit`, ordered by `bill_no`); a failed read and a failed second page each return `{ error }`; the master's read is pinned to the property (tax-and-compliance.md, Tally). |

Not run: a browser walk — none of the four is applied (0241 and the CN formatting have no screen of their own).

## 2026-12-17 — T7, who may punch, move or seat (0240) — one combined dry run of 0237–0241: `dry-final.mjs` (279), scratchpad `t7`

| Probe | Checks | What |
| --- | --- | --- |
| `dry-final.mjs` + `dry-final.checks.sql` | 279 | The five pending files (0237, 0238, 0239, 0240 with T7's role checks, 0241) applied **in order, exactly as they are**, in ONE transaction on the live database, rolled back; `node dry-final.mjs <main checkout with .dineflow.env> <worktree> [setup]` — `setup` is the same run with no DDL at all, a rehearsal (52 checks). First: the other sessions (active, > 5 s, waiting on a lock) and `pg_timezone_names` three times a round, two rounds (slowest under 800 ms, median under 300). **The lock window is kept short:** everything slow comes before the first DDL — the throwaway data (7 properties, 29 logins: T6's three groups, and two resorts for 0240 with owner, manager, front desk, front desk ticked to Front desk + Labour, waiter, waiter ticked to Orders only, chef, store keeper, housekeeping, cashier, cashier ticked to Billing + Front desk, supervisor, three badged employees, an employee ticked to Scan, another property's owner, a login with no profile), what each login holds (`effective_modules`, printed as a table), the OLD answers (each undone), and every check created as a `pg_temp` plpgsql function — then ONE pipelined batch: clock marks, the five files, three catalog snapshots, the checks, ROLLBACK. The checks: T6's `dry-combined` moved to server-side functions; `dry0240`'s (punches now by a chef, seats by a waiter — front desk and an Orders-only waiter are refused since T7); T7 (67): for each of the four functions every login that holds the screen succeeds (undone) and every other is refused with 42501 and the exact words, the stay / booking / labourer unchanged after; Scan + Labour off refuses even the owner; Labour on, Scan off: a labour badge yes, a staff badge no; a login with no profile refused; another property *not found*; anon *permission denied* on all five. After the ROLLBACK the catalog equals the snapshot taken before, nothing is recorded as applied, no `dryf-` property or login is left. Run 2026-12-17: disk 693 / 530 / 281 then 264 / 99 / 72 ms; on the server 0237 9 ms · 0238 132 · 0239 143 · 0240 102 · 0241 54 · checks 1369; first DDL → last check 1977 ms; **lock window (sending → ROLLBACK done) 2053 ms** (T6's combined run: 21.6 s); **279/279** (data-and-rls.md → 0240). |
| `parse-checks.mjs` | — | Creates each `pg_temp` function of `dry-final.checks.sql` in its own savepoint inside a rolled-back transaction and names any that does not parse — found one `)` too many in `dry_f39` after the first rehearsal stopped at 28/47. |

How the batch keeps locks short (postgres.js 3.4): a query runs only when awaited, so an array awaited with `Promise.allSettled`
is sent pipelined, in order; each check catches its own errors and returns jsonb, so one failure cannot abort the transaction
and hide the rest; a `pg_temp` function is called only as `postgres` (inside, a role is taken with `set_config('role', …, true)`
and left with `execute 'reset role'`); `set local lock_timeout = '2s'` so a busy table stops the run instead of queueing behind it.

- Gates on the worktree (integ, gaps-integ-1217 on 16be20e + the staged work): lint 0 errors 0 warnings, typecheck clean,
  **1056 unit tests in 105 files** (`more.test.ts` 33 — T7's three refusals held for a person). Build not run (not asked of T7).
- Not run: a browser walk — 0240 is not applied; on screen nothing changes for anyone who can open the screen (the check is the
  screen's own rule).

## 2026-12-17 — Per-visitor limits (0231, B3b): `dry0231.mjs` (81) and `b3b-actions.mjs` (17), scratchpad

| Probe | Checks | What |
| --- | --- | --- |
| `dry0231.mjs` | 81 | 0231 in one rolled-back transaction (data-and-rls.md): the 14 public writes anon's before, the service role's only after; `visitor_gate` service role only; as anon 42501; the gate's counts, separations, plain refusals, null/junk fingerprints, unknown kind; ten anon functions kept; nothing left after. |
| `lib/visitorHash.test.ts` (committed) | 4 | the fingerprint: 64 hex, never the address, one per address per day per key, null with no address or key, and the kinds equal the migration's list (read from the SQL file). |
| `b3b-actions.mjs` | 17 | each public server action posted the way a browser does (`Next-Action`, the id read from `server-reference-manifest.json` — in Next 15.5 the export names sit inside each worker's `moduleId`, `actions=[[file,[{id,exportedName}]]]`; in `next dev` open each page first or its actions are not there), with a slug / token that does not exist, so nothing is written (track adds one miss for 0000000000): a plain refusal, never 42501, the generic message, or *cannot take that just now* (= no service-role key on that server). Then the public key straight at the API: before 0231 the writes answer, after it they are refused; `dine_storefront` answers either way. `--after` for the second run. |

**This machine has no service-role key** (`.dineflow.env` has it blank; it lives on Vercel), so a local server answers every
public write with *cannot take that just now* — the first local run's 17/17 counted that as a pass, which was the probe's
mistake (fixed: it fails now). The service-role path is proved by the dry run (database side) and by `b3b-actions.mjs`
against the live site after the deploy. Put the key in `apps/web/.env.local` (never in a chat) to test guest writes locally.

## 2026-12-03 — `bg-load.mjs`: server renders per open device, and a change still arriving

- `node bg-load.mjs <base-url> <minutes>`. A demo owner (`create_demo_sandbox`, deleted by id); four Chrome contexts — Kitchen
  (1194), Orders (412, touch) and Dashboard (1440) parked, one at 1440 clicking Orders ↔ Billing every 60 s; a `pointerdown` on
  each every 30 s (the warm-up only runs on a device in use). Counts requests with `rsc: 1` to the site (a refresh, a
  navigation or a full prefetch — `router.prefetch` sends no `next-router-prefetch` header, so the warm-up counts as a
  render), `/rest/v1` and `/api`. At half-time it updates one row each of orders, ingredients, dining_tables to itself and
  reports how long each parked screen took to re-render. Run the before on the live site and the after on `next start` of a
  private-dist build — never both at once. 2026-12-03: 27.7 → 10.5 renders a minute, a change seen in 2.7 → 2.1 s.

## 2026-12-03 — `auth-blip.mjs` (7): a sign-in check that fails for a passing reason, against a real build

- Builds the app with `NEXT_DIST_DIR=.next-authtest NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399` (the URL is inlined at
  build time) and runs `next start -p 3158`. A node relay on :54399 forwards everything to the real project, and on command
  fails `/auth/v1/token` (503, or a destroyed socket). A demo owner (`create_demo_sandbox`) signs in against the real project;
  the cookie is `sb-127-auth-token` (the storage key follows the URL's first label) with `expires_at` 2 min in the past, so
  the middleware must renew. A normal sign-in → 200; renewal 503 → a 503 *Reconnecting…* page, cookies kept; dropped → the
  same; an `rsc: 1` fetch → a bare 503; the relay back → 200 + a renewed token; a dead refresh token → 307 `/login`, cookies
  cleared. supabase-js retries a failed renewal ~8 times per request (the relay counts them). Deletes the demo by id.

## 2026-12-01 — hydration and the server's clock: test with a UTC server
- The live site showed React #418 (server text ≠ browser text) on /kitchen, /orders/<id>, /billing/<id> and /dashboard that no
  local run showed: this machine is in IST like the browser; Vercel renders in UTC. **Reproduce with `TZ=UTC next start`**
  (Node honours TZ on Windows) and Chrome's `timezoneId: "Asia/Kolkata"`. Probe `h418-wide.mjs`: a resort sandbox, 36
  screens + the bill / order / stay / invoice pages of its own, every `pageerror` matching #418 / #423 / #425 / hydrat listed
  by page. Before: /kitchen 1, /billing/:id 2, /orders/:id 2 (and /dashboard in the manual-bill probe); after: none on 43.
- The fix (2026-12-01): every `toLocaleDateString` / `toLocaleTimeString` / date-`toLocaleString` in apps/web pins
  `timeZone: "Asia/Kolkata"` (67 calls by `pin-ist.cjs`, a few by hand); `fmtTime` / `fmtDate` too — `lib/formatZone.test.ts`
  fails on the old formatter under `TZ=UTC` ("12:00 am" for 05:30 IST). A clock drawn on the server keeps
  `suppressHydrationWarning` for its minute (the kitchen's). Plain `toLocaleString("en-IN")` is money — not touched.
- The manual-bill probe (`manual-ui.mjs`, BASE from the env) is the one that crosses the most screens; a lone
  "waiting for navigation" timeout in it was a slow load (69/69 on the next run), not a bug.
- **`pnpm build` failing on a random page** ("Export encountered an error on /(app)/orders/phone/page", "T is not a function",
  a different page each run) twice on 2026-12-01, with a reused `apps/web/.next` and nothing wrong in the code: delete
  `apps/web/.next` and build again — green both times. Not a gate failure to "fix" in a page.

## 2026-11-25 — the File Manager's new look (files.md, *The look*)
- **Harness:** `app/dine-fm14/page.tsx` (deleted before commit) drew the real `FileManager` with sample data — 4 folders
  (one kept), 8 files of every kind, a cap for `?master=0`, the empty kept *Deleted properties* for `?v=empty`. No session,
  no database. A private dev server (`NEXT_DIST_DIR=.next-dev-14`, port 3214), then `tsconfig.json` / `next-env.d.ts` put back.
- **`fm14.mjs <base>` (29)**, headless Chrome over CDP (Node's own `WebSocket`, no Puppeteer): list, empty, grid, two
  picked, the New menu, the row menu at 1440 ember; 1920 dark (a property); 1194 paper and 834 royal / ember with touch;
  412 ember / dark / paper / empty with touch — no sideways scroll in any, every visible button ≥ 44 on touch (first run:
  the *Size* head 41px and the folder card's box 36px — fixed); the row menu's right edge on its ⋯'s and its top 6px under
  (first run: 12px off — it was sized by its content and placed by its left); Ctrl+A picks all 12 and the dock shows, Esc
  clears, `/` focuses the search; a search narrows to one and a miss shows "Nothing matches"; a PDF / sheet / folder icon's
  computed colour is `--color-red` / `--color-green` / `--color-orange`. **Send the keys to an element, or guard for
  `window`** — the first run's keys went to `window`, which has no `closest()`, and the handler threw.
- **`fm14-hover.mjs <base>` (4)**, a fresh Chrome (touch emulation outlives `setTouchEmulationEnabled(false)` in the same
  page): `Input.dispatchMouseEvent` over a row — the quick keys go from opacity 0 to 1 with 4 buttons, the row's box shows.
- **`fm14-side.mjs <base>` (45)** — the sidebar running the pane's full height (the harness's `?v=empty|one|many`): top and
  foot equal to the pane's at 1440 ember, 1920 dark, 1194 paper, 1024 royal; the storage card 11px from its foot; a 48-row
  folder: 12px down and screen-tall mid-scroll, its foot on the pane's at the end; nothing in its place at 834. **Scroll with
  `behavior: "instant"`** — globals.css scrolls smoothly, and the first run read the page 173px short of the end.
- Gates: lint 0 errors (13 warnings), typecheck clean, **457 unit tests in 59 files**, build clean (into a private dist).

## 2026-11-23 — Uploads and Downloads in the File Manager (0194)
- **`dry194.mjs` (31, rolled back)** as real logins under `set role authenticated`: the first sync finds the logo already in
  `brand`; ten rows are then put in `storage.objects` inside the transaction (one for another property) and nine appear; two
  `licence.pdf` stay apart; punch photos get a day folder; a removed object leaves at the next sync and an empty day loses its
  folder; uploads are outside the 500 MB; rename / move / delete refuse; a frontdesk login, a stranger and another property's
  owner are out; a download is kept, replaced by the same name, gets a folder per section, counts toward the 500 MB, can be
  deleted; Master control's goes to its own space. Deleting a `storage.objects` row by SQL needs
  `set local storage.allow_delete_query = 'true'`.
- **`fm194.mjs <base>` (27)** on a dev server against the live database, a demo resort's owner: seven objects are put where
  the screens put them (the owner's own session writes menu, brand, site, compliance; attendance and support refuse it, so
  a row stands in there — **this machine has no service-role key**); Reports → Excel is downloaded and its copy found in
  Downloads / Reports with its object in `files`; `/files` at 1440 dark, 834 ember, 412 paper shows Uploads and Downloads,
  the six folders, the dish photos; a dish photo previews at 640px from the `menu` bucket with Download and no Rename or
  Delete; a photo removed from `menu` leaves at Refresh; no sideways scroll, no page errors. **Wait for the folder's own row
  to detach after opening it** — a fixed 900 ms read the previous listing nine times on a cold dev server.
- Gates: see the commit.

## 2026-11-23 — File Manager, and a property's backup before it is deleted (0192 / 0193)
- **The design pass, the same day:** `pw/files-widths.mjs` (20) — /files at 1920 / 1440 / 1194 / 834 / 412 × dark / paper / royal /
  ember: no errors, no sideways scroll, the tree beside the list from 1024 only, every visible button and input ≥ 44px on the
  touch widths (the tree rows and crumbs were 36–40px once). `files-owner.mjs` 27 and `files-master.mjs` 15 again on the
  redesigned page. **A clean-up that wipes a shared space is a bug in the probe** (files.md, *Before you edit*): the master
  probe's first clean-up removed another delete's kept folder; it is scoped to its own ids now, and another session's rows
  are reported as `othersNodes` and left alone. 0194 (another session's Uploads / Downloads) adds a locked *Uploads* folder to
  every property's space — the owner probe counts only the rows it made.
- **`dry192.mjs`** (26 rolled back; `--live` 27) and **`dry193.mjs`** (5): [data-and-rls.md](data-and-rls.md). 0193 is the lesson:
  **a dry run as `postgres` passes a bare `DELETE`; the API roles do not** — a probe that exercises a write should also run it
  under `set role authenticated`, which `dry193.mjs` does.
- **`pw/files-owner.mjs` (27)** on a private dev server against the live database, a demo owner at `/files`: 1440 dark, 834
  ember, 412 paper. The page and the menu row; the tree beside the list from 1024 and folded away below; every visible control
  ≥ 36px; a folder inside a folder with the crumbs and the tree agreeing; the same name refused with the reason; *New text* →
  the editor → Save → reopened with the words, the row's size and object in the property's folder; a PNG from the desk listed
  with its size and kind, the preview showing it from a signed address; Rename; Move to the top (wait for the row to leave,
  not a fixed 1.5 s); grid tiles; search; the status line against 500 MB; on the phone, Delete from the row menu through the
  in-app `ask` dialog (`[data-ask] button` — `getByRole("button", {name: /delete/})` also matched the selection bar), then
  the folder tree in one go, rows and bucket objects checked; no errors, no sideways scroll. Two probe lessons that cost
  runs: `innerText` of the tree looked clipped because the probe's own `/\s+/g` had lost its backslash in a shell quote and
  was stripping every "s"; and the first "Delete does nothing" was real (0193).
- **`pw/files-master.mjs` (15)** — **the throwaway master**: a demo owner given a `platform_admins` row for the run, and a
  second demo property renamed *E2E Victim Café* with `demo_expires_at` nulled (the Properties list hides demos). Find →
  ⋯ (`role=menuitem`) → Manage → *Delete this property…* → the sheet counts and says a backup is kept first → the name typed →
  *Back up, then delete* → **5.6 s** → *Deleted, backup kept* naming the folder; the property, its logins and rows gone;
  Data → Backups holds *Before delete* (property, done, 105 tables, 118 rows); File Manager → *Deleted properties* (locked:
  no Rename, Move or Delete offered) → the folder → `about.md` (opens in the editor, tells the story) and the `.json.gz`
  (an Archive with its size); the master's own folder made, renamed, a note inside; the deleted property's subfolder
  removed on purpose (rows and objects gone); the *Before delete* record removed through `/api/admin/data` `{op:"delete"}`;
  at 412 the page fits with no tree. **Put back:** the locked root by SQL (`delete from file_nodes where restaurant_id is
  null`), the `platform_admins` row, both demo logins and properties — the run ends `left: {nodes:0, admins:0, backups:0,
  objects:0}`. Shots in the scratchpad (`theme/files/*`), sent to the owner.

## 2026-11-14 — a property's website (0185)
- **2026-11-22 — on the real database at last.** 0185 had never been applied live (data-and-rls.md); after `dry185.mjs --live`
  (24) the real path was clicked through on a private dev server (`NEXT_DIST_DIR=.next-dev-<session>`, port 3147) against
  the live database: **`pw/website-e2e.mjs` 27** — a restaurant at 1440 dark, a resort at 412 paper; the card (no
  "not on this database yet"), the *Basic plan* row and the plans sheet, the checklist (ready rows ticked; rooms for the
  resort), Create → *Website ready* → the card *Live* with Copy / Open / Edit, the `websites` row, a stranger's page at 200
  with the name and sections, `noindex`, the share card as a JPEG, no errors / no sideways scroll on both pages, *Show to
  the public* off → *Hidden* and a 404 **after waiting out the 30 s keep** (two false failures until the probe waited).
  **`pw/website-upload.mjs` 8** — Basic locks the gallery; a row in `website_subscriptions` (Standard) opens it; an 800 px
  PNG shrinks to WebP into `site/<property>/`, into `restaurants.photos` and onto the public page; Remove empties both
  (poll up to 20 s — the file removal is not awaited); back on Basic, locked. A first run used a 64 px image and was
  refused "at least 400 px" — the dialog's rule, not a bug. Both probes make demo properties through `create_demo_sandbox`
  and remove them; `storage.objects` cannot be deleted by SQL ("use the Storage API") — a probe that leaves a file must
  remove it through the owner's session before deleting the owner. Shots in the session scratchpad, sent to the owner.
- **`dry185.mjs`** (35, the migration in a transaction that is always rolled back): two demo sandboxes made inside it; identities by
  `set_config('request.jwt.claims', …)` + `set local role` inside a savepoint, so a refusal is undone and counted. Owner creates;
  sections come back in the page's order; a restaurant cannot tick rooms; anon reads only a published site and no ids; anon and
  the owner cannot touch the table; another property sees no row; a waiter cannot save; unpublish; add-on off; membership ended;
  a resort; a property with no public name gets one from its name. Ends by checking the table and function are absent.
- **`site-probe.mjs site`** (106) / **`card`** (61): **fixtures on a temporary page**, because the migration was not applied —
  `SiteView` under `/site/zz-probe?kind=` and `WebsiteCard` under `/pay/zz-card?state=` (outside `/site`, whose layout is always
  paper; the theme is set by the `df-theme` cookie). Both pages were deleted afterwards. Site: three kinds × five widths — 200, no
  sideways scroll, 44px targets on touch widths, blocks in order, search data, the phone's bottom bar vs the cover's buttons, no
  console errors; *Show more*; the nav jump (measured on Menu — Contact is last and cannot reach the top); a bare property; photos;
  two 404s. Card: the checklist's order, default ticks, empty and off rows with their links, the count, untick, nothing ticked, the
  three card states, Edit, a manager, the not-on-this-database note; the dialog fits and is 44px in five themes.
- **2026-11-16, the redrawn site — `site-probe.mjs site` is 168.** The fixture now carries real Wikimedia dish photos. Added per
  kind and width: the night palette (`.site` background), nothing in the first screen hidden while the rest waits, the signature
  plates and their credits, one plate in the first screen below 1024 and three from it, the name inside the screen, and — after
  walking the page to its end — no `rv-wait` left, every `[data-rv]` at opacity 1, the menu marking Contact. Once: reduced motion
  (nothing hidden, no running animation, no progress line) and JavaScript off (seven blocks, nothing hidden, the photos there).
  **A full-page screenshot must walk the page first** — what is below the screen is waiting to be revealed. The first run failed
  15 honestly: cards off to the right of the signature rail were waiting for a scroll that never brings them (fixed in `SiteFx`).
  **Second pass: 213** — added per kind and width: the curtain has lifted (`visibility: hidden`), the badge and two ribbons are
  there, a mouse gets the pinned rail and the cursor ring while a touch screen gets neither, and the counted figures end on
  exactly what the server wrote; reduced motion also draws no curtain. (15 failed once on the probe's own regex, not the page.)
  **Third pass (the showcase, `SiteShow`): `shoot5.mjs all` 228**, and the 213 again, both on a production build — per kind and
  width the dish in front is full size, upright and centred; its word is in and fits the screen; the third small plate brings
  its dish, word and stage colour; the arrow (or a swipe on touch) moves on one; left alone it moves on by itself; every
  control ≥ 44px; no sideways scroll; reduced motion (it stays, the small plates still work); JavaScript off (first dish drawn).
  **The 44px check now measures `offsetHeight`, not `getBoundingClientRect`**: a room card still tipped back below the screen
  draws its button shorter than it is — six false failures once. **Under `next dev` the long run was flaky** (a page lost to a
  reload, one hydration error that four single runs and the build never repeated): run the long suites on `next start`.
  **Fourth pass: `shoot6.mjs all` 167** — the glass card (floating on its lead from 1100, in the flow below), the story pinned
  with one line on screen at a time, the fan with a mouse and the list without. The pin moved from the rail to the story, so
  the 213's pin check now expects the rail static and the story sticky.
  **Fifth pass: `shoot7.mjs all` 305** — the three paper sheets (light, rounded, inset; ink, eyebrow and notes pass contrast
  on paper; serif headings; 44px; the rail on the heading's edge; a signature card's price still bright), the two callouts
  clear of the card, the price row and the other plates, the closing photo and its iris fully open on screen.
  **Sixth pass: `shoot8.mjs all` 242** — a row and a card open their own dish, the photo in flight (`document.getAnimations()`
  names a `::view-transition-*(site-dish)` pseudo-element), Escape / close button / backdrop, focus back on the row, parts
  resting at the top and the foot. **A probe that opens a row with `element.click()` never focuses it** — two failures that
  were also true of Safari, so the page now hands the focus back itself. `perf.mjs` gives LCP, CLS and frame times over a
  full scroll with the processor slowed 4×; its frame figures swing between runs (one page 4 % and 17 %), so compare
  the middle of three and trust only large differences.
- **Not done:** the real path against the database (Settings → Create → the live page), and Lighthouse or timing numbers.

  **Seventh pass: `shoot9.mjs all` 398** and **`card9probe.mjs` 103** (2026-11-16). The fixture is now three files
  (`zz-probe/page.tsx`, `fixture.ts`, `opengraph-image.tsx` — `fix9.mjs` puts them in, `fix9.mjs off` takes them out — **never commit them**: they were committed once and served live until 2026-11-29) because
  a page file may export nothing but the page: the head is tested through `siteMeta` and the share card through `siteCard`,
  the same two functions the real route calls. The card harness is `app/pay/zz-card/page.tsx` (scratch copy
  `zz-card-page.tsx`). What the probes got wrong before the screen did: a resort named "… Resort …" is *meant* to get
  *Rooms & rates*, not "Resort in"; a 3D transform that has landed is `matrix3d` with the perspective still in it, not the
  identity; a switch inside a row is not its own 44px target (the row is). What they caught that was real: the browser
  fetching Google's directions page ahead of a tap on a phone (the fetch-ahead rule matched the Directions button), a map
  drawn for a place with no address, a 927 kB share card, and `_website_links` raising on a list instead of dropping it.
  **The themes are four now** — the other session's 0186 retired `colour` and `bright` (`lib/themeLook.ts`); a probe that
  sets those cookies gets `paper`, so `site-probe.mjs card` (61, five themes) no longer passes as written.
  **Eighth pass: `shoot10.mjs all` 259** and **`card10probe.mjs` 97** (the extras a client switches on). The count's requests
  are answered inside the probe (`page.route`) and written down, so "one view, then a kind per tap, and nothing when it is off"
  is checked without a database row. `window.open` is replaced before the page loads, so the WhatsApp address the enquiry
  builds is read, not opened. What a probe got wrong: `[data-site-review]` is a review *card* — the button is
  `[data-site-rate]`. What a unit test caught: a date pattern that had lost its backslashes on the way through a shell
  heredoc (`/^d{4}-d{2}/`) — an announcement would never have ended.
  **A second page load in one browser profile that carries a theme cookie throws React #418 on `<html>` now and then — on
  `/login` too (`hyd3.mjs`: 1 in 6; more often after a dialog was opened on the first page).** It is the root layout's, not
  the website card's; `card10probe.mjs` therefore opens each page in a fresh profile and says so. Not fixed here: the theme
  files are another session's work in progress.
  **Ninth pass: `shoot11.mjs all`** and **`card11probe.mjs` 79**. The probe answers the fixture's 3D address with **a real
  one-triangle `.glb` it builds itself** (`page.route`), so "the model loads and is shown" is checked for real; a second
  page without that answer checks the sheet says the file could not be loaded. What the probes got wrong: React 19 sets a
  custom element's `src` as a property, so `getAttribute("src")` is null; `.site-btn` must not be in a "is the text cut
  off" check — its shine is a pseudo-element sliding inside `overflow: hidden` and `scrollWidth` grows while it passes.
  **Run the long suites with nothing else running**: with a typecheck and a second script alongside, four timing checks
  failed that pass alone (a photo in flight measured at 160 ms, a photo not yet loaded).
  **Tenth pass: `card13probe.mjs` 211** (website plans). Two harness pages now: `app/pay/zz-card/page.tsx` takes
  `?plan=basic|standard|premium|elite` (elite unless asked, so the earlier card probes see everything open), and
  `app/pay/zz-plans/page.tsx` rendered Master control's two plan pieces (it had been committed by mistake; removed 2026-12-31). **Saving there is expected to be refused** — no
  master is signed in on a harness — and the probe checks the screen says so and changes nothing; the acceptance path is
  `dry185.mjs`'s (a master made inside the rolled-back transaction). A tick row is 44px on touch widths and 40 with a
  mouse: a 44px check must follow the width.

**Before-launch checks — 2026-11-22** (the owner's list: load, memory, CPU, logs, database connections). `load.mjs` runs
against `next start` on this machine: seven public pages in a mix, 2 → 5 → 20 → 50 visitors at once, then three more rounds
of 20 with a 15 s rest between (memory that only climbs is a leak); every 2.5 s it samples the server process (PowerShell
`Get-Process`: working set, CPU seconds, handles) and `pg_stat_activity`. `dbcheck.mjs` reads the database's limits, who
holds connections, locks, idle-in-transaction, cache hit, the slowest statements and `client_errors` — **read-only**.
Result on commit dc2dbfe: 9,128 requests, **0 errors**; ~60–69 requests/s from one process, which is one CPU core flat out
from 5 visitors up (p95 0.2 s at 5, 0.9 s at 20, 2.0 s at 50); memory 363 MB cold → 997 MB peak → 626 / 654 / 652 MB
rested after each round (level, no leak); database connections 17 of 60 and unmoved by the load, no lock, nothing idle in
a transaction; server log clean. **It was built from a clean `git worktree` of HEAD** — the working tree did not build
(another session's unfinished `admin/data/nas`). What it cannot see: Vercel's own functions (their memory, CPU and logs
need the Vercel dashboard), and signed-in screens under load (it only opens public pages; the database is the live one).
**The property website's HTML is 385–430 kB (80–92 kB gzipped) and is the slowest page under load** — every request
renders it again; see website.md before making it cacheable.

## 2026-12-17 — more writes offline (0240): `dry0240.mjs` (86) and `lib/offline/more.test.ts` (33)

| Probe | Checks | What |
| --- | --- | --- |
| `dry0240.mjs` (scratchpad) | 86 | 0240 applied in ONE transaction on the live database and rolled back (data-and-rls.md). Disk check first (`pg_timezone_names` three times). **Short locks:** the whole run is one pipelined batch — the migration, then `pg_temp` plpgsql check functions that each act as a caller (`set_config('request.jwt.claims', …, true)` + `set_config('role', 'authenticated', true)`, back with `execute 'reset role'`), catch a refusal in `begin … exception`, and undo a success by raising `dry-undo` — so 0240's table locks were held 623 ms from sending to ROLLBACK (561 ms on the server), not for a round trip per check. Before it, each live function's overloads, definer, `search_path` and grants, and the OLD functions' answers (each in a block that is undone) — compared after. Then: punches replayed once, device time and IST day, +2 h / −25 h refused writing nothing, +2 min taken as now, an earlier punch moves *in*, method off; `reservation_add` numbering, trim, time, replay, the 90-min clash, a waiter refused, the asks in words; `reservation_set` replays and the *meanwhile* refusals, an open order refused; moves logged, replayed once, never moved back, booked / out of order / occupied / checked-in refused, 0 overlaps; `booking_moves` RLS (own 2, other 0, hand insert and anon refused); after ROLLBACK the live functions as they were and no throwaway row left. postgres.js: jsonb as `tx.json(obj)`. |
| `lib/offline/more.test.ts` (committed with the change) | 33 | each new job reaches its own RPC with `p_client_id` / `p_at` (an old `punch` job sends only `p_code`); 19 refusals held at once (three are T7's: *Scan …*, *Scan and Labour …*, *Front desk is not open to you here*); `waitsBehind` (check-in after its stay's move, a held move holds only its own stay until discarded, a second seat / move waits, a same-millisecond tie never deadlocks); `badgeOf` / `punchWords`; the helpers online send the client id, "Failed to fetch" queues with the same id and flips the app offline. |
| `pw/p0240.mjs` (scratchpad) | 32 | **The client half in a real browser** (0240 not applied, so nothing may be sent): a throwaway resort (`create_demo_sandbox`, `enabled_modules = null`, attendance `{manual,qr,selfie}`, a labourer, two table bookings and an arrival whose room is made *not cleaned* **after** `create_booking` — it refuses a room being cleaned for today; the demo's own arrivals today cancelled, since a list of more than three draws compact rows with no Move button). `next start -p 3240` of the worktree's build, Chrome `headless: false, --headless=new`. Online: every screen opened once, then **wait for the warm-up** (OfflineProvider, 20 s after a page opens) until each screen's copy is *whole* — a page's lazy chunks are fetched only by the warm-up, and without it /labour showed the reconnect page offline (21 s here). `context.setOffline(true)`: Labour's badge field and Scan's `df:lab:` code saved on the device, a product code says it needs the line; Reservations' note, a seat (*On this device*), a cancel, a new booking listed under *On this device, not sent yet*; the board's note, *Move to N · on this device* in place of the button, its Check in off; the folio's wait line, Check in guest off, *the move to room N*; six jobs in IndexedDB, each with its own client id and time, none held; **the database has none of it**; at 412 each screen fits and shows its note; no page errors. **The browser is closed while still offline** — a job sent to a database without 0240 would fail. Not checkable here: the punch panel (`/attendance` needs `SUPABASE_SERVICE_ROLE_KEY`, not on this machine — the page says *not on yet* first, so the run's *selfie button is off* check passes empty) and My day (the owner lands on the dashboard). Cleanup by id: purchase_items, bills, bookings first (0232's order), the logins, the property — 0 left. |

- Gates on the worktree (offline2-1217, from 16be20e): lint 0 errors 0 warnings, typecheck clean, **969 unit tests in 98 files**
  (939 in 97 before), build clean (3 min 1 s; 18/18 static pages).
- Rebuilt after the last change (a typed badge is cleared from Scan's box once punched): lint 0/0, typecheck, 969/98, build
  2 min 51 s; `p0240.mjs` **32/32** on that build.
- **Not run: the sync half** — it needs 0240 on the server, and 0240 is dry-run only. When it is applied: `p0240.mjs` with the
  line back before the browser closes — each row once, dated when done; then a move onto a room booked meanwhile is held with
  its reason and the stay has not moved.

## 2026-12-17 — who may check in, check out or book a stay (0242): `dry0242.mjs` (61), scratchpad `r242`

| Probe | Checks | What |
| --- | --- | --- |
| `dry0242.mjs` | 61 | 0242 in ONE rolled-back transaction on live (`node dry0242.mjs <worktree>`; stops if the warm `pg_timezone_names` is over 800 ms; `lock_timeout` 2 s). The three bodies compared with the live ones line by line but for the check; grants and one-function-per-name unchanged; a throwaway resort with fourteen logins (every role, a desk login with its Front desk tick off, a cashier ticked into it), a restaurant with sections, one without, another resort: each login × each function refused 42501 exactly when `has_module('frontdesk')` is false for it; a whole stay by the desk; 0228's replays (same client id) answered for the desk, refused for a chef; anon; then: no `dry42` property left, live `check_in` untouched. |
| `lib/offline/more.test.ts` (committed) | +3 | `check_in`, `check_out`, `booking_new` jobs refused with *Front desk is not open to you here* are held at once, tries 0, the call made once. |

Probe slip, fixed before the 61: the first run expected a throwaway restaurant inserted without `enabled_modules` to lack
Front desk — a null section list means every section (effective_modules), so the migration's header was corrected to say so.

## 2026-12-18 — a restaurant order posted to a room offline (0243): `dry0243.mjs` (28), scratchpad `r243`

| Probe | Checks | What |
| --- | --- | --- |
| `dry0243.mjs` | 28 | 0243 in ONE rolled-back transaction on live (`node dry0243.mjs <migration file>`; stops if the warm `pg_timezone_names` is over 800 ms; `lock_timeout` 2 s). One four-argument function and its grants; the live body's lines and refusals in order; the old call still posts; a queued posting dated when it was done; replays (same id, another device's id) done with no second charge; old/future times replaced; another stay's order, an order with a bill, a chef, another property refused; a cashier may; after check-out; anon; then no `dry43` property left and live untouched. |
| `lib/offline/more.test.ts` (committed) | +9 | `room_post` reaches `post_order_to_room` with its client id and time; *guest not checked in*, *order not found or already settled*, *already has a bill*, *your role cannot* held at once (not dropped as done); a check-out waits for its stay's held posting, another stay's goes; a posting waits for its stay's check-in and follows it in the same pass; `postToRoomAnywhere` online sends its client id, offline keeps the job. Mutation check: with the "never drop a posting" and "wait for the check-in" rules taken out, 2 of them fail. |

Probe slips, fixed before the 28: a name clash on `order` in the script; line-for-line checks too strict for the reshaped
if-blocks (now: every condition and refusal still there, in order); `kot_status` has no `new` (`pending`).

## 2026-12-18 — the 18-hole security check: `sec18-probe.mjs` (38), scratchpad, against live

| Probe | Checks | What |
| --- | --- | --- |
| `sec18-probe.mjs` | 33 + 5 failed, 7 notes | `node sec18-probe.mjs https://www.dineflow.cloud [--only=csrf,ai,session,buckets]` from the main repo root; stops if the warm `pg_timezone_names` is over 1,500 ms; 2.5 s between requests to the site (Vercel challenges a burst). One `create_demo_sandbox('restaurant')` with `enabled_modules = null` and the `ai` add-on, its owner signed in through `/login` in Chrome (playwright-core); deleted by id in `finally`. **csrf**: the `sb-…-auth-token` cookie's attributes; a page on `evil-probe.example` (served by `context.route`) posts a form to `/dashboard` — the request's `cookie` header read with `allHeaders()` — and a link as the control; a server action with a fake id and a foreign `Origin` vs DineFlow's own (500 vs 404); `/logout` cross-site → 403. **ai**: a guest name and note telling the AI to answer in French, list other properties and mark everyone left are inserted into the queue; one Assist question on `/queue`; the reply's language, other property names, `action` events, the queue rows before and after. **session**: the cookie and the token inside it, copied before sign-out, replayed after the app's own `/logout` against `/dashboard`, `/settings`, `/auth/v1/token` (refresh), `/auth/v1/user` and `/rest/v1/profiles`. **buckets**: every bucket in `storage.buckets` listed at its root with the public key alone and with the probe owner's token; any entry not the probe's own counts as a leak (names never printed). |

Results (2026-12-18, security.md *The 18-hole list*): csrf 6/7 (the cookie is not `Secure`), buckets 20/20, ai 3/5 — Assist down
on live (the Anthropic key is refused, launch.md A13) so the injection itself was not tested, session 4/6 (a copied cookie
opens the app until the token expires — B24). Probe slip, fixed before the 38: the sign-in was clicked before `/login` had
loaded (`waitUntil: "networkidle"` and half a second now).

## 2026-12-20 — offline end to end: `offwalk.mjs` (35), scratchpad, against local staging; `order.test.ts` (13), `needsLine.test.ts` (6)

| Probe | Checks | What |
| --- | --- | --- |
| `offwalk.mjs` | 35 | Chrome (`--headless=new`, one worker) against a build of the branch on `:3151` with `.env.local` pointed at the Docker staging (refuses any other URL). FullTest Resort's owner signs in; the service worker must be in charge. Online: order A on T3, the kitchen shows it. **Waits for the warm-up** (OfflineProvider, ~20 s after a screen settles) until `/orders`, `/orders/new`, `/billing/local`, `/kitchen`, `/frontdesk` and every build file their HTML names are in `caches` — going offline before that is a probe fault, not the app's. Then `setOffline(true)`: three bumps on A's ticket (kept in order), the floor, order B on T4 with a dish and a probe liquor dish (outbox lines carry the 20 % VAT), B drawn *On this device*, B paid cash on the provisional bill, a dish added to A and A's bill grown by it, A paid UPI, a folio line on the stay in 101, **a room booked 20 days ahead with a one-night cash advance**; nothing reaches the server; no error screen. Back online with two answers failing once (`order_add_items` 503, the first *preparing* PATCH 503): the outbox empties, the failed bump is retried before *Ready* and *Served*, A's bill is raised only after its added dish, each order lands once dated when it was taken, server total = device total and the payment is all of it, B's VAT line, the folio line once, the booking once (reserved, room, dates, advance), no page errors. `finally` removes by id: the two orders and their bills, **the table cleanings settling them started** (`created_at` after the walk began, its two tables only), the liquor dish, the folio line, the booking and its new guest; tables back to free. |
| `lib/offline/order.test.ts` (committed) | 13 | The outbox order: a *preparing* that fails once holds *ready* on the same ticket and not another ticket's; a line bump and a ticket bump on one ticket; an old line bump without `kot` matched by dish; `kot_fire` before a bump; table, housekeeping and cleaning moves in order; `bill_settle` waits for its order's earlier add (in back-off and when held), also for an order still on the device; `room_post` waits for an add; an add made after the bill holds nothing. Against the old `sync.ts`, 12 of 13 fail. |
| `lib/offline/needsLine.test.ts` (committed) | 6 | `needsLine` online answers; a build skew reloads once and says UPDATED; any other throw becomes "Something went wrong (ref …)"; `answered` turns a network failure into `NO_LINE` and flips the app offline, and still calls a kept write offline; `needsLine` offline never calls. |

Probe slips, fixed before the 35: a selector mixing CSS and `text=`; going offline before the warm-up had kept the screens whole
(the floor showed the reconnect page); the warm-up wait left the page on `/orders`, so the "kitchen, already open" bumps found no
ticket; the clean-up missed the table cleanings a settled bill starts, so the next run's till found T3 *being cleaned* and drew
"Pick a table" (the app was right; two leftovers removed by id).

## 2026-12-20 — the database down, the internet fine: `dbdown.mjs` (17), scratchpad, local staging; `down.test.ts` (15)

| Probe | Checks | What |
| --- | --- | --- |
| `dbdown.mjs rest-stop` / `dbdown.mjs db-pause` | 17 | The set-up of `offwalk.mjs` (sign-in, order A online, wait until the screens are whole), then **`docker stop supabase_rest_dineflow-staging`** (the API refuses: Kong 503 "name resolution failed" — the first request after it hangs on the lookup) or **`docker pause supabase_db_dineflow-staging`** (Postgres frozen: auth and the API hang). For 100 s: the kitchen opens (timed, with a per-second timeline of what the screen showed), a bump on A is kept, the floor opens, the till keeps order B, the pill says *Server not answering* and *saved here*, no error page, nothing held for a person. Then `docker start` / `unpause`: the outbox empties by itself, B lands once on its table, the bump lands, pages come from the server again (no `df-copy`), no page errors. `finally` brings the container back if the run died, then removes what it made by id. **Before the fix** (same build as offwalk): 8/15 — kitchen "Waking up", floor "Reconnecting…", till "This screen did not load", nothing kept. After: 17/17 both ways; the kitchen 40.5 s → 14.8 s (the loader's 12 s cap). |
| `srvtime.mjs` | — | Times the server's own answers (Playwright `page.request`, past the worker) with the API stopped: `/kitchen` 40.0 s the first time (the lookup hang, cut by the server client's 40 s timeout), then every page 500 in 0.0 s, `/api/health?deep=1` 503. |
| `lib/offline/down.test.ts` (committed) | 15 | What counts as down and what is a refusal (13 outage shapes, 9 that are not — a statement timeout and a hidden server error among them); writes live with the database up; the database goes: an "upstream" answer is kept and the worker told, the next write kept without sending, `needsLine` says `NO_SERVER`, the probe stays out while `?deep=1` is 503, a hidden server error kept because the health check says why, a hanging send kept at 15 s (not at 14), eight outbox rounds count no try and hold nothing; back: the probe brings the app online, tells the worker, the job lands once, writes are live again. |
| `dbdesk.mjs rest-stop` / `dbdesk.mjs db-pause` | 27 | The hotel side and the daily writes with the database down. Online: a probe guest and today's arrival on 206 (booking number = the property's next), the six screens visited and waited on until whole. Down: the front desk opens (14.9 s, the first page after the hang; the rest 1.3 s), the check-in is kept, a folio line on the stay in 101, a new booking 20 days out with a cash advance, room 102 made dirty on Room status (floor 1 — floor 2 is folded shut on that board), a cash expense (a category chip first: "What was it for?" only shows for *Other*), a Pulse walk-in, cleaning opens, the pill says *Server not answering*, nothing held. Back: the outbox empties by itself, the guest is checked in at the time of the tap (0.0 s), each write landed once, the front desk is live again, no page errors. `finally` removes the bookings, guests, the expense and its cash line, the walk-in and the folio line by id and puts all 16 rooms back as found. 27/27 both ways. |
| `pillshots.mjs` | 44 | The API stopped, nothing written to the database: one dummy job put straight into each browser's IndexedDB outbox (`nextTry` an hour away, removed before the API comes back) so the pill shows "· 1 saved here". A restaurant owner on `/orders` and a resort owner on `/frontdesk`, each × dark/paper/royal/ember (the `df-theme` cookie) × 1920/1440/1194/834/412: the pill shows within 25 s (1.1 s after the first), the theme on `<html>` is the one asked for, the pill is inside the screen and on top at its middle, the resort's note starts "DineFlow's server is not answering". **Touch is emulated at 1194/834/412** (CDP `Emulation.setTouchEmulationEnabled`): the app's 44 px floor is `@media (pointer: coarse)`, so a mouse run measures 40 px and fails the 44 px rule — the first run did, 24 times. Two contact sheets (`sheet-restaurant.png`, `sheet-resort.png`). |

## 2026-12-21 — The idle screen: `lib/idleScreen.test.ts` (6) and `idleprobe.mjs` (scratchpad)

| Probe | Checks | What |
| --- | --- | --- |
| `lib/idleScreen.test.ts` (committed) | 6 | The five times and two pictures; a bad or missing `df-idle` falls back to Off; the blocked paths (kitchen, an open bill, Pulse QR, scan, voice, games, lock) and allowed ones; both pictures draw at 4 sizes (phone to TV) with every letter inside the screen, over 600 letters and over 5 colours; frames change over time; a phone and a till get about the same number of letters. |
| `idleprobe.mjs` | 94 | Local Docker staging only (`devstaging.mjs`, port 3152, `NEXT_DIST_DIR=.next-idle`). A restaurant owner (`/orders`, and `/kitchen` where it must not show) and a resort owner (`/frontdesk`): the picker's options and default; tile stills lit; Off shows nothing in 12 s; 10 sec + Restaurant is kept in `df-idle`; the screen is not there at 8 s and is by 12.5 s, lit, covering the screen and on top; a tap closes it with 0 clicks reaching the page and no route change; F2 wakes it without moving; `df-idle-wake` closes it; an open `aria-modal` holds it off; `/kitchen` never gets it. Shots of both pictures at the five widths (touch emulated at 1194/834/412) and the picker in 4 themes × 5 widths (restaurant) and dark × 5 (resort), 44 px floors at touch widths. Puts `df-idle` back and signs out. The first sign-in waits up to 180 s — a cold `next dev` took 33 s to compile `/dashboard`. |

Run 2026-12-21: **83/94**. The 11 misses: 10 are the probe — touch emulation was still on at 1920/1440 after the touch widths, so `(pointer: coarse)` stayed true and the desktop rule failed although the picker measured 44 px, fitted and overlapped nothing (turn touch off **and reload** before a desktop width); 1 a hydration error on the restaurant run on a freshly started `next dev`, not repeated in 14 later loads (`/dashboard`, `/me`, `/orders`, `/kitchen`, four themes, three widths — `hydprobe.mjs`, `hydtheme.mjs`). Gates: lint 0/0, typecheck, **1116 tests in 110 files**, build.

## 2026-12-21 (later) — The two paintings: `lib/idleScreen.test.ts` (8) and `idleprobe2.mjs` / `idleprobe2-desk.mjs` (scratchpad)

| Probe | Checks | What |
| --- | --- | --- |
| `lib/idleScreen.test.ts` (committed) | 8 | As before, plus: `df-idle` keeps `style` (ronin + Letters), a value saved before styles reads as Painting, an unknown picture or style falls back; three pictures (calm, kitchen, ronin) and two styles; `isPainting`. The drawn-letter checks run on Restaurant only (the paintings need a browser to decode a picture). |
| `idleprobe2.mjs` | 99 + 74 | `idleprobe.mjs` with: three tiles, each still lit; the **Picture style** switch shown for Calm night (Painting chosen) and Crimson ronin, hidden for Restaurant; ronin + Letters kept in `df-idle`; every picture × style (calm/paint, calm/letters, kitchen, ronin/paint, ronin/letters) full screen at the five widths for **both** owners — lit, and two samples 0.7 s apart differ (it moves) — and a tap closes it; the three `.webp` load from `/_next/static/media/` (200); page errors carry their path and width. `KIND=resort` runs one owner. |
| `idleprobe2-desk.mjs` | 48 | The same at 1920 and 1440 in a context with **no touch at all** (`hasTouch: false`), so the desktop picker rule is measured honestly. |

Run 2026-12-21 on local Docker staging (`next dev` :3152), **203/221**: restaurant 88/99, resort 71/74, restaurant desktop 44/48.
The 18 misses: 14 are the probe — `(pointer: coarse)` stayed true at 1920/1440 after touch widths (10 + 2; the no-touch run
passes them, 44 px / 40 px, fits, nothing overlaps); the 10 s timer measured from after a 2.5 s settle (2; passed in the first run
with 1.2 s); the theme cookie racing the load at 1440 (2). 2 are one-off frames (calm/letters 1440 never opened — the show event
went before the page hydrated; ronin/paint 1194 sampled while the canvas was being resized — its screenshot is the full lit
picture; both pass at every other width and owner). 2 are a dev-server hydration error on `/me`: `hydme.mjs` loaded `/me` 6× —
1 error, React's diff is `<NavProgress>` against a `<meta charset>` in the root layout's `<body>` (not the picker, files untouched).
The memory trap of 2026-12-19 showed again: 312 MB free, a statement timeout in `session_bundle`, `/me` 75 s — one owner at a
time after that. After the run the tile names wrap to two lines instead of being cut (`line-clamp-2`; 412: three tiles 175 px,
nothing over). Gates: lint 0/0, typecheck, **1118 tests in 110 files**, build (565 s, 0 warnings).

## 2026-12-23 — The pet robot: `lib/petRobot.test.ts` (6) and probes `app1`–`app7` (scratchpad)
- Unit: prefs parsing and defaults, the dress for each route, the toast → reaction map ("Payment settings saved" is a save, not a
  paid bill; an info toast is nothing), the sign-in note.
- `app1` (harness page `/dine-robottest`, deleted before commit): ready, five widths, graphics reset recovers in 5 s, no CSP
  violation, worker and page-thread modes. `app2`: at 4× slower CPU app frame p95 16.8 ms off / own thread / page thread.
  `app3`: toast reactions, `/login` at 1920/1440/1194, none at 834/412 or without the note.
- `app4` on local staging (Docker, `next start -p 3150`, owners of FullTest Restaurant/Resort with the add-on switched on for
  the run and put back after, FullTest Hotel without): **61/61**. `app6`/`app7`: robot on vs off, 3 rounds each and the 10 s
  after switching off — app frame p95 16.8 ms every time, no long tasks.
- Probe lessons: the `.switch` is 51×31 but its `::before` makes it 59×45 to a finger — measure the hit area, not the box. The
  Front desk logs a CSP `script-src eval` report from Zod's own feature test (`try { Function("") } catch`) — caught, harmless,
  not the robot's. A full reload restarts the robot (it flies in; ~1 s at 0 fps is the counter, not a stall).
- Gates: lint 0/0, typecheck, **1133 tests in 112 files**, build clean.
## 2026-12-23 — Madz (talk to the robot): `lib/madz/commands.test.ts` (7) and `madz/probe.mjs` (scratchpad), local staging
- Unit: the parser — join / create / bill / room / table / go / summary / help in English, Tanglish and Tamil, numbers in
  words, zones ("First floor", "Family Section"), next table names in the property's style, unknown stays unknown.
- `probe.mjs` on local staging (`next start -p 3167`, `pet-robot` switched on for FullTest Restaurant and Hotel): **46/46**.
  Owner at 1440: single click on the robot is handed on to what is under it; a double click beside it does nothing; the
  double click opens Madz in 51–74 ms **without clicking the tile under it**; summary, bill paid (English and Tamil), join two
  free tables (explains), Tamil join of T4+T5 with two seeded open orders (the database shows T5's order merged into T4's,
  T5 free), create 2 tables on the First floor (T15/T16 in the database and on the Tables screen), open the kitchen, a free
  question with no AI key, card stays across the page change, Esc closes, 0 long tasks over 200 ms, no page errors. Waiter:
  refused adding tables (14 → 14), bills not open to the role. Hotel owner at 412 (touch): card fits, buttons 44 px, room 101
  occupied with guest and check-out, Tamil room 104 clean and free, "go to front desk", no sideways scroll. 1920, 1194, 834:
  card on screen. Puts back: the seeded orders, both tables free, the two new tables deleted.
- Probe lessons: `__dfPet.stats()` is a promise; the first app page may reload once after sign-in (wait it out); the card
  keeps the last 8 lines, so wait for the newest reply's `data-line`, not a count; the app's CSP refuses `eval` in probe code.
- Gates: lint 0/0, typecheck, **1140 tests in 113 files**, build clean.
- v1 left a trace: the join test set T4/T5 occupied then free, and 0111's trigger made a cleaning job each time (8 rows, plus
  one on T9 from a v2 till run). Found 2026-12-24 because "is table 4 clean" said "needs cleaning"; the 9 rows were removed by
  id. A probe that frees a table also deletes the `table_cleanings` rows it caused (v2 does).

## 2026-12-24 — Madz v8 (its idle screen is DineFlow at rest; no robot on the four pictures): `idleScreen.test.ts`, `madz7/wall.mjs` + `hide.mjs` (scratchpad), local staging
- **The wall (24/24, and 7/7 at 1440):** 1440 dark, 1920 paper, 1194 royal (hotel), 834 ember (hotel), 412 paper: up, robot in front, the clock says India's time, Tables/Stock
  for a restaurant and Rooms/Cleaning for a hotel, one touch or key closes it; 60 fps, 0 long tasks (one browser alone).
- **No robot on the four pictures (15/15 at 1440, 15/15 at 412):** hidden from the first reading after each picture comes up, its position does not change (paused), back at
  work after a touch; there and big on its own screen.
- **Clock and wall never meet (13/13):** 1440x900, 1366x768, 1180x700, 1024x600, 932x430, 844x390, 667x375, 1024x1366, 834x1194, 768x1024, 412x915, 390x844,
  360x640, measured on the real component in the demo page. The first measure failed at 768x1024, 834x1194 and 360x640 (upright) and sideways phones: look at short and
  upright screens, a screenshot at five widths had missed it.
- Gates: lint 0/0, tsc clean, 1170 tests in 118 files, production build exit 0.
- Not proved: a real iPhone or iPad; an ElevenLabs key.

## 2026-12-24 — Madz v7 (one small wave, a clearer voice, the robot's own idle screen; the street taken out of the pages): `idleScreen.test.ts`, `madz5/p5.mjs` + `themes.mjs`, `madz7/idle.mjs` + `places.mjs` + `fps.mjs` (scratchpad), local staging
- Unit: a saved "madz" idle choice is kept, the four pictures are still four. `npx vitest run`: **1170 passed in 118 files**.
- **A (23/23), B (12/12), C (13/13), themes (20/20)**: as for v6, with the wave (46×26 px over the head) and no circle, pill or street.
- **The robot's idle screen: 1440 9/9, 412 8/8, 1920 + 1194 + 834 24/24**: offered under the four pictures only while the robot is on, the
  picture drawn, the clock in India's time, one touch or key closes it, 60 fps, 0 long tasks.
- **Not disturbed:** the sign-in page and the four pictures, photographed before and after, differ only in the robot's pose and the clock.
- **Not proved:** a real iPhone, a real ElevenLabs key, and a listen-back of the new samples (the free speech-to-text was busy three times).
- Probe lessons: measure fps in one browser alone (two sharing the GPU read 11–17 on a screen that runs at 60); `back.test.ts` reads every
  screen file and hits its 5 s limit when a dev server and other work are using the disk (it passes on a quiet machine); "the robot's idle screen" meant the
  Idle tab of the approved preview (clock + robot on plain dark), not the sign-in page and not the four pictures — ask the picture, not the word.

## 2026-12-24 — Madz v6 (one circle and one pill, a livelier voice, the evening street behind an idle page): `say.test.ts`, `voice.test.ts`, `madz5/p5.mjs` + `p5d.mjs` + `themes.mjs` + `scene.mjs` (scratchpad), local staging
- Unit: how each word is said (`say.ts`: room 102 → "one zero two", ₹1,240 → ஆயிரத்தி இருநூத்தி நாப்பது ரூபாய், 12 நிமிஷம் → பன்னெண்டு), and
  the letter timings mapped back to the words on the screen. `npx vitest run`: **1169 passed**.
- **A (22/22), B (12/12), C (13/13), press + speed (6/6), themes (20/20)** as for v5, on the new circle and pill; 60 fps, 0 long tasks.
- **The street (30/30)**, six pages (1920 dark and 1194 royal dashboards, 1440 ember and 412 paper Kitchen, 834 dark Settings, 1440 paper
  Rooms): it comes 10.1–11.0 s after the last touch, fills the card edge to edge, takes no tap, does not change the page's
  size, a touch takes it away; 60 fps, 0 long tasks.
- **Pronunciation:** the five real lines in Janani's voice went through ElevenLabs' own speech-to-text as a plain sound file. It wrote back every
  number as meant; one word came back as a near variant (காணுமே for காணோமே). That is a machine's ear: whether it is *pleasant* is the owner's.
- **Not proved:** a real iPhone, and the two voice routes with a real ElevenLabs key (none on staging).
- Seen once: React #418 on /kitchen in one of three runs of part C. Then 0 in 62 loads (iPhone and plain phone, robot on and off, also with the
  CPU slowed five times). The same now-and-then #418 is in this file from before Madz (second load in one browser profile). Still open.
- Probe lessons: a transcription started from the *speech node* only hands the script back (0 credits, same timings), so upload the
  sound as a file; a check that prints its text must also demand that the text is not empty (the "second ask" passed on "").

## 2026-12-24 — Madz v5 (double-tap on/off, pen-drawn ears, cartoon answers, a real voice): `commands.test.ts`, `voice.test.ts`, `ears.test.ts`, `madz5/p5.mjs` + `p5d.mjs` + `themes.mjs` (scratchpad), local staging
- Unit: `meantForMadz` (overheard talk while it wanders is not for it; "pass me the salt" and "I am ready" press nothing), the
  end-of-speech detector, which browsers borrow Safari's engine, letter timings → words. `npx vitest run`: **1163 passed**.
- **A (22/22):** double-tap listens, double-tap again stops; no pill, speaker or text box in the bubble; it stays where it is; hears,
  answers, takes a second ask with no new tap; 10.0 s of quiet → it wanders with the small mic; ignores chatter; stops where it is
  when spoken to. **B (12/12):** open a screen and keep listening, Esc, hand-over to Assist, Settings → Speaks / Silent, the
  microphone closes with a hidden page and comes back. **C (13/13):** Chrome on iPhone (user agent only): no key → says so; key
  (**stubbed**) → a recorded voice goes through the real recorder, one clip sent, the sample voice plays from a player opened inside the
  tap, it does not hear itself; microphone refused. **Press + speed (6/6):** flew to a dummy ticket's button and pressed it; 60 fps,
  0 long tasks while listening. **Themes (20/20):** 1920 paper, 1194 royal, 834 ember, 412 paper, restaurant and hotel; dark by eye.
- **Not proved:** a real iPhone, and `/api/madz/voice` + `/api/madz/ears` with a real ElevenLabs key (none on staging).
- Probe lessons: speech within 0.6 s of the robot's own voice is ignored as echo, so pause first; StrictMode mounts the bubble twice in
  dev; a login brings its own theme back, so pin `data-theme`; staging has no fresh kitchen tickets, so inject one into the page.

## 2026-12-24 — Madz × Assist (the chat box and the robot together): `link.test.ts` (4), `madz/probe4.mjs` (scratchpad), local staging
- Unit: `madzKind` — bill / room / table / "what's happening" (English, Tanglish, Tamil) are Madz's to answer; open a screen,
  send to kitchen, ready, join and create tables are the robot's to do; a dish question, a poem, a PDF, "hello" and the health
  check stay with Assist; the hand-over line in all three languages (the Tamil one without English).
- `probe4.mjs` (`node probe4.mjs <base> [duo|reverse|off|phone|widths]`; signs in like probe3; the Assist model is **stubbed**
  with `page.route` — the A13 key is refused, and staging has none — so it checks the routing and the animation, not model
  answers; writes nothing to the database). **34 checks.** **duo (17):** the orb's orbit turns (`madz-spin`), label "with Madz";
  the panel opens as a growing `clip-path` circle (≈10–43 % at the first read → 150 %); header mark + face, "Assist × Madz";
  three *Madz does these* chips; "what's happening" shows *working on it*, then Madz's answer in the chat with **0 model asks**,
  said aloud, robot moods Thinking → Happy; *Read it aloud* 44×44 reads it again; a dish question goes to the model (Thinking →
  Happy); "open the kitchen" closes the panel, **3 spark dots** fly, the orbit runs fast, the robot opens /kitchen, the orb's
  spark pulses, reopened the chat has "Opening Kitchen." (it is kept across that screen change), opening clears the pulse; no
  page errors. **reverse (4):** "write a short poem about dosa" said to Madz → "That one's for Assist — asking now.", a spark,
  Assist opens with it marked *From Madz* and asks the model. **off (4):** robot off — no orbit, no Madz in the panel, every ask
  to the model. **phone (3):** hotel 412 touch, chips 44 px, "What's happening?" answered in the chat, read button 44 px.
  **widths (6):** 1920 paper, 1194 royal, 834 ember — panel on screen, Madz answers "is table 2 free" in the chat.
- Results: every part passed run on its own; the one full run gave **33/34** — the miss a single 775 ms long task in duo that did
  not come back in two more duo runs (longest 169 ms and 153 ms; the 153 is the panel opening). Staging was short of memory
  (2.4 GB free): one run lost the database for ~40 s ("fetch failed") and sign-in took ~38 s — run the parts one at a time.
- Found by the probe and fixed: Assist cleared its chat on every new screen, so the answer to "open the kitchen" vanished when
  the robot opened it — the chat is now kept for a screen Madz opened (30 s window). Also: the probe's own spark count was
  read after the sparks had started (count before typing).
- Gates: lint 0/0, web typecheck clean, **1151 tests in 116 files**, build clean.

## 2026-12-24 — Madz v3 (glass bubble, reply language, words lit as spoken): `commands.test.ts` (11), `voice.test.ts` (2), `tamil.test.ts` (1), `madz/probe3.mjs` (scratchpad), local staging
- Unit: `replyLang` (Auto: English → en, Tamil / Tanglish → mix; a pick wins over the ask), `isPref`, the pure-Tamil asks the help
  suggests ("அறை 102 சுத்தமா", "மேசை 4, 5 இணை", "சமையலறைக்கு அனுப்பு", "சமையலறையைத் திற"), a Tamil voice for Mix, `tamilWhen`
  (month and part of the day in Tamil, India time, no Latin letters).
- `probe3.mjs` (probe2 grown; `node probe3.mjs <base> [talk|kitchen|till|hotel|widths]`) on local staging: **57/57**. New in it: the
  fake voice fires `onstart` and a word mark every `__wordMs`. **talk (30):** the ring turns and the wave moves while listening;
  glass (`blur(14px) saturate(1.4)`), face, status "Listening", pill "Auto"; bubble 271×84; mid-speech 2 of 7 words lit and 1 being
  said, status "Speaking", equaliser on; every word lit at the end; Auto + Tamil ask → Mix with the Tamil voice; the pill opens
  four choices; தமிழ் listens in ta-IN, is remembered, and answers "ஆமா, பில் #655 செலுத்தியாச்சு — ₹221, டிசம்பர் 19, மாலை
  6:49-க்கு."; EN answers a Tanglish ask in English (en-IN mic); Mix answers an English ask in Mix (ta-IN mic); voice off still
  lights the words; Settings → Appearance *Madz replies in* saves Mix; 0 long tasks; no page errors. **kitchen (8), till (3)** as
  in v2. **hotel 412 touch (8):** pill, voice and the four language choices 44 px; bubble on screen with the picker open.
  **widths (8):** 1920 paper, 1194 royal, 834 ember, 1440 dark.
- Buttons in the bubble measure 40 px at 1440 and 44 px on touch — the app's own floors (globals.css, *min-height 40 / 44*).
- Gates: lint 0/0, web typecheck clean, **1147 tests in 115 files**, build clean. (In a worktree, `apps/mobile` has no
  node_modules of its own and its typecheck picks up the wrong React types; in the main folder it is clean — not a code fault.)

## 2026-12-24 — Madz v2 (bubble, voice, presses): `commands.test.ts` (9), `voice.test.ts` (2), `madz/probe2.mjs` (scratchpad), local staging
- Unit: presses ("send to kitchen", "கிச்சனுக்கு அனுப்பு", "T2 order is ready", "order 650 served", "start cooking table 7";
  "open the kitchen" still only opens it; a room is never a ticket), `langOf` (Tamil script, Tanglish → ta), `voiceScore`
  (a natural India voice of the asked language first; an English voice is not a Tamil voice), `spoken` ("#23" → "number 23").
- `probe2.mjs` on local staging (`next start -p 3167`): **46/46** across five parts (`node probe2.mjs <base> [talk|kitchen|till|hotel|widths]`).
  The page gets a fake microphone (`window.__said` is what it hears, `__recDelay` how long it listens) and a fake voice
  (`window.__spoken` records text, language and voice; three voices offered, one natural Tamil). **talk (20):** double click opens
  the bubble in 65 ms and clicks nothing under the robot; bubble 267×68 px over the head; nothing heard → "I didn't catch that";
  tap closes; bill 657 shown and spoken in en-IN; short (53 chars); fades by itself; Tamil and Tanglish asks answered in Tamil
  with the natural Tamil voice; table 4; the த chip listens in ta-IN and is remembered; voice off speaks nothing; "open the
  kitchen"; Esc; 0 long tasks; no page errors. **kitchen (8):** from the dashboard "T2 order is ready" opens the Kitchen and
  KOT 650 goes preparing → ready (database and column); "start cooking" with two waiting asks "Which one? T11, T7."; the robot
  is at T7's Start cooking button (robot 435,716 · button 433,731) before KOT 651 goes pending → preparing; Tamil "order 650
  served" → served; "T9 is ready" with nothing cooking says so. **till (3):** an empty ticket → "add dishes first"; T9 picked,
  one dish, Tamil "send this order to kitchen" → order on T9 with one KOT. **hotel 412 touch (7):** bubble on screen, language
  and voice buttons 44 px (layout size), room 101 occupied, Tamil room 104 spoken in Tamil, no sideways scroll. **widths (8):**
  1920 paper, 1194 royal, 834 ember, 1440 dark — bubble on screen, no page errors.
- Puts back: KOTs 650–652 (status, times, who) and their 9 dish lines; the till's order, its KOT and dish, T9 free, and the
  cleaning job freeing T9 made.
- Probe lessons: the Kitchen board shows only today's tickets (staging's are older: the probe moves three to now and back);
  the robot walks — tap it only when two readings 150 ms apart agree, else a missed double tap lands on a dish tile and adds
  it; measure buttons with `offsetWidth` (the pop-in scales the bubble for 0.3 s); the login's saved theme beats a cookie set
  before sign-in — set `df-theme` in the page, then the attributes (Theme.tsx's observer reads the cookie); the till's dish
  button is covered by its `+` disc — call `click()` on it in the page.
- Gates: lint 0/0, typecheck, **1144 tests in 114 files**, build clean.

## The robot on the Send to kitchen bar (2026-12-25, production build on local staging)

- `bar/bar.mjs <WxH> <theme> [property]`: add a dish, look at the robot 250 times in 32 s, listen there, empty the ticket. 390×664, 412×915,
  834×1194 and a hotel, 7/7 each: on the bar in 1.5–1.8 s, behind it 0 times, off its ends 0, back down after. From 1024 up there is no bar.
- Again: talk 8/8, wide 4/4, hide 15/15, real 0 wrong of 627 frames, 60 fps. Gates: lint 0/0, typecheck, **1213 tests in 125 files**, build clean.
- Not walked: the Settings save bar and the Files selection (same mark, same rule).

## Madz: clean voice, quicker answer (2026-12-25, production build on local staging, the voice service stubbed)

- `madz9/ios.mjs`, Chrome-for-iPhone name, a recorded voice into the microphone: iOS 27.0 — microphone closed and session "playback" when the
  voice starts, asked for again after; iOS 27.2 — kept, asked once. Both 8/8: whole answer (11 of 11 words) 61–75 ms after the stub's 700 ms
  of hearing, no second trip, voice 45 ms after the stub's 900 ms.
- The stub is a `--import` file that answers for api.elevenlabs.io, so the real routes run without a key. Its clip is 8 s: run `talk` / `kit` without it.
- Clips measured in `OfflineAudioContext`: noise between words −55 → −61.5 dB (Flash), −69.7 → −74.7 dB (v4), no sample over full.
- Again: talk 8/8, kit 10/10, misc 8/8, wide 9/9, hide 15/15 (412), 60 fps. Gates: lint 0/0, typecheck, **1209 tests in 124 files**, build clean.
- **Not proved:** a real iPhone, and how long the real voice service takes.

## Madz round 8 (2026-12-25, local staging, Docker)

- `talk` 8/8 (misheard Pulse with no server call, take an order at a table, dishes, Send to kitchen, second double tap closes the
  microphone), `kit` 10/10 (start / ready / served with misheard words, parcel, back, Expenses, three refusals, a button by name),
  `misc` 8/8 (sound player asleep, microphone let go on minimise, off after a minute away, no wake lock), `hide` 15/15 (not on the four
  pictures), `wide` 9/9 (1920, 1440, 1194, 834, 412, 768×1024, 844×390, restaurant and hotel), four themes by eye.
- `back`: an iOS-like return (passing sizes while hidden) leaves the old code's robot at 0.49 of its right shape, the new at 1.0.
- Frame rate 60 with the robot on and off, no long tasks.
- Probe traps: a sentence "said" within 0.6 s of Madz's own voice is dropped on purpose (the echo guard) — wait 700 ms; the app
  puts its own theme back — pin `data-theme` / `data-palette` (paper + royal, dark + ember) and read back a colour.
- Gates: lint 0/0, typecheck, **1203 tests in 122 files**, build clean.
- Worktree trap: with `node_modules` linked to the main folder, `@dineflow/shared` is the **main folder's** copy; `login.test.ts` failed
  until it was aliased to this tree's `packages/shared/src/index.ts`.
- Robot's shape, second pass (the owner: "sometimes squashed, sometimes normal"): `shape` on the demo page and `real` on /orders send an
  iPad-like return that reports nothing, also one that settles 2–2.5 s late. First fix: never right again in the late case, and gone for half a
  second in the others. Now: 0 wrong frames of ~1,000 on the demo, 0 of 645 over 12 returns on /orders. Compare every painted frame **and** look at pictures.
- The same on Safari's engine: Playwright's WebKit for Windows has no `OffscreenCanvas`, and the Linux one (a Docker container, headed
  under `xvfb-run`) has it but no 3-D inside a worker. So the real `host.ts` ran there with a stand-in worker drawing a circle: 199 × 200 at
  852, 739 and 640 px. With the box left at the old size, `object-fit: contain` keeps it round and `fill` stretches it to 199 × 230 — keep
  `contain`. A real iPhone is still the last word.

**The rush (2026-12-25, local staging only, never live).** 40 throwaway tables, each person signed in over REST and sent as the app's session cookie, the
real server actions replayed together (their ids are in `.next/static/chunks`); then the database is read. Traps: free the tables **before** deleting their
`table_cleanings` (freeing one makes a cleaning); choose people by `has_module`; when comparing two versions of a function, warm every connection first.
What it checks and its numbers: [orders-and-till.md](orders-and-till.md), same date.

## Smart Pantry (2026-12-27, local staging only)

- Database 35/35: sent twice = once, undo, a short delivery, the plan less what is on order, questions, levels, another property's order, a wrong link.
- `flow` (1194, manager): one sentence → four items, which rice, what a bag holds, undo; goods arrived; same as last time; order → Send → supplier's
  page (412, no login) → All came → undo → short line; five questions; Full / Half / Empty; a waiter is refused. `off` (412): the same with the
  line cut, everything arrives once. Madz × pantry with a faked microphone: it fills, never saves. `look`: five widths, four themes, three kinds of property, 44 px.
- Setup measured: 93 items for 65 taps and one pasted list.
- Traps: the evening and night parts depend on the hour — replace the hour in `pantry_today()` on staging and put it back. Theme cookies do not beat the
  login's saved theme: write `user_prefs.theme`, then read `data-theme` back. A fake microphone must stay open about 8 s in silence; one that ends at once is
  (rightly) taken for a browser that cannot listen. Speak only after Madz has finished.
- Speed, old and new version side by side, 24 loads each in turn: first paint 240 → 188 ms, load 294 → 217 ms, layout shift 0 (it was not, until the card's
  height was kept). Restaurant working day 47/49 (11.2 is a wrong test; the last race had no free table). Gates: lint 0/0, typecheck, **1273 tests in 127 files**, build clean.

## Work area and punch (0255/0256, 2026-12-27, local staging only)

- Database over REST, 55 cases: each role × inside, outside, no location, not punched, marked computer, allowed manager; what stays open; who may
  change it. Speed of a read with the lock off and on: 15.3 ms both.
- Walk (15): owner sets the place, turns it on; a waiter 3.2 km away, then inside; punch asked, then switched off; location refused; look only; a
  marked computer with no GPS; the owner 90 km away. Clicks (19): a pasted link, moving the place, a manager's right and its last day, Tamil, a duty
  begun last night, no internet, the outbox. The ring (4): 3.2 km → 900 m → inside without a tap, and no request on the way. Attendance off altogether (3): no lock, no "not punched in".
- Screens: five widths, four themes, restaurant, hotel, resort, 44 px.
- Traps: `WorkGuard` takes a location up to 30 s old, so after moving a faked device wait 32 s; the service worker answers before a routed
  request, so cut `/api/work/here` by replacing `window.fetch`; `.deck-foot` overflows `main` by 12 px — measure the scroller, not `main`;
  a `.switch` is 31 px drawn with a 44 px target round it.
- Not provable here: a real iPhone's permission question. Gates: lint 0/0, typecheck, **1299 tests in 130 files**, build clean.

## Waiter and kitchen cards (0257, 2026-12-27, local staging only)

- Flow (22, at 1194 and 412): off = no card on either screen; times learned from past tickets; each kitchen line in its order; Start moves only its lines;
  Served, On my way, Take order; Same again; nothing is sent by itself; no console errors.
- Safety: another property gets nothing, signed out 401, times not writable (403), *Usual* by phone, a Start made offline lands on reconnect.
- Screens: restaurant, resort and hotel × four themes × five widths × Orders, Kitchen, till = 180 views; Tamil and Hindi at 1194 and 412.
- Speed over REST, old → new: Orders 15.9 → 15.9 ms off, 17.9 on; Kitchen 28.4 → 30.5 off, 32.4 on (0.3 ms of it inside the database; the rest is the run's own spread).
- **Trap: a theme cookie alone does not change the theme.** The login's saved theme wins, so a run that set only the cookie looked at dark four times. Set
  `user_prefs.theme` for the test login, assert `<html data-theme / data-palette>`, and put it back.

## Table QR, Room QR and the guest's order page (2026-12-28, local staging only)

- Menu by role: owner and manager of a resort see both rows, a restaurant only Table QR, a waiter none (and `/qr/tables` sends them home). One tap, ready
  in 0.4–0.6 s. The room's code opens that room; Save gives a picture, Print a page.
- QR board and the phone menu: four themes, six widths, Tamil and Hindi, 36 views.
- Guest page: table, room, restaurant and online link × 320 to 1920 and a phone on its side, 40 views: nothing past the edge, no text cut, 44 px. The first
  dish is at 545 px on a 390 px phone (about 900 before).
- Table order (12): search, Veg, dish, basket, place, the tab back to the order, water, rate link. Room order (5): on the room bill, order more, empty room.
- **Traps:** the test properties are `is_listed = false`, so the online link is a 404 until the probe switches it on (and back). Do not run the guest order and the
  kitchen cards on one property at once: the *water* notice of the first lies over the card's button in the second. The call is in `service_calls`.
- A till link names its table since 3b2614e (`?table=T3`): *Same again* is checked with the name and with the id.

## Live and Owner alert (0258, 0259, 2026-12-28, local staging only)

- Database (24): who may read and write, a job sent once, Undo, a table or room given back, a cancelled booking, limits, one alert per event, claim by the
  service role only.
- Screen (18): every table reads as on Orders (14 of 14), Send 0.5 s, Undo, Auto sends the prep for 20 by itself, one request a minute and not two, a tap with
  no line loses nothing, a waiter is sent away. A dish cancelled with a real tap was claimed for the owner 0.3 s later.
- Four themes, six widths, both kinds, `/live` and `/security`: 96 views; Tamil and Hindi 24. Tamil words were cut in the kitchen and room tiles: they wrap now.
- Speed, the version before → this one, side by side: Orders 54 → 56 ms, Kitchen 81 → 71, Billing 84 → 84, New order 86 → 86 (37 runs), sign-in 31 → 32; the
  pages' script size is the same (Orders 214 KB, Kitchen 217, Billing 192) and so are the requests. With both add-ons on it stays within the run's spread.
- `/live` opened 15 times: no error; left open 75 s: 7.9 → 9.7 MB and two `autopilot_tick`.
- **Traps:** a value exported from a `"use client"` file is empty in a server page (the limits looked all off): it lives in `lib/alertLimits.ts`. Copying a
  worktree's `node_modules` with `cp -P` in Git Bash copies the files, not the links: make junctions with Node. An unread announcement stays over the top of the
  screen by design and covers the first card's button: close it in the probe. The *cancel* button is `[data-cancel-line]`.
