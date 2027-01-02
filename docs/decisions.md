# Product decisions

One line per decision: the date, what was decided, and why when it is not obvious. Newest at the bottom of each area.
**Read this before changing a screen.** A request that reverses a line here is said so before it is done, and a new line
is added — the old one stays, so the history is clear. (Started 2026-11-30 from the section notes; the notes hold the
detail.)

## Menu and shell

- 2026-10-12 — The phone's More sheet has no *Install the app* row.
- 2026-10-13 — Installing lives in the top bar's download button, at every width; the sidebar's install row is gone.
- 2026-10-13 — The sidebar foot is short: My attendance (when on), Master control (admins), the account card.
- 2026-10-20 — The menu's last group: Settings, the person's own settings (`/me`), Feedback & complaints; Help & support
  is the owner's alone — staff send feedback to the owner instead.
- 2026-10-23 — Six sidebar looks (Classic, Compact, Icons, Icons and words, Floating, Floating icons), chosen per device;
  iPads default to icons, the phone is untouched.
- 2026-10-28 — Every menu group sits under a heading.
- 2026-10-29 — The public front page is for strangers; the Windows app opens straight on sign-in.
- 2026-10-30 — The fold key and the Menu style key left the sidebar (Settings → Appearance only).
- 2026-10-30 — The drawer's hamburger turns into a cross while open.
- 2026-11-29 — **Reverses 2026-10-30 (fold only):** the collapse / open key is back, in the menu's head (not a row);
  Ctrl/⌘ B; Master control stays on the folded rail as a shield. The Menu style picker stays in Settings.
