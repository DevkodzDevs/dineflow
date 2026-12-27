# Settings

**Routes** `/settings` · `/settings/storefront` · `/settings/booking-page` · `/settings/printers` ·
(`/settings/table-qr` and `/settings/room-qr` only redirect to `/qr/tables` · `/qr/rooms` since 2026-12-27 — shell-and-nav.md) · `/settings/screens`
**Files** `app/(app)/settings/page.tsx` · `SettingsClient.tsx` · `actions.ts` ·
`storefront/StorefrontSettings.tsx` · `booking-page/BookingPageClient.tsx` ·
`printers/PrintersClient.tsx` · `screens/ScreensClient.tsx` (+ their own `actions.ts`)
**Reads** `restaurants`, `profiles`, `dining_tables`, `menu_items`, `offers`, `printers`,
`payment_gateways`
**Writes** `admin_acting_as`, `box_issue_token`, `seed_demo_data`, `clear_demo_data`, plus the
per-page actions

## What it is

Everything about one property: its name and branding, its GST rates and check-in times, its tables,
its public storefront and booking page, its printers, and its table QR codes.

## How it works

**The `restaurants` row is the property's configuration.** `lib/auth.ts` loads the whole thing into
`session.restaurant` on every request, so a field added here is immediately readable everywhere
without a second query — and immediately part of the session payload's size.

**Storefront** (`/settings/storefront`) configures `/dine/[slug]`: what is shown, which offers run,
whether ordering is on. **Booking page** (`/settings/booking-page`) configures `/book/[slug]`:
`advance_pct`, policies, `booking_engine`.

**Bookings from Google** (`storefront/GoogleLinks.tsx`, end of the left column — the sticky QR
card on the right is untouched). The links to paste into the property's Google Business Profile,
each with where it goes (*Edit profile → Contact → …*) and a 44px copy button: Website, Menu link and
Order ahead (when delivery or takeaway is on), Reservations (when table booking is on), Room
booking (hotels and resorts). An orange note asks for *Listed publicly* first when it is off. It is
honest that Google's own hotel price box needs a certified connectivity partner. The public page
carries matching schema.org data — see [guest-facing.md](guest-facing.md).

**Payment gateways** hold the **property's own** Razorpay keys. Guest payments run on those keys,
not on DineFlow's — DineFlow is not the merchant of record for a guest's meal. This is a legal
position, not an implementation detail; see [legal.md](legal.md).

**Printers** (`/settings/printers`) supports browser printing and the local print bridge
(`scripts/print-bridge.mjs`, `Print-Bridge.bat`). **Table QR** mints the per-table codes that open
`/dine/[slug]` with a table attached.

**Demo data.** `seed_demo_data` / `clear_demo_data` fill and empty a sandbox property. They must
never be reachable on a real one.

## Before you edit

