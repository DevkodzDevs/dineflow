# Launch list — the order of work until DineFlow is on sale

Started 2026-11-30 (CLAUDE.md working rule 6). **Feature freeze until this is empty:** only these items and bug fixes. A new
idea goes under *After launch* at the bottom. Tick an item with the date and the commit (or "done by the owner").

Checked against the code and the reviews on 2026-11-30. Already closed and not listed: the membership gate in the
database (0201), the facility-cancel charge (0201), IST dates in coupons and public booking (0201), one-device passkeys
(0201), the script-src CSP (649e0f9), role fences and bill rules (0200), backups without secrets (0200).

## A. The owner (only you can)

| # | Item | Where | Status |
|---|---|---|---|
| A1 | The seven legal facts — legal name, entity type, CIN/LLPIN, registered address, GSTIN, phone, grievance officer | send to Claude → `apps/web/lib/company.ts` | open |
| A2 | Razorpay business account (KYC) + `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; plan prices in Master control → Keys → Plans & prices | Razorpay, Vercel | open |
| A3 | Vercel keys: `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_CLOUD_URL`, `RATE_LIMIT_SECRET` | Vercel → Settings → Environment Variables | open |
| A4 | Supabase **Pro** + compute **Small** (check daily backups appear) | Supabase → Billing, Compute and Disk | open |
| A5 | Supabase **staging** project (`dineflow-staging`, Mumbai); its keys into `.env.local` | Supabase | open |
| A6 | Vercel **Pro** (Hobby does not allow commercial use) | Vercel → Billing | open |
| A7 | Master login: new password, then two-step on (delete old DineFlow entries in the authenticator first) | Master control | open |
| A8 | Supabase → Authentication: *Secure password change* and *Leaked password protection* on; *Minimum password length* **8** (the default 6 lets a signed-in person set a 6-character password through the Auth API, around the app's rule — security.md, point 4) | Supabase | open |
| A9 | Mailboxes support@ / privacy@ / grievance@dineflow.cloud (MX records) | Zoho or Google Workspace + DNS | open |
| A10 | Connect Vercel to GitHub (or say "yes" and Claude runs `vercel git connect`) | Vercel → Settings → Git | **done 2026-12-03** (found in effect: the push of 0cda663 to `Dineflow-main` started a production deployment by itself; the owner confirmed) |
| A11 | 2–3 pilot properties (one restaurant, one resort) for 4 free weeks | — | open |
| A12 | Switch on Master control → **Updates**: make a Vercel token (Account Settings → Tokens, scope: the DineFlow team), then on this computer run `node scripts/release.mjs --setup` and paste it there — never in a chat. Optional: Vercel → Settings → Build and Deployment → Deployment Retention → production 7 days. With A10: Settings → Environments → Production → turn **off** *Auto-assign Custom Production Domains*, so a push waits as Staged too | your computer, Vercel | open |

## B. Code (Claude), in this order

| # | Item | Why | Status |
|---|---|---|---|
| B1 | **Staff writing tables straight through the API** (`tenant_all` policies): any signed-in staff member can insert/update/delete rows of their property directly, skipping the RPCs' rules | the biggest open security item (reviews 2026-11-09, 11-17, 11-29) | **done 2026-11-30** — batch 1 0209 (14 tables), batch 2 0211 (25 tables: the order, kitchen, front-of-house and day-close tables; 65 policies), both applied live; dry211 58/58; the sweep finds no table left with the tenant wall alone |
| B2 | `ingest_online_order` trusts the price in the payload (token-gated) | a partner with the token could set its own prices | **done 2026-11-30** — 0207: nonsense refused, under-half flagged on the card + Security alert, applied live |
| B3 | Public routes echo raw error text ~~; no rate limit on `/api/pay/[token]/order`~~ (already limited) | information leak | **done 2026-11-30** — `lib/guestError.ts`; per-IP limits moved to B3b |
| B3b | Per-IP limits on the public writes (needs `RATE_LIMIT_SECRET` or the service-role key on Vercel — A3) | abuse from one address | waiting on A3 |
| B4 | Front-desk cash is not in the cash-up | the day's money does not add up | **done 2026-11-30** — 0208 + the shift close preview, applied live |
| B4b | An advance taken at booking records no way of payment, so a cash advance is not in the drawer — a method picker on Book a room + `create_booking` | the drawer is short by a cash advance | **done 2026-11-30** — 0210 + Advance paid by on Book a room, applied live |
| B5 | Duplicate indexes | slower writes, wasted disk on a small instance | **done 2026-11-30** — 0206, nine dropped, applied live |
| B6a | The front desk never breaks offline: every write says "no internet" plainly, a note says what waits, the buttons that need the line are off; the kitchen was already offline | a crash at the desk with a guest waiting | **done 2026-11-30** — `lineOnly()` |
| B6b | Hotel writes queued offline: folio charge, payment, check-in / check-out, new booking (client id + the real time, as 0199) | the owner: "the app should run offline" | **done 2026-12-12** — 0228 (the owner chose live before staging: decisions.md); `lib/offline/desk.ts`, desk228 25/25 |
| B7 | Remove the live test data (893 seeded rows in manoooo + Tan Resort, leftover demo sandboxes) — by id only | real customers must not see it; **needs the owner's "go"** | **done 2026-12-02** (the owner's "go") — the ledger was gone, so rebuilt from the seed itself: its run (2026-10-18 10:30–12:00 UTC) in the two properties only, the 18 seeded staff matched by name and position. Dry run first (one transaction, rolled back), then applied: **871 rows in 33 tables + 18 logins** (staff_attendance 445, purchase_order_items 50, …); profiles in the two properties 22 → 4; a recount of the window finds 1 row — a seeded guest kept because a 2026-10-19 booking (not the seed's) uses it. A snapshot of all 40 809 rows of the two properties was taken first (session scratchpad, `b7-snapshot-before.json`). Not undone: the seed's settings (PF/ESI on, two housekeepers' pay rates). No expired demo sandboxes were left |
| B8 | Move everyday testing to staging; probes refuse the live database | after A5 | waiting on A5 |
| B9 | Large-data speed test (a year of orders, many rooms) | "lightning speed with any amount of data" | waiting on A5 |
| B10 | Git deploys: production from the production branch only | after A10 | **done 2026-12-03** — a push to `Dineflow-main` is the production deploy (0cda663, acc49c2, 22629c7 went live that way, ~3–4 min each); no `vercel --prod` from a folder any more — after a push, wait for `/api/version` to change, then probe. So a push must be gated and verified first |
| B11 | Fill the legal facts and open subscription checkout | after A1, A2 | waiting on A1, A2 |
| B12 | **Update with a backup first, and Revert** (the owner, 2026-11-30: "an Update option by version; before it updates, back up the current version; a second option, Revert; backups 7 days, then erased" — built now by the owner's choice). Per device cannot work (an installed app holds no version; an old version breaks against the newer database), so it is for every device at once: `scripts/release.mjs` sends a version *staged*; Master control → Updates: **Back up and update** (a checked data backup, then Vercel promote — nothing goes live without its backup), **Revert to this version** (Vercel rollback; data untouched), the last 7 days, *Before update* backups deleted after 7 days (here and nightly); devices keep *Update available* · Update / Later | the owner's request | **built 2026-11-30, switched off until A12** — lib/release, 13 tests; `upd84.mjs` 19/19 |
| B13 | **The 19-point security checklist** (the owner, 2026-12-01: check every point, fix what is missing) — [security.md](security.md) | a public "don't get hacked" list, checked point by point | **done 2026-12-01** — 17 done, 2 with an owner step (A3, A8); deployed (dpl_CojpTY5d…, d3ff5f5), live probes green; fixed: dependencies 5409a86 (Next.js RCE), COOP + download route 6aa6784, 0212 public text caps (live) a842c40, 0191 removed 11cb1ec |
| B14 | **Realtime asks for this property's rows only** (the owner, 2026-12-02: "20–25 busy restaurants at once — no lag, no hang"): every live screen, the bell and the ready dock listened to every property's changes, and Supabase checked each change against every device on the platform | one order in one restaurant cost a check on every device of every restaurant | **done 2026-12-02** — f4ed738, live (dpl_6T8A9pfW…); `restaurant_id=eq.<outlet>` on every binding but `security_alerts` (shell-and-nav.md); a property hearing only its own changes is proved on staging with B15 |
| B15 | **Concurrent-load test**: 25 restaurants × 10 devices at a peak hour — orders, KOTs, bills, live screens — p95 time and errors in numbers | "will it hold 20–25 Geetham-size restaurants?" is unproved until measured | script ready 2026-12-02 (`scripts/loadtest.mjs`, testing-and-gates.md); the run waits on A5 |
| B16 | **Chat** (the owner, 2026-12-02, built now by their choice — a new feature during the freeze): one to one inside a property, the top three's announcements highlighted, a ring and a buzz | the owner asked for it | **built 2026-12-02** — 0213 applied live (dry213 74/74); browser probe 122/122 (5 widths × 4 themes, the phone redesign, the spacing measured); **live 2026-12-03** (the owner's go) — committed e1f1c58, merged with the speed fixes (0cda663), pushed and deployed by Git; live chat probe 121/122 (the one miss: React #418 on page load, shell-and-nav.md) — [chat.md](sections/chat.md) |
| B17 | **One request per busy screen** (the owner, 2026-12-08: "scaling options venum, perfect ah work aaganum"): Orders (0214), Control room (0215), Kitchen (0216), Billing (0217) each read in one request — database statements per open 29 → 9, 36 → 6, 18 → 6, 15 → 6 | the live API has 10 database connections for everyone; a screen's requests × every device's live refreshes is what queued | done 2026-12-08 (0215–0217 applied live) |
| B18 | **TV signage** (the owner, 2026-12-08, built now by their choice — a new feature during the freeze, like B16): pictures and videos uploaded once, put in a loop (forever or once, fade/slide, fill or whole picture, seconds each) and played full screen on any TV by its own link; portrait TVs; files kept on the TV | the owner asked for it ("like the LED TV controller in restaurants and hotels") | **built 2026-12-08** — 0218 applied live (dry0218 54/54, 227 ms, disk check ~80 ms); gates green (573 tests in 76 files); browser probe 25/25 incl. 40 views (2 kinds × 4 themes × 5 widths); committed on branch signage-0218 (the owner's OK), not pushed. **Times** (the owner's go, the same day): 0219 applied live (dry0219 33/33, 172 ms) — a TV plays another loop at set times of the week and changes on time even offline; 578 tests in 76 files; probe 39/39 — [signage.md](sections/signage.md) |
| B19 | **A Bar** (the owner, 2026-12-11, built during the freeze by their choice — "Bar setup option venum"): bottles in ml and pegs that draw their share (0220), state VAT on liquor on the same bill (0221), the `bar` add-on, `/bar` with Stock and Setup, the setup RPCs (0222). To come: register and blind count, bar tabs, happy hour, room posting and the credit note's VAT | the owner asked for it; a bar needs its own stock, VAT and count | **T1–T3 live 2026-12-12** — 0220–0222 applied live, code merged with TV signage and deployed from `Dineflow-main`; **T4 live 2026-12-12** (blind count, register, 0223 applied live — `stock_count` role check); **T5 live 2026-12-12** (bar tabs — no migration); **T6 live 2026-12-12** (happy hour — 0224 applied live: the lower price is the real line price, the menu price kept as `list_price`); **T7a live 2026-12-12** (liquor to a room with its VAT — 0225 applied live); **T7b live 2026-12-12** (the credit note's VAT share — 0226 applied live). The Bar's seven tasks are done — [bar.md](sections/bar.md) |
| B20 | **Music on the TVs** (the owner, 2026-12-13, built during the freeze by their choice — "songs, like karaoke, music loop control options"): songs in the signage library, music loops (shuffle, repeat all / one / off), music under a TV's pictures or a music-only Now-playing TV, a phone remote (play/pause, next, previous, pick a song, volume) over a private Realtime line, a lyrics video with its own sound | the owner asked for it | **done 2026-12-13** — 0229 applied live (dry0229 65/65, rt0229 5/5, disk check 72 ms); browser walk music-probe 46/46 on a production build (a Remote press reaches the TV in ~150 ms, songs fetched once, plays on offline); 659 unit tests — [signage.md](sections/signage.md) |

Each B item: its own branch or commit, all four gates, its probe, the section note, then ticked here.

## C. Before the first sale

- Pilot feedback: the top three problems from each pilot week fixed (after A11).
- Install files: the Android `.apk` and Windows `.exe` signed and uploaded (Master control → App files); iPhone needs an
  Apple Developer account. See [install-builds.md](install-builds.md). Chrome says the `.exe` "isn't commonly downloaded"
  and SmartScreen warns (unsigned, few downloads — 2026-12-02); no setting removes that. The fix is the **Microsoft Store**
  (free; the owner registers in Partner Center and sends the three identity values, Claude builds the `.appx`, then
  `NEXT_PUBLIC_MSSTORE_ID` on Vercel) — install-builds.md, "The Microsoft Store".
- Support: a WhatsApp number on the Help page, response times, a few short how-to videos.

## After launch (ideas waiting for the freeze to lift)

- Running DineFlow on the owner's own server / NAS (Option B, 2026-11-29 — after the pilot, with real usage numbers).
