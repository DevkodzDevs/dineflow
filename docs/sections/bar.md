# Bar — bottles, pegs, liquor VAT and the bar's stock

**Routes** `/bar` · `/bar?tab=tabs` · `/bar?tab=count` · `/bar?tab=register` · `/bar?tab=setup` · the till's `/orders/new?tab=1` (a new bar tab)
**Files** `app/(app)/bar/page.tsx` · `BarClient.tsx` (tabs, Stock) · `BarCount.tsx` (the blind count) · `BarRegister.tsx` (the register) · `BarTabs.tsx` (the open tabs) · `BarSetup.tsx` (VAT, Measures, Happy hour, Add a brand) · `actions.ts` ·
`packages/shared/src/liquor.ts` (kinds, `bottlesLabel`, `validateMeasures`, `validateBrand`, `measureCost`, and for T4 `countedMl`, `validateCount`, `validateRegisterRange`, `seesBarGap`, `asRegister`; for T5 `TAB_NAME_MAX`, `validateTabName`, `isBarTab`, `seesBarMoney`) ·
`packages/shared/src/features.ts` (the `bar` add-on) · `components/shell/sections.ts` (the menu row)
**Reads** `orders` (open dine-in, no table) with `order_items` and `bills` for the Tabs tab · `ingredients` where `liquor_kind is not null` (0220), `restaurants.bar_measures` (0222), `restaurants.bar_vat_tin` (asked for the owner only)
**Writes** `bar_happy_hour_save` (0224, the happy hour) · `bar_setup_save`, `bar_add_brand` (both 0222; dry run `dry0222` 27/27 in one rolled-back transaction; applied live 2026-12-12 with 0220 and 0221) · `bar_count` (0223); reads `bar_register` (0223)

Built 2026-12-11 in worktree `bar-0220`, in seven tasks. **T1** measures (0220) and **T2** liquor VAT (0221) are in the commit
`ad97ce9`; **T3** (the Stock and Setup screens, the add-on, 0222's two RPCs) is committed `790aeab`; 0220–0222 are live since 2026-12-12.
**T4** (the blind closing count and the register, 0223) is described under *Count, Register and the blind rule* below.

## What it is

The owner's Bar (decisions.md, the two 2026-12-11 lines). A hotel with rooms or a club can hold a bar licence in Tamil Nadu, so
it is an **add-on, off by default, for any kind of property** (`bar` in `FEATURES`; Master control → Access → Add-ons, group
*Floor screens*; `default_features()` is untouched because `on: false`). The screen is for the floor that serves it, the stores
that buy for it, and the owner and managers who set it up.

**The owner's four decisions** (2026-12-11): (1) liquor pays state **VAT on top of the menu price**, the rate typed by the
owner, 0 until set; (2) food and drinks at one table are **one bill**, GST on the food and VAT on the liquor as separate
sections; (3) the bartender takes orders, **money is taken by the bar manager or a cashier**; (4) the closing count is
**blind** — the bartender counts, only the owner, managers and the bar manager see the gap in ml and ₹.

## The data (T1 and T2 — already in the code)

- **A bottle is a pantry line in ml.** `ingredients`: `unit` ml, `pack_qty` = the bottle's ml, `liquor_kind` (whisky, rum, vodka,
  gin, brandy, tequila, wine, beer, liqueur, other — `LIQUOR_KINDS`, the same list as the database's check), `pack_cost` = what
  one bottle costs. A measure costs `pack_cost × ml / pack_qty` with no per-ml rounding (`measureCost`: ₹2,000 for 750 ml is ₹80
  a 30 ml peg). Stock is `current_stock` in ml, kept by the ledger's trigger — the same column the Pantry reads.
- **A drink is a dish; a size is a measure.** `menu_variants.recipe_mult` says how many times the dish's recipe that size draws:
  a 30 ml recipe, 30 ml ×1, 60 ml ×2, the bottle ×25. `consume_recipe` and the stock block use it (menu.md, inventory.md).
- **Liquor VAT.** `menu_items.tax_class` is `gst` or `liquor`; `vat_rate` is the dish's own %, null = the property's
  `restaurants.bar_vat_rate`; `bar_vat_tin` is printed on a bill with liquor. A liquor line pays VAT, never GST
  (billing-and-invoices.md, tax-and-compliance.md).
- **Liquor to a room (0225, T7a).** A bill with liquor can be charged to a room: the liquor posts per VAT rate with its VAT row,
  the stay invoice shows it outside GST (front-desk.md, tax-and-compliance.md).
- **Credit notes (0226, T7b).** A refund on a bill with liquor takes back its share of the liquor and the VAT too
  (billing-and-invoices.md, tax-and-compliance.md).
- **Still refused**, in plain words: a bill with liquor VAT cannot be given a GST tax invoice (the printed bill is its record);
  liquor is not offered on the public site or the table-QR menu.

## How the screen works

`page.tsx` asks `seesFresh("bar", role, dept, features)` (the menu row's own rule — owner, manager, supervisors, cashier, waiter
and store; and for anyone but the owner and managers, only the teams service, stores, finance and management, so a chef or a
housekeeping supervisor is sent home with `?locked=bar`). The layout has already redirected a property without the add-on
(`FEATURE_ROUTES.bar`). The page reads the property's bottles, and for the owner and managers the saved measures; the owner
alone also the TIN.

**Stock (everyone who sees the page).** Every active liquor bottle: brand, kind, bottle size, and what is on the shelf as
**"12 bottles + 450 ml"** (`bottlesLabel`; "Empty" at 0, plain ml when oversold or when there is no bottle size). The owner and
managers also get each line's **value at cost** and a total (`measureCost(pack_cost, pack_qty, stock)`, else the pantry's
`cost_per_unit`; a bottle with neither is "no bottle cost" and left out of the total, with a line saying how many). A **total row**
closes the list; kind chips filter it when there is more than one kind. Wide screens show columns, a phone a two-line card.
With no bottles: *No bottles yet* and, for the owner and managers, a button to Setup. The tab bar (Stock · Count · Register · Setup) shows when there is more
than one tab, which is always since Count is for everyone; `?tab=count|register|setup` opens that tab.