- **Screens & feedback** (`/settings/screens`, a quick link under General, 0103/0104): the TV link with *Menu +
  tokens · Menu only · Tokens only · Waiting list board* (0179: `/screen/<key>/queue`, the same key — its hint says numbers only,
  `?lang=ta` / `hi` for the voice, tap once for sound), Copy, Open and **New link** (`screenKey(true)` — every old screen stops; it
  asks first); *Open kiosk here*; the feedback QR with Copy, Open and *Print card* (a window of its own,
  like Pulse's poster). Links are built on `NEXT_PUBLIC_CLOUD_URL`, so on a local server they point at the live
  site. Staff other than owner and manager see "Owner and managers only." in place of the screen link.

- **Appearance has *Words on the buttons*** (2026-10-15, `LangPicker` from `components/ui/Say.tsx`): English,
  English + தமிழ், English + हिन्दी — the device's `df-lang` cookie, the same choice as the top bar's language
  button. See [design-system.md](design-system.md) (Simple Service). Since 2026-10-18 a second group, *The whole
  app*: தமிழ் and हिन्दी — every screen in that language (`ta-all` / `hi-all`; design-system.md, *The whole app in
  Tamil or Hindi*). The picker and the top-bar menu are `translate="no"`: each choice shows in its own script.
- **Appearance has four themes and Follow device** (`ThemePicker`; 2026-11-16): Dark, Light, **Royal classic** (0119), **Ember**
  (0186 — walnut menu, graphite, orange) and Follow device, each card with a swatch of the theme, three to a row from `xl`.
  The top bar's theme button is a menu of the same five (it was a dark/light toggle). The two colourful themes of 2026-10-18
  were retired the same day Ember came (design-system.md). The label above the language picker reads *Language*; the picker names its
  own two groups.

- **Room GST falls back to 5%**, not 12: a restaurant's Settings form has no room-rate field and saved 12
  on every save (0100 also moved the column default to 5 and the last 12s to 5).
- **Deleting a printer, an offer or a table** answers when nothing was deleted (a table or offer on record says
  why); the demo clean-up says when it failed.
- **Printers and offers are written by Settings only** (0098): a restrictive policy needs the Settings
  module for any direct insert, update or delete — a waiter could add a 100% offer or point the printers
  somewhere else through the API.
- **The print bridge reaches only printers on this network** (`scripts/print-bridge.mjs`, 2026-10-13):
  a private IPv4 address (or a name that resolves to one) on ports 9100–9109, only for a DineFlow page
  (dineflow.cloud, its subdomains, localhost, addresses on this network; `PRINT_BRIDGE_ORIGINS` adds
  more), with Private Network Access answered on the preflight, at most 2 MB, and a failure is
  *printer unreachable* (the reason goes to the bridge window). It used to relay any bytes to any host
  and port for any web page and answer with the socket error. `PRINT_BRIDGE_PORTS`,
  `PRINT_BRIDGE_HOST` — see CONNECTIONS-GUIDE.md.
- **Kitchen → "Pantry stock leaves when…"** (`[data-stock-draw]`, two radio cards, saved by
  `saveRestaurant` as `stock_draw` — `ticket` unless *Start cooking* is chosen). It decides whether a
  dish draws its recipe when the order reaches the kitchen or when the kitchen presses Start (0092).
  Native radios, `defaultChecked` from the session's restaurant row (session_bundle sends the whole
  row, so no new plumbing). See [inventory.md](inventory.md).


- **Sections share one frame** (`Section` → `.settings-section`). Two in the same card get a rule
  and 28px between them — "Save payment settings" used to sit flush on the "Loyalty points"
  heading. The icon is top-aligned with the title, not centred on a five-line description.
- **Add a table on a phone** is two rows (Name + Seats, then Zone) and a full-width Add; at four
  columns it showed "T9" and "Mai". The per-table QR link is 40×40.
- **Loyalty's on/off is a switch row** (`card` + `Switch`, `loyaltyOn` state) with a hidden
  `loyalty_enabled` checkbox kept in step — `saveLoyalty` reads `=== "on"`, and a hidden checked
  box still posts. Round trip tested through the UI and restored (`loyalprobe.mjs`).
- **Storefront switches** carry a hidden checkbox for the form: `hidden` attribute + inline
  `display:none`, never the `hidden` class (see design-system.md).

- **A new `restaurants` column needs a default that is safe for every existing property**, because
  every property gets it the moment the migration lands.
- **Keys are secrets.** A gateway key must never be rendered into a client component or a public
  page. Check what crosses the boundary.
- **Changing a GST rate does not change past bills**, and must not. See
  [billing-and-invoices.md](billing-and-invoices.md).
- **`NEXT_PUBLIC_CLOUD_URL`** is what QR codes and share links are built from. Wrong in production
  and every printed QR points at the wrong host.
- **Membership "Manage" is a 44px target** (`min-h-11 -my-3`), the row height unchanged. It was 45×16.
- **A switch in a row is named after the row** (`<Switch name={title} />`) and brings no `<label>` of
  its own — the row is the label, and the whole row (70–90px) is the tap target. It used to nest a
  label inside the row's label (invalid HTML) and had no accessible name; `diag.mjs` reported it as
  four unlabelled 51×31 targets. `sw2.mjs`: tap the knob, tap the row text — each toggles once.
- **Four controls in the add-ons dialog are under 44px** — a known, pre-existing gap flagged by
  `responsive.mjs`. Do not treat a new one as "the same known issue" without checking.

## Verify

