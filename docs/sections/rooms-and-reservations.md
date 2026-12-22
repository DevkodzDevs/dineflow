# Rooms, reservations and facilities

**Routes** `/rooms` · `/reservations` · `/facilities`
**Files** `app/(app)/rooms/RoomsClient.tsx` · `app/(app)/reservations/ReservationsClient.tsx` ·
`Calendar.tsx` · `app/(app)/facilities/FacilitiesClient.tsx` · each `actions.ts`
**Reads** `rooms`, `room_types`, `bookings`, `housekeeping_tasks`, `reservations`, `dining_tables`,
`offers`, `reviews`, `profiles`, `facilities`, `facility_bookings`
**Writes** `reservation_set`, `reservation_add` (0240), facility actions

## What it is

`/rooms` is the room inventory and the live room rack. `/reservations` is **table** bookings for the
dining room — a different thing from a room booking. `/facilities` is the banquet hall, the pool,
the conference room: bookable things that are not rooms.

## How it works

### The month grid (`Calendar.tsx`)

One ruled block, not forty-two cards:

```
.cal-grid   display:grid; gap:1px; background: separator; border-radius; overflow:hidden
.cal-cell   a flush cell on its own background — the 1px gap draws the hairline between them
```

- **Monday first.** A restaurant's week bends around the weekend; splitting Sat from Sun across two
  rows is the wrong cut.
- **Always 42 cells / six rows**, so the grid does not change height as you page and drag the panel
  beside it with it.
- **Today** gets the tint ring on its numeral (`.cal-num.today`). **The open day** inverts the whole
  cell (`.cal-cell.on`). Both can be true at once.
- **Weekend columns** carry their own ground (`.cal-cell.wknd`), so the shape of the week is visible
  before you read a number.
- Each day with bookings gets a **density bar** measured against the busiest day of that month, plus
  up to three status dots and the head count.
- **No guest names in the cells** — the panel beside the grid already lists every booking on the open
  day, in full, with the phone number and the buttons that act on it. The grid's job is showing
  which days are busy.

Cells are 58px (74 from `sm`), and at 412px the grid **fits without scrolling sideways** — seven
columns of ~50px, still above the 44px tap floor.

### Confirmation on WhatsApp
A booking still to come (`requested` / `confirmed`) carries a green WhatsApp button before the ring
button, with the confirmation typed: party, day, time and booking number. Nothing is sent by the
app — it opens WhatsApp and the host presses send. `restaurant` (the name) comes from `page.tsx`.
`waHref` in `lib/wa.ts` builds the link (ten digits get 91 in front; null without a usable number,
so the button simply is not drawn); `waDate` / `waTime` write "Fri, 9 Oct" and "8:30 pm".

## Before you edit