**Setup (owner and manager).** Three cards, each saves on its own:
- **VAT on liquor** — Bar VAT % and VAT TIN. **Only the owner edits.** A manager sees the rate and a line saying the owner sets
  it; the page asks for the TIN only for the owner. (The TIN itself is not secret: it is printed on every bill with liquor,
  and 0221 grants SELECT on it to every signed-in person; only the owner may change it — the guard and `bar_setup_save`.) The TIN is sent only when changed; blank clears it.
- **Measures** — the pour sizes, name + ml, 1–8 rows, default 30 ml and 60 ml.
- **Add a brand** — name, kind, bottle size (chips 180/375/750/1000 ml, or typed), bottle cost, VAT % for this brand, opening
  bottles, and a price for each measure plus **Full bottle** (its ml follows the bottle size). A blank price skips that size;
  a size bigger than the bottle is greyed out. With a bottle cost each size shows its **pour cost**, and with a VAT rate the
  price with VAT. Prices are the menu price **before** VAT. After saving: a green line, the Stock tab refreshed (the action
  revalidates `/bar`), and **Open it in Menu** (`/menu`).

**The RPCs** (0222 — written by the migration, not by this task):
- `bar_setup_save(p_vat_rate numeric, p_vat_tin text, p_measures jsonb) returns jsonb` → `{bar_vat_rate, bar_measures,
  category_id}`. A null argument means *unchanged*; the screen passes null for the VAT fields from a manager and for whichever
  card did not save. It also creates the **Bar** category and station.
- `bar_add_brand(p jsonb) returns uuid` with `p = {name, kind, bottle_ml, bottle_cost?, vat_rate?, opening_bottles?,
  sizes: [{name, ml, price}]}` — the dish's id.

**Validation twice.** `validateMeasures` / `validateBrand` in `liquor.ts` run in the browser and again in `actions.ts` (the
database holds the same rules): measures 1–8, a name of 1–20 characters unique ignoring case, ml > 0 and ≤ 3,000; a brand's name 1–80,
bottle > 0 and ≤ 5,000 ml, 1–8 sizes none bigger than the bottle, no price below 0. The database's plain-English refusals are
shown inline as they come.