```
node dialog-audit.mjs    # /settings/printers and /settings/storefront open 3 of the 35 dialogs
node responsive.mjs      # 5 widths
pnpm --filter @dineflow/web typecheck
```

## See also

[guest-facing.md](guest-facing.md) · [legal.md](legal.md) ·
[admin-and-membership.md](admin-and-membership.md) · [api-routes.md](api-routes.md)

- **Sign out sits opposite the title** (`PageHeader actionsInline`): a `POST /logout` form, 44px, on
  the title's row at every width — a phone included, where `.page-actions` would otherwise drop it
  under the title.
- **Notifications card** (General, after Appearance, `#notifications`) is `NotificationSettings`
  from `components/shell/Notifier.tsx` — per device, like Appearance. The same panel opens from the
  bell for people who cannot open Settings. See [shell-and-nav.md](shell-and-nav.md).

- **Logo is uploaded** (`LogoUpload.tsx`, actions `uploadLogo` / `removeLogo`, bucket `brand` from
  0083). The browser refuses anything but PNG/JPG/WebP (SVG and GIF by name), over 5 MB, or under
  128 px, then shrinks to 512 px on the long side (WebP, PNG where WebP cannot be written) — a phone
  photo arrives at a few dozen KB. The server action checks ≤ 1 MB and the file's first bytes, uploads
  to `<restaurant_id>/logo-<time>.<ext>`, saves `logo_url` at once, and deletes the older files. A
  hidden `logo_url` input keeps the details form in step so its Save does not write the old address
  back. The file input is `hidden`, not `sr-only`: the global `input { width: 100% }` beats
  `sr-only` and a 1440px-wide invisible input pushed the page 323px sideways.
- **General → the property's own settings are separate cards, one form.** Property details (type,
  name, phone, address) · Brand (logo, colour) · Tax & billing · Rooms & stays (hotel/resort only:
  check-in/out, the inspection rule) · Kitchen · On-time promise · Tomorrow brief. They were all one
  card titled "Property details". It is still **one `<form>` and one `saveRestaurant`**, which reads
  every field — so a field moved between cards must stay inside that form, and a field that is
  hidden must still post its saved value (a restaurant posts the room GST and check-in times as
  hidden inputs; a switched-off promise posts `promise_minutes`/`promise_pct` — before this, every
  Save with the promise off reset the rate to 0). The Save sits in `.settings-savebar`, sticky above
  the bottom nav (`bottom: 92px` on a phone). **Two looks**, chosen by an IntersectionObserver on a
  1px sentinel just after it: pinned (`floating`) it is a lifted, rounded bar with `margin-right: 72px`
  so it ends before the Assist button beside it; at the end of the form it rests as a card exactly the
  width of the others. **It reports state, not a fixed sentence:** "No changes yet" (grey tick, Save
  disabled) → "Unsaved changes" (amber pulsing dot, Save live) once any field fires `input` (the logo
  picker excepted — it saves itself) → "Saving…" → "All changes saved" (green tick) or "Couldn't save"
  with the reason. The hint under the title is short ("Edit, then save") — pinned on a phone it
  has ~170px, and "Edit any card above, then save" was cut off — and wraps to two lines rather than
  truncating, so a long error reads in full. Probe: `props.mjs` (15 checks).
- **Account & security is three rows in one panel** — Password (sign-in ID, or "Signed in from Master
  control" when there is none — it used to print "Signed in as ."), Recovery email (where codes go, or
  an amber "Missing"), Membership (plan and date, a status pill, the whole row links to /membership).
  Detail lines wrap to two lines on a phone rather than truncate.
- **Attendance is its own tab** (`AttendanceSettings.tsx`): four rows — Manual, QR badge, Fingerprint /
  Face ID, Selfie + location — each a switch for the owner and an On/Off label for anyone else, under a
  "Owner only" line. Turning on Selfie shows *Where the property
  is*: "Use this device's location" (needs `geolocation=(self)` in the Permissions-Policy) and a 50–500
  m radius. Saved through `set_attendance_settings` — the owner check is in the RPC; the switches are
  only the face of it. When the server has no `SUPABASE_SERVICE_ROLE_KEY`, an orange note says the
  phone ways cannot work yet. With five tabs the bar scrolls on a phone, so a tapped tab scrolls itself
  into view. See [staff-and-labour.md](staff-and-labour.md).
