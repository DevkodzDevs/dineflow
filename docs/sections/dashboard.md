# Control room (dashboard)

**Route** `/dashboard` — the owner's (and a manager's the owner ticks); everyone else who reaches it is sent to their own screen
**Files** `app/(app)/dashboard/page.tsx` · `Overview.tsx` · `Live.tsx`
**Reads** `dashboard_board()` (0215: all of these in one request) — `bills`, `orders`, `order_items`, `kots`, `dining_tables`,
`rooms`, `bookings`, `housekeeping_tasks`, `online_orders`, `profiles`, `v_low_stock`, and `dashboard_figures()` inside it
**Writes** nothing

## What it is

The owner's first screen: what came in, where it came from, what is moving, who is on. Everything
on it is a door to the screen behind it.

## How it works

`page.tsx` fires **fourteen queries in one `Promise.all`**, including the session, and then does all
the arithmetic server-side — occupancy, late tickets, the seven-day curve, the top dishes. The room
queries are asked unconditionally; a restaurant comes back empty, and waiting to learn the property
type cost more than the empty answers do.

`Live.tsx` wraps the board and re-renders it when orders, bills, rooms or stock change. **Nothing on
the board polls on its own.**

`Overview.tsx` is built in **bands, not columns**. A band is a row of panels that share a top *and* a
bottom:

1. header — greeting, property, and on the right the weekday over the date beside an analog
   `AnalogClock` (64px on a phone, 76 from `md`, `[data-clock]`); it was "SAT, 10 OCT" over "12:09"
