# Bar — bottles, pegs, liquor VAT and the bar's stock

**Routes** `/bar` · `/bar?tab=setup`
**Files** `app/(app)/bar/page.tsx` · `BarClient.tsx` (tabs, Stock) · `BarSetup.tsx` (VAT, Measures, Add a brand) · `actions.ts` ·
`packages/shared/src/liquor.ts` (kinds, `bottlesLabel`, `validateMeasures`, `validateBrand`, `measureCost`) ·
`packages/shared/src/features.ts` (the `bar` add-on) · `components/shell/sections.ts` (the menu row)
**Reads** `ingredients` where `liquor_kind is not null` (0220), `restaurants.bar_measures` (0222), `restaurants.bar_vat_tin` (asked for the owner only)
**Writes** `bar_setup_save`, `bar_add_brand` (both 0222; dry run `dry0222` 27/27 in one rolled-back transaction; applied live 2026-12-12 with 0220 and 0221)

Built 2026-12-11 in worktree `bar-0220`, in seven tasks. **T1** measures (0220) and **T2** liquor VAT (0221) are in the commit
`ad97ce9`; **T3** (this screen, the add-on, 0222's two RPCs) is the one this note first covers. **None of it is live** until
0220–0222 are applied.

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
- **The first version refuses**, in plain words: a bill with liquor VAT cannot be charged to a room, refunded by credit note or
  given a GST tax invoice; liquor is not offered on the public site or the table-QR menu. Room posting and the credit note's VAT
  share are T7.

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
With no bottles: *No bottles yet* and, for the owner and managers, a button to Setup. The tab bar shows only when there is more
than one tab (Setup is for the owner and managers), and Today, Count and Register arrive with T4/T5.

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

## Who sees what

| | Stock | Value at cost | Setup | VAT rate / TIN |
| --- | --- | --- | --- | --- |
| Owner | yes | yes | yes | edits both |
| Manager | yes | yes | yes | sees the rate; never the TIN |
| Supervisor, cashier, waiter, store of the teams above | yes | no | no | no |
| Chef, housekeeping, anyone outside those teams | no row, `?locked=bar` | | | |

## Until 0222 is live (the screen still opens)

Code and migrations ship in either order. Before 0220 the read of `liquor_kind` fails: Stock says *The Bar needs a database
update that has not been applied yet*. Before 0221 (`"bar_vat_rate" in session.restaurant` is false) the VAT card says the
setting needs the update and its fields are off. Before 0222 `restaurants.bar_measures` cannot be read: Setup shows the default
30 ml and 60 ml with a quiet note that saving needs the update; saving anything, or adding a brand, answers **"The Bar needs a
database update that has not been applied yet."** (`actions.ts` maps PGRST202 / 42883 / "could not find the function").

## To come (T4–T7)

T4–T5: the bar's register (what was sold, by measure), the **blind closing count** and the **variance** in ml and ₹ — Today, Count
and Register tabs. T6: **bar tabs** and **happy hour**. T7: **liquor to a room** (posting to a folio) and the **credit note's VAT**.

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