## Count, Register and the blind rule (T4, 0223)

**Count tab (everyone who can open /bar).** One row per active bottle: brand, kind, bottle size, two boxes — **full bottles** and **ml in
the open bottle** (a bottle with no size has only the ml box). `countedMl` = bottles × bottle ml + ml. A row left blank is not sent; at least
one row must be filled; an optional note (≤ 200). Saving calls `barCount` → `bar_count(p_counts, p_note)`, which sets each counted bottle's
stock to the count and returns `{count_id, counted}` — and, **only to the owner, a manager or a person whose position is `bar_manager`**,
also `{short_lines, gap_ml, gap_value}` (signed, negative = missing). Everyone else sees only *Count saved — N bottles counted.* The tab
never shows current stock, expected stock or the gap to a counter.

**The blind rule.** `seesGap` = role owner or manager, or `profile.position === 'bar_manager'` (decided in `page.tsx` by `seesBarGap`).
For anyone else the **Stock tab hides the quantity** (the "In stock" column, the line on a phone, the litres total), and `page.tsx` does not
even send `current_stock` (it is zeroed before it reaches the client); brand, kind and bottle size stay. Value at cost stays owner and
manager. `barCount` also strips the gap from its answer for a non-gap person. **Known limit:** `ingredients.current_stock` is still readable
through the API by staff (RLS on the pantry is unchanged), so the blindness is on the screens, not in the database.

**Register tab (gap people only; the tab does not exist for others).** From / To dates (default today, `todayIST`; at most 93 days, checked in
the browser by `validateRegisterRange` and again in `barRegister`) → `bar_register(p_from, p_to)`. Three sections: **Bottles** (opening,
received, sold, wasted, count gap, other, closing per bottle as "2 bottles + 450 ml" — ml for negatives and for the signed gap/other columns —
and a totals row in ml), **Sold by measure** (dish, size, qty, ml, amount, VAT, totals; money keeps paise), **Counts** (time in IST, who, lines,
short lines, gap ml and ₹; each opens to its lines: expected, counted, gap ml, gap ₹). Wide screens show columns (the bottles table from 1024
px), a phone stacked cards.

**The RPCs (0223).** `bar_count(p_counts jsonb, p_note text) returns jsonb`: counts = `[{ingredient_id, counted_ml}]`, 1–300 bottles, each
once, `counted_ml ≥ 0`; refusals are plain English ("Only the bar's team counts the bottles.", "A bottle is counted once in a count.", "The Bar
add-on is off…") and shown as they come. `bar_register(p_from date, p_to date) returns jsonb`: owner, manager or bar manager only (others get
42501 "The register is for the owner, managers and the bar manager."), IST business days, ≤ 93; returns `{from, to, bottles, measures, counts}`.
`actions.ts` maps PGRST202 / 42883 / "could not find the function" to *The Bar needs a database update that has not been applied yet.* until
0223 is applied. `barCount` revalidates `/bar` and `/inventory`.

## Tabs (T5, no migration)

**What a tab is.** A guest sits at the bar counter with no table. The bartender opens a running tab under the guest's name and adds
drinks through the evening; at the end the bar manager or a cashier bills it and takes the money (the owner's decision: money is never
taken by the bartender). In data a tab is an `orders` row with `type = 'dine_in'`, `table_id is null`, `status = 'open'` and `customer_name`
set — nothing was added to the database: `place_order` already takes a null table for dine-in and stores `p_customer`, `order_add_items`
works with no table and refuses once a bill exists, `generate_bill` / `settle_bill` never needed a table. `isBarTab` in `liquor.ts` says it.

