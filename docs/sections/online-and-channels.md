# Online orders and OTA channels

**Routes** `/online-orders` · `/online-orders/payouts` · `/channels`
**Files** `app/(app)/online-orders/OnlineClient.tsx` · `app/(app)/channels/ChannelsClient.tsx` ·
both `actions.ts`
**Reads** `online_orders`, `order_channels`, `ota_channels`, `ota_sync_log`, `menu_items`,
`room_types`
**Writes** `accept_online_order`, `push_channel`, `set_rate_inventory`, `set_rates_only`, `availability`
**Related API** `api/webhooks/aggregator/[token]`, `api/ota/sync`, `api/ical/[token]`

## Prepay on the own storefront (0181, 2026-11-10 — NOT yet applied)

The owner's own channel ('website') can require **UPI payment before the order is accepted** (Settings → Storefront →
"Ask guests to pay by UPI before the order is accepted"; needs a connected gateway). `dine_order` then holds the order in
`online_orders` with `pay_status = 'pending'` and returns `{ prepay: true, pay_token }`; the storefront sends the guest to
`/dine/pay/<token>`, which shows the dynamic UPI QR (`/api/dine/pay/[token]/qr`) and polls `dine_prepay_status` until the
webhook settles it. A held order is **not** in this screen's New list (`page.tsx` drops `pay_status = 'pending'`); once paid it
appears like any online order, to accept or reject. Unpaid holds are swept after 20 minutes. Only delivery/takeaway; dine-in and
room orders are never held. Refund on reject is still manual (Razorpay dashboard). See data-and-rls.md (0181), guest-facing.md.

## WhatsApp order updates (0182, 2026-11-10 — NOT yet applied)

For an **own-storefront** order (the 'website' channel), the counter's own actions tell the guest where it is, through the 0177
outbox and the property's number: **Accept** → `dineflow_order_accepted` (ready in ~N min), **Food ready** → `dineflow_order_ready`
(collect, or on its way), **Send out / assign a rider** → `dineflow_order_out` (rider + a `/track/<token>` link). One switch,
`on_order` (Settings → WhatsApp → Online order updates, on by default). `online-orders/actions.ts` `tellGuestOrder` fetches the
order, checks the channel is 'website', and calls `queueWhatsApp` with a dedupe key — best effort, never fails the action; an
aggregator order is left to the aggregator's app, and a takeaway collected (`picked_up`) sends nothing. Owner must create the
three templates in Meta. See data-and-rls.md (0182).

## What it is

Two different outside worlds. **Online orders** are food from an aggregator (Swiggy, Zomato) or from
the property's own storefront. **Channels** are room distribution — the OTAs that sell your rooms.

## How it works

**Food in.** An aggregator posts to `api/webhooks/aggregator/[token]` and a row lands in
`online_orders` with status `new`. `/online-orders` is the accept screen: `accept_online_order`
turns it into a real ticket so the kitchen sees it like any other. Commission and payout are
tracked per order so "Today's online sales" and "Commission" are both honest. A **GET** on the same address is the
platform's check: 200 with the channel's name and whether it is taking orders, 404 for an unknown token (0153,
connections.md). Saving a room channel with their calendar link pasted syncs it at once.

**Kitchen pace** (`KitchenPace.tsx`, top of `/online-orders`) is Zomato's rush-hour switch:
*Normal* / *Busy +15* / *Very busy +30* / *Pause 30 min*. It calls `set_rush` (migration 0079), which
sets `restaurants.rush_extra_min` + `rush_until` (an hour) or `online_paused_until` (half an hour);
*Normal* clears both. Both expire on their own — nothing has to remember to switch it back.
`dine_order` adds the extra minutes to the quoted ETA while `rush_until > now()` and refuses a
non-table order while paused (`not taking online orders right now — back at 1:30 pm`). **A table QR
order (`dine_in`) is never paused** — the guest is already sitting there. The storefront reads
`dine_busy(slug)` and shows an orange *kitchen is busy* or red *not taking online orders* banner on
the Order tab. Aggregator webhooks are not paused by this; Swiggy/Zomato have their own switch.

**Rooms out.** `/channels` maps a `room_type` to an OTA listing. `set_rate_inventory` pushes rate
and availability; `push_channel` runs a sync; `ota_sync_log` records what happened so a failed push
is visible rather than silent. `api/ical/[token]` exposes availability as an iCal feed for the
channels that only speak that.