- **Printers → "kick the drawer" does something now** (0087): `openDrawer()` sends ESC p to every
  bill printer with the switch on, after a cash settlement and after a cash in/out on Cash & controls.
  Browser printing cannot kick a drawer.
- **Printers → Script** (2026-11-09, `[data-print-script=<id>]`, on every card that is not a browser printer): **Auto · Text
  only · Picture**, three 44px radio buttons (`role=radio`, `data-script`) with a one-line hint under them. Auto prints
  text unless a line is in Tamil, Hindi or another script, then a picture drawn with this device's fonts; Text only is the
  fast path and prints those lines as symbols; Picture always draws. **The choice is this device's**, kept in localStorage
  (`df-print-script:<id>`) by `lib/print/script.ts` — not a `printers` column, so a second till chooses for itself. **Test
  print** now sends a bill in three scripts (Masala dosa · மசால் தோசை, Paneer tikka · पनीर टिक्का, a trilingual
  footer) through the chosen path and the message says which: *Test sent to Counter as a picture*. See
  [billing-and-invoices.md](billing-and-invoices.md), *Tamil on the thermal printer*. Not checked on paper yet.

- **A link can open a section** (2026-10-23): `/settings#tables` opens Tables (Tables' *Set up tables*); the tab is read from
  the hash after mount and on every hash change, and a tab chosen here writes it back (replaceState), so Back and a shared
  link land on the same section.
- **Short copy** (2026-10-23): subtitles and hints cut to a few words (Settings tabs, Attendance, Storefront, Google links, Booking page, Printers, Screens, Table QR). The tax, kiosk-exit and token facts are kept, shorter.

- **Settings → Kitchen → Block short-stock dishes** (`[data-stock-block]`, `restaurants.stock_block`, 0137, on by default).

- **The logo address is https only (2026-10-25 audit)** — anything else is saved as no logo.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.

## 2026-11-04 — Rooms & stays → Charge late check-out (0171)
- Hotels and resorts: a switch and two hour boxes, **Half night after** (3) and **Full night after** (6), with the three bands drawn
  under them (`LateCheckoutRule.tsx`). `saveRestaurant` turns hours into minutes and only writes them when the form carries the
  boxes (`fd.has("late_half_after_h")`), so a restaurant's save never resets the rule; an empty box takes the default, and full is
  never before half. Switched off, the boxes are disabled and the saved hours ride along as hidden fields. What it charges:
  front-desk.md, 2026-11-04.

## 2026-11-14 — Website card (0185, an add-on)
- **General → Website** (`WebsiteCard.tsx`, above the quick links; owner and managers, with the `website` add-on on). No site:
  **Create website** (the owner; a manager reads *Owner only*). It opens the checklist dialog for this kind of property and
  `saveWebsite` → `website_save`. With a site: the address, *Live* / *Hidden*, Copy link, Open, Edit. Before 0185 is on the
  database the owner sees an orange note and no button — **which is what the live site showed until 2026-11-22: 0185 had
  never been applied there** (website.md, *On the real database*). All of it: [website.md](website.md).
- **2026-11-16 — the card's *Search & social* row** (`[data-website-reach]`, shown once a site exists; owner and managers): a
  bar and a count (`12/20`) of what this **kind** of property needs to be found and shared (`websiteReach`, shared). It opens a
  sheet in three groups — Search (SEO), Social media, Marketing & trust: rows the website does by itself are marked **Auto**;
  a gap links to the screen that holds it (logo → `/settings`, town and pincode → `/neighbours`, map pin →
  `/settings#attendance`, cuisines / hours / photos / offers → Storefront, FSSAI → `/tax`); a link (Instagram, Facebook,
  WhatsApp, Google Maps) has an **Add** button that opens the website's dialog, for the owner only. Under them, three ready
  posts and the town's hashtags, each with Copy — nothing is posted for the owner. The dialog gained **Contact & social**:
  *Email for guests* and five link boxes; `saveWebsite` tidies them (`websiteLinks`: "@name" → its address, a phone → digits
  with 91) and refuses another site's address with the reason. Strings are English only, like the rest of the card.
- **2026-11-16 — Extras, the client's own choices** (`[data-website-extras]` in the dialog, under Contact & social): three
  switch rows — *Enquiry form*, *Offer pop-up*, *Visitor count* (the loyalty pattern: a `card` row, a `Switch` named after
  the row; the row is the tap target) — and three boxes: *Google review link*, *Announcement* and *Show till*. A row's hint turns
  orange and names what it is waiting for ("Needs your WhatsApp number, above"); `saveWebsite` refuses an enquiry form with no
  number, a review link that is not Google's and a date that is not a date, each with the reason. The card's line says how many
  extras are on, and — with *Visitor count* on — **Last 30 days: 1,412 opens · 9 order taps · 23 calls…** (`[data-website-stats]`,
  from `website_stats(30)`, read by `page.tsx` only when the count is on), or "No visits counted yet". Reach gains a
  *Google review button* row and, once the link is there, its QR to screenshot for a table card. website.md, *Eighth pass*.
- **2026-11-17 — Photos & files, and five more choices** (`WebsiteMedia.tsx`, `[data-website-media]`, in the same dialog above
  Extras): a strip for the **gallery** (n/12) and one for **each room type** (n/6, hotels and resorts) — thumbnails with a 44px
  remove and a dashed **add** tile; photos are shrunk on the device and **save themselves**. Two file cards, *First-screen video*
  and *A dish in 3D* (Choose file / Replace / Remove), whose addresses ride with the website's Save; a file of the wrong kind or
  over 12 MB is refused there with the reason, before anything is sent. Extras gained **Look** (Night · Calm · Day, three radio
  cards), **Also in** தமிழ் / हिन्दी (two switch rows), **Instagram posts** (three boxes) and **Your own web address** (the
  hint says DineFlow support connects it). File inputs are `hidden` + inline `display:none` (design-system.md).
  Before 0185 is on the database an upload answers "not on this database yet" (it is, since 2026-11-22; the upload was
  clicked through on the real database that day — `website-upload.mjs`, 8). website.md, *Ninth pass*.
- **2026-11-17 — the website follows the property's website plan** (`[data-website-plan]` on the card: *Standard plan · 5 of 13
  extras included*, opening a sheet of the four plans with prices, ticks and locks, *Your plan*, and Help & support as the
  way to change it). In the dialog an extra the plan does not include is a **locked row** (`[data-website-locked=<extra>]`:
  its name and the plan it starts in, nothing to press) in place of its switch, box or upload strip. The plan is assigned in
  Master control; the database enforces it whatever the screen shows. website.md, *Tenth pass*.