**Open a tab.** *Open a tab* on the Tabs tab goes to `/orders/new?tab=1`. `orders/new/page.tsx` honours it only while the `bar` add-on is on
(`featureOn`) and never with `add=` (adding to an order is a different thing); it then passes `barTab` to the till and ignores `table`/`type`.
In the till (orders-and-till.md) the type tiles and the table picker are gone, a required **Guest name on the tab** and an optional phone sit
in their place (44px), the title reads `Bar tab · <name>`, and *Send* without a name answers "Type the guest's name for the tab."
(`validateTabName`: name ≤ 60, phone 6–15 digits). The order goes through the ordinary `placeOrder` with table null and `customer` = name and phone,
and the till then does what it always does after placing — opens `/orders/<id>`.

**The Tabs tab (everyone who can open /bar).** One card per open tab, newest first (≤ 200): the guest's name, "#no · opened HH:MM" (`fmtTime`,
IST), the phone **only for owner, manager, cashier or the bar manager** (`seesBarMoney`; `page.tsx` does not send it to anyone else), the number
of drinks (sum of `qty`, cancelled lines left out) and the running amount **before tax** (`qty × price_snapshot`, paise kept). An unpaid bill shows
*Bill made — unpaid*; a part-paid one (0238, 2026-12-17 — billing-and-invoices.md) *Part paid ₹X · balance ₹Y* (`page.tsx` reads the bill's total
and payments: `paidSoFar` / `balanceDue`), and the tab stays open until the balance is paid. Buttons: **Add drinks** → `/orders/new?add=<id>` (hidden once a bill exists — `order_add_items` refuses then) and, only for
`seesBarMoney`, **Bill** → `/orders/<id>` (whose own Bill button goes to `/billing/<id>`). Empty: *No open tabs*. When adding to a tab the till's
title reads `Bar tab · <name>` instead of "Pick a table" (`AddTo` now carries `customer_name`).

**Bar manager and the bill.** `orders/[id]/page.tsx` showed *Bill* only for owner, manager and cashier; it now also shows for a profile whose position
is `bar_manager` (a supervisor). Checked: `positionAccess` gives the bar manager `billing`; `/billing/[orderId]` has no role check in the page or its
actions; `generate_bill` and `settle_bill` (0200/0221) refuse only chef, store, housekeeping and employee — a supervisor passes. The Orders floor shows
a tab among the loose cards as **Bar tab · name**; the order page's title says *Bar tab* — both only while the Bar add-on is on (a Manual bill's "Eat here" order is also dine-in with no table: without the add-on, and once billed, it reads *Eat here*; it used to fall through to "Delivery").

**Known limit.** The database (pre-existing, not changed here) lets a waiter call `generate_bill` / `settle_bill`; only the screens keep the
bartender from money (no Bill button, no phone). A tab opened at the till by someone with no `bar` add-on cannot happen from the screen, but a typed
`?tab=1` is simply ignored without it.


## Happy hour (T6, 0224)

Setup → **Happy hour** (owner or manager; `HappyCard` in `BarSetup.tsx`): a switch, seven day chips (44 px), From, To and % off liquor, a status line
(*On now — 50 % off liquor until 19:00* / *Next: Fri 22:00* / *Off*, read after mount and each minute) and a footnote. Save → `saveHappyHour` →
`bar_happy_hour_save` (owner or manager, Bar add-on on; its plain-English errors are shown as they come, and `validateHappyHour` in `liquor.ts` says the
same words first); switching it off keeps the window. It revalidates `/bar` and `/orders/new`. The setting is `restaurants.bar_happy_hour`
`{on, days[1..7 Mon..Sun], from "HH:MM", to, pct 1–90}`, read from the session bundle (`"bar_happy_hour" in session.restaurant`); before 0224 the card shows
*needs the database update* and its fields are off.

- **One window a week, India time.** `from` is inclusive, `to` exclusive. If `to` is before `from` the window runs past midnight: the evening belongs to a ticked
  day, the small hours (before `to`) to the day *before* — days [Fri], 22:00→01:00 is Fri 22:00 to Sat 01:00. `happyHourPct(h, at)` in `liquor.ts` mirrors
  the SQL `_happy_hour_pct` exactly (0 when off, unreadable, `from = to`, or % outside 1–90); `liquor.test.ts` pins the edges.