- **Reservations is Simple Service (2026-10-15).** `SvcHead` with **New booking** (the phone-booking sheet) · a
  strip of seven days (`[data-days]`: today, or from the chosen day when it is further out — `page.tsx` reads
  their counts) with day arrows (`aria-label` Previous day / Next day — the `[` `]` keys press them; since
  2026-10-20 in the panel's heading, see below) and the chosen day's guest count · chips **Coming** (blue), **Late**
  (red: not seated 15 min after its time, in IST) and **At table** (green), each filtering — on a phone one row
  of equal parts (`grid-flow-col auto-cols-fr`; they wrapped onto two lines with the guest count) · tabs **Day · Month · Reviews**: the month grid
  (`Calendar.tsx`, unchanged) is the Month tab and a tap on a day comes back to Day. A booking is one card
  (`[data-res]`, `data-kind`): the time big with AM/PM, the name (two lines), party, occasion, offer, the state
  pill, then **Seat now** (the table sheet), Call, the WhatsApp confirmation and ⋯ (*Did not come*, *Cancel
  booking*); a seated one has **Take order** at its table and **Done**. Late first, then by time; two across from
  `md`, three from `min-[100rem]`.

- **The top of Reservations is one panel (2026-10-20, `[data-res-top]` — the owner: "plain, not polished").**
  The strip of days, the arrows on its sides, and the chips and tabs floating under it are now one `feather` card:
  - **Heading row:** the month the seven days sit in (`[data-month-label]`, "October 2026", or "Oct – Nov 2026" across a
    month end), under it the chosen day with its tables and guests (`[data-day-summary]`, "Today, 20 Oct · 1 table ·
    4 guests"; the guests keep `[data-guests]`); on the right a **Today** jump (`[data-today-jump]`, only when another
    day is open) and the two 44px arrows — now on a phone too (`aria-label` Previous day / Next day, still pressed by
    the `[` `]` keys).
  - **The rail** (`[data-days]`) is `grid-cols-7` at every width — no sideways scroll, 47px pills on a 412 phone. A
    pill (`data-day`, `data-busy`, `aria-current="date"` on the chosen one) is weekday small caps ("TODAY" for today),
    the date in display type, then up to three tint dots on a phone and "n tables" from `sm` (the words stay as
    `sr-only` text on a phone — `svcflow2.mjs` reads them). Chosen: solid label colour; today otherwise: a 2px tint
    ring and the weekday in the tint; an empty day's numeral is quieter (`label-2`).
  - **The bar under a hairline:** the state chips (`[data-res-chips]`, `[data-state-chip]`, unchanged) and the switch
    (`[data-res-tabs]`, `role=tablist`, each `[data-tab=day|month|reviews]` with `aria-selected`) — a plain three-part
    control with icons and the review count as a badge. It replaced the kit `Segmented`, whose animated thumb and
    unequal labels crowded "Month" under "Reviews · 10" on the iPad. On a phone: chips in one row, then the switch full
    width in three equal parts.
- **The state chips (Ready · Occupied · Arriving · Cleaning · Maintenance) are a `Rail`** labelled
  "Rooms by state", wrapped `flex flex-1` so it still shares the toolbar with Room types & rates and
  + Room. On a phone and an iPad in portrait the chips run past the edge; the round arrow on the right
  slides them into view and turns round at the end. See [design-system.md](design-system.md).

- **Facility cards** (`/facilities`) are one compact card: a kind-coloured icon tile (spa green,
  activity blue, venue amber via `KIND_TONE`), the name with duration and capacity as chips, a 44px
  edit button, then a divider, the price in whole rupees with "per person · N booked · next Sat 4:30
  pm" (from the schedule rows already loaded) and a full-size Book. The grid is
  `repeat(auto-fill, minmax(20rem, 1fr))` beside the schedule; one column on a phone. A row-list
  layout (one panel per kind) was tried after this and the owner preferred these cards, so it was
  taken out again.

- **Room cards carry their own action bar** (`.room-act`, 40px, 44 on touch, sharing the card's
  width). The card is the `keycard` wrapper; the top is the `Link`, the bar is its sibling, so no
  button sits inside a link. The grid is `repeat(auto-fill, minmax(9.5rem, 1fr))` — never so narrow
  that three finger-sized buttons cannot fit. The old row of 13px icons under the card was a 21px
  target. Probe: `diag.mjs` reports 0 small targets at 1366/1280/1194/1024/834/412.

- **`min-w-0` on the calendar card root is load-bearing.** As a grid item it defaults to
  `min-width:auto` and pushed the whole page sideways on a phone.
- **The weekday header must use the same track as the grid** — `gap-px border border-transparent` —
  or the headings drift a pixel further off across the week.
- **Do not stagger the cells.** One fade for the block; 42 animated nodes on a month change is the
  slowest thing on a tablet. `display: contents` on a motion wrapper does not animate anyway.
- **`cal.mjs` counts weekday headings as childless `<div>`s.** If you put spans inside them the
  suite fails without the screen being wrong — and a two-span header reads as "MMon" to a screen
  reader, which is why the short-name variant was dropped.
- **Cancelled and no-show bookings must not colour the calendar** (`LIVE` in `Calendar.tsx`).
- **Room cards**: the wrapper is the flex column and the card is `flex-1 min-h-[7rem]`. An
  `aspect-[5/4]` card clipped its own content.

## Verify

```
node cal.mjs             # 6 checks — 42 cells, 7 weekday heads, dots, the open day,
                         # 0 touch targets under 44px, 0 spill, at 1440/1194/834/412,
                         # plus an empty month and a clean console
```

## See also

[front-desk.md](front-desk.md) · [housekeeping.md](housekeeping.md) ·
[guest-facing.md](guest-facing.md) · [design-system.md](design-system.md)

- **Flap numbers (2026-10-20)** — design-system.md, *Flap numbers*. Room numbers on the Rooms cards are spelled on flap tiles (up to four characters); each reservation's time is a `FlapClock at` (`[data-res-time]`), AM/PM under it.

- **Facilities, 2026-10-21 (the owner: "the button takes a whole row"; "the schedule is messy").** The row above the
  sections carries a count chip per kind (Spa · Activities · Venues, in their colours) and **+ Facility**
  (`[data-fac-bar]`, `[data-new-facility]`). The **Schedule** card (`[data-fac-schedule]`) is one row per booking
  (`[data-fac-slot]`): a date tile — day, month, time in IST — then what and who, the amount (or *folio*) and a 44px ✕
  to cancel. The time had been a 64px column that ran into the name. shots41.

- **Rooms: the number a size up** (2026-10-21): the flap tiles are 36px for a three-figure number (32px for four, so it
  still clears the room type on a phone) — were 30px.
- **Reservations, the date head on a phone (2026-10-21, the owner: "messy").** Row one: the month and the ‹ › day arrows
  joined in one control (`[data-day-arrows]`); row two: the chosen day's line (`[data-day-summary]`) with a small tinted
  *↺ Today* chip (`[data-today-jump]`, 44px to the finger) when another day is open. The summary had run under a Today
  button and two arrows on one row. The seven day pills are a touch more compact on a phone (62px, 21px figure).
  shots41: nothing overlaps at 412 or 1440, seven days on one row.
  The kind chips are a `Rail` (`rail-fade`, label *Kinds*): on a phone, where they run past the edge, the shared light round
  › (glass, 80% opacity) slides the rest into view and turns round at the end. shots42: 412 and 360.
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.
- **The room type has its own line** (2026-10-24, the owner: "the text goes out of the card"). It sat beside the flap
  number as `shrink-0` and "Deluxe Cottage" ran past a 184px phone card; now it is under the number (`[data-room-type]`,
  11.5px, one line, … with the full name as its title). `pw/fd94.mjs` checks every room card holds its text at 412,
  834 and 1440.

- **Rooms and Facilities, empty (2026-10-24).** Rooms with no room type says *Start with a room type* and opens the type
  sheet; with types but no rooms, *Add a room* (`[data-rooms-empty=types|rooms]`). Facilities with none offers three starts —
  Spa, Activity, Venue — each opening the form set to that kind (a venue 4 h and 100 people) (`[data-fac-empty]`,
  `[data-fac-start]`).
- **An occupied room in the light themes is a step lighter** (2026-10-24, the owner: "reduce that card's dark background
  slightly, the inner content is not visible"). On paper, bright and royal the card is 78% label mixed into the card colour
  (`[data-theme="paper"] .keycard.occupied`) and its muted lines 80% of `--color-on-label`; the solid label colour was
  near-black, and the dark flap tiles and *out* date sank into it. The dark themes keep the solid card.
## A booking holds its table or room when its time comes (2026-10-29, 0154)

The owner: "when a table or room is reserved by phone or online, at that time it should be reserved automatically — the one
already chosen, or one that fits the party."

- **`hold_due()`** (authenticated, this property, one at a time per property) is started by every screen that shows tables or
  rooms — /orders, /orders/new, /tables, /reservations, /frontdesk, /rooms — alongside its own reads (`lib/holdDue.ts`: no extra
  round trip; it never fails a screen). Those screens redraw every 30–60 s and on any change, so nothing is scheduled.
- **Tables:** from **30 min before** a booking's time its table is held (`dining_tables.status = 'reserved'` — the Orders floor's
  *Reserved*, and /orders/new will not offer it). **No table chosen** → the smallest free table that seats the party (no open
  order, no other booking on it within 90 min, one being cleaned last) is written onto the booking and held; nothing fits → left
  for the host. **30 min after** its time a party not yet seated lets the table go — the booking stays, *Late*, for the host.
  `reservations.held_at` marks a hold: made once, so a table the host frees by hand stays free.
- `reservation_set` frees a held table when the booking is cancelled, a no-show, done, or seated at another table.
- **Rooms:** on the arrival day a booked room that is Ready turns **Arriving** (`rooms.status = 'reserved'`). Before, only a booking
  made *for today* did that, so a room booked last week stayed Ready on its day and could go to a walk-in. iCal blocks are left out.
- **The screen:** New booking has a **Table** row — *Auto* (default) or a table that seats the party (a table too small for a
  changed party is dropped) (`[data-new-table]`); saving runs `hold_due` at once, so a booking for now is held now. A booking card
  shows its table before it is seated (`[data-res-table]`); the Seat sheet rings that table.
- Checked: dry156 (11 cases, rolled back) and `pw/links156.mjs` (testing-and-gates.md).
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.

## 2026-10-30 — New booking: Table and Room on one row; a staying guest's table (0157)
- **The owner: "compact — and show the Room option too".** The Table chips (two rows of fourteen) are one field — *Auto* or a
  table that seats the party (`[data-new-table-select]`); beside it, in a hotel or resort, **Room** — the guests staying now
  (`[data-new-room-select]`, "101 · Arjun"; choosing one fills an empty Name and Phone). Saved as `reservations.booking_id`
  (0157; another property's stay is refused by `zz_same_property`). The card shows *Room 101* (`[data-res-room]`); page.tsx reads
  `stay:booking_id(id, rooms(number), guests(full_name))` and the in-house stays in its one round trip.
- `/reservations?new=1&stay=<booking id>` opens New booking with that stay chosen (the front desk's *Table* key).

## 2026-11-03 — Seat now offers only a free table (0166)
- `page.tsx` reads the open cleaning jobs and open orders; *Seat now*'s sheet disables a table being cleaned (*Being cleaned*) or with an
  order on it (*In use*) — `[data-seat-table]`, `[data-busy="cleaning|order"]`. `reservation_set` refuses both (data-and-rls.md, 0166).

## 2026-11-03 — a ready room books from its card
- A Ready room's card (`[data-room-card]`) links to `/frontdesk?new=1&room=<id>` — Book a room opens with it picked — and its foot shows a
  **Book** pill beside the rate (`[data-room-book]`). Occupied rooms still open their folio; the others the front desk. front-desk.md.

## 2026-11-04 — an occupied room is not edited from its card
- The owner: "don't show the edit option when the room is occupied — show Occupied." An occupied room's action bar is one strip,
  **Occupied** (`[data-room-occupied]`, `.room-act`, 40/44px), a link to the stay's folio like the card above it (to the front desk
  when no stay is checked in). The pencil — and with it the Room sheet — comes back once the room is free. Other states unchanged.

## 2026-11-04 — New booking's Table offers only free tables
- **The owner: "only show free tables in the dropdown".** `page.tsx` reads every live booking (requested / confirmed / seated) with a
  table from today on; New booking's Table (`[data-new-table-select]`) lists a table only when it seats the party, has no other booking
  within 90 min of the chosen time on the chosen day, and — for a time within 90 min of now, today — no open order, no cleaning job and
  is not occupied. *Auto* stays (it reads "Auto · none free now" when nothing is). Under it, "3 of 5 free" / "No table seats them"
  (`[data-new-table-free]`). A table chosen and then made busy by another date, time or party goes back to Auto. **`addWalkIn`** checks
  the 90 minutes again on save ("T3 is booked at 19:30 — pick another table or Auto") — since 2026-12-17 inside `reservation_add` (0240).

## 2026-11-10 — WhatsApp after the write (0177)
- `reservations/actions.ts`: **`setReservation(…, "confirmed")`** and **`addWalkIn`** (which now inserts `.select("id")`; since 0240 it calls `reservation_add` and takes the id it returns) call
  `tellGuestConfirmed` → `dineflow_reservation` to `guest_phone` (first name, property, `waDate`, `waTime`, party, reservation no;
  dedupe `reservation:<id>:confirmed`). Queued through `wa_queue` after `reservation_set` succeeds — the RPC is untouched; off
  when the add-on, the settings or the switch is off; never fails the action. [settings.md](settings.md), [api-routes.md](api-routes.md).

## 2026-12-17 — offline: table bookings are kept on the device (0240)
- **Kept** (`lib/offline/reserve.ts`, as the front desk's desk.ts): **New booking** (`addReservationAnywhere` → `addWalkIn`, else
  the outbox's `reservation_add`) and **Seat now / Done / Did not come / Cancel** (`setReservationAnywhere` → `setReservation`, else
  `reservation_set`). Each carries a client id (sent online too) and the moment it was done: a party is seated at the time they sat
  down, a booking is dated when it was typed. New booking is now an RPC, **`reservation_add`** (data-and-rls.md 0240) — it was a
  straight insert from `addWalkIn`: it numbers the booking as before and checks the chosen table is still free then.
- **Who may (T7):** `reservation_set` now asks what `reservation_add` asks — that the login holds Reservations (`has_module`), else
  42501 *Reservations is not open to you here*; before, any signed-in login of the property could seat or cancel through the API.
  The people who see the buttons are exactly the people allowed (data-and-rls.md 0240 *Who may*).
- **On screen offline:** a note (`[data-offline-res]`): "No internet — new bookings, seating, done, did not come and cancelling are
  kept on this device and sent when the line is back. Replying to a review waits for the line." A card changed on the device shows
  its new state with **On this device** (`[data-res-device]`); new bookings still on the device are listed above the cards
  (`[data-res-device-new]`, "On this device, not sent yet · 1 new booking", time, name, party, table; "It is numbered when the line
  is back — seat it once it has gone."); a table seated on this device is *In use* on the Seat sheet (`data-busy="device"`).
  The toasts say "… — saved on this device, sent when the line is back" / "Booking saved on this device — it is added when the
  line is back".
- **When it lands every check runs again:** a new booking's table has no other booking within 90 min; a party is seated only at
  a table with no open order that is not being cleaned (0166); a booking that moved on meanwhile is not turned back — a cancelled booking is not seated, a seated party is not
  cancelled ("… meanwhile"). A refusal is held for a person in the outbox, never dropped. A second change to the same booking
  waits for the first (`waitsBehind`).
- **Still needs the line:** **Confirm** (it sends the guest's WhatsApp), replying to a review (Draft and Post through `lineOnly`).
  A booking still on the device cannot be seated or cancelled until it has gone (it has no number yet). A booking that
  lands from the outbox sends **no WhatsApp confirmation** (the online one does). Only this screen draws a change still on the
  device: the front desk's *Table bookings* lane and the Orders floor show it once it has landed.
- Checked: `dry0240.mjs` 86/86 rolled back (numbering, trim, device time, replay once, the 90-minute clash, a waiter refused, the
  "meanwhile" refusals, an open order refused); `more.test.ts` (the calls, the refusals held, the order); `p0240.mjs` in a browser with the line cut (seat, cancel, a new booking —
  testing-and-gates.md). 0240 was applied live on 2026-12-17.

## 2026-12-20 — the offline note names the server when it is the server
- The Reservations offline note (`[data-offline-res]`) starts **"DineFlow's server is not answering — …"** instead of "No internet — …" when the app is out because
  the database or the server is down and the internet is fine (`offLead(why)`, lib/offline/OfflineProvider.tsx; shell-and-nav.md,
  same date). The rest of the note is unchanged; with no line at all it still says "No internet". `pillshots.mjs` checks it.

## 2026-12-19 — room types and rates: owner, manager, supervisor (0245)
"Room types & rates" (and "Add a room type") are drawn only for the owner, a manager or a supervisor (`rooms/page.tsx` → `rates`);
`saveRoomType` asks for the row back and says "Only the owner, a manager or a supervisor can change room types and rates." when
the fence refuses (42501 on insert, no row on update). A room attendant holding Rooms could set every rate to ₹1 (A-to-Z test F7).
[data-and-rls.md](data-and-rls.md)