- 2026-12-21 — An idle screen, chosen per device on My profile → This device: Off (the default) / 10 sec / 5 / 10 / 20 min;
  two own pictures (Calm night, Restaurant). The video it started from (a creator's ASCII samurai) is left out until its
  creator gives permission. Never on the kitchen, a bill, Pulse QR, scan, voice, games, the lock screen or a view-locked device.
- 2026-12-21 — **Changes the line above (pictures):** Calm night becomes a painting, and **Crimson ronin** — our own painting, not
  the creator's layout or video — takes the samurai's place; both in two styles, Painting or Letters. Restaurant stays drawn until
  its painting is made. The creator's video itself stays out.
- 2026-12-23 — A fourth idle picture, **Autumn tree**: our own moving 3-D point cloud (a red tree in a clearing, a breeze,
  falling leaves), approved as an artifact after rounds of changes; no footage from the reference video is used. It must not cost
  the app speed: its code loads only when it comes on, its points are built in a worker, and a device that cannot draw it shows
  Calm night.
- 2026-12-27 — **Every screen shows the same state for a table, and Free means free** (the owner): seated, reserved, booked for later today, held for the
  queue, merged or being cleaned is never Free, on any screen. One rule, `lib/floor.ts` and 0249. New order's picker keeps its 2-hour window (2026-10-20).
  orders-and-till.md.
- 2026-12-27 — **Smart Pantry** (the owner's 23-point list, all five steps): one box, one card, one tap. Madz and the pantry only prepare; a person taps
  Save and Send, and nothing is ordered from a supplier by itself. Small items are Full / Half / Empty and never stop a sale. A level typed by
  hand is not changed without a yes. Left out on purpose: counting shelves by camera, special scales. inventory.md.

## Look and themes

- 2026-11-16 — Four themes only: dark, paper, royal classic, ember. The two colourful themes are retired.
- 2026-11-16 — Money flow, stars, seam, burn, orbit, bell touches (mock first, then code).
- 2026-12-17 — Staff corner games wear their own look: each game has a fixed world, palette and display font (Baloo 2) that do not follow the app theme, so a game looks the same in dark, paper, royal and ember. The one exception to 'colours are tokens, never hex'; the hex live only in `apps/web/lib/corner/art/`. Board, Music and Setup stay on tokens.
- 2026-12-26 — Staff corner games are photo-real: photographs and renders (wood, steel, china, glazed dishes), espresso / ivory / copper, Red Hat Display. No cartoon people or drawn food. Replaces the cartoon look and Baloo 2 of 2026-12-17; rules and scores unchanged.

## Billing and money

- 2026-10-29 — GST per dish, section 9(5), the service-charge switch, credit notes; staff cannot write prices,
  quantities, order status, room rates, points or shift closes straight through the API.
- 2026-11-27 — Manual billing is an owner's switch per property; owner, manager and cashier may type prices (Manual bill
  screen and the till's Custom item).
- 2026-11-27 — Keyboard on nearly every section: F1–F10, A for add, Esc back, G + letter to go.
- 2026-11-27 — Manual bill, cash, expenses, room condition and cleaning save offline and sync once, with the real time.
- 2026-12-12 — The front desk saves offline too: check-in, a folio line, check-out with its payment and a new booking — once,
  dated when done. A check-out waits for that stay's folio lines still on the device; the tax invoice, posting an order to a
  room, the late check-out waiver, cancel and move still need the line. front-desk.md.
- 2026-12-17 — A refund takes back the loyalty points its share of the bill earned (the same ratio as the GST; the note that
  closes the bill takes what is left of them, never more than the bill earned), and never takes a balance below zero: a guest
  who has already spent them gives back what they hold. Points **redeemed** on the bill are not given back — the guest had
  their value as a discount on that bill. billing-and-invoices.md, 0237.

- 2026-12-17 — **A bill can be part-paid** (it replaces the rule since 0077 that one settlement covers the whole total). At
  Take payment the cashier may take less than is due — its own button, *Take part payment*, and a confirm, never by accident;
  the full payment stays the default. The money is recorded at once (method, who took it, when); the bill stays open showing
  *Paid ₹X · Balance ₹Y*, with a *Part paid* chip wherever unpaid bills are listed, and its table stays occupied. More part
  payments may follow; the one that covers the balance settles the bill exactly as before (paid, table freed, points,
  receipt; change for cash as before). billing-and-invoices.md, 0238.
- 2026-12-17 — Who takes a part payment: owner, manager, cashier, supervisors, front desk — not a waiter (a waiter can still
  Mark paid). It needs the line; a full settle saved offline still lands on a part-paid bill and pays its balance.
- 2026-12-17 — The cash-up and the day close count each part payment in the shift and on the day it was taken, by method;
  the day's sales are as before (a bill's total, on the day it is paid); every "unpaid" figure is the balance.
- 2026-12-17 — A part-paid bill cannot be voided: "Part paid ₹X — take the balance, then use Refund / credit note". A credit
  note stays on a fully paid bill only.
- 2026-12-17 — The bill page and the printed bill show the payments so far and the balance; the guest's pay link and Scan to
  pay ask for the balance, not the total.

- 2026-12-17 — More writes save offline and sync once, dated when done (0240): a badge (QR) punch at Scan or Labour, table bookings
  (new, seated, done, did not come, cancelled) and the front desk's room move. This reverses the line above for **move**, and 0199's
  "attendance needs the line, on purpose" for the **badge** alone. Fingerprint / Face ID and selfie punches (checked by the server at
  that moment), confirming a table booking (WhatsApp), posting an order to a room, the tax invoice and cancelling a booking still
  need the line. A move that lands onto a room taken meanwhile is refused and held with its reason — never a double booking; a
  punch ahead of the clock or more than a day old is refused, never made "now". staff-and-labour.md, rooms-and-reservations.md.

- 2026-12-20 — **The server or its database down counts as offline** (the owner: "even when the database is down everything must
  work; keep it on the device and store it again when the database and server are back; otherwise update live"). Everything that
  saves with no internet now saves the same way when the internet is fine but the database does not answer, and syncs once when
  it does; the app goes back to live only when /api/health?deep=1 says the database answers. **Reverses** sw.js's "the host's
  502/503/504 → the reconnect page (a copy would hide that the server is back in a moment)": a page with a whole copy on the
  device now opens from it while the server is down (the reconnect page stays for a page with no copy). A statement timeout is not
  an outage (one slow query): it is retried and, after six tries, held for a person, as before. shell-and-nav.md.
- 2026-12-27 — **A bill split between UPI payers shows one QR for each, for that person's own amount** (the owner). **Reverses**
  2026-10-13's "one QR on the screen, never two", which added the shares back into one code for the whole bill.
  billing-and-invoices.md.

## Plans, add-ons and membership

- 2026-11-09 — Every "unwanted" item is an add-on: a Master control switch per plan and per property, not a deletion.
- 2026-11-29 — An expired or paused membership can read and renew but writes nothing (database gate, 0201).
- 2026-11-29 — Security (alerts) and Work are not add-ons: always in the owner's and manager's menu.

## Accounts and security

- 2026-11-25 — Every new login (new property, add staff, sign-up, join) needs an emailed code; an email, phone or login id
  another DineFlow account has is refused.
- 2026-11-29 — Two-step sign-in (authenticator app) is each person's choice in My profile; Master control asks the master
  to turn it on. With it on, the database refuses a session that skipped the code.
- 2026-11-29 — The Security Guard raises alerts (UPI or payee changed, GSTIN replaced, staff access changed, voids,
  big or many discounts, refunds, typed prices, cash out, failed sign-ins, new master or data node) to the owner and
  manager (Security page + bell) and to Master control.
- 2026-11-29 — A first GSTIN or first UPI ID is set-up, not an attack: no GSTIN alert; the first UPI ID is a medium alert.
- Error reporting is the in-app crash log (Master control → Testing), not Sentry.
- 2026-12-17 — Per-visitor limits on the public writes go **through the app** (B3b, 0231): the app's server sends the
  database a daily fingerprint of the visitor's address (never the address), and the database takes those writes from
  the service role only. Chosen over the database reading addresses itself (a privacy change) and over app-only limits
  (direct calls would skip them).

## How work is done

- 2026-11-30 — Working rules in CLAUDE.md: one session per area, staging first, one task per commit, deploy from Git,
  no secrets in chat or screenshots, the launch list first, this file, small tasks with a clear "done".
- 2026-11-30 — Feature freeze until [launch.md](launch.md) is empty: blockers and fixes only; ideas go under *After launch*.
- 2026-11-30 — Updates are reverted on the server for every device at once (Master control → Revert previous version,
  Vercel Instant Rollback, a data backup taken before each update, kept 7 days) — never per device: an installed app holds
  no version of its own, and an old version against the newer database breaks. Built after launch (launch.md).
- 2026-11-30 — Reverses "built after launch" above: the owner asked for it built now so nothing is left at launch. Built
  (launch.md B12), switched off until the Vercel token is set (A12). Nothing goes live without a checked data backup; a
  revert changes no data; *Before update* backups and the versions offered to go back to are kept 7 days.
- 2026-12-01 — A screen open across a deploy never reloads under someone's work (the owner: "staff are booking a room or
  taking an order and the screen suddenly goes loading"). A live screen nobody is working on moves to the new build by itself
  with one reload (it did already — Next reloaded it on its next refresh); a screen holding work (a till ticket, Book a
  room, a manual bill) stays as it is and shows *New version ready* — the person taps Update when done. Book a room keeps
  what is typed for an hour. lib/buildGate.ts.
- 2026-12-02 — Chat inside a property, built during the freeze by the owner's choice: everyone with everyone, one to one,
  each pair's history private (not even the owner reads it); announcements only from the owner, managers and supervisors
  (not a 2nd-level supervisor), read only — answered privately — highlighted until seen, with *Seen by* for the top three;
  a message rings and buzzes twice, an announcement shows a banner and buzzes three long times — while the app is open or
  in the background (no web push to a closed app). An add-on, on by default. [chat.md](sections/chat.md)
- 2026-12-02 — The control room's three big tiles are three cards that fill the row (the owner: "don't leave this much gap"),
  each with its section's name and one line of context. This replaces 2026-11-29's spread row, which answered "remove
  unwanted space" by leaving the space between the tiles instead. Overview.tsx, globals.css .flap-card, dashboard.md.
- 2026-12-08 — TV signage, built during the freeze by the owner's choice: the owner and managers upload pictures and videos,
  make loops (Loop forever / Play once) and give each TV its own secret link that plays one loop full screen, no sign-in.
  Each file is downloaded once and kept on the TV (it plays on without internet); a TV checks for changes every 30 s.
  250 MB and 300 files a property while on Supabase Free. An add-on, on by default. [signage.md](sections/signage.md)
- 2026-12-08 — TV signage times (0219): a TV plays another loop at set times of the week (breakfast in the morning,
  dinner at night), its own loop at every other time. Times are India time, may run past midnight, may not overlap on
  one TV. The TV keeps the times and changes loop by the server's clock, so it changes on time even with no internet.
  [signage.md](sections/signage.md)
- 2026-12-11 — A Bar, built during the freeze by the owner's choice ("Bar setup option venum"): an add-on, off by default,
  for any property kind (in Tamil Nadu only a hotel with rooms or a club can hold a bar licence — the owner switches it on).
  Liquor is outside GST: state **VAT is added on top of the menu price** (rate typed by the owner, 0 until set); food and
  drinks at one table get **one bill**, GST on the food and VAT on the liquor shown as separate sections. At the bar the
  bartender takes orders; **money is taken by the bar manager or a cashier**, not the bartender. The closing count is
  **blind**: the bartender counts, only the owner, managers and the bar manager see the gap in ml and ₹. bar.md.
- 2026-12-11 — In the Bar's first version a bill carrying liquor VAT is paid at the counter: it cannot be charged to a room,
  refunded by credit note or given a GST tax invoice (each refuses in plain words), and liquor is not offered on the public
  or table-QR menu. Room charging and the credit note's VAT share are the Bar's task T7. billing-and-invoices.md.
- 2026-12-12 — The Bar's happy hour lowers the **real price of the line** at the moment a drink is ordered (liquor only, typed lines
  untouched): the bill, its VAT and the register use the lower price, the menu price stays on the line as its list price, and no bill
  discount is involved. One weekly window, India time, may run past midnight, 1–90 % off, set by the owner or a manager in Bar → Setup.
  The storefront's old `happy_hour` offer kind stays as it was (it never changed a price). bar.md, data-and-rls.md.
- 2026-12-12 — Liquor charged to a room goes **with its VAT**: the folio gets a liquor row and a VAT row per rate (the food part posts as
  before), the stay invoice shows the liquor outside GST with the VAT TIN, and VAT is counted even where the property does not collect
  GST. The tax-invoice refusal for a bill with liquor stays. front-desk.md, bar.md.
- 2026-12-12 — A refund on a bill with liquor takes back **its share of the liquor and the VAT** by the same ratio as the GST
  (refund ÷ bill total); the last note takes what is left, so the notes add up to the bill. The VAT return nets the notes out.
  billing-and-invoices.md, tax-and-compliance.md.
- 2026-12-12 — Reverses launch.md's "B6b waits on A4 / A5 (staging)": the owner chose to build the front desk's offline
  writes now, on the live database ("B6b ippove start pannu"). Migration 0228 went live only after the disk check
  (pg_timezone_names 96/76/75 ms) and a 25/25 dry run rolled back; additive, every old call still works.
- 2026-12-13 — Music on the TVs (launch.md B20), built during the freeze because the owner asked ("songs — like karaoke —
  music loop control options … all permission granted"). It lives inside TV signage, under the same `signage` add-on. Release 1:
  songs, music loops (shuffle, repeat all / one / off), music under the pictures or a music-only "Now playing" TV, and a
  phone remote. "Karaoke" here means a lyrics video that plays with its own sound while the music pauses. A singer queue,
  guest requests and lyric files are left for later. Songs sit in the public `signage` bucket (a TV has no sign-in) behind
  unguessable addresses, and the page says to play only music the property may play in public. Supabase Free holds ~65
  songs a property, so Pro (A4) comes before heavy use.
- 2026-12-13 — Cloud Box (B21, 0230): an InstaBox machine is a **backup server only**, never where DineFlow runs (it pauses itself).
  DineFlow wakes it only for work (Wake, Back up now, the nightly); no keep-awake, no activity leases, no pool of free accounts
  (the video's "10 free servers" trick goes around InstaBox's one-machine free plan). One InstaBox account, key kept like the off-site secret.
- 2026-12-13 — iPad polish (B22): the property website drops the turning badge, the outlined name and the drawn clip-art scene; its hero is the property’s own photo or a colour mesh. The app card’s bottom edge mirrors its top bar on screens from 768 px; phones keep the floating tab bar as their foot.
- 2026-12-14 — A push that changes only `docs/` or `*.md` files does not deploy (the owner, after the fourth build-cache 500): `ignoreCommand` in `apps/web/vercel.json` (shell-and-nav.md). Any code change still deploys on push.
- 2026-12-17 — Staff corner (0233, add-on `corner`, off by default) is built before launch at the owner's word, as an exception to the freeze. Games open only in break time (default 3–5 pm IST, 15 min a day); new work for a person's sections locks them for 5 min and voids a round it lands in; the server refuses impossible scores and recomputes Menu Master's. Only the owner sets it up; the owner or a manager takes a score off the board.
- 2026-12-17 — Try Demo keeps its slim module list (0052: dashboard, orders, menu, billing, kitchen, reports, inventory + reservations/pulse or rooms/frontdesk); the dialog says "The main screens, ready to try for 8 hours", not "The full app".
- 2026-12-17 — Cleaning jobs go to a boss only when the property has nobody below the bosses (owner-run places, the Try Demo); with even one person below, never a boss (2026-11-01 rule kept).
- 2026-12-17 — The video sandboxes (Malligai, Neelam) are left to expire on 31 Dec 23:59 IST and are removed by the demo sweep, not deleted by hand.
- 2026-12-17 (later) — **Reversed:** the two video sandboxes and their 19 logins were deleted by id the same evening, when the owner said "Pending process la complete pannu" to a list that named their deletion; the line above was not read first. The cloud nightly backup taken before holds them if the training videos still need them.

- 2026-12-17 — e-Invoice JSON (NIC INV-01, schema 1.1) is a **download**, not an API call: DineFlow has no GSP / IRP account, so it writes the file for the portal's bulk upload and the taxpayer uploads it (needed only above ₹5 crore turnover). It is built for B2B invoices only (a buyer GSTIN) and **leaves out** no-GST, section 9(5) and liquor invoices, each listed with its reason. **Place of supply stays the property, so the file is CGST + SGST for every buyer** — it must agree with the printed invoice and with "Not IGST" (billing-and-invoices.md); `Pos` is the property's state, the buyer's own state sits in `BuyerDtls.Stcd`. The IGST path exists in `lib/einvoice.ts` (`pos: "buyer"`) and is off. The buyer's address is not stored on an invoice (no migration): it comes from a stay's guest record or is typed once per GSTIN and kept in the browser.


- 2026-12-17 — **Notifications when the app is closed (Web Push, 0239) — reverses 2026-12-02's "no web push to a closed app".** A device switches it on itself (My profile → This device / Settings → Notifications → *Notifications when the app is closed*; hidden until the owner puts `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` on Vercel). The push carries no words; the service worker asks the app what is waiting. **What pushes** (the bell's own kinds and the bell's own visibility, `kindsFor`; sent from the server path that creates the event, after the write, never blocking it): a chat message → its recipient; an announcement → everyone else at the property; a new online or storefront order, a partner (aggregator) webhook order, and a prepaid order the moment it is paid → whoever holds Online orders (a table's QR order → whoever hears calls, as the bell does); a new table booking from the storefront → whoever holds Reservations; a new room booking on the property's page or from an OTA calendar → whoever holds Front desk; a Security Guard alert → the owner and managers only. **Not pushed** (the bell still rings them while the app is open): kitchen tickets, food ready, table calls, cleaning and work jobs, low ratings, leave, staff voice. A device that switched a kind off in *Alert me about* is not woken for it. [shell-and-nav.md](sections/shell-and-nav.md) · [chat.md](sections/chat.md)

- 2026-12-17 — **Who may run a staff write = who can open the screen that offers it** (`has_module`, the menu's own rule: the property's sections ∩ the role's ceiling ∩ the person's ticks), not a list of job titles: the room move, table bookings and badge punches (0240, T7), check-in, check-out and a new stay (0242). Refused in plain words, 42501.

- 2026-12-18 — **The tax invoice is made only with the line; a restaurant order posted to a room is kept offline (0243).** A GST
  invoice's number is the next in the property's one series on the server; a device cannot take one without a gap or a number
  used twice, so *Final tax invoice* waits for the line, and an offline *Check out & invoice* makes it the moment the line is
  back (0228). Posting the dinner to the room is kept on the device like a folio line, and the check-out waits for it.
  [front-desk.md](sections/front-desk.md)
- 2026-12-18 — **The A-to-Z role test runs on live with three throwaway properties; the 400–500-person load waits for staging.**
  The owner asked for every position, owner to the lowest staff, to sign in and do its own work, several people per position
  at once, and a property of 400–500 people. A staging project could not be made (the Free plan's two-project limit; the second
  project could not be paused or deleted from here), so the owner chose to run the light parts on live: FullTest Restaurant,
  FullTest Hotel and FullTest Resort (unlisted, made with seed_demo_full, created_at set two hours back so Try Demo's hourly
  limit is untouched, expiring in 7 days) with one login per position — 245 — fake 98000 phones and demo.dineflow.cloud
  emails; a guard snapshot proved nothing else changed. The load test (B15) runs only on staging (A5), as before.
  **Changed the same night:** even two browsers at a time slowed the live Micro database to 3–16 s and the 2026-12-18 nightly
  backup failed on a statement timeout while the hotel run was going, so the owner stopped live testing: the rest of the
  A-to-Z test (resort access, the workflow suites, the design pass) and the load test wait for staging. Done on live before the
  stop: restaurant access (47 positions), hotel access (23 of 96), the API read check.
  [testing-and-gates.md](sections/testing-and-gates.md)

- 2026-12-19 — **Room types and their rates are changed by the owner, a manager or a supervisor only (0245).** Anyone holding
  Rooms (a room attendant does) could edit a type's base rate from the Rooms screen and through the API; rates are money.
  [rooms-and-reservations.md](sections/rooms-and-reservations.md)

- 2026-12-23 — **The pet robot is an add-on, off by default, and each device switches it on for itself.** A 3-D robot on the
  screens, dressed for each job, a hero on the idle screen; it reacts to toasts. The owner asked that it never slow the app:
  it runs in a worker of its own and nothing of it loads without both switches. On the sign-in page it stays **big** beside
  the wall (≥ 1024 px), over part of the clock and headline but never the form — the owner chose big over smaller and lower.
  [pet-robot.md](sections/pet-robot.md)
- 2026-12-23 — **Madz: double-tap the pet robot to talk to the app; it may make two bounded writes.** It answers about bills,
  rooms, tables and the day, opens screens, and — with the person's own sign-in and rights — adds tables (owner / manager) and
  joins two tables' open orders (`merge_orders`). This **reverses, for these two commands only, "Assist never changes data"**
  (owner's request, 2026-12-23): everything else Madz and Assist do still only reads. Rules first, the model only to pick one of
  the same commands. [madz.md](sections/madz.md)
- 2026-12-23 — **A tap on the robot's own body belongs to the robot** (reverses the pet robot's "a tap must never land on the
  robot", same day): a double tap opens Madz; a single tap is handed to what is under it 300 ms later. Taps beside it, and on
  anything drawn above it, are untouched. [pet-robot.md](sections/pet-robot.md)
- 2026-12-23 — **Madz answers in a small bubble over the robot's head and out loud, and presses on-screen buttons for you**
  (owner, same day: "no big message box"; replaces the v1 chat card). Short answers, spoken in the language asked — English,
  Tamil or Tanglish — with the device's own voices (no audio service, nothing sent away). Asked to do something on the screen
  (send to kitchen, start / ready / served on a Kitchen ticket), the robot flies to that **real button** and presses it, so the
  button's own checks, rights and offline queue apply; it then says honestly whether the screen changed. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz's reply language is a setting: Auto, English, தமிழ் or Mix; the bubble is glass with a colour ring**
  (owner: "a reply-language setting like English, Tamil, Mixed or auto"; "more creative and modern"). Per device, in the bubble
  and in Settings → Appearance. Auto answers a Tamil or Tanglish ask in Mix; தமிழ் has no English words. Replaces the paper
  doodle bubble and its EN / த microphone chip of 2026-12-23. [madz.md](sections/madz.md)
- 2026-12-24 — **Assist and Madz work together when the robot is on** (owner: "how does the AI chat box collaborate with Madz,
  with a modern animation"). An ask typed into Assist that Madz's rules understand goes to Madz — questions answered by Madz in
  the chat, screen asks done by the robot after the panel steps aside; one Madz can't handle goes to Assist. Typing the ask is
  the tap: Assist's own actions still wait for a tap on their button. The panel opens out of the orb instead of sliding in.
  [madz.md](sections/madz.md) · [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-24 — **Double-tap switches Madz's listening on, double-tap again switches it off** (owner). In between it listens ask after
  ask and stands still; after 10 quiet seconds the robot goes about its day with the microphone still on, and stops where it is when
  spoken to. Ours: off by itself after 10 minutes, and overheard talk is ignored unless it is clearly an ask. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz is drawn as a cartoon; no text box, language or speaker button on the bubble** (owner). Reverses the same day's
  glass bubble and its language pill: reply language and voice are in Settings → Appearance only. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz gets a real voice from ElevenLabs, when the owner adds the key** (owner: "a good voice, like a real person").
  Reverses 2026-12-23's "no audio service, nothing sent away": with `ELEVENLABS_API_KEY` set, the line Madz says goes there, and on a
  browser that cannot listen by itself the few seconds of speech too. Without the key nothing is sent. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz's listening sign is one circle and one pill** (owner: "simple and better design"). Reverses the same day's pen-drawn waves,
  bars and stars round its head. The cartoon answer bubble stays. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz talks like a cheerful colleague, in a young voice** (owner: "lively, cute, like a normal person, proper pronunciation"): answers
  reworded in all three languages, numbers and English words written out as people say them, the voice acts each line. Default voice Janani
  (Yazhini and Thendral offered; the owner has yet to choose). [madz.md](sections/madz.md)
- 2026-12-24 — **With the robot on, a quiet page gets an evening street behind its cards** (owner: "idle, the background is plain — set a nice one").
  Behind only, never over an order; gone at the first touch. [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-24 — **No picture behind the app's own pages; the robot's own idle screen gets the background instead** (owner: "not inside the application"; "the
  robot had an idle screen of its own, that is the one I meant; do not disturb the login screen or the four pictures"). Reverses the line above, never
  shipped. *Madz* is a fifth idle picture: a clock and the robot in a courtyard at dusk. [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-24 — **Madz's idle screen is DineFlow itself at rest, not a scene** (owner on the courtyard above: "not good; a decent background based on our
  application"): the flip clock and five panels of what the app runs, in the device's theme. No figures or names on it, a guest may be looking.
  [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-24 — **The robot does not show over the four idle pictures**, only on its own idle screen (owner). Reverses "a hero on the idle screen"
  (2026-12-23). The sign-in page keeps its robot. [pet-robot.md](sections/pet-robot.md)
- 2026-12-24 — **Madz's listening sign is one small wave, nothing else** (owner: "even simpler and smaller, just one wave or a vibration"). Reverses the same
  day's circle and pill; the words being heard are no longer shown. [madz.md](sections/madz.md)
- 2026-12-24 — **Madz speaks warmly and clearly, not acted** (owner: "more beautiful, clear pronunciation"): calmer directions, finer sound, a light polish for
  small speakers. Voices offered: Janani (default), Gayathri, Sumadhura; the owner has yet to choose. [madz.md](sections/madz.md)
- 2026-12-25 — **Madz switches itself off after 3 minutes with nothing asked, and when the app was away for more than 25 seconds** (owner: "it must not disturb
  the iPad's other apps"). Reverses 10 minutes (2026-12-24). [madz.md](sections/madz.md)
- 2026-12-25 — **Madz never presses, by voice, what deletes, cancels, refunds, takes money, confirms or signs out.** Everything else on the screen it may press
  (owner: "it must do nearly everything itself"). [madz.md](sections/madz.md)
- 2026-12-25 — **On iPhones with iOS 26.2 to 27.1 Madz lets the microphone go while it speaks** (owner: "the voice buzzes; clean and clear"). Narrows the same
  day's "once double-tapped, keep it on", which stays everywhere else: those phones spoil the sound while a microphone is open. [madz.md](sections/madz.md)
- 2026-12-25 — **Madz's whole answer shows at once; the voice follows** (owner: "the text comes too late"). Reverses words popping in as they are said
  (2026-12-24). [madz.md](sections/madz.md)
- 2026-12-25 — **The robot lies down or sits to sleep, never standing** (owner). [pet-robot.md](sections/pet-robot.md)
- 2026-12-25 — **The robot lives on top of a bar that floats over the foot of the screen, never behind it** (owner, on *Send to kitchen*). [pet-robot.md](sections/pet-robot.md)
- 2026-12-25 — **On its own idle screen the robot is 46 % of the screen high, not 52 %** (owner). [pet-robot.md](sections/pet-robot.md)
- 2026-12-25 — **After the app is reopened, its parts re-read in turns, the screen first** — the bell, chat and version check come up to 4 s later.
  [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-25 — **The robot feels the weather over the property** (owner, after three rounds of previews: "not a widget", "more lively, not artificial", "smoother,
  and snow"). An Extras add-on, off by default; a minute at a time on work screens so it never sits over the work; not on the sign-in page nor the four idle
  pictures. MET Norway, because the free forecast many use is not for businesses. [pet-robot.md](sections/pet-robot.md)
- 2026-12-26 — **MET Norway may have DineFlow's public website address and each property's place to about 1 km** (owner), so the robot follows the real weather.
  No email, no property name. [pet-robot.md](sections/pet-robot.md)
- 2026-12-26 — **The robot's weather can also go by the season** (owner): a second choice beside the real sky; it picks by itself what suits the month and the
  hour. [pet-robot.md](sections/pet-robot.md)

- 2026-12-17 — Tray Runner is retired; the corner has four games (Super Over, Carrom, Kitchen Rush, Menu Master). Old rounds stay in the database and are not shown.
- 2026-12-18 — The corner keeps three games: Kitchen Rush, Menu Master and Double Up (new, 0244); Super Over and Carrom are retired like Tray Runner — old rounds stay in the database and are not shown.
- 2026-12-27 — **A table to clean goes only to the ones who clean tables** (owner: "only the cleaners, nobody unwanted"): a Busser, a Cleaner, a Public Area Attendant (and Housekeeping with no position); a room to Housekeeping but not the laundry. Narrows 2026-10-30/11-01's "Housekeeping and a Busser" — only where the property has such people; without them the old rule stands (owner: "nothing that already works may break"). The Orders sheet's first move is **Already clean**: the table was cleaned on the spot, the job closes in the boss's name and the table is Free. 0254. [cleaning.md](sections/cleaning.md)
- 2026-12-27 — **Staff work only near the property** (owner): 500 m to start, set by the owner; the owner works anywhere, and only the owner lets a manager or general manager work or look from outside. Off until each owner turns it on. **Punching in is not compulsory**: the owner's own switch, off to start, never asked of a manager. My day, attendance, leave, payslips, chat and profile stay open anywhere. [auth-and-session.md](sections/auth-and-session.md)
- 2026-12-27 — **The till's address says the table's name, not its id** (owner: "only the table and its number"): `/orders/new?table=T3`. The id is still written when two tables share a name, and still read, so old links keep working. [orders-and-till.md](sections/orders-and-till.md)
- 2026-12-27 — **One card per job says what to do now** (owner, the smart work plan): a waiter card on Orders and a kitchen card on Kitchen. One slim line, never a big box; nothing to do = no card; the app says and a person taps — nothing is started, served or sent by itself. Each is an add-on, off until switched on; the old buttons and screens stay. 0257. [orders-and-till.md](sections/orders-and-till.md) · [kitchen.md](sections/kitchen.md)
- 2026-12-27 — **Table QR and Room QR are one tap in the menu, for the owner and managers only** (owner: "I cannot find where to get the QR"). They are out of Settings, which a manager cannot open. [shell-and-nav.md](sections/shell-and-nav.md)
- 2026-12-27 — **The order page a guest scans is built round the menu** (owner: "modern, clean, never breaking on a phone"): search, Veg, sections pinned to the top. The live order card no longer sticks to the top — its tab does that job (reverses 2026-10-27) — and photo credits moved from the pictures to the dish and a list under the menu. [guest-facing.md](sections/guest-facing.md)
- 2026-12-28 — **Five car-like helpers, each off until switched on** (owner, from the Tesla question): an alert to the owner's phone or email, what to get ready and when, today's estimate and what runs out, the whole floor in one picture, and an autopilot for small jobs with Undo. **Money, a cancelled bill and a refund are always a person's.** [live.md](sections/live.md)
- 2026-12-28 — **Live uses the floor's own colours** (late red, bill violet, free dashed), not a second set: a table must read the same on every screen. [live.md](sections/live.md)
- 2026-12-28 — **The seven cinematic designs are a choice, not the new default** (owner: "Choice-aa add"): Settings → Website → Look → Cinematic (Auto or a named design); every other site keeps the usual page with its languages, offers, film and 3-D dish. [website.md](sections/website.md)
- 2026-12-31 — **"Taken today" on the hotel dashboard is money taken**: paid bills and what the front desk took; tonight's room rates (money to come) are out of it. [dashboard.md](sections/dashboard.md)
- 2026-12-31 — **Bills and guests are read only by the people whose screens show them**; the rest of the staff get nothing from the API either. [data-and-rls.md](sections/data-and-rls.md)
- 2027-01-01 — **A colleague's phone and email: the owner, managers and whoever has the Staff screen** (riders' phones also with Online orders); nobody else, from the API either. [data-and-rls.md](sections/data-and-rls.md)
- 2027-01-02 — **Teammates test from their own link, without a login** (owner: "Ok"): Pass or Problem with a note and screenshots; only the master sees the results, the PDF and the Excel. Tanglish and English. [admin-and-membership.md](sections/admin-and-membership.md)