- **Liquor only, and it is the real price.** A BEFORE INSERT trigger stores a liquor line (`vat_rate` set) inserted in the window at the lower price in
  `price_snapshot` and keeps the menu price in `order_items.list_price`. The bill, VAT, register and reports all see the charged price; no bill discount.
  A typed (manual) line keeps its typed price. The till shows the same price before it sends (orders-and-till.md).
- **Which moment.** An order made in the same transaction is priced at the time it was taken (so an order queued offline gets the window it was taken in);
  an *Add items* on an open order is priced when it is inserted — an offline *Add items* synced later is priced at sync time.
- **The receipt prints the price charged.** The print paths are unchanged; only the bill screen and the order page show *Happy hour* and the list price.
- **Files:** `BarSetup.tsx` (the card), `actions.ts` (`saveHappyHour`), `page.tsx` (`happy`, `happyReady`), `components/OptionChooser.tsx` (`happyPct`),
  `orders/new/PosClient.tsx`, `billing/[orderId]/BillClient.tsx`, `orders/[id]/OrderDetail.tsx`.

## Who sees what

| | Stock (quantity) | Value at cost | Count | Register | Setup | VAT rate / TIN | Tabs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Owner | yes | yes | yes, sees the gap | yes | yes | edits both | open, add, phone, Bill |
| Manager | yes | yes | yes, sees the gap | yes | yes | sees the rate; never the TIN | open, add, phone, Bill |
| Bar manager (position) | yes | no | yes, sees the gap | yes | no | no | open, add, phone, Bill |
| Cashier | no (brand, kind, size only) | no | yes, blind | no | no | no | open, add, phone, Bill |
| Supervisor, waiter, store of the teams above | no (brand, kind, size only) | no | yes, blind | no | no | no | open, add; no phone, no Bill |
| Chef, housekeeping, anyone outside those teams | no row, `?locked=bar` | | | | | | |

## Until 0222 and 0223 are live (the screen still opens)

Code and migrations ship in either order. Before 0220 the read of `liquor_kind` fails: Stock says *The Bar needs a database
update that has not been applied yet*. Before 0221 (`"bar_vat_rate" in session.restaurant` is false) the VAT card says the
setting needs the update and its fields are off. Before 0222 `restaurants.bar_measures` cannot be read: Setup shows the default
30 ml and 60 ml with a quiet note that saving needs the update; saving anything, or adding a brand, answers **"The Bar needs a
database update that has not been applied yet."** (`actions.ts` maps PGRST202 / 42883 / "could not find the function").

## Done (T1–T7)

All seven tasks are done: measures, liquor VAT, the add-on and Setup, the blind count and register, bar tabs, happy hour,
liquor to a room (0225) and the credit note's VAT (0226). What is left is in launch.md B19.

## Before you edit

- Never select `restaurants.bar_vat_tin` for anyone but the owner — the query fails for the whole row.
- `actions.ts` is `"use server"`: it may export async functions only, so the "needs the update" text is a local constant.
- A server component cannot hand a Lucide icon to the client: `BarClient` imports its own.
- Do not add `router.refresh()` after an action: they `revalidatePath` `/bar`, `/menu`, `/inventory` and `/settings` already.
- The menu row, the page guard and the add-on are three places for one rule (`sections.ts` `FRESH`, `seesFresh`, `FEATURE_ROUTES`);
  `features.test.ts` pins all three.
- The *Full bottle* size is added by the screen unless a measure already has that name; sizes are 8 at most, so a property with
  8 measures leaves one blank when it prices a brand.

## Verify

```
pnpm lint && pnpm typecheck && pnpm test    # features.test.ts (the add-on), liquor.test.ts (bottlesLabel, validators)
```
Browser: `/bar` as owner, manager and a waiter at 1920, 1440, 1194, 834 and 412, in the four themes, with and without 0220–0222
(the fallbacks above); a property without the add-on opening `/bar` lands home with `?locked=bar`.

## See also

[menu.md](menu.md) (Uses ×, GST or Liquor per dish) · [inventory.md](inventory.md) (the bottle's pantry line) ·
[settings.md](settings.md) (Bar VAT % and TIN) · [billing-and-invoices.md](billing-and-invoices.md) · [data-and-rls.md](data-and-rls.md)