**Suggested rates** (Rates & availability tab). `suggestRate` in `lib/rates.ts` (5 tests) reads
each of the next 14 nights from what is already booked: ≥90% full +25%, ≥75% +15%, ≥60% +8%; within
3 days and under 30% −15%, within a week and under 40% −10%; a Friday or Saturday that is 40% full
+5% more. **Always moved off the room type's base rate, never the current rate**, so accepting twice
does not compound; rounded to ₹50, kept within 70–150% of base; silent under ₹50 or 3%. Each night
shows the suggestion under its rate (green up, orange down); *Use suggested rates* writes them with
`set_rates_only` (0082), which changes the rate and nothing else — `set_rate_inventory` overwrites
stop-sell and resets minimum stay, so it must not be used for this. Push rates still sends them out.

**The night calendar** (`RateCalendar`). From `sm` up, a month-style grid: seven columns, Monday first, with
blank cells before the first night so every date sits under its weekday (Fri/Sat headers are bold
— they are the weekend `suggestRate` prices up). One compact tile per night (66px tall on a phone,
78px from `sm`): the date (today in a tint circle, the month beside the first night and each 1st),
booked/total or Full/Stop at the top right, the rate, the suggestion (`title="Suggested: …"`, which
the b3 suite reads; green up, orange down) and a 3px occupancy line along the bottom edge. On a
phone the tiles are ~47px wide, so rupees are shortened to 4.5k (the full figure is in the tile's
`aria-label`). The tiles override two button defaults: `rounded-xl` is 28px in this theme, so they
use `rounded-[14px]`; and a button centres its content vertically, so they are `flex flex-col
justify-start`. The first 14 nights show, with *Show all N nights* for the rest. Tapping a night
sets From/To of the bulk update; tapping a later night extends it; the picked range takes a tint
wash and border (`aria-pressed`). The bulk fields are 2 / 3 / 6 a row.

**Tabs and room types on a phone.** For a hotel or resort the three tab chips become one segmented
card (`role="tablist"`): equal thirds, icon over a short label — Delivery · OTAs · Rates — 58px tall,
the active third filled with `--color-label`. A restaurant has only Food delivery and keeps its
chip. The room-type chips sit on one `.chip-rail` under a small "Room type" label and swipe instead
of wrapping. From `sm` up both are the original chips. Probes that click "Rates & availability" by
text must click the *visible* button: on a phone it reads "Rates".

**On a phone** (`sm:hidden`) the calendar is replaced by an inset list, one 64px row per night: a
44px date tile (weekday over day; today filled with the tint), the rate over a thin booked bar and
"0/8 booked", and on the right the suggestion chip, *Stop sell*, or "on target". A new month gets a
small header row. The picked range is a tint wash with a 3px tint edge. The phone chip carries
`data-suggested`, **not** `title` — the hidden desktop tiles already answer
`[title^="Suggested:"]`, and a second set would double the b3 suite's count.

**The OTAs are cards, one per channel** (2026-10-13; they were rows of one list, and before that
cards two-up whose buttons wrapped). The owner marked each row's four loose buttons and the bare link
input. `section[data-ota-list]` (`@container`) holds a header — "OTA channels", the count, *Sync now*
and *Add OTA* (an even pair on a phone) — then `ul[aria-label="OTA channels"]`: **one card across
below a 64rem list**, and from 64rem `repeat(auto-fit, minmax(20rem, 1fr))`, so three cards fill one
row and two fill it too. A touch iPad shows the rail, not the 256px sidebar, so **1194 has a 1042px
list and three cards across** (337px each); 834 has 682px and one across; 1080 (an older iPad on its
side) has 928px and one across. Each `li[data-ota]` is a `feather` card read the way an Orders card
reads:

- the 44px initial tinted by kind (`OTA_HUE`, tokens only); the name on one line (`[data-name]`,
  15px, truncates) over "iCal · 15% commission" (`[data-mode]` blue for iCal, orange for API); a
  Live/Draft chip on the right (`[data-live]`, green with a pulsing dot when live, grey for draft);
- `[data-status]`: the sync state (synced / never synced / the error) and their feed, each with its
  own 12px icon so a wrap never strands a "·";
