# Reports, pulse, tomorrow and proof

**Routes** `/reports` · `/pulse` · `/pulse/qr` (Join by QR) · `/tomorrow` · `/proof`
**Files** `app/(app)/reports/ReportsClient.tsx` · `Charts.tsx` · `Breakdown.tsx` ·
`app/(app)/pulse/PulseClient.tsx` · `app/(app)/pulse/qr/QrClient.tsx` · `app/(app)/tomorrow/TomorrowClient.tsx` ·
`app/(app)/proof/ProofClient.tsx` · each `actions.ts`
**Reads** `day_closes`, `night_audits`, `walkins`, `forecast_runs`
**Writes** `report_extra` (0105), `report_summary`, `sales_breakdown`, `hotel_kpis`, `kitchen_speed`, `table_pulse`,
`quote_wait`, `walkin_add`, `walkin_set`, `forecast_day`, `save_forecast`, `grade_forecasts`,
`forecast_scorecard`, `buy_purchase_list`, `record_chef_notes`, `business_record`, `proof_create`,
`proof_links_list`, `proof_revoke`, `seal_all_periods`

## What it is

Four screens that look backwards and forwards.

- **`/reports`** — what happened. Sales, breakdown by category and channel, hotel KPIs, kitchen
  speed.
- **`/pulse`** — what is happening right now on the floor: table turn, the walk-in queue, and the
  wait time quoted to the next party.
- **`/tomorrow`** — the evening brief. What to prep, what to buy, how many covers to expect.
- **`/proof`** — a shareable, revocable business record for a bank or a landlord.

## How it works

**Every number comes from an RPC, not from arithmetic in the client.** `report_summary`,
`sales_breakdown`, `hotel_kpis` and `kitchen_speed` each return a finished shape. This is
deliberate: the same figures appear on the dashboard, in reports and in `proof`, and they must not
be able to disagree.

**The forecast is graded.** `forecast_day` predicts, `save_forecast` records the prediction, and
`grade_forecasts` later scores it against what actually happened. `forecast_scorecard` is how
honest the model has been. `buy_purchase_list` turns a forecast into a basket for
[inventory.md](inventory.md).

**Proof** is an outward-facing artefact. `seal_all_periods` closes everything that can still move;
`proof_create` mints a link; `proof_links_list` and `proof_revoke` manage them. A revoked link is
dead immediately. The reader's view is `/record/[token]` — see [guest-facing.md](guest-facing.md).

**Charts on /reports are recharts** (`Charts.tsx` imports `BarChart`); the dashboard's `Gauge` and
`Week` are hand-drawn SVG, and so is **Where the money went** (`MoneyFlow.tsx`, 2026-11-16: ribbons from order type through the
till to payment method, with the spend by head beside it; bars instead of ribbons under 40rem of card; `sankeyLayout` in
`lib/touches.ts`) — design-system.md, *The six touches*. The Sales KPI tile carries a sparkline of `by_day` (`StatTile spark`).
The note used to say no plotting library anywhere — it was wrong.

**Intelligence** (`/intelligence`, 0087) sits beside Reports: plate cost and margin per dish,
menu-engineering classes, exceptions against a 28-day baseline and the owner's briefing. See
[controls-and-intelligence.md](controls-and-intelligence.md).