## 2026-11-10 — WhatsApp tab (0177, an add-on)
- **`/settings#whatsapp`** (`WhatsAppSettings.tsx`, the owner only, and only with the `whatsapp` add-on on — the tab is not drawn
  otherwise, and the hash is ignored). Beside Payments because it is the same shape of thing: the property's **own** Meta WhatsApp
  Business Cloud API number and token, never DineFlow's. One form, `saveWhatsApp` → `wa_settings_set`: Phone number ID, Access token
  (`PasswordInput`, "Saved. Blank keeps it; 'clear' removes."), Template language (en / தமிழ் / हिन्दी), the webhook address with Copy
  (`[data-link-field=wa-webhook]`), six switch rows (`[data-wa-events]` — the loyalty pattern: a `card` row, a `Switch` named after the
  row, a hidden checkbox kept in step), *Alert when a discount is over (₹)*. The page gives the client `has_token` and nothing more.
- **Send me a test** (`[data-wa-test]`, `sendWaTest`): queues `dineflow_test` to the number typed (defaults to the brief number, else
  the property's) and, when this server has `SUPABASE_SERVICE_ROLE_KEY`, runs the sender at once and says "Sent" or repeats Meta's
  refusal; without it, says the cloud's five-minute sender will. An orange footnote when `CRON_SECRET` is unset on this server.
- **Template texts** (`[data-wa-texts]`): the eight templates in the chosen language with Copy on the name and the body, and what
  each {{n}} is — the owner creates them in Meta verbatim (`lib/whatsapp-templates.ts` is the one source). The eighth,
  `dineflow_table_ready` (0179: first name, property, their number of the day, their place-in-line link), has its own switch
  **Table ready (waiting list)** (`on_table_ready`, on by default) and is queued by Pulse's Table ready / Join by QR's Call next
  for a guest who ticked WhatsApp on the queue page (reports-and-forecast.md). **0182** adds three more — `dineflow_order_accepted`,
  `_order_ready`, `_order_out` — under one switch **Online order updates** (`on_order`, on by default), queued by the Online
  orders screen when the counter accepts, marks ready, or sends an order out (online-and-channels.md).
- **Last messages** (`[data-wa-log]`, `wa_outbox_list(50)`): kind, number, time, a status chip (`[data-wa-status]` queued grey, sent sky,
  delivered/read green, failed red), the error under it. 44px: the Copy keys and the toggle are `min-h-11`; the select is `min-h-11`.
- **Before 0177 is applied** the card shows an orange "not on this database yet" note (`[data-wa-unavailable]`) and Save is disabled;
  the page tolerates the missing functions (`available: !waS?.error`).
- Not probed in a browser this session (no server was run): check 412 and 1440, the five themes, and `responsive.mjs` before claiming it.

## 2026-11-27 — Tax & billing → Manual billing (0198)
- A checkbox card in *Tax & billing* (`[data-manual-billing]`, `name=manual_billing`, saved by `saveRestaurant`): "Type items and
  prices by hand · owner, manager, cashier". Only the owner can change it (guard_restaurant_update); the change is audited.
  What it turns on: billing-and-invoices.md (0198). *Save changes* carries `data-kbd-save` (Ctrl Enter / F10).

## 2026-12-11 — Tax & billing → Bar VAT % and VAT TIN (0221, the Bar)
- Under Service charge, once 0221 is there (`"bar_vat_rate" in restaurant` — `session_bundle`'s `to_jsonb(r)` brings the new
  columns): **Bar VAT %** (`restaurants.bar_vat_rate`, 0–100, step 0.01, default 0) and **VAT TIN** (`bar_vat_tin`, up to 30,
  upper case, blank = none), `[data-bar-vat]`. Liquor is outside GST; this VAT is added on top of a liquor dish's price on the
  bill (a dish may have its own %, menu.md) and the TIN is printed under the GSTIN on a bill with liquor
  (billing-and-invoices.md, 2026-12-11). `saveRestaurant` sends the two only when the form has them, so a page from before
  0221 saves as it did. **Owner only**: `guard_restaurant_update` leaves a column it does not list to the owner — a manager
  who changes either gets the guard's refusal, like Manual billing. `audit_restaurant` records the change.
  With the **Bar** add-on on, an owner or manager also sees *Set up the bar: bottles, measures, brands* under the two fields
  (`[data-bar-link]`, a link to `/bar`; `SettingsClient`'s `bar` prop from `page.tsx`). The Bar's own Setup tab saves the same VAT
  through `bar_setup_save` — [bar.md](bar.md).

## 2026-12-23 — Appearance → Pet robot (an add-on)
- With the `pet-robot` add-on, Appearance shows `RobotControls` (components/shell/RobotControls.tsx): a switch
  (`[data-pet-switch]`, off on every device until turned on), the dress (`[data-pet-dress]`: Auto, five work dresses, four hero
  suits — pictures `public/robot/dress-*.webp`), size and lively (`[data-pet-size]`, `[data-pet-pace]`). Kept on this device only
  (`localStorage` `df-pet`). Without the add-on nothing is drawn. Same controls on My profile → This device. [pet-robot.md](pet-robot.md)
- 2026-12-25: with the `pet-weather` add-on, *Feels the weather* below them (`RobotWeather`, `[data-pet-weather]`): a switch, the sky now, seven to try.

## 2026-12-27 — Attendance → Work area (0256)

`WorkArea.tsx` under the ways to mark attendance: the location (one tap, or a pasted Google Maps link — `placeFromText`), Off · List only · On,
how far, *Staff must punch in to work* (off), the property's computers, who is allowed outside, and who opened the app outside. Each
control saves at once. While the location is not set the owner's dashboard asks for it (`PlaceCard`; "not now" is kept 7 days) — never the
master, whose device is not at the property. `AttendanceSettings` is keyed by the place, so its own copy is never saved over a newer one.