2. `.flap-band` — three split-flap tiles, the numbers readable from across a kitchen, **each in a card of its own**
   (`.flap-card`, 2026-12-02): the tile, the section's name (Rooms / Tables, Orders, Kitchen) and one line the tile cannot
   say (`16 ready` / `10 free`, the open orders' places `T2 · T7`, `On time` / `2 late` / `Nothing cooking`). See
   *The big tiles are cards* below.
3. `.stat-grid` — every stat tile in one row, count-aware tracks
4. band: **On now** (2/3) beside **Where it came from** over **This week** (1/3)
5. `.board-row`: **Selling today** · **Settled** · **On the rota**

This replaced three independent `space-y` columns. Those stacked cards of whatever height their
content happened to be, so at 1440 six panels sat at six different tops — 443, 549, 576, 680, 818,
1070. Bands are the fix and they are measured, not eyeballed.

`Gauge` and `Week` are **hand-drawn SVG**, not a chart library. `ICON` maps a tile's icon *name* to a
component on the client.

## Who opens it (2026-10-18)

The owner, always; a manager only when the owner turns on **Control room** for them in Staff → Access (the switch
shows only to the owner, only on a manager — it puts `dashboard` in the manager's `allowed_modules`); nobody else,
whatever their ticks. `controlRoomFor` in `packages/shared/src/constants.ts` decides it for `modulesFor`. Everyone else
who reaches `/dashboard` — after signing in, from the logo, from the many links and redirects that end there — is sent
by the layout to `homeFor(mods, position)` (`positionAccess.ts`): their position's screen, else the first of Orders,
Front desk, Kitchen, Billing, Housekeeping, Rooms, Pantry… they hold, else Work (open to everyone), so nobody is left
with nowhere. Any other locked section sends them home with `?locked=`. The database's `effective_modules()` says the
same since **0120** (applied 2026-10-19, after the deploy — applied before it, the old live site, which landed everyone
here, would have shown every non-owner an error on signing in), so a non-owner calling `dashboard_figures` through the
API is refused too. Probe `ctl.mjs` (26), dry run `dry117.cjs` (11).

## Before you edit

- **Takings today, the 7-day curve and the top dishes come from `dashboard_figures()` (0090)** —
  one small row instead of every bill of the week and every dish line of the day (which came out
  short past 1000 rows). The page was ~490 ms on the server; with 0090 and the RLS change in 0091 it
  is ~200 ms. The "last six" settlements list stays a query (`limit 6`) — it was the 450 ms request
  until 0091 let it use the index.


- **The greeting follows the clock, in four parts (2026-11-26, the owner: "night, and it still says Good morning").**
  `lib/greeting.ts` (`greetingAt`, 3 tests): the hour in India — 05:00–11:59 *Good morning*, 12:00–16:59 *Good
  afternoon*, 17:00–20:59 *Good evening*, 21:00–04:59 *Good night* (there was no night; 1 am said *Good morning*). It was
  worked out once in `page.tsx`, so a board left open since the morning — or the app's saved copy of it — kept the
  morning's word. Now `page.tsx` passes the server's word for the first paint and the first name apart (`greet`,
  `name`); `Overview` recomputes it from the same 30-second `now` as the date, so it turns over by itself. The word is
  its own `<span>` (`[data-greeting]`) so Tamil and Hindi translate it whole — "Good night" is in both dictionaries.
  My day (`home/HomeClient.tsx`) has its own three-part greeting, left as it was. Probe `greet9d.mjs`.

- **The header clock's hands are placed by script, not by CSS animation** (`components/ui/AnalogClock.tsx`).
  globals.css switches every animation off under `prefers-reduced-motion`, which would leave CSS-driven
  hands standing at twelve. It ticks from the time in India (UTC+5:30, no daylight saving) once a
  second, in step with the real second, and re-reads it when the tab comes back. No hands before
  mount, so the server render cannot disagree with the client. Probe: `clock.mjs`. Since 2026-10-22 the face is drawn
  once and the second hand is its own layer turned as a box, so the tick costs the main thread nothing
  (design-system.md, *Motion that never stops*).

- **On a phone the flip tiles size from the row, not the screen height rule.** `.flip-row .flip`
  takes `--tile: clamp(64px, (100vw - 56px) / 3.6, 112px)` under 480px, with a fixed 12px gap. A
  two-card tile is ~1.14× as wide as tall; at a third of the screen as the height the three tiles
  were 372px on a 358px row and overlapped, pins touching. Measured after: 17–20px between tiles
  at 430/390/375/360; the restaurant's wider "0/14" tile still fits (26px gaps).

- **Icons travel as names.** `Tile.icon` is a key of `ICON`, resolved in the client component. Pass
  a Lucide component from `page.tsx` and the dashboard renders its error card while typecheck stays
  green. This has happened.
- **The tile count decides the grid.** `TRACKS` in `Overview.tsx` maps 4/5/6/7 tiles to column
  classes, with `[&>:last-child]:col-span-2` where the count will not divide. Add or remove a tile
  and you must check `TRACKS` has an entry for the new count, or the row gets a hole. A restaurant
  shows 5, a resort 6. **Every `grid-cols-N` in `TRACKS` carries a matching `[--stat-cols:N]`** — the
  flap tiles size themselves from one card's width and CSS cannot read a column count out of a grid.
- **The stat tiles' numbers are real flaps (2026-11-16, the owner: "make this the time-flap design").**
  The number was a pale pill with a 1px line drawn across it; on a light theme "21%" read as struck
  through. `Stat` now cuts the figure up (`figure()`): each run of digits is a `FlapShuffle` housing
  (compact, pinless), the words between — `₹`, `,`, `%`, `in ·`, `out`, the paise — small text beside
  the cards. "₹2,155.00" is ₹ [2] , [155] .00; a lone count is padded to a pair ("08"), a figure of
  several runs is not. **One tile height for the whole row**, 30–52px, solved in CSS from the card's
  width over the row's widest figure (`--stat-w` / `--stat-w-np`, set on `.stat-grid` by `Overview`;
  the arithmetic is commented at `.stat-value` in globals.css). A narrow card gives things up in order,
  with no breakpoints: the paise fold away, then a figure that still cannot fit on 30px tiles is drawn
  as plain type (both copies are in the page; the card's width gives exactly one a height). A screen
  reader gets the value once, from an `sr-only` span. The widths in `figure()` are **measured**, in
  tile-heights — change the tile's proportions (`.flip.compact`) or the word size (`.stat-unit`) and
  re-measure with `statflap.mjs cal`, or the last card slides under the edge. This is the one place
  money stands on flaps (design-system.md, *Flap numbers*).
- **The big tiles are cards (2026-12-02, the owner: "don't leave this much gap").** Left-aligned (until 2026-11-29) they
  filled the left half of the row; spread (`.flip-row-spread`, 2026-11-29) they stood at the two ends and the middle with
  ~300px of bare page between them at 1440. Now `.flap-band` is three equal `minmax(0,1fr)` cards on the stat grid's 12px
  gap, edge to edge with it (±1px, measured). Each card is a container and its tile height is `100cqw / --fc-w` stacked or
  `56cqw / --fc-w` beside the words (cards ≥ 300px), capped at 104px; `--fc-w` is set per card in `Overview` from the
  glyph count (0.56 a card + 0.04, +0.3 for the wider "%" card — "02" measured 1.13 tile-heights, "2/12" 2.08). Stacked, the
  tile takes the spare height so the names line up across a phone's row; under 150px the line and the arrow drop. The
  lines use strings the Tamil and Hindi dictionaries already carry ("Orders", "Kitchen", "{0} ready", "{0} free",
  "On time", "Nothing open"…); a new line needs `scripts/i18n-check.mjs` or it shows in English. Probe `flapband.mjs`:
  resort + restaurant × four themes × five widths, 600 checks (three cards, band = stat grid, 7–13px gaps, tile inside its
  card, ≥ 44px, no overflow, no page error). Measured: 1440 cards 361px, tiles 104 (the restaurant's "2/12" 78); 412 cards
  121px, tiles 89 / 71 for "5%" / 45 for "2/12".
- **Do not duplicate a flap.** The flip row already carries occupancy / orders / in-kitchen. A stat
  tile showing the same number in smaller type is noise — an "In the kitchen" tile was removed for
  exactly this.
- **`owner` and `kitchen` are still props but unread.** Both are one line from being wanted again;
  the owner card said only what the sidebar says, and the kitchen count is the flap beside it.
- **The live list needs `flex-1 min-h-0` *and* a `max-h`.** The floor gets as many rows as the band
  allows, but 20 open orders must not stretch the band to 1200px.
- **`force-dynamic`.** Never cache this page.

## Verify

```
node dashcheck.mjs       # 6 checks at 1920/1440/1194/834/412 — no overlap, no spill,
                         # 0 touch targets under 44px, gauge + week present, tabs present
node board.mjs <tag>     # prints every band's top/height — a RAGGED line means two panels
                         # in one band do not end on the same pixel
node statflap.mjs        # the stat tiles on flaps: 6 themes × 4 sets of numbers × 7 widths, 3630
                         # checks — nothing wider than its card, one tile height per row, 30–52px,
                         # flaps or plain (never both, never neither), rows end level. `bump` changes
                         # the numbers and checks the flaps shuffle and land on them; `cal` prints the
                         # real widths beside the estimate; `shots` writes pictures
```

Run `board.mjs` against **both** a resort (`Tan Resort`) and a restaurant (`Tanvi's`) — the tile
count differs and so does the grid.

## See also

[design-system.md](design-system.md) · [shell-and-nav.md](shell-and-nav.md) ·
[reports-and-forecast.md](reports-and-forecast.md)

- **Flap numbers (2026-10-20)** — design-system.md, *Flap numbers*. The three big counters shuffle and settle when they change (`FlapShuffle`); a resort's "% full" counts up over a bar (`FlapPercent`). Every `StatTile` count shuffles too.
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

- **On now, empty (2026-10-24).** Each tab's empty list is an `EmptyState` (design-system.md) — Floor: a bell, "No open
  orders right now", where orders come from and **Take an order** → /orders; In house and Online the same with their own icon
  and link (`[data-on-now-empty]`). It was one grey line in a 400px blank.
- **The analog clock's dial is rounded (2026-10-25 audit).** Node and the browser differ in the last digit of `Math.sin`/`cos`,
  so the dial's dots came out `80.84051025731185` on the server and `…186` in the browser — a hydration mismatch on every
  load of the control room. `AnalogClock` rounds the coordinates to 1/1000 (and sin/cos to 1e-6); a fresh dev server shows none.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.

## 2026-12-06 — panel heads are h2
`Overview.tsx`'s `Head` draws an `<h2>` (was `<h3>`): the property name is the page's `<h1>` and a heading may not skip a
level (Lighthouse heading-order). h2 and h3 share one style (globals.css), so nothing looks different. Dashboard on the
build: desktop 100 / 100 / 100 / 100; mobile 80–85 / 100 / 100 / 100 (the rest is script time on a slowed phone CPU).

## 2026-12-08 — the Control room in one request (0215)

The owner: "scaling options venum, perfect ah work aaganum" (20–25 busy restaurants at once, no lag). `page.tsx` sent eleven
requests at once — `dashboard_figures` and ten lists — eleven of the live API's ten database connections, on every open and
every live refresh. `dashboard_board()` (0215, security invoker, applied live) returns the same eleven in one request, in the
same shapes (`dining_tables(name)`, `order_items[]`, `rooms(number)`, `guests(full_name)`, `payments[]`); when
`dashboard_figures()` refuses (no Control room) `figs` is null, as before. The page sorts the open orders oldest first: the
old read had no order, so a live refresh could shuffle the floor list and the places line on the Orders card.
**Measured:** database statements per open **36 → 6** (`pfcost.mjs`, 6 replays, live against the new build). `same.mjs`:
every list equal to the old eleven reads through the API, restaurant and resort.
**Fixed on the way:** the resort's **Room status** tile always said **0 · All rooms ready**. The old count-only read
(`head: true`) puts the count on the response, and the page read it from `data`, which is always null. The count now comes
from the function (`hk`) and is the real one (the demo resort: 1, "Rooms still to turn").
No fallback to the separate reads (unlike 0214): the function was live before the code.

## 2026-12-17 — a failed read is never drawn as an empty Control room (`lib/board.ts`)
`page.tsx` read only `data` from `dashboard_board()`: when the call failed — the Micro database past its 8 s statement limit,
a dropped connection — the Control room showed **0/0 tables, 00 orders, no open orders, ₹0.00** as if the place were empty,
and a live refresh during a hiccup replaced real numbers with zeros. Seen on the live demo (1440, royal) while the 834 width
beside it read 2/12; `dashboard_board` on live: 2,842 calls, mean 553 ms, max 7.7 s. The read now goes through
`readBoard`: one retry after 400 ms, then it throws and `app/(app)/error.tsx` keeps the sidebar and offers Try again.
Kitchen (`kitchen_board`) and Billing (`billing_board`) read the same way. `lib/board.test.ts`.

## 2026-12-17 — the board links only into sections this person can open (`lib/routeModule.ts`)

The Try Demo property has nine modules (0052), but the Control room drew an **Online orders** tile (restaurant) and a
**Room status** tile (hotel, resort) linking to sections it does not have. A click opened them anyway — the module gate is in
`(app)/layout.tsx`, and a layout is not drawn again on a move inside the app — and a reload sent the visitor back here
with "That section isn't switched on". Now `page.tsx` asks `opensFor(mods, href)` (the layout's own route → module map,
moved to `lib/routeModule.ts`): a tile into a locked section is left out, the **Online** tab is not drawn, the
Tomorrow's-brief card needs Tomorrow, and the "Reports →", "Billing →", "Staff →" heads lose their link (`locked` prop,
`go()` in Overview.tsx). A full property sees the same board as before. Tests: `lib/routeModule.test.ts`.

## 2026-12-27 — the Tables tile's "n free"

It was every table not marked occupied, so reserved, booked and unclean ones were counted. `dashboard_board` (0249) sends `free` with each table and the tile counts
those; until 0249 is in, the table's own mark (orders-and-till.md, same date).

## 2026-12-31 — "taken today" is money taken (0261)

The hotel's figure was paid bills **plus tonight's room rates** — money still to come was in it, and what the front desk had
really taken was not. `dashboard_figures()` now also gives `desk_today`: the stay's payment lines (`booking_charges.pay_method`
set, stored negative) on the day they were paid, the same rule as the cash-up (0208). The dial shows **Dining · Front desk · Online**, the
total is bills + front desk, and the week's curve counts both. A dish charged to a room has no paid bill, so nothing is counted twice.
`sales_today` is still paid bills only. A hotel's Online was inside Dining as well; it is taken out, as for a restaurant.