- `[data-cal-link]`: **your calendar as one field** — a calendar icon, "Paste into Booking.com" (from
  `OTA_NAME`; any other kind is "their site"), the link without `https://` with its end kept in view
  (`[data-link]`: two spans, the start truncates and the last 12 characters never do), and **Copy
  inside the field** (`[data-copy]`), "Copied" with a tick for 1.8s on that card only. The clipboard
  gets the full `https://` link. If the clipboard is refused, a `prompt()` hands over the whole link
  to select. The field has `mt-auto`, so the fields line up along a row of unequal cards;
- `[data-actions]`: **the card's footer strip**, edge to edge, four equal sections split by
  hairlines. Sync (`data-act="sync"`) is on a soft green, Push rates and Edit are quiet, and Remove
  is red. This is the Housekeeping and Menu cards' strip, drawn by the shared `CardStrip`
  (`components/ui`, see [design-system.md](design-system.md)). **With four sections, a card under
  26rem puts each section's icon over its word** (56px tall: 1440's 359px cards, 1194's 337px, a
  phone's 380px); from 26rem the icon sits beside the word (44px).

On a card from 48rem (one channel across a wide list) the calendar field sits beside the name,
24rem wide.

**Sync no longer reloads the page.** It spins on the pressed section ("Syncing…"; *Sync now* spins
too) and every Sync is disabled while one runs. It then says what happened in a toast — "Synced · 2
new bookings", "Synced · nothing new", "Nothing to read yet — add their calendar link with Edit"
(`syncSaid`, from the route's `report`) or the route's error — and calls `router.refresh()`. It used
to `location.reload()` (a white flash, back to the top) and say "Sync finished" even with no feed.
Push rates spins ("Pushing…") and answers in a toast. Without `SUPABASE_SERVICE_ROLE_KEY` (as on a
local server) the toast is the route's "Channel sync is not available on this server." Probe:
`otacards.mjs`.

Each channel carries its own token. A token is a credential: it is never rendered into a page a
guest can see.

**A partner API key never leaves the server** (0098, 2026-10-13). The Channels page selects named
columns — not `*` — and reads `has_api_key` (a generated column) to say *Saved*; the key field is
write-only, and on an edit a blank field keeps the saved key (`keyOf` in both actions files — it used
to erase it on every save). Online orders reads only `id, kind, label, is_live` of its channels.
Migration 0121 (2026-10-19) takes `api_key` out of SELECT for every API role. Writing a channel needs the Channels module (a restrictive policy); `push_channel`
and the OTA sync read the key as owner / service role. The OTA sync also resolves a feed's host and
refuses one that resolves to a private address (`lib/netguard.ts` — `10.0.0.5.nip.io` passed the old
text-only check).

**Dishes online** (0132, 2026-10-22 — the owner: "set which dishes are available online, by the chef, the manager and the
online-orders supervisors"). `menu_items.online_available` (default true) is separate from `is_available` (Sold out):
off online, Swiggy, Zomato and the website stop selling a dish; the till and the table QR still do. Sold out still stops it
everywhere. `OnlineDishes.tsx` is a card under Kitchen pace ("Dishes online · N off online · M sold out", `[data-online-dishes]`)
opening a sheet: search, All / Off online / Sold out chips, every dish under its category with a switch
(`[data-online-dish]`, `data-online="true|false|sold"`; sold-out rows are shown, not switched — "turn on in Menu"), and
*Turn all on*. Writes go through `set_online_available(ids, on)` (security definer, checks the caller): **the owner, a
manager, a chef, or a supervisor of either rank holding Online orders** — `canSetOnline` (lib/online.ts, tested against the
migration's text) decides whether the screen shows switches; anyone else (a cashier) sees the list read-only with the
reason (`[data-online-locked]`). A chef, who does not hold Online orders, switches it from Menu (menu.md). The website:
`dine_storefront` carries `online` per dish; for delivery and takeaway an off-online dish shows *not online* with no Add
(`[data-not-sold="online"]`) and leaves the basket on switching mode; `dine_order` skips it except `dine_in`. An aggregator
keeps its own menu and can still send one: a new order's card says *Off online: X. Can you make it?*
(`[data-off-online]`). Probe `online56.mjs` (16), dry run `dry132.cjs` (12).

## Before you edit

- **Push rates, Push menu, the API mode and the partner fields are behind the `ota-push` add-on, off by default (0175,
  2026-11-09).** `push_channel` answers "Not sent — DineFlow does not connect…" for every kind, so the buttons, the *API
  (needs credentials)* mode, *Rate offset %*, *API base*, *Property ID* and *API key* only show while Master control turns the
  add-on on (`useFeature("ota-push")` in `ChannelsClient` and `ConnectionsClient`). iCal import, the export link, Sync, Test
  order and the webhook are untouched. When a real partner connection is built, turn the add-on on by default.
- **Payouts (`/online-orders/payouts`, 0105; owner or manager — a *Payouts* button in the header).** Pick the
  channel (website channels are left out: they are paid directly) and the period — last Monday to Sunday by
  default, how Swiggy and Zomato settle. `settlement_expected` adds up that channel's orders (not new, rejected or
  cancelled — 0108 left out never-accepted ones) by IST placed date: count, value, commission, *should pay*. Type what reached the bank plus any TDS /
  TCS and other cuts on the statement; the gap shows before saving (green within ₹1, red short, amber over).
  `settlement_add` stores the expected figures as they were, so a later edit to an order does not move an old gap.
  The payout per order is only as good as what the channel sent; the gap is the question to ask them.

- **Online orders is Simple Service (2026-10-15).** `SvcHead`, Kitchen pace (unchanged), then three tabs —
  **New** (a red count; a new order brings this tab forward with the sound), **Cooking**, **Ready** — and one card
  per order (`[data-online]`): a 60px band in the channel's own colour (`BAND`) with its label, number and how long
  it has waited; the customer with *Paid online* (green) or *Collect cash* (amber); the dishes with their counts in
  discs (unmatched ones in red, Map now); **Total** big with "payout ₹x after ₹y" under it; and one big button —
  **Accept** + **No** (the reject reasons) → **Food ready** → **Picked up**, with the kitchen order's link beside
  it. Today's online money is one line under the cards; the four stat tiles are gone.

- **Reject asks for a reason in a dialog** (`ReasonDialog`, chips: item unavailable, kitchen too busy,
  closing soon, too far). The browser prompt it replaced rejected the order on Cancel, and the action wrote
  `raw = { reason }` over the aggregator's payload (the guest's note, the fee, the discount); now the reason is
  added to it. Status changes and dish mapping report a refusal; a kitchen ticket that fails to print says so.
- **"Push rates" / "Push menu" say nothing was sent** (0100 `push_channel`): "Not sent — DineFlow does not
  connect to <channel> directly yet…". With a key saved they used to say "pushed … to Booking.com" — DineFlow
  makes no such call. The iCal copy states the real schedule: nightly at 2:30 am (the Vercel cron, which needs
  `CRON_SECRET`) and on Sync now — it said every 15 minutes.
- **Kitchen pace has its own phone markup** (`sm:hidden`); tablets and desktops render the original
  one-row control (`hidden sm:block`), unchanged. The phone card is tinted by the state (green normal,
  amber busy, red paused) with a live dot, "Back to normal" when not normal, the state in 34px display
  type, "N min left" (capped at the hour or the half hour) over a progress bar, and one segmented
  control of big figures, 0 · +15 · +30 · pause, 64px tall (`!min-h-[64px]`: the unlayered button
  floor beats a plain `min-h-*`). Phone segments carry `aria-label`; both versions are in the DOM, so a
  probe must click the visible one (`offsetParent`).

- **A webhook endpoint is public and unauthenticated by design** — it is listed in
  `PUBLIC_PREFIX` in `middleware.ts`. Its only protection is the token in the path, so treat every
  field in the payload as hostile and validate before writing.
- **Never trust a price from an aggregator payload** without comparing it to the menu.
- **Overbooking is a real risk.** `availability` must be the single answer used by `/channels`, the
  booking page and the front desk. Do not compute availability a second way.
- **A sync failure must be loud.** Write it to `ota_sync_log`; do not swallow it.

## Verify

```
pnpm --filter @dineflow/web typecheck
node dashcheck.mjs       # the online tab on the control room's live panel
```

Post a fake aggregator payload to the webhook on a demo property and confirm it appears, accepts,
and reaches the kitchen.

## See also

[orders-and-till.md](orders-and-till.md) · [api-routes.md](api-routes.md) ·
[guest-facing.md](guest-facing.md)

- **Send test order posts to this server's own webhook** — the address comes from the request's host,
  not from the browser (it used to take `base` from the caller, which let anyone make the server fetch
  any URL), and the token must be one of the caller's own channels.
- **Sync now (OTA)** needs a signed-in user and runs only that property's feeds; see api-routes.md
  for the cron secret and the feed-URL rules.
- **The Swiggy band's ink is dark** (2026-10-18): white on Swiggy's orange (#fc8019) measured 2.55:1 in every theme;
  `#1f0f00` on it reads 7.5:1 and the band is still Swiggy's colour. Zomato's white on #e23744 is 4.3:1 and stays.

- **Flap numbers (2026-10-20)** — design-system.md, *Flap numbers*. Online orders: the New tab's count breathes (red) while orders wait to be accepted (`[data-new-count]`).

- **Delivery channel cards, redesigned (2026-10-21 — the owner: "messy").** Each order channel (`[data-oc]`) is now built
  like an OTA card: its initial in the platform's colour (`OC_HUE`: Swiggy orange, Zomato red, ONDC violet, website
  tint), name, commission · prep minutes · auto-accept, a Live / Draft badge; the webhook as one field (`[data-webhook]`)
  with Copy inside it and the address's end kept in view; last order or *No orders yet*; and the footer strip
  (`CardStrip`: **Test order** · Push menu · Edit · Remove). Were outline buttons wrapping under a read-only input.

- **A dish the channel sent that is not on the menu is a callout** (`[data-unmatched]`, 2026-10-21): an icon tile, *n
  dish(es) not on menu*, why it matters, and a red **Map now** pill (`[data-map-now]`) — was one wrapped line of
  red text with an underlined link.

## Online orders on and off (2026-10-23, 0133)

The owner: "a switch to stop or start taking online orders, with an are-you-sure". `OnlineSwitch.tsx`, first in the
header (before Payouts): green *Taking orders* / red *Not taking orders* with its switch; a tap asks in a sheet what changes —
the website's delivery and takeaway stop or start, the table QR keeps ordering either way, Swiggy and Zomato are switched in
their partner apps. **Off is Kitchen pace's pause with no end**: `set_online_taking(on)` sets `online_paused_until` to
'infinity' (or clears it) — owner, manager, chef or a supervisor holding Online orders (the rule of Dishes online). 0133 also:
`set_rush` keeps an 'infinity' pause (Normal or a 30-minute Pause no longer turned online back on behind the owner's back);
`dine_order` says "not taking online orders right now" (to_char of infinity is null — the old message read "back at ");
`dine_storefront` carries `online_paused`, and the website says so above the menu before anyone fills a basket (not at a
table — the QR still orders). **Not changed, still open: `set_rush` itself checks no role** — any signed-in staff member can
pause for 30 minutes. Dry run `dry133.cjs` (13).

- **OTA channels one, two or three across** (2026-10-23): a ViewSwitch beside Sync now (from md), three by default, the pin
  keeps another on this device (`df-view:ota-cols`); the room still decides first (`@3xl` two, `@5xl` three).
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.
## Delivery tracking (0140, 2026-10-24)

The owner: "the rider's live tracking, in one place, working perfectly". `deliveries` — one row per order out for delivery:
who rides (`rider_id`, a staff member, or `rider_name` / `rider_phone`), where they are (`lat`, `lng`, `located_at`),
`status` assigned / picked_up / delivered, `eta_min`, the customer's `token` (for a till order) and the rider's
`rider_token`. `online_orders.track_token` is minted with the order, so the customer's link is stable from the start.

- **Send out** (`AssignRider.tsx`, on a Ready card with an address when `restaurants.delivery_tracking` is on —
  `[data-send-out]`): a staff rider in one tap (the people whose position is Delivery Rider or whose team is delivery) or any
  name and phone, how long it should take, then **two links** — the rider's page and the customer's tracking page — each with
  *Send on WhatsApp* (`waHref`) and Copy. `delivery_assign` (any member of the property; one delivery per order, assigning
  again re-points the same links). The card then names the rider with a way back to the links (`[data-rider-links]`) and keeps
  Picked up beside it for a rider without the page. A takeaway (no address) keeps plain Picked up.
- **The rider's page** `/ride/<rider_token>` (public, `RideClient`): the drop with Navigate (the maps app) and Call, the food,
  *Paid online — nothing to collect* or *Collect ₹x in cash* in red, **Share my location** (the browser's own GPS, sent every
  10 s or 50 m while the page is open — `delivery_rider_set`; a wake lock where the phone allows), **Picked up**, **Delivered**.
  Picked up moves the online order to `picked_up` as the counter's button would.
- **The customer's page** `/track/<track_token>` (public, `TrackClient`): the stage big (Placed → Cooking → Ready → On the way
  → Delivered; a takeaway ends at Ready to collect), the rider with Call and a live map (a Google Maps embed of the last
  position, when under 3 hours old and tracking is on) while the trip is on, the order, Call the restaurant. It asks
  `delivery_track` every 8 s and when the page comes back to the front. The website's order confirmation shows **Track** for a
  delivery or takeaway (`dine_track_token`: the phone that ordered gets its own link).
- `/track/demo` and `/ride/demo` are made-up orders for the owner to look at (Connections); nothing is written.
- Both pages are in `PUBLIC_PREFIX` and `SESSION_FREE`; the tokens are the only key, like /pay. `delivery_track` returns
  nothing about the property beyond its name and phone. Dry run `dry140.cjs` (35); browser `pw/conn140.mjs` (connections.md).
- **Connections** (`/connections`, connections.md) gathers this page's channel cards, Test order and Push menu, and the OTA
  cards, in one place for the owner; the forms and actions are shared.

- **The test order goes straight to the database (2026-10-25 audit).** `sendTestOrder` (channels/actions.ts) calls
  `ingest_online_order` with the channel's token, as the webhook route does. **Since 0188 (2026-11-17, applied 2026-11-22 — data-and-rls.md) a repeat of an external id updates the order only while it is still `new`; once accepted, ready or picked up, the repeat is answered with the same id and `replay: true` and the row is left alone** — 0005 overwrote items, gross and raw on every delivery, so a late duplicate (or anyone with the token) could rewrite a taken order. It used to fetch this server's own webhook URL
  built from the `Host` / `X-Forwarded-*` headers, which a caller sets: on a self-hosted (standalone / Box) build that pointed
  the server at any address and returned the reply (SSRF).
- **Accepting an order carries its money (2026-10-29, 0146).** A website/QR order's offer discount and packing/delivery fee
  go onto the ticket (`orders.discount_amount`, `extra_charges`) and so onto the bill; an aggregator's figures do not. An
  order through Swiggy, Zomato or ONDC is billed without GST (section 9(5)) and without a service charge by default
  (billing-and-invoices.md).
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.

- **Accepting no longer writes the reference into the order's note (0163, 2026-11-03).** `accept_online_order_for` inserted
  `coalesce(display_id, external_id)` as `orders.notes` (since 0004); the Kitchen reads that field as the whole order's cooking
  request, so "TEST-040011" (Channels → Send test order) and a QR round's "0-2fee" showed as an amber warning. The new order's
  `notes` is null and the ticket carries `kots.online_order_id`; the Kitchen shows it as a grey chip (kitchen.md). The guest's own
  note still rides on every dish (0145). Open orders had the reference cleared from their note; billed ones were left.

## 2026-11-30 — a price under the menu is shown before Accept (0207, launch list B2)

- **The card** (`OnlineClient.tsx`, `[data-price-check]`): an order with a line under half the menu's price shows "**Under
  the menu price** — check before accepting: Paneer Tikka ₹20 (menu ₹280)" above the total — the label colour on the
  orange tint with an orange edge (readable in all four themes). The platform's price is kept; the person accepting
  decides. The owner and manager also get a Security alert.
- **The webhook** (`/api/webhooks/aggregator/[token]`): a refused order (a quantity of 0 or 1000, a negative price or total)
  answers **422 with its reason** — a 4xx, so the platform does not send it again and again; it was a 500 "could not
  record the order" for everything. A wrong token is still 404; anything unexpected is still 500 with the reason in the
  server log.
- Probe `b2-probe.mjs` 9/9 on a production build: a normal order 200, a ₹20 order taken (200) and flagged on its card,
  quantity 0 → 422 with the reason, a wrong token 404, the warning fits 412, the owner's alert raised.