**Table ready on WhatsApp.** A queued guest with a phone gets a green WhatsApp button beside the
ring button: "Hi Ravi, your table at … is ready. Please come to the host stand." plus their own
`/queue/<slug>?t=<token>` link. Pressing it also marks a waiting guest *called* — sending the
message is calling them. Since 0179 the call itself also sends: `setWalkin(…, "called")` (Pulse's
Table ready, Join by QR's Call next) queues `dineflow_table_ready` through the Business API (0177) to a
guest whose `wa_ok` is set — the QR page's tick, or a host add with a phone — with the add-on, the
property's WhatsApp and the *Table ready* switch on; dedupe `walkin:<id>:ready`, so calling twice sends once.
An offline Table ready (the outbox's `walkin_set`) does not send. The green button stays for a guest who
did not tick, and as the fallback. `waHref` in `lib/wa.ts` builds the link (ten digits get 91 in front; null without a usable number,
so the button simply is not drawn); `waDate` / `waTime` write "Fri, 9 Oct" and "8:30 pm".

## Before you edit

- **More reports and export (0105, 2026-10-17).** `page.tsx` also asks `report_extra(from, to)` for the same window
  as IST dates; `MoreReports.tsx` draws *Sales less expenses*, *How guests paid*, *Sales by staff* (who took the
  order), *Every dish sold* (12, then Show all), *The bill lines* and *Cancelled & voided*. For a role below
  supervisor the function refuses and the panels do not show. **Excel and PDF** (buttons by the period chips) are
  built from one description, `tables.ts` → `reportTables()`, so they cannot disagree: Excel by `lib/xlsx.ts` (a
  real .xlsx, no library — a stored zip of SpreadsheetML; text cells are inline strings, never formulas), PDF by
  `lib/tablePdf.ts` (jsPDF, Latin-1: ₹ prints as "Rs"). Both load only when pressed. A zero discount shows ₹0,
  not −₹0.
- **Liquor's VAT (0221, 2026-12-11 — the Bar; dry-run only).** `report_extra`'s totals carry `vat` (the state VAT on liquor,
  outside GST — billing-and-invoices.md, 2026-12-11) and *Sales before tax* (`net.sales`) leaves it out as it leaves CGST and
  SGST out. *The bill lines* and the export's *Summary* add a **VAT on liquor** row only when there is any, so a month with
  liquor still adds up to *Total billed*. Before 0221 there is no `vat` and nothing changes. Every other figure here —
  sales, the dashboard, payments, the cash-up — is money billed or taken, which includes VAT as it includes GST.

- **Pulse, redesigned for the host at the door (2026-10-20, the owner: "good concept, not user-friendly enough").**
  Every block has a title and one plain line saying what it is for. Top to bottom:
  - `SvcHead` ("Who is waiting at the door, and which table frees up next") with a **Join by QR** button
    (`data-joinqr-link`) → `/pulse/qr`.
  - **On a phone (2026-10-22, the owner: "not looking good")** the full-width Join by QR bar and three cramped tiles are one
    card (`[data-pulse-glance="phone"]`): *The floor now* with **Join by QR** as a pill on its right (the header's button is
    hidden below md — `SvcHead actionsClassName`), then three slim columns with hairlines — *Tables free* (the shuffling flap
    at 30px, /14), *Waiting* (the breathing flap), *Avg sitting* (1h 30m). iPad and desktop keep the tiles and the header button.
  - **Three glance tiles** (`[data-pulse-glance]`, 3-up at every width): tables free to seat (of all — Free
    excludes Reserved), parties waiting, how long a sitting usually takes (`avg_dwell`).
  - `[data-pulse-top]`, side by side from `lg`: **Add waiting guest** (`[data-quote]`, an `@container`) as
    numbered steps — **1 How many people?** (eight buttons, 4-up, 8-up from a 34rem card), the answer under them
    (`[data-wait]`, `aria-live`): **Seat now — "T4 free · seats 4"** (the smallest free, un-booked table that
    fits), **About 25 min** "for a table of 3", or, when `quote_wait` is null, *No table fits*
    ("Join two tables") / *Long wait* (more parties that size waiting than tables); **2 Their name and phone**;
    **3 Add to list** (`data-add-walkin`). Beside it **Waiting now** (`[data-queue]`, a card with the
    count): each guest a row (`data-walkin`, an `@container`) — party size in a square, #place, name, "waiting
    12 min · told 20 min", then the one big move (**Table ready** `data-table-ready` → **Seat now**
    `data-seat-walkin`) and Call · WhatsApp · Seat · Left as 44px squares (48 on touch) whose words show from a
    36rem row; the separate Seat hides on a phone. Seat opens **Pick a table for N** — the tables that fit,
    smallest first, a booked one in amber with its time. Nobody waiting shows an empty state with a link to the
    door QR.
  - **Freeing up next** (`[data-frees-next]`, four, in the floor's colours, the stage under the time), then
    **Every table** — the All · Free · Reserved · In use tabs and tiles, now the full width (the right-hand QR column
    is gone).

- **`table_pulse` reads the dwell history once** (0102): it called `dwell_minutes()` per table. Its medians now
  come from `dwell_medians(rid)` and `dwell_pick()` — the same fallbacks, the same figures (`dry102.cjs`).
  Change the dwell rule in `dwell_minutes` *and* in those two, or the pulse and the queue drift apart.
- **`quote_wait(party)` is the screens' call** (0098) and always answers for the caller's own
  property. `quote_wait(party, property)` is the queue's worker (`queue_join`, `queue_status`,
  `walkin_add`) and no longer callable from the API — with it anyone could ask any property's wait.
- **Tomorrow's buy list carries reorder-level items (0092).** `forecast_day` lists an ingredient when
  tomorrow's cooking needs more than the shelf holds *or* the shelf after tomorrow would sit at or
  under its reorder level; it buys what tomorrow needs plus, where the shelf would be at the line,
  enough to reach **twice** the reorder level after tomorrow. Each line carries `why` (`tomorrow` |
  `reorder`) and `reorder`; the screen tags it (`[data-why]`: *for tomorrow* / *below reorder
  level · reorder at N*). An ingredient with `reorder_level = 0` is never listed for reorder — the
  standard-recipe RPC creates ingredients at 0, so a property sets the levels it cares about in Pantry.
  **The client rescales the list by the same rule** (`TomorrowClient`'s `purchase` memo) as the owner
  moves the covers slider: it used to compute only `need − have`, which dropped every reorder line
  (need 0, shelf 200 → "nothing to buy") — the page said *Pantry covers tomorrow* while `forecast_day`
  listed the item. Change the rule in one place and the other.


- **Tomorrow's header actions wrap on a phone**: the day arrows and Prep sheet on one line, Send to
  the team on the next. As one row they were 398px in a 358px column.

- **Tomorrow's adjust block** (`[data-adjust]`, under the forecast number) is a label row, a
  full-width `Segmented` of the four moods (`MOODS`: Quiet ×0.7, Normal ×1, Busy ×1.25,
  Festival ×1.6 — each segment shows the covers it means; a slider value between them lights
  none), and a `.range` slider with its track filled to the value (`--pct` from `sMin`/`sMax`).
  *Reset to N* appears only when the count has moved. It was a bare 6px range and four 32px chips
  with a different gap above each; the moods were 32px on an iPad.

- **Reports' KPI row is `.stat-flat`** (`[data-kpis]`): four money figures, never a flap, so the
  tiles carry no flap-alignment band — ~108px tall instead of 177px at 834, where two rows of them
  sat before the first chart. Pantry's row stays banded because it mixes flaps and a figure.

- **History: Pulse's top was once two cards that lined up** — "Right now" with three flip tiles in `.flip-fit`
  beside Quote a wait. If flip tiles ever come back here, **do not give their card an `auto` track**: `.flip-fit` is
  an inline-size container with no width of its own, so the track collapsed and the tiles stacked into a 600px
  column (2026-10-12).
- **Pulse's tables are tabs and tiles** — All · Free · Reserved · In use, each with a count (a 4-up
  segmented control; on a phone the count stacks under the label so "Reserved" is not cut). The page
  also reads today's `reservations` that hold a table (`requested`/`confirmed`, `table_id` set): a
  free table with one still to come (from 30 min before now) is **Reserved**, not Free; a table in use
  shows "Next: <guest> · <time>". Tiles: free (green, "Ready to seat"), reserved (blue, guest and
  party), in use (stage pill, time left, a bar of how far through the sitting it is, "frees ~hh:mm",
  "seated … ago"). Durations read as people say them (`dur`: 25 min, 2h 10m, 3 days); an order open
  longer than 12 h (`STALE`) is not a sitting — it shows amber "Open N days — bill or close it" and
  sorts first in In use. It used to print "seated 34736 min ago". Probe: `pulse.mjs` (7 checks;
  inserts a booking and removes it), `fresh.mjs` (a live tile; restores the order's time).

- **Speed of service: the tiles in a row, the chart under them.** The card is an `@container`;
  tiles and the hour chart sit side by side only from a 52rem card — at an iPad's half of the screen
  the three tiles had ~100px each and "5.7 min" was cut. Below that the tiles are a row on top and
  the chart takes the full width. `Mini` shows the figure large and its unit small beside it
  (`unit`), so nothing truncates, and "On target" carries a thin bar in its tone (`bar`; green
  ≥90%, red <70%). The Rooms tiles use the same `Mini` in whole rupees, two by two until the card
  is 30rem, then four across. "1 ticket", "1 recall". Probe: `speed.mjs`.

- **A big party gets tables joined (0180, 2026-11-10 — the owner: "8 to 10 people, we only have 4- and 6-seaters").**
  `lib/tables.ts` `pickTables(free, party)` is the screen's copy of the database's `_walkin_pick`: the smallest single table that
  seats them, else two in one zone with the fewest seats that fit (nearest first), else three; `tablesLabel` writes "T1 + T2";
  tests in `lib/tables.test.ts` (6). `page.tsx` also reads `dining_tables(id, zone, sort_order)` (`floor`) and `walkins.table_ids`.
  On the client every guest's tables are `tablesOf(w)` (first + joined); `heldBy` covers all of them, so each reads *Held* on
  the floor. **Add waiting guest:** the answer line's *Seat now* spells the pair on the flaps ("T1+T2") and reads "T1 + T2 free ·
  seats 8"; a quoted wait for a party past the biggest table reads "for 8 across joined tables"; null with nothing joinable
  reads *No table fits · Not even three joined*. **Each row:** the chip reads *Tables T1 + T2*; *Seat at T1 + T2* seats them all;
  the picker lists single tables that fit and, when none does, **one button for the best pair or triple** ("T1 + T2 · joined ·
  seats 8", `data-seat-table="T1 + T2"`) which holds or seats them; nothing at all reads *No table fits yet — not even joined*.
  `holdWalkin(id, table, more)` / `setWalkin(id, status, table, more)` carry the joined ids; the offline jobs carry `more` too.
  Reservations are not in this change (data-and-rls.md, 0180).
- **A number for every guest, their request, and the TV at the door (0179, 2026-11-10).** Each waiting row on Pulse
  (`[data-walkin-no]`) and on Join by QR's list (`[data-wait-no]`) carries the guest's **number of the day** in a black
  pill — `walkins.token_no`, what the board shows and the voice calls; the place in line (1, 2, 3 by arrival) stays the
  disc. A **request** (`walkins.note`: pram, wheelchair, birthday — from the QR page or Pulse's own *Special request*
  input under the phone, `[data-walkin-note]`, ≤140) shows as an amber chip on both lists (`[data-walkin-note]` /
  `[data-wait-note]`). Pulse's Add toast says the number ("Ravi added · No. 12 · ~20 min"). Both pages select
  `token_no, note, wa_ok` with the row. Join by QR's head gains **TV board** (`[data-board-link]`) for the owner and
  managers — `qr/page.tsx` asks `screenKey(false)` and passes `boardUrl`; staff see no button. The board itself is
  guest-facing.md (`/screen/[key]/queue`). The offline Add (`walkin_add` through the outbox) sends the note too.
- **Join by QR is its own screen, `/pulse/qr` (2026-10-20 — it was a card at the foot of Pulse).** `qr/page.tsx`
  reads the session (slug, Listed publicly, name), the base address (`NEXT_PUBLIC_CLOUD_URL` or the request's
  host, as Pulse did) and, since 2026-10-31, the waiting list (`walkins`, `table_pulse`, today's table bookings). Gated like Pulse — the app layout maps the first segment, `pulse`, to the pulse module — and a
  menu row of its own after Pulse (`pulse-qr`, shell-and-nav.md). Left, `[data-joinqr]`: the property's name, the
  real code (`components/QR.tsx` drawn at 320px, shown up to 19rem wide on a white tile in every theme — a scanner
  wants dark on light, `[data-code]`), the link as a copy chip, **Print poster** (`printPoster`, the A4 door sign:
  the property, a 640px code, three steps, the link), Open, Share (`shareText`; copies where there is no share
  sheet) and Copy link. Right (2026-10-31): the **Waiting list** (`[data-waitlist]`, the dated entry at the end of this note), then one compact
  card `[data-joinqr-how]` — the three steps, *Where to put it*, Open Pulse. Not Listed publicly (or no slug) → `[data-joinqr-off]` "Join by QR is off" with Open Storefront
  settings (the waiting list still shows under it); Pulse then shows one line linking to it. Probe: `joinqr.mjs` (rebuild it for the new route).

- **A sealed period must not move.** If a report lets a closed day change, the proof record is a
  lie. `close_day` and `run_night_audit` are the seals.
- **Do not recompute a figure client-side "just for this screen".** Add it to the RPC.
- **`/proof` links are shared outside the business.** Anything you add to `business_record` is
  something a landlord will read. Revocation must actually revoke.
- **Date windows are IST and inclusive-exclusive.** A report suite that breaks in a new month is
  usually a window bug, not a data bug — pin the test window rather than widening the default.

## Verify

```
pnpm --filter @dineflow/web typecheck
node design-test.mjs     # the invoices month strip shares the Charts code
node dialog-audit.mjs    # /proof opens two dialogs; both are audited
```

- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

## See also

[billing-and-invoices.md](billing-and-invoices.md) · [inventory.md](inventory.md) ·
[dashboard.md](dashboard.md)
- **An empty chart says why** (`Empty` in `Charts.tsx`, `[data-empty-chart]`): with no paid bill in the
  window *Sales by day* and *Top dishes* show a dashed 224px box reading "No paid bills in this window"
  / "Nothing sold in this window yet" — the same height the chart takes, so the row does not jump
  when data arrives. They were blank cards, which read as broken (2026-10-12 whole-app review).

- **Flap numbers (2026-10-20)** — design-system.md, *Flap numbers*. Pulse: Parties waiting breathes, Tables free to seat shuffles (`[data-glance-n]`); "Seat now" spells the table (`FlapSpell`); a quoted wait under 100 min shows its minutes on tiles; each waiting party's time is a ticking `FlapClock` (amber at the quoted minutes, red 10 after).

- **Sales by hour, redesigned (2026-10-21 — the owner: "messy").** With bills at midnight and 11pm the window was all 24
  hours and every bar had its label — "12am1am2am…" ran into one another on a phone. Now (`HourChart` in `Breakdown.tsx`,
  `[data-hour-chart]`): one hue, the hour being read full tint and the rest a tint of it, an empty hour a dot on the
  baseline; labels only on the clock's 3-hour marks (2-hour when the day has ≤ 14 hours, every hour when ≤ 8) plus the
  chosen hour, with its neighbours dropped so they never touch; a dashed top line with the busiest hour's value. Tap,
  hover or tab to a bar (`[data-hour]`) and the line above reads it (`[data-hour-readout]`: hour range, bills, ₹); it
  starts on the busiest hour, and a *Busiest · 8pm* pill jumps back. shots34 checks no two labels touch at 360–1440.

- **Proof of business — the sharing head (2026-10-21).** *Shared links* was a 2xl title wrapping to two
  lines beside a squeezed *New link* whose plus rendered as a dot. Now (`[data-links-head]`): a link icon, the title at 21px
  with what a link is under it, and *New link* (`[data-new-link]`, `svc-btn go`) beside them — its own full row on a phone.
  No links yet is a dashed box with Bank / Supplier credit / Landlord shown as who a link is for (`[data-links-empty]`).

- **Pulse, the owner's 2026-10-21 round.**
  - **Seat now left the table "free" (a real bug).** `walkin_set … 'seated'` marks the table occupied, but `table_pulse`
    and `table_pulse_for` read a table's stage from its open order only, so a seated party with nothing ordered stayed
    Free, was offered to the next party, and `quote_wait` counted it free now. **Migration 0131** adds stage
    **seated**: no open order, a walk-in seated there in the last 3 hours, and no order started on that table since (an
    order takes over; once it is paid the table is free again). `free_now` / `seats_free_now` count stage free only.
    `dining_tables.status` is not used — orders closed without a bill leave it 'occupied'. `dry131.cjs`: 6 of 6,
    rolled back. **0131 was written, not applied — and stayed so until 0164 (2026-11-03) carried it** — the screen before this
    round read `STAGE[t.stage][0]` and throws on a stage it does not know. Now every lookup falls back to "in use".
  - **What the host does shows at once.** Table ready turns the card Called, Seat now and Left take it off, and the
    seated table reads *just seated* — local state (`mine`) ahead of the write; a failed write puts it back.
  - **Waiting cards redesigned** (the owner: "messy"): place number, name and a Waiting / Called chip on one line;
    party, the wait (`FlapClock`) and what they were told (only when > 0) as chips; one row of 44px actions — the next
    move, Seat (from sm), Call, WhatsApp, Left. Called turns the card green. `[data-walkin-name]`, `[data-walkin-state]`,
    `[data-seat-table]`.
  - **Freeing up next** and **Every table** are cards like the two above, each head with an icon tile (`Head`
    takes `icon` and `tone`); "nothing freeing" is a dashed empty state. shots39: 16 of 16.

- **Top dishes is a ranked list** (2026-10-23, the owner: "the words break"): the rank (No 1 in the tint), the name on one line
  (the whole name on hover), a slim bar against the best seller, plates and takings — plain HTML (`TopDishes` in
  ReportsClient.tsx, `[data-top-dishes]`). It was a recharts bar chart whose bars all ran full width and whose names wrapped in
  a 110px axis.
- **Pulse: an overdue table is built like a sitting** (2026-10-23): the time big in amber with an *overdue* tag where "frees ~"
  sits, a full amber bar, and "Open too long — bill or close it" in one line (`[data-stale]`) — it was a grey stage pill
  over a wrapping warning.

- **Pulse on a phone, bigger figures** (2026-10-23, the owner): in "The floor now" the flaps are 40px (were 30) and the
  sitting time 30px (was 22); iPad and desktop tiles unchanged. Pulse and Join by QR lines shortened.
- **Reports by department (0140, 2026-10-24 — the owner: "every in and out, every department its own table, Excel and PDF for all
  and for each, charts; the owner's, and the owner gives access").** `report_departments(p_from, p_to)` answers the owner, whoever
  holds the **Reports grant** (`profiles.grants`, Staff → Access; connections.md) or the master — anyone else is refused, and the
  app layout sends them home (`?locked=reports`); the module ceilings still apply on top. One call, at most a year, pinned to
  the property, IST dates: `sales` (each paid bill: day, type, where, items, subtotal, discount, GST, total, how it was paid,
  who billed), `online` (each order with the platform's cut, the rider), `rooms` (each stay that touched the window, with
  `folio_totals`), `facilities`, `expenses`, `purchases`, `payroll` (the runs whose month falls in the window),
  `attendance` (staff days and hours; daily labour with wages), `housekeeping` (done, by who), `customers` (who came, spend,
  points), `inventory` (the shelf now, its value, wasted in the window), `cancelled` (lines and voids with reasons),
  `cashups` (each shift close) — each with a `_totals` — and `by_day` (dining, rooms, facilities, expenses, purchases).
  Lists are capped at 2000 rows (1000 for rooms, facilities, customers; 500 cash-ups); the totals count everything.
  **Income** on the charts is dining bills + room nights (rate × night, as hotel_kpis) + facilities; **outgoings** is expenses
  (salaries paid are already expenses) + pantry purchases. Payroll and online payouts are shown, not added, so nothing is
  counted twice. `deptSpec.ts` is the one description of every department's columns — the screen (`Departments.tsx`:
  Income · Outgoings · Net, the in-and-out bars, the two share rings, a chip rail, a card per department with its figures in one
  line, a DataTable and its own **Excel** and **PDF**), the Excel sheet and the PDF are all drawn from it. "Export all" (the
  page's Excel / PDF) now carries *In and out by day* and every department before the older tables. `Charts.tsx` adds
  `MoneyChart` and `ShareChart` (recharts, tokens only). `Departments.tsx` is lower-case `deptSpec.ts`'s neighbour on purpose:
  a file named `departments.ts` beside it clashed on Windows (TS1149). Probe: `pw/conn140.mjs` (connections.md).
- **Tomorrow's weekday tile with no history (2026-10-24).** `forecast_day` sends "no history yet", and the tile took its first word, "no", as the number in big letters. TomorrowClient now shows 00 on the flaps with "No Sundays yet" under it.
- **Tomorrow's prep card, nothing to prep (2026-11-11, the owner: "fill that block completely").** The two-column grid stretches the prep card to the height of the market list beside it, and `Empty` is its own card, so it sat 278px tall in a 793px card with 413px of plain void under it. The card is now `flex flex-col` and the empty state is wrapped in a `flex-1` column (`[data-prep-empty]`) that makes `Empty` grow to the card's foot and centres its icon and words; the dish list is untouched, and on a phone (one column, no stretch) nothing changes. Measured on a scratch page wearing the app's own compiled CSS at 1920/1440/1194: void 413px → 1px; 412 unchanged — no login that reaches /tomorrow was available (demos never get the module; the master's shipped password has been changed).

- **Proof, no months sealed — iPad and desktop (2026-10-24).** Phones keep the markup they had: every new part is `hidden md:…` and the old one `md:hidden` (or the change is `md:` classes only). An `EmptyState` with a shield (`[data-proof-empty]`): why
  a sealed month is worth having, and **Seal my trading history** (the same action).
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **The waiting list on Join by QR (2026-10-31, the owner: "show the waiting list, and speak out the next person's name").**
  `pulse/qr/WaitList.tsx`; `qr/page.tsx` now also reads `walkins` (waiting / called, oldest first), `table_pulse` and today's
  table-holding `reservations`, in one `Promise.all` (since 2026-11-03 only `walkins`, and `walkin_fill`). Rows (`[data-wait-row="waiting|called"]`) in arrival order: the place in a round
  badge, the name, a Waiting / Called chip, the party, a live wait (amber at the quoted minutes, red 10 later). **Call next**
  (`[data-call-next]`) for the first one waiting, **Call** (`[data-call]`) on a row, then **Say again** (`[data-say-again]`), **Seat** (a
  table that fits, or "Seated · no table") and **No-show** / **Remove** (asked first). All through `setWalkin` → `walkin_set` (called =
  Pulse's Table ready, so the guest's /queue page alerts as before; seated; left) — offline it queues the same job. **Speech**
  (Web Speech, started inside the tap — iPad Safari needs that; never on its own), by the `df-lang` cookie: en-IN "Ravi, party of 4,
  your table is ready. Please come to the host stand."; ta-IN and hi-IN sentences (to be read by a native speaker); a device without
  speech still calls and says so in a toast. Refresh: `useLive(["walkins","dining_tables","orders"], 20000)`. The QR off: the list still
  shows under the off card. shots159: two guests joined by `queue_join`, Call next → Ravi `called` (headless WebKit has no voice).

- **Pulse: a waiting guest holds a table (0164, 2026-11-03 — the owner: "when I add a guest, a table for their party, only if one
  is free, else they wait till one frees; the list gets a table by itself, or I set one; and when I set a table and refresh, it is
  erased").**
  - **The erased table was 0131 never applied** (data-and-rls.md, *0164*): Seat wrote the walk-in as seated, but `table_pulse` saw no
    order and said Free, so after a refresh the table was Free again and the screen's `mine.sat` was gone. Now it stays *just seated*.
  - **Add** gives the guest the smallest free table that seats them, if there is one (not in use, not held, not being cleaned, not
    booked later today); the toast says "Asha added · T1 held". None free → "No table yet" on the card, and the database gives them one
    the moment one frees (an order paid or cancelled, a table cleaned, a booking cancelled, a guest seated elsewhere or gone), first
    come first served. The Pulse and Join by QR pages also call `walkin_fill()` on every load, for what frees by time alone.
  - **The card** shows the table as a green chip (`[data-walkin-table="T1"]`; `""` = No table yet; "told N min" hides once they
    have one). **Table** (`[data-set-table]`, 44px, every width — it was hidden on a phone; *Change* once set) opens the picker
    (`[data-seat-picker="hold"]`, "Table for N": free tables that fit and are not held for anyone else, theirs ringed green) — a tap
    sets the table through `walkin_hold` (offline: the `walkin_hold` job). Called with a table, the big move is **Seat at T1**
    (`[data-seat-walkin="T1"]`, one tap); called with none, **Seat now** opens the picker in seat mode (`[data-seat-picker="seat"]`).
  - **Every table**: a held table is not Free — it is under Reserved, `Held` with the guest's name and party (`[data-held]`), and the
    Add quote never offers it.
  - **Join by QR** (the owner: "the waiting list there doesn't need the table option and the no-show"): no Seat, no picker, no
    No-show — Call / Again and **Remove** (asked first). Call next calls the first guest whose table is held, else the first in line.
    The page no longer reads the floor (`table_pulse`, bookings); `useLive(["walkins"])`. **How guests use it** moved to the top, full
    width, above the code and the list (the owner's second picture).
  - The screen-reader "waiting N min" on a card is `suppressHydrationWarning`: rendered on the server, it differed from the browser's
    whenever a minute ticked over before hydration (React #418, seen once in five loads at 834px).
  - Probe `pulse164.mjs` (testing-and-gates.md).

## 2026-11-04 — Join by QR: "How guests use it" folds away; the code stands still, the list scrolls
- The owner: "How guests use it needs a hide option, and the QR section static with the waiting list on the right only scrollable."
- **Hide** (`[data-joinqr-how-hide]`, 44px, in the card's head) folds `[data-joinqr-how]` away on this device — a cookie,
  `df-joinqr-how=hidden`, read by `qr/page.tsx` (`howHidden`) so the server draws the page without it and nothing jumps. While it
  is hidden the page head carries **How it works** (`[data-joinqr-how-show]`) to bring it back and **Open Pulse** (the card held it).
- **From lg** the code card `[data-joinqr]` is `sticky top-24` (under the sticky top bar, as the folio's slip) and so is the
  waiting list; `WaitList fill` caps the list card at `100dvh − 7.5rem` (flex column): its head and *Call next* stay put and only
  the rows scroll (`[data-waitlist-scroll]`, `overscroll-contain`). Below lg one column, as before, and nothing scrolls inside.
  The waiting list under "Join by QR is off" does not take `fill`.

## 2026-12-17 — part-paid bills and the figures here (0238 — billing-and-invoices.md; no code change in Reports)

- *Day closes* reads `day_closes.cash / upi / card / other`: from 0238 they are the money **taken** that day, a part payment on
  the day it was taken. Every day closed before 0238 keeps its figures (the dry run found no payment taken on another day than
  its bill's paid day); `total_sales` is unchanged. The new `day_closes.unpaid` (the balance still due) is not shown yet.
- `report_extra`'s payments, the dishes and the staff figures count **paid** bills (by `paid_at`), so a part payment reaches
  them with its bill, on the day the bill is paid — the cash-up has it on the day it was taken. Left as built.

## 2026-12-27 — Pulse agrees with the floor (0249)

`table_pulse` read *seated* only from a walk-in or booking of the last 3 hours, so a table marked occupied any other way, or a merged party's, was Free here.
Now the table's mark decides (`lib/floor.ts` — orders-and-till.md, same date): occupied with no order = *just seated*, a merged party's table carries its
order's stage, **cleaning** is a stage of its own (about 10 min), and a table reserved by hand is under Reserved (`[data-marked]`). `free_now`, the seats
line and `quote_wait` count only tables a stranger could be given; `_walkin_free_tables` no longer hands a hand-reserved table to the queue.
