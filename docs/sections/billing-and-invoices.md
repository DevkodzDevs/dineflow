# Billing and invoices

**Routes** `/billing` · `/billing/[orderId]` · `/invoices` · `/invoices/[id]`
**Files** `app/(app)/billing/page.tsx` · `DayClose.tsx` · `[orderId]/BillClient.tsx` ·
`app/(app)/invoices/InvoicesClient.tsx` · `[id]/InvoiceView.tsx` · both `actions.ts` · `lib/einvoice.ts` · `components/einvoice/EInvoice.tsx`
**Reads** `billing_board(p_from)` (0217: /billing in one request), `bills`, `orders`, `bookings`, `day_closes`, `invoices`
**Writes** `generate_bill`, `settle_bill`, `take_part_payment` (0238), `close_day`, `shift_close`, `shift_expected`,
`coupon_check`, `customer_lookup`, `generate_dining_invoice`, `generate_stay_invoice`, `void_bill` (0087)

## What it is

Money leaving the building. `/billing` turns an open ticket into a bill, takes payment, and closes
the shift and the day. `/invoices` is the GST tax invoice — a different document with legal
requirements, generated from a bill or a stay.

## How it works

**Bill → payment → settle.** `generate_bill` freezes the ticket into a `bills` row with its own
numbering and its GST breakdown. `settle_bill` records one or more payments (`cash`, `card`, `upi`…)
against it. **A bill can be part-paid (0238, 2026-12-17).** *Take part payment* (`take_part_payment`) records money that
leaves a balance: the bill stays `unpaid`, its table stays occupied, and every list of unpaid bills shows *Part paid* and the
balance. `settle_bill` counts the payments already on the bill, so the payments in the call need cover only the **balance**;
the one that covers it settles the bill exactly as before (paid, table freed, points earned, receipt). The till's "Split" is
still several methods on one settlement. Before 0238 `settle_bill` (0077) refused unless one call covered the whole total.
The section at the end has the rules.

**The maths lives in `@dineflow/shared/billing.ts`**, not in the screen, because the mobile app and
the printed receipt must agree with it to the paisa.

**GST** is per-property and per-thing: `gst_rate` for dining, `room_gst_rate` /
`room_gst_rate_high` / `room_gst_threshold` for rooms (India's slab rule), `facility_gst_rate` for
facilities. `service_charge_pct` is separate and is not a tax.

**Shift and day close.** `shift_expected` says what the drawer should hold; `shift_close` records
what it actually held and the difference — since 0087 against `cash_drawer` = cash sales + cash in −
cash out (Cash & controls records the in/out), so a float top-up no longer reads as "over". `close_day`
writes the day's row for the reports; **it does not lock anything** — it is an upsert that can be run
again, and nothing refuses a change to a closed day. Monthly sealing is `business_periods` (`proof`).
0087 also fixed its `total_sales`: it joined bills to payments and summed the bill once per payment,
so a bill paid half cash / half UPI counted twice. Since 0238 its cash / UPI / card / other are the money **taken that day**
(a part payment on the day it was taken, the balance on the day the bill was paid), `day_closes.unpaid` is the balance still
due on unpaid bills, and `total_sales` is as before (the totals of the bills paid that day).

**Invoices** are a separate, numbered series. `/invoices` has a month strip with a bar per month and
a reading pane beside the list; on a phone that pane becomes a sheet.

## Before you edit

- **An unpaid bill can have money on it (0238, 2026-12-17).** What an unpaid bill still owes is `total − sum(payments)`
  (`balanceDue` in `@dineflow/shared`, the same sum in SQL), not `total`. Anything that shows or charges an unpaid bill's
  amount — a list, a QR, the pay link, the gateway, the offline queue — takes the balance; anything that counts money taken
  counts payments by `created_at`, whatever the bill's status. Never word an error "already paid" in a path the offline
  queue replays: the outbox reads it as *landed* and drops the job.
- **A bill can carry VAT (0221, 2026-12-11 — the Bar).** A liquor line (`order_items.vat_rate` set) is outside GST:
  `bills.vat_base / vat / vat_lines` hold its part, and `bills.total` includes the VAT. Anything that reads `total` (or
  `subtotal − discount + service`) as GST sales must take `vat_base` / `vat` out, as `gst_summary`, GSTR-1, Tally and
  `report_extra` now do. A bill with no liquor is exactly as before. The section at the end has the rules.
- **UPI that marks the bill paid by itself (0178, 2026-11-09).** With Razorpay connected (Settings → Payments / Connections) the
  bill screen's *Scan to pay* code is a **dynamic UPI QR Razorpay issues for exactly the UPI amount** — `POST
  /api/pay/<token>/qr` (service role; `single_use`, `fixed_amount`, closes itself after 2 h; remembered on the bill as
  `pay_qr_id / pay_qr_url / pay_qr_amount`, 0178) — and the pill reads *UPI · settles by itself*. The guest pays, Razorpay sends
  **`qr_code.credited`** to `/api/webhooks/razorpay`, `lib/payqr.ts` `qrCredit()` checks the code is the one issued for this
  bill and captured in full → `pay_link_settle` (the card path); a part payment (a split) becomes the guest's *I've paid* note
  instead. `useLive(["bills"])` flips the screen to Paid. The amount on this screen changing re-issues the code (the route
  closes the old one); *Mark paid* at the counter sends `DELETE` so the code cannot be paid as well; a 404 (no gateway, or no
  service role on the server) keeps the plain `upi://pay` code exactly as before. **The owner must subscribe the webhook to
  `qr_code.credited` as well as `payment.captured`** — Settings and Connections say so. `payqr.test.ts` (5) covers the decision.
- **The on-screen receipt reads two add-ons (0175, 2026-11-09).** `Receipt.tsx` asks `useFeature`: *Receipt extras*
  (`receipt-extras`, on by default) draws the amount in words, the barcode and "goods once sold are not returnable"; *White
  label* (`white-label`, off by default — a paid thing the master switches) removes "Powered by DineFlow". Outside the
  `(app)` layout there is no provider and nothing is switched off. The thermal builder (`escpos.ts`) never printed these.
- **Billing keeps its own design** (owner, 2026-10-15): when the other Dining screens moved to Simple Service
  (see [design-system.md](design-system.md)), Billing was built that way too and then put back exactly as it
  was, at the owner's request — the list with Ready to bill and Today's bills, and the bill page with Discount /
  Guest, Generate bill, Take payment and the counter printer beside it. Do not move it to the `.svc-*` pieces
  without asking. One change since, also asked for: **the coupon field** (`data-coupon`) has the ticket inside the
  box like a search field's glass and Apply at the box's own height; an applied coupon is a green card with the
  code, what it takes off and a cross (`data-coupon-applied`) — it was a loose 14px icon beside a bare box. Generate bill and Mark paid carry `data-kbd-primary` (Ctrl Enter, `Keys.tsx`).

- **Generate bill, Mark paid and Void do not call `router.refresh()`** (2026-10-13). Their actions revalidate, and an action that
  revalidates answers with the re-rendered page — the refresh rendered it a second time. Don't add one back;
  see shell-and-nav.md (speed). `actcheck.mjs`.
- **A dining invoice is its bill, line for line** (0100, 2026-10-13). Each dish carries `taxable` — its share
  of the bill's value after the discount — and the service charge and the on-time fee are lines of their own;
  the lines' tax equals the bill's CGST + SGST to the paisa (the rounding goes on the largest line). The header
  adds up: (dishes + service charge + fee) − (discount + a waived meal) + CGST + SGST + round-off = total. It
  used to list dishes at full price with tax on that, and leave out the service charge and fee: 19 of 36 live
  invoices disagreed with themselves. A bill that collected no GST shows no rate. Older invoices have no
  `taxable`; InvoiceView falls back to the amount.
- **The GST summary on an invoice** groups by rate *and SAC* from each line's `taxable` (InvoiceView), so a
  stay shows its room (996311), meals (996331) and extras (999721) apart.
- **The printed bill shows what it charged** — the service charge and the on-time promise (fee, or a meal
  waived) on the HTML print, the ESC/POS print and the screen receipt; the bill's own date (a reprint used to
  print the reprint's time) and its number as the screen shows it (`BILL-0012`). The receipt's tax summary uses
  the bill's tax base and amounts: with a service charge it used to print a 19.8% "rate".
- **The number series cannot be reset**: `counters` is written only by `next_number` (no direct writes for any
  API role), and `bills (restaurant_id, bill_no)` and `invoices (restaurant_id, invoice_no)` are unique.
- **generate_bill refuses a negative discount** or one above 100% (a negative one was a hidden surcharge, and
  taxed); **settle_bill refuses a voided bill** (a payment queued offline could revive it).
- **The invoice's bill-to GSTIN is checked** (`GSTIN_RE` in `lib/wrote.ts`: 15 characters, state + PAN + entity
  + Z + check) and upper-cased; a failed save says so instead of closing the form.
- Not done (see the money review in the 2026-10-13 report): staff can still write `order_items` prices and
  quantities, `orders.status`, `bookings.rate`, `booking_charges`, `customers.points` and `shift_closes`
  directly. *(Done 2026-10-29, 0146: 9(5), a rate per dish, the service-charge switch, credit notes — below; and 0150: the
  direct writes are fenced — "Money changes only through the till", below.)*
- **Scan to pay is one card, and its QR follows the payment method** (`[data-scan-pay]`, `data-mode`,
  2026-10-13). With UPI among the rows and a UPI ID set (Settings → Payments, `restaurants.upi_vpa` /
  `upi_payee`), the QR is a `upi://pay` request for exactly the UPI amount — the whole bill, or the
  UPI part of a split ("UPI part of ₹…"), redrawn as the rows change (`upiUri` / `validVpa` in
  `lib/upi.ts`, the same link format the guest's `/pay` page builds; 4 unit tests). With card or cash
  chosen, or no UPI ID, it is the bill link (`/pay/<token>`), which opens the bill on the guest's
  phone with UPI and card; UPI chosen without an ID says where to add one. The QR is a 216px white
  tile with the amount in large type under it; the link's Open / Copy link / WhatsApp sit in a footer
  strip. The Take payment card carries no QR of its own: Scan to pay is the only place a code is drawn (the first
  version drew the UPI QR inside Take payment and the link card below it). Probe: `scan.mjs` (11,
  on a real unpaid bill: the amount in the QR, a split, Full cash, back to UPI; nothing is paid).
- **Split between UPI payers: one code each (2026-12-27).** ÷2 of ₹360 used to draw one code for ₹360, because every UPI row was
  added back together. Now two or more UPI rows with an amount are *shares* (`upiShares` in `lib/upi.ts`, tested): the card
  (`[data-shares]`, `[data-share]`, `[data-share-amount]`) shows a code per row for that row's own amount, note "BILL-0042 1/2 …",
  stacked so a camera sees one at a time, and drawn at four times its size (`<QR sharp>`), so a 148px code stays crisp on a
  dense screen. One UPI row (alone, or beside cash or card) is the single code as before.
  With Razorpay connected too, the shares use the plain UPI ID codes and the bill's one gateway code is **closed** (`DELETE`),
  or the whole sum could be paid as well; `dyn` is dropped only once the route says it closed. With Razorpay and **no** UPI ID
  there is one code per bill (0178), so the shares are picked one at a time (`[data-share-pick]`), asked for again on each
  pick because equal shares would otherwise show a used code. A share paid by UPI never settles the bill: the counter checks
  it arrived and presses Mark paid, or Take part payment for one share.


- **Invoices' figures come from `invoice_summary` (0089)**, not from the rows on screen: *Invoiced*,
  *GST collected*, *Stay invoices*, *Outstanding* and the six-month strip are counted by the database
  over the whole window. The list itself is the latest **300** (`SHOWN`); past that a footnote
  (`[data-shown]`) says "Showing the latest 300 of N — the totals above count all N". Summing the
  rows in the page was wrong past PostgREST's 1000-row cap.


- **Never recompute a settled bill.** The GST breakdown on a `bills` row is the legal record of what
  was charged. If a rate changes, it changes for the next bill.
- **Do not invent invoice numbers in the client.** The series is allocated server-side; a gap or a
  duplicate is a compliance problem, not a display bug.
- **The invoices suite is time-dependent.** Demo invoices age out of the default 30-day window; pin
  the suite to `?days=365` rather than "fixing" the screen.
- **A refund is not a negative bill** — check how the existing flow records it before adding one.

## Verify

```
node design-test.mjs     # invoices: month strip + bars, row click fills the pane, totals,
                         # subtotal/GST/total/owed, the next row swaps the pane, the phone sheet
pnpm --filter @dineflow/web test
```

## See also

[orders-and-till.md](orders-and-till.md) · [tax-and-compliance.md](tax-and-compliance.md) ·
[reports-and-forecast.md](reports-and-forecast.md)

- **Printed bills and KOTs escape every value** (`lib/print/html.ts`, `e()`): item names, notes and
  the guest's name reach them from public storefront orders, and the browser-print fallback writes the
  HTML into a same-origin window — unescaped, a note could run script with the staff member's
  session. The pay QR must be an image `data:` URL. Tested in `lib/security.test.ts`.
- **Direct bill/invoice edits are fenced in the database (0084, tightened 0087)**: a bill cannot be
  changed directly at all now — a void goes through `void_bill(p_bill, p_reason)`, which checks the role
  (owner/manager/supervisor/cashier), insists on a reason, puts the name on the bill and the order back
  to `open`, and leaves a `bill.void` row in the audit trail. The invoice's bill-to fields remain the
  one direct update. The "Void & edit" link opens a `ReasonDialog`. See
  [controls-and-intelligence.md](controls-and-intelligence.md).
- **`PrinterOutput` (the machine the bill comes out of) takes `fit`** (2026-10-13, for the folio).
  With `fit` its sides narrow from 22px to 8px to the width of the box it sits in, so a narrow column
  keeps the paper whole. The bill does not pass it: its column is 400px. The machine body and the
  shadow it casts on the paper are `no-print`, so a page print is the paper only.
- **Cash settles pop the drawer** (`openDrawer()` in `usePrinter.ts`): every bill printer with the
  "kick the drawer" switch gets ESC p after the receipt. The switch had been saved since 0004 and read
  by nothing.

- **Invoiced by month is a column chart with a readout** (`MonthStrip` in `InvoicesClient.tsx`, every
  width): one series, one hue — bars from a common baseline, the chosen month solid tint and the rest
  32% tint, empty months a 3px stub — and the chosen month's total, invoice count and change on the
  month before in a readout above. It opens on the latest month with invoices; tap, hover or focus a
  bar to read another. No number on every bar; a `sr-only` table carries all six for a screen reader.
  The bar buttons strip the global button chrome (`!border-0 !bg-transparent !p-0`) — without it each
  column drew a heavy rounded box. It used to be a 3×2 grid of thin bars with twelve figures.
- **An invoice's detail (`Detail`, the pane beside the list from 1280 and the dialog below it)** reads
  like an invoice: a headline block washed green when settled or red when not — the number, the
  kind, "Paid in full" or "₹X due", the total in 34px, the issue date and property; then who it is
  billed to (the phone is a tap-to-call link); the charges as a receipt list (description, qty ×
  rate · GST, amount); the sums in order (subtotal, discount, GST with its CGST/SGST split, total,
  paid, balance); and **Open invoice / Print as real buttons** (`btn-filled`, `btn-gray`). Open
  invoice was `btn btn-primary`, a class this app does not have, and rendered as plain text. The
  pane sticks at 92px, under the floating top bar. Probe: `invdlg.mjs`; `design-test`'s invoice
  checks predate this and the month chart (they read a hidden month table as invoice rows).
- **On a phone the filters are two segmented rows** (`sm:hidden`): All · Stay · Dining, and 7 days ·
  30 days · 90 days · 1 yr, each one row, 44px. sm and up keep the chips. Probe: `inv.mjs` (20 checks
  over five widths, with the order header).
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

- **The counter, redrawn** (2026-10-24, the owner: "pro-level billing, ultra modern, and who billed — from the login"). The
  "keeps its own design" note above is superseded by this request. `page.tsx` fetches, `BillingBoard.tsx` draws: who is at the
  counter (the login) and how many payments they took today; six figures (sales, average bill, unpaid, cash, UPI, card with its
  share) and the payment mix as one bar; **Ready to bill** — filter by kind (Dine in / Parcel / Delivery), oldest or biggest first,
  the wait amber at 45 min and red at 90; **Today's bills** — search (bill, order, table, name), filter by state, each row with its
  payment methods and "Billed by <name> · paid to <name>". The bill: "Billed by" and "At the counter" chips, **Split evenly ÷2 ÷3
  ÷4** (the last share takes the odd paise), **Cash given** keys (Exact / ₹100 / ₹200 / ₹500 / ₹2000) and the change to return,
  large. Who took each payment is `payments.received_by` (0139, defaulting to the signed-in person).
- **No invoices yet** (2026-10-24) is `Empty`'s sm+ form — the invoice icon, blue (design-system.md). The phone is unchanged.
- **Invoices: Cards · Table (2026-10-25, the app's ViewSwitch, `[data-view-switch=invoices]`).** The 620px table scrolled a
  phone sideways. Cards below md (`[data-invoice-card]`): the number, kind and date, the guest, the total and status, what
  is still due in red. The detail pane beside the list from xl is unchanged. `df-view:invoices`.
## Stage 1 money (2026-10-29, 0146 / 0147 — the owner: "the money errors first, carefully")

- **One tax sum: `bill_tax(groups, base, collect)`.** The dishes' value per rate (`[{rate, amount}]`) and everything taxed
  (the dishes after the discount + service charge + on-time fee + packing & delivery) → the base shared out by value, the
  largest rate takes the paise, each part taxed at its rate (half CGST, half SGST). `generate_bill` and `dine_order` (the
  guest's quote) both call it; `@dineflow/shared` `billTax` / `computeBill` is the same sum line for line for the preview,
  and `r2` now rounds as Postgres does (half away from zero — 2.475 → 2.48; the plain float sum gave 2.47). With one rate
  it is exactly the old sum (400 bases × 4 rates, 0 differences). `lib/billing.test.ts` (8) is pinned to the database's
  own answers.
- **A GST rate and an HSN per dish.** `menu_items.gst_rate` (0, 5, 12, 18, 28, 40; null = the property's) and `hsn`
  (4–8 digits; null = SAC 996331), set in the dish editor (`[data-dish-tax]`). `order_item_tax` (BEFORE INSERT on
  order_items) copies them onto the line from the dish, whoever writes the line, and keeps them — a hand-set rate is
  ignored, a menu change never touches an order already taken. `bills.tax_lines` (`[{rate, base, cgst, sgst}]`) is the
  tax per rate as charged; the receipt, the thermal and the browser print show a per-rate table when there are several.
  The tax invoice puts each dish at its own rate and code; the service charge, fee and packing become one line a rate
  ("Service charge & charges") when the rates differ, and the lines still equal the bill to the paisa.
- **Not IGST.** A restaurant's or hotel's place of supply is the property (IGST Act s.12(2)/(3)), so its bill is CGST + SGST
  whoever the buyer is. Building IGST (the plan's item 3) would have made wrong invoices; only HSN/SAC was built.
- **A QR / website order's money reaches the bill** (the owner's T3: quoted ₹132 with 10% off, billed ₹147).
  `accept_online_order_for` adds the online order's `raw.discount` and `raw.fee` to `orders.discount_amount` /
  `extra_charges` (website channel only — an aggregator's figures are its own), and `offer_title`; a second round adds
  to them. `generate_bill` takes `discount_amount` off with the rest and charges `extra_charges` as `bills.charges`
  ("Packing & delivery", taxed with the food). The bill page shows them (`[data-online-offer]`, `[data-packing]`).
- **Section 9(5).** An order through a `swiggy` / `zomato` / `ondc` channel: no GST on the bill (`gst_by_operator`,
  every rate 0), the receipt says the operator pays it (`[data-operator-note]`), the bill page says so (`[data-gst-operator]`).
- **The service charge is a switch** (`[data-service-charge]`, `generate_bill(p_service_charge)`, `bills.service_charge_on`):
  on by default at the till as before, off by default for an order that came from a QR, the website or an aggregator —
  that guest never saw it. "Only if guest agrees": a service charge cannot be compulsory (CCPA, 2022).
- **Credit notes** (`credit_notes`, `issue_credit_note(bill, amount, reason, method)`): only on a paid bill (an unpaid one
  is voided); owner, manager, supervisor or cashier; a reason; numbered CN-0001…; the GST in proportion (the last note on
  a bill takes exactly what is left, so the notes' tax = the bill's); cash goes out of the drawer as a `cash_movements`
  'out' / 'refund' row (the shift's expected cash follows); `bill.refund` in the audit trail; the bill is never changed.
  The paid bill lists them (`[data-credit-notes]`, each printable — `creditNoteHtml`) and offers *Refund / credit note*
  (`[data-refund]`, gone when nothing is left) → `RefundSheet` (amount, Cash/UPI/Card/Other, reasons). `close_day` keeps
  the day's `refunds` beside the sales. **A refund takes back the loyalty points its share of the bill earned** (0237,
  2026-12-17): `points_earned` × the refund ÷ the bill's total, to the paisa — the GST's ratio; the note that closes the
  bill takes exactly what is left of them, so a bill's notes together never take more than it earned. Never below zero:
  a guest who has spent them gives back what they hold, and `loyalty_ledger` records what was taken (`reversal`,
  "Refund CN-0001", the bill, who gave the refund). Points **redeemed** on the bill are not given back (decisions.md,
  2026-12-17). The note's result carries `points`, and its `bill.refund` audit row too when any were taken; a bill with
  no customer refunds as before. *Applied live 2026-12-17* (before its code, one file at a time).
  **Tally's export carries every credit note** as a *Credit Note* voucher (DF-CN-n, since 2026-11-09 —
  [tax-and-compliance.md](tax-and-compliance.md)); since 2026-12-17 that read is paged and a failed one is said, not
  passed over as a period without refunds.
- Probe: `pw/money151.mjs` (11). Older bills have no `tax_lines` and print as before.
## Money changes only through the till (2026-10-29, 0150 — item 7)

A fence trigger (`money_fence`) on order_items, orders, bookings, booking_charges, customers and shift_closes looks at who
is writing: `_api_write()` is `current_user in ('authenticated','anon')` — true only for a write straight from the API; a
security-definer RPC runs as its owner and the service role as itself, so every RPC is untouched. Refused from the API, each
with a sentence that says where to do it: a line's price, quantity, dish, options, a new or deleted line; an order's status,
`discount_amount`, `extra_charges`, promise, number, channel, a new or deleted order; a booking's rate, a new or deleted
booking; editing or deleting a room charge; customers' points, visits and spend (a new customer starts at 0); any shift
close. Still allowed: a line's **status** (the kitchen, the waiter's Serve, the offline queue, the mobile app), an order's notes
and customer, a customer's name, notes and tags, the front desk's cancel, and **adding** a room charge (its form inserts it) —
which now writes `charge.add` / `discount.give` to the audit trail (`audit_booking_charges`). Dry-run (dry150, 19 cases) and
from the screens (`fence150.mjs`): the kitchen's Start cooking → Ready → Served, the folio's charge with its audit line.
**A new direct write to these tables from the browser will be refused — add it as an RPC.**
*Since 0211 (2026-11-30, launch list B1) narrower still:* an order takes **no** direct update at all (notes and customer
too — the app changes orders only through RPCs); a line's status only for someone holding Orders or Kitchen; `customers`,
`loyalty_ledger`, `day_closes`, `night_audits`, `business_periods` and `shift_closes` take no direct insert or update
(customers go through `customer_upsert` / `loyalty_adjust`); an invoice's guest details only for someone holding Invoices.
[data-and-rls.md](data-and-rls.md) → 0211.
- **Room service follows the dish's GST rate (2026-10-29, 0155)** — `post_order_to_room` uses `bill_tax` with the order's lines
  grouped by rate, like `generate_bill`; before, a dish with its own rate was taxed at the property's on the folio (front-desk.md).
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **Discount and Guest are folded (2026-10-30, the owner: "only icons — tap to open").** On the bill page they are two toggles
  side by side (`[data-bill-toggles]`, `[data-bill-toggle="discount|guest"]`, 48px, `aria-expanded`); a tap opens its panel
  (`[data-bill-panel]`). Discount holds Percent / Flat **and the coupon** (`data-coupon`); Guest holds phone / name, the known
  guest and points. A closed toggle shows what it holds (`[data-bill-toggle-value]`: "10% · ₹50.00 · DIWALI", a name); Guest opens
  by itself when the order already has a customer. Money logic and `generateBill` are unchanged; the rest of the panel (online
  offer, service charge, 9(5), promise, Generate bill, Or charge to a room) always shows.
- **Print only the document (2026-10-31, the owner: "print only the bill, not the app").** A page marks its paper `data-print-root`
  — the invoice card (`InvoiceView`) and the folio slip — and `@media print` in globals.css removes everything that is neither the
  paper, inside it, nor one of its parents (`display:none`, so no blank second page), strips the parents' frames and transforms, and
  gives the paper the light theme's ink on white (the html, body and paper backgrounds white) whatever the screen's theme. Pages
  without the mark print as before. shots159 (print media): 0 other boxes, sidebar gone, for the invoice and the folio.

## 2026-11-04 — the invoice after check-out (the owner: "Print in view after Check out"; "Back to Front desk after printing")
- `InvoiceView`: **← Front desk** at the top of a stay invoice (`[data-inv-back]`; ← Invoices for the others).
- Opened from the folio's Check out (`?done=checkout`) it starts with a green **Checked out · Room 106** panel (`[data-checkout-done]`):
  *INV-00044 is ready to print*, **Print invoice** (`[data-done-print]`, large) and Front desk. After the print dialog closes
  (`afterprint`) it reads *Invoice printed* and **Back to Front desk** becomes the filled key (`[data-done-back]`), Print again beside it.
  The panel is `no-print`. On a 412 phone the Print key is on the first screen. The Guest / GSTIN sheet's phone is the shared `PhoneInput`.

## Tamil on the thermal printer (2026-11-09 — raster printing, the bill's title)

- **Two ways to print, chosen per printer** (`lib/print/script.ts`). The TEXT path (`escpos.ts`) sets code page 0 and
  writes bytes, so only ASCII prints as written — "மசால் தோசை" or "पनीर टिक्का" came out as symbols on every thermal
  printer. The RASTER path (`raster.ts`) draws the same bill or KOT onto a canvas with the device's own fonts
  (`"Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans", system-ui`; 24 px body on 80 mm, 22 on 58, the name and the
  total larger and bold, a dashed rule, the pay QR drawn module by module from `qrcode`), thresholds it to black and white
  (no dithering — text would smear) and sends `GS v 0` bands: `1D 76 30 00 xL xH yL yH <data>`, width in bytes =
  ceil(px/8) — 72 for 576 px (80 mm), 48 for 384 px (58 mm) — rows MSB first, 1 = ink, **256 rows a band** (a single band
  may carry 65535, but a cheap printer's buffer is small), then `ESC d 4` and `GS V 66 0` as the text path cuts. The
  frame is `ESC @`, `ESC a 0`, the bands, feed, cut. `rasterCore.ts` holds the DOM-free parts — `packRow`,
  `rasterCommand`, `wrapText` (breaks on spaces, a word wider than the paper between graphemes via `Intl.Segmenter`
  with a fallback, never inside "கொ"), `fold`, `needsRaster`, `thresholdRows`, `trimBlankTail` — and
  **`lib/print/raster.test.ts` (21)** pins them: a 576-px row packs to 72 bytes MSB first, the header for 576 × 24 is
  `1D 76 30 00 48 00 18 00`, 300 rows split into two bands (256 + 44), a 255 × 256-row band, wrapping keeps every
  character and Tamil / Devanagari graphemes whole, auto-detection, the title line, the folded em dash.
- **`script` on `PrinterCfg`** (`transport.ts`): `auto` (default) · `text` · `raster`. **Auto prints text unless the bill or
  ticket, serialised (the QR fields left out) and folded, has any character outside Latin-1** (`needsRaster`) — an English
  place keeps the fast path, a Tamil dish flips to the picture. A browser-dialog printer always takes the text build (its
  bytes are never sent). The choice is **per device, in localStorage** (`df-print-script:<printer id>`), because the picture
  depends on this machine's fonts and `printers` has no column for it — no migration. A per-property column is the next
  step if an owner wants one choice for every till.
- **The callers moved to `buildBillBytes(d, cfg)` / `buildKotBytes(d, cfg)`** (`script.ts`, async; they `import("./raster")`
  only when a picture is needed): `usePrinter.ts`'s `printBill` and `printKot` each changed one line; `BillClient`,
  `PosClient`, `KitchenClient` and `OnlineClient` are untouched beyond the title below.
- **The text path folds what code page 0 cannot print** (`Escpos.text()` → `fold`): — – → `-`, curly quotes → straight,
  … → `...`, • → `*`, × → `x`, ₹ → `Rs`. A held course's heading ("HELD — fire from…") used to print three symbols.
- **The thermal bill carries its legal title** — `BillData.title`, printed bold and centred under the GSTIN on the text,
  raster and browser-HTML prints: *Tax invoice*, *Bill of supply* (composition) or *Bill*, from `billTitle()` in
  `@dineflow/shared`, exactly as the screen receipt (`Receipt.tsx`) shows it. `BillClient.billData()` passes it. Before
  this the paper never said what document it was (the 2026-10-13 review).
- **Size.** A raster 80 mm bill is ~72 bytes a row at ~35 px a line: 40 item lines with a QR come to roughly 1,800–2,000
  rows ≈ 130–145 KB. Fine over USB (4 KB transfers) and the LAN bridge (2 MB cap); over Bluetooth `transport.ts` writes 180-byte
  chunks 20 ms apart, so that bill takes 15–20 s — the Settings hint says so, and *Text only* is one tap away.
- **Not verified on paper** (2026-11-09): no printer was attached. Verified: 318 unit tests (raster.test.ts 21), typecheck,
  lint 0 errors, and a Node smoke run of `renderBillRaster` / `renderKotRaster` against a fake canvas (well-formed frame,
  72- and 48-byte rows, auto picks raster for Tamil and text for English). First thing to do with a real printer: Settings →
  Printers → **Test print** on Auto and on Text only, 80 and 58 mm.

## 2026-11-10 — WhatsApp after the write (0177)
- `billing/actions.ts` queues, never sends: **`settleBill`** → `tellCustomerPaid` (the bill's `customer_id` → the customer's phone →
  `dineflow_bill` with `/pay/<pay_token>` on `NEXT_PUBLIC_CLOUD_URL` (else this request's host), dedupe `bill:<id>:paid`);
  **`voidBill`** → `alertOwner("void")` (every void, to `restaurants.brief_whatsapp`, dedupe `void:<id>`); **`generateBill`** with a
  discount or coupon → `alertOwner("discount")` with `amount` = the bill's `discount_amount` — `wa_queue` drops it under the owner's
  line (Settings → WhatsApp); **`closeDay`** → `tellOwnerDayClosed` (the `day_closes` row's sales, bills and cash; voids counted by
  `voided_at` on the IST day; cash expected vs counted when `shiftClose` passed them — it now calls
  `closeDay(date, note, { counted, expected: counted − float − variance })`; dedupe `day_close:<date>:<sales>:<counted|day>`).
- Every helper reads the rows the RPC just wrote through the caller's own client, checks `featureOn(session, "whatsapp")` first,
  and swallows its own errors: a bill is paid, a day closed, whether or not the message goes. [api-routes.md](api-routes.md).

## 2026-11-22 — the bill with no line (`/billing/local`, offline Step 2)
`app/(app)/billing/local` — one page for every order (`?c=` an order still on this device, `?o=` an open server order from the
device's copy of the floor), so the one copy the service worker keeps serves them all. `computeBill` on the device, the same
call the live preview makes: GST per dish, the service-charge switch, a discount, split payments, cash keys, change.
- **Provisional, always.** No bill number on the screen or the paper: "PROVISIONAL", "** OFFLINE COPY **", and a footer saying
  the number is given on sync. The outbox's `bill_settle` job (lib/offline/sync.ts) calls the server's `generate_bill` when the
  line returns — **the number comes from the one sequence, in order** (the owner's rule, 2026-11-03) — then `settle_bill`.
- **Never settled short.** If the server's total is more than what was taken (a dish added from another device, a price
  changed), the bill is left unpaid and the job is held with "short by …" for a person. Cash over the server's total is change.
- **Not offline:** coupons, loyalty points, the on-time promise, charge to a room, the tax invoice, the pay link / dynamic QR —
  each needs the server. An order that already has a bill out is not billed again here; the page points at that bill.
- **Dated on sync:** the bill's `created_at` is when it synced. A sale at 23:55 that syncs after midnight is on the next
  business day's cash-up. Changing that means a `p_at` on `generate_bill` — a migration, not done.
- Online, a server order's link goes to its live bill (the page redirects). The billing board's *Ready to bill* links here
  when there is no line and drops an order already paid on the device.

## 2026-11-27 — Manual billing (0198): bill by hand, the owner's switch
- The owner: "a small hotel needs manual billing — the owner chooses and enables it." **Settings → Tax & billing → Manual
  billing** (`restaurants.manual_billing`, off; only the owner can change it, and the change is in the audit trail). With it on,
  the owner, a manager or a cashier (`lib/manualBilling.ts` `manualAllowed`; the database checks again in `_manual_line`) get:
  - **Billing → Manual bill** (`/billing/manual`, F6, `[data-manual-open]`): rows of item · qty · rate (`ManualBillClient.tsx`).
    Enter walks name → qty → rate → a new row (the cursor moves at once and a new row is drawn with `flushSync` — a fast typist
    lost keys to a `setTimeout` focus); the rows are kept on the device (`df-manual-draft`, 12 h); the items typed come back as
    one-tap chips with their price (`df-manual-recent`, 12, newest first, × forgets one); Eat here / Parcel; Guest (F4) name +
    phone. **Make bill** (Ctrl Enter / F10) → `manualOrder` → `manual_order` (lines served, no kitchen ticket, no table) → the
    ordinary `/billing/<order>` page: discount, Generate bill, payment, print. Online only (the bill number and GST are the
    server's). The first row's key is fixed (`r0`): a random one differed between the server's render and the browser's.
  - **The till's Custom item** (`[data-custom-item]`, F7): a sheet — item, price each, how many; Enter walks and adds. The line
    carries `manual` (its item is made by `typedItem`, keyed by name and price, so the same tea twice is one line), shows
    *Typed price* instead of the veg mark, goes to the kitchen like any dish, survives the draft (`m: {name, price}`; dropped if
    the switch is turned off) and the offline outbox (place_order replays through price_line).
- **The money rules hold.** A typed line is taxed at the property's GST rate (no dish, so no rate of its own), moves no stock,
  and leaves `price.manual` in Insights & control → Audit (*Typed price*, the money group) with who typed it, name, price, qty
  and amount. The kiosk parses with `dishOrderSchema` (`packages/shared/src/schemas.ts`) — a guest's hand never types a price;
  the table QR / website never could (dine_order builds its own lines). `newOrderSchema` takes `manualLine | dishLine`.
- Bill page keys: **F8** fills the whole bill as cash (`[data-kbd-fullcash]` on *Full cash*), F8 again presses *Mark paid*
  (`[data-kbd-pay]`); **F9** prints (`[data-kbd-print]`); **F4** opens Guest; Esc back to Billing. Shell-and-nav.md has the keys.
- Checked: `dry198.mjs` 47 (rolled back); `manualBilling.test.ts` 7; the browser probe `manual-ui.mjs` 69 + `touch198.mjs` 6 (testing-and-gates.md).

## 2026-11-27 — The Manual bill offline (0199)
- With no line the Manual bill is kept on the device (outbox `manual_order`, the moment it was typed and its client id) and opens
  the offline bill (`/billing/local?c=`) for payment; on sync the order lands, then `bill_settle` raises the real bill — **its
  number is given then** — and settles it. Its screen says *Offline · kept on this device, numbered when online*
  (`[data-manual-offline]`). shell-and-nav.md (2026-11-27, offline) has the rules.

## 2026-11-29 — Who bills, who discounts (0200)
- `generate_bill` / `settle_bill` refuse chef, store, housekeeping and employee logins; a discount typed on the bill (percent or
  amount) is a cashier's, supervisor's, manager's or owner's — a waiter can still raise a plain bill, a coupon and points are
  the guest's. A payment line of ₹0 or less is refused. A dish cannot be cancelled once its bill is out (void the bill first),
  and an order with a bill out is not charged to a room as well. Day close's WhatsApp to the owner reads the counted and
  expected cash from the recorded shift close, not from the browser. Bill page **F8** ignores a held key (a repeat could
  fill full cash and then press Mark paid).

## 2026-11-30 — the shift close counts the front desk, and its preview agrees with the server (0208, launch list B4)

- **Close shift** (`DayClose.tsx`) measured its live "over / short" against `e.cash` — the bills' cash alone — while
  `shift_close` on the server measures against `cash_drawer` (cash sales + cash in − cash out since 0087, + the front desk's
  cash since 0208). With a float top-up, a cash-out, or a guest's cash at check-out, the preview said "₹1,000 over" and the
  close the server recorded said exact. The preview now uses the same `cash_drawer`, reads "vs ₹… expected in the drawer",
  and a line names what else is in it: "Front desk ₹8,288 (cash ₹1,000) · Cash in ₹…, out ₹… · drawer should hold ₹… +
  float" (`[data-drawer-parts]`, only when there is any).
- **Cash & controls** — *In the drawer now* already read `cash_drawer`; its line adds "desk ₹…" when the desk took cash.
- Probe `b4-probe.mjs` 6/6 on a production build: the in-house guest checks out at the folio (₹1,000 cash, Split pre-fills the
  UPI rest), Cash & controls goes ₹0 → ₹1,000 with "desk ₹1,000", the shift close names the desk, and counting
  ₹1,000 + the float reads Exact.

## 2026-12-08 — the counter in one request (0217)

`/billing` waited for the session, then sent four requests (open orders with table and lines, today's bills with order and
payments, the last day close, the property's people) — two round trips and four of the live API's ten connections.
`billing_board(p_from)` (0217, security invoker, applied live) returns the four in one request, in the same shapes and order
(open oldest first, bills newest first), and the page asks it in the same breath as the session. `p_from` is 00:00 IST of
the business day, as before. Who billed / who took the payment are still named from the property's own people.
**Measured:** database statements per open **15 → 6** (`pfcost.mjs`). `same.mjs`: the four lists equal to the old reads
through the API (with a paid bill and its payment), restaurant and resort.

## 2026-12-11 — Liquor on the bill: GST on the food, VAT on the liquor (0221, the Bar, T2 — applied live 2026-12-12)

The owner (decisions.md, 2026-12-11): liquor is outside GST; the state's VAT is **added on top of the menu price** at the
rate the owner types (Settings → Tax & billing → *Bar VAT %*, 0 until set); food and drinks at one table are **one bill**,
GST on the food and VAT on the liquor, shown as separate sections on the screen and on every print.

- **A liquor line.** `menu_items.tax_class = 'liquor'` (menu.md: the dish editor's *Tax*, owner or manager).
  `order_item_tax` pins the line at insert as it pins the GST rate (0146): `vat_rate` = the dish's own `vat_rate`, else
  `restaurants.bar_vat_rate`, else 0; `gst_rate` = 0, so anything that still groups lines by GST rate cannot tax it.
  `order_items.vat_rate` null = a GST line (every line before 0221).
- **`generate_bill`.** The base it always built (dishes − discount, + service charge, on-time fee, packing) is shared between
  food and liquor by their value, the larger part taking the paise; GST (`bill_tax`) on the food part at the dishes' rates,
  VAT (`bill_vat`, new: the liquor base shared across VAT rates by value, the largest taking the paise, each part × its
  rate) on the liquor part — whatever the GST scheme (composition and unregistered still add VAT; 9(5) does not change it).
  `total = round(base + CGST + SGST + VAT)`; `bills.vat_base`, `vat`, `vat_lines [{rate, base, vat}]`; `tax_lines` stays
  GST only. With no liquor line: liquor part 0, VAT 0, `vat_lines` [] — the bill exactly as before.
- **The same sum on the device.** `@dineflow/shared` `billVat`, `liquorBase` and `computeBill` (a line's `vatRate`) are the
  SQL line for line; `lib/billing.test.ts` +7 pins them to the dry run: food ₹500 at 5% + whisky ₹1,000 at 14.5%, 10% off,
  10% service → food 495 (CGST 12.38 + SGST 12.38), liquor 990 (VAT 143.55), round-off −0.31, **₹1,653**; whisky alone
  ₹1,000 → ₹1,145; a composition property collects no GST but still adds the VAT (₹500 + ₹1,000 → ₹1,645); Bar VAT not
  set (0%) adds nothing; a food-only bill is unchanged.
- **Every print says it the same way** — `lib/print/vatPrint.ts` `vatPrint(d, items)`, used by the screen receipt
  (`Receipt.tsx`), the thermal text (`escpos.ts`), the raster (`raster.ts`) and the browser print (`html.ts`). When a bill
  has liquor: the items under **FOOD** and **LIQUOR (VAT)** headings (`[data-receipt-section]`); *Food taxable value*;
  CGST / SGST only when there is food or GST; *Liquor value for VAT*; *VAT @14.5%* (one row a rate when there are several:
  *VAT @10% on 613.80*, `[data-vat-row]`); the VAT TIN under the GSTIN (`restaurants.bar_vat_tin`, `[data-vat-tin]`). The
  screen receipt titles its GST table *GST summary · food* and adds *VAT summary · liquor* (`[data-vat-summary]`).
  **A bill with no liquor prints byte for byte as before**: six food-only bills × 58 mm, 80 mm and HTML against HEAD's
  builders, 18 identical, 0 different. `lib/print/vat.test.ts` (9) pins the rows.
- **Bill page** (`BillClient.tsx`): the preview passes each line's `vat_rate`; the hint reads *VAT on liquor x%*
  (`[data-vat-hint]`); the receipt and thermal data mark each liquor line and carry the bill's VAT figures and TIN.
- **Charge to a room carries the VAT (0225, 2026-12-12).** The room picker shows for a bill with liquor (`[data-room-liquor]`):
  the food posts as before and the liquor posts per VAT rate with its VAT row (front-desk.md, 0225). 0221's refusal is gone.
- **Refused for a bill with liquor, in this first version** — the screen says so instead of offering the button: the GST tax invoice (`[data-no-invoice-liquor]`; `generate_dining_invoice`
  refuses — its lines would carry GST on the drinks; the printed bill is the record). The guest's phone cannot order liquor
  (`dine_storefront` / `dine_order`).
- **A credit note on a bill with liquor (0226, 2026-12-12).** *Refund / credit note* shows for it too. `issue_credit_note` shares
  the refund by the ratio it already used for the GST (refund ÷ bill total): `credit_notes.vat_base` (the liquor taken back,
  outside GST), `vat` and `vat_lines` per rate; the note that refunds what is left takes the remainder, so the notes add up to
  the bill's liquor and VAT to the paisa, per rate too. `taxable` = refund − CGST − SGST − liquor − VAT (the GST part only). A
  bill without liquor gets exactly the note it got before. The printed note (`creditNoteHtml`) adds *Liquor (outside GST)*,
  *VAT on liquor* and the VAT TIN only when the note has them (`lib/print/vat.test.ts`: byte for byte as before otherwise).
- **Offline.** `orders_floor` carries each line's `vat_rate`; the till's own lines carry it (`liquor_vat` from
  `orders/new/page.tsx`, read only when 0221 is there); `/billing/local` makes the same split and its provisional paper
  prints the sections. The server's `generate_bill` sets the real figures on sync.
- **The pay link** (`pay_link` → `/pay/<token>`): a *VAT on liquor* row (`[data-pay-vat]`), so the page adds up.
- **Code and 0221 ship in either order**: every new read falls back (a missing column), the new settings and dish fields
  show only when the columns are there, and the prints draw the sections only when a line is marked liquor.
- **The CA's calls, left as built:** the service charge's liquor share carries VAT (the base is shared by value); a
  liquor-only bill's title still comes from `billTitle()` (*Tax invoice* when registered).

## 2026-12-12 — the happy hour is the line's real price (0224, the Bar's T6)

`order_items.list_price` (0224) is the menu price a happy hour lowered; null on every other line. A BEFORE INSERT trigger stores a liquor line inserted
inside the property's window at `round(price × (100 − pct) / 100, 2)` in `price_snapshot`, so **`computeBill`, `generate_bill`, the VAT base, the register
and every report already use the charged price — there is no bill-level discount** and nothing in `bills` changes shape. A typed (manual) line keeps the
typed price. The API cannot write `list_price` either (`fence_order_items`, 0224). Screens: the bill screen (`BillClient.tsx`) shows a *Happy hour* note
under the totals with how far under the menu price the liquor was charged (`data-happy-bill`, from `order_items(*)`, so a database without the column
shows nothing); the order page (`OrderDetail.tsx`) tags each such line *Happy hour* with the list price struck. **The four print paths (`lib/print/*`,
`Receipt.tsx`) are unchanged: the printed receipt shows the price charged, with no list price.**

## 2026-12-12 — a dine-in bill with no table says *Eat here*, not *Delivery*

`BillClient.tsx` names where an order was served in three places (the screen's heading, the saved bill's `where`, the printed
bill). With no table it said *Takeaway*, *Room service* or else *Delivery*, so a dine-in order with no table fell through to
*Delivery*: a Manual bill's "Eat here" order (0198) and a bar tab (T5) both printed **Delivery** on the guest's bill. It now says
*Eat here* for `dine_in`; *Delivery* is left only for `delivery`. The order page already names it (*Bar tab* while open with the Bar
add-on, *Eat here* otherwise — [orders-and-till.md](orders-and-till.md)). Seen in the T6 walk's bill screenshot.

## 2026-12-12 — a paid bill prints the payments it was paid with

The receipt on the bill page took its payment lines from the payment form's state, which starts as *UPI · the total*. A bill
settled anywhere else (another device, the offline queue, the probe) or opened again later printed **UPI** even when it was paid
in cash (seen on the T7b walk's receipt: paid CASH, printed UPI 1526.00). `BillClient` now prints `bill.payments` — what
`settle_bill` recorded — and falls back to the form only when the bill has none. A cash bill opened afresh prints *CASH 294.00*.

## 2026-12-17 — a failed `billing_board` read is an error, not an empty counter
`billing/page.tsx` reads the board through `readBoard` (`lib/board.ts`): one retry, then `app/(app)/error.tsx` (Try again). It
read only `data`, so a timed-out call showed no open orders and no bills. Why and numbers: dashboard.md, same date.

## 2026-12-17 — a refund takes back its share of the points (0237, applied live 2026-12-17); Tally's credit notes
Was: `issue_credit_note` gave the money back and left every point the bill earned with the guest — a ₹100 refund on a
₹1,050 bill that earned 50 left all 50. Now (0237: 0226's body line for line, plus one step before the audit row) it takes
back `points_earned` × refund ÷ total, the closing note what is left, never more than the guest holds; the rules are under
*Credit notes* above, the decision in decisions.md. Money, tax, the cash movement, every refusal and the void path are as
before. How we know: `dry0237.mjs` **48/48** in a rolled-back transaction — ₹100 took 4.76 (70 → 65.24), the closing ₹950
took 45.24 (50.00 in all), a guest who held 20 of 100 earned went to 0 with a −20 ledger row, no customer → no row
(data-and-rls.md → 0237). No screen changes: `RefundSheet` closes on success and does not read the result.
Tally: credit notes were already in the file (2026-11-09); the "(yet)" here was stale. The read behind it now pages and
says a failure (tax-and-compliance.md, same date).
CN numbers from 10,000 (task T6, same date, in 0237): the drawer's cash note and the `bill.refund` audit label wrote the number
with `lpad(n, 4)`, which cuts CN-12345 to "CN-1234". They now pad only a shorter number — CN-0007, CN-9999, CN-10000,
CN-12345 — as the ledger note and the app (bill page, GSTR-1, Tally: `padStart(4)`) already did. No live property is near it
(the highest credit note on live is CN-0001). Proved in `dry-combined.mjs` (data-and-rls.md → 0241, testing-and-gates.md).
A voided bill's take-back (0241, same date, applied live 2026-12-17): its ledger row is what the balance moved, not all of
`points_earned` — data-and-rls.md → 0241.
Known, not changed (2026-12-17):
- A refund does not lower `customers.total_spend` or `visits`: they stay what `settle_bill` counted when the bill was paid.
- Points earned on an own-storefront order (0184, `dine_award_order_points`) are not touched by a refund: a credit note is on
  a bill, and that earn row belongs to an online order (`loyalty_ledger.online_order_id`), not to a bill.

## 2026-12-17 — e-Invoice JSON from an invoice
`/invoices` has **e-Invoice JSON** for the days shown (`[data-einvoice-range]`, under the filter chips) and `/invoices/[id]` has **Download
e-Invoice JSON** when the buyer has a GSTIN (`[data-einvoice]`, with the buyer-details sheet `[data-einvoice-form]` when the address is
missing). The invoice is read as it is — nothing about it changes and no migration: the file is built from `invoices.lines` (`description`,
`qty`, `rate`, `amount`, `taxable`, `gst_rate`, `gst`, `sac`), the header (`subtotal`, `discount`, `cgst`, `sgst`, `round_off`, `total`) and, for a stay,
`bookings.guests.address`. Invoices with liquor, with no GST, or from a 9(5) bill are listed as not included. Everything about the
format, the paisa checks and the buyer's address: tax-and-compliance.md, *e-Invoice JSON*. `einvoice.test.ts` (27).


## 2026-12-17 — a bill can be part-paid, the balance shown (0238, task T2 — applied live 2026-12-17)

The owner (decisions.md, Billing and money, 2026-12-17): the cashier may take **less than is due**, by an explicit choice and
never by accident; the bill stays open showing what is paid and what is left; the payment that covers the balance settles it
exactly as before. Until 0238 a bill was unpaid or paid — `settle_bill` refused anything short of the whole total.

- **Take part payment** (bill page, Take payment). The full payment stays the default: the rows start at the balance and
  *Mark paid* is the big button. When the rows come to more than ₹0 but less than the balance, a second, outline button shows
  under it — *Take part payment · ₹X* (`[data-part-pay]`, 44px+), with "The bill stays open with ₹Y to pay" — and it asks
  first (*Take ₹X now?* … *Take part payment*). It shows only for the roles that may take one (`partPayAllowed` in
  `@dineflow/shared`: owner, manager, cashier, supervisor, supervisor_2, front desk). Offline it is disabled and reads *Part
  payment needs the line* (`lineOnly`): a part payment is never queued.
- **`take_part_payment(p_bill_id, p_payments jsonb)`** (0238, security definer, `search_path = public`, granted to
  authenticated and service_role, not anon): the caller's property only; refuses chef, store, housekeeping, employee **and
  waiter** (42501 — a waiter can still Mark paid, as since 0200); locks the bill `for update` (a part payment and Mark paid at
  two tills go one after the other); refuses a paid or void bill, an empty list and a line of ₹0 or less; writes each line as
  an ordinary `payments` row (method, ref, `received_by` = who is signed in, `created_at` = now; a line's `client_id` makes a
  resend a no-op); and refuses money that **covers** the balance — "that covers the balance (₹…) — use Mark paid" — because
  only `settle_bill` marks the order billed, frees the table and earns the points. Answers `{bill_id, total, paid, balance, took}`.
- **After a part payment** the card shows *Paid ₹X · Balance ₹Y* and each payment taken, with its method, ref and IST time
  (`[data-part-paid]`), and *Print with balance* (`[data-print-part]`); the pill reads *part paid*. With a printer set up the
  bill prints with the payments so far and a bold **BALANCE DUE** row (`BillData.balance`: `escpos.ts`, `raster.ts`,
  `html.ts`; the screen receipt too); a cash line opens the drawer. Every amount on the card is against the balance: Use it,
  Split, Full UPI, Full cash, ÷n, the cash keys, Exact and the change banner.
- **Mark paid on a part-paid bill.** The rows need cover only the balance (`payAgainst` turns cash over it into change, as
  before). `settle_bill` is the live body plus one change: the payments already on the bill count towards the total ("short by
  …" is short of the balance). `settleBill` sends what the screen believed was paid (`seen`); if another till took a part
  payment since, it answers "₹X was taken on this bill on another till — the balance is now ₹Y. Take payment again." —
  `payments` is not in the realtime publication and a part payment does not touch `bills`, so the other screen cannot know.
- **No void once money is on the bill.** "Part paid ₹X — take the balance, then use Refund / credit note" — on the screen
  (`[data-void-refused]` instead of *Void & edit*) and in `void_bill`. A credit note stays on a fully paid bill only
  (`issue_credit_note` is untouched).
- **Wherever unpaid bills are listed, the balance:** Billing's *Unpaid* tile adds up balances ("N waiting · M part paid") and
  its payment mix counts part payments; *Ready to bill* has a *Part paid* chip and the balance with "paid ₹X" (`billing_board`
  gives an open order its unpaid `bill {id, bill_no, total, paid}`); *Today's bills* reads *part paid* and "Balance ₹Y";
  Tables (the tile and the detail, "Part paid ₹X · balance"); the Bar's tabs ("Part paid ₹X · balance ₹Y"); Close shift ("N
  bills unpaid, ₹X due (M part paid)", `shift_expected.unpaid_due / part_paid`); the assistant's unpaid bills say what is
  still to pay.
- **Cash-up.** `shift_expected` already summed every payment since the last close by `created_at`, whatever the bill's
  status, so a part payment counts in the shift it was taken, by method, and in `shift_close`'s expected cash. `close_day`:
  see *Shift and day close* above. A bill paid in one go gives the same day close as before (dry run).
- **Scan to pay and the pay link ask for the balance.** The counter's QR: "UPI part of ₹… (still to pay)" and "Balance · bill
  ₹…" (`[data-qr-balance]`); the WhatsApp text "has ₹… still to pay (of ₹…)". The guest's `/pay/<token>`: *To pay* is the
  balance (`[data-pay-due]`), "Bill ₹… · paid ₹… at the counter" with the payments (`[data-pay-part]`), UPI `am=` and *Pay ₹…
  by card* the balance. `pay_link_gateway` adds `due`; the order / verify / qr routes and the webhook charge and check
  `dueOf(gw)` (`due`, or `total` before 0238); `qrCredit` settles on the balance; `pay_link_settle` records the balance (it
  would have recorded the whole total again).
- **Offline.** A full settle queued offline (`bill_settle`) on a bill that was part-paid meanwhile still lands: the job fits
  its payments to the balance at sync (`balanceDue`, cash trimmed first, as it fitted them to the total), and short of the
  balance it is held: "short by X — the bill came to T (P of it paid at the counter) when it synced; take the rest on the
  bill". The server side (`p_client_id` + each line's client id on a part-paid bill, replay-safe) is in the dry run.
- **Limits, left as built.** A card order made for one balance, then a counter part payment before the guest pays:
  `pay_link_settle` records the balance at that moment, so the gateway took more than is recorded (a variance to refund).
  The report functions count the payments of paid bills, so a part payment reaches Reports when its bill is paid (the cash-up
  and the day close count it on its day). Close shift's *Sales* is money taken since the last close, as before — now with part
  payments. `day_closes.unpaid` is recorded, not yet shown anywhere. **The new words are not in the Tamil and Hindi
  dictionaries yet** (about 20 strings — `node scripts/i18n-check.mjs --missing`, then translate and `--merge`, design-system.md);
  until then they show in English in those languages.
- **Tests:** `lib/partpay.test.ts` (10: `paidSoFar`, `balanceDue`, `isPartPaid`, `payAgainst`, `partPayAllowed`),
  `payqr.test.ts` +1, `offline/local.test.ts` +2. Dry run `dry0238.mjs` **64/64** — data-and-rls.md, 0238. Not yet walked in
  a browser before it was applied (live 2026-12-17); `walk-gaps.mjs` 14/14 then walked part pay and the e-invoice on a throwaway restaurant (testing-and-gates.md).
- **Deploy order:** 0238 before the code or with it. The code without 0238 is safe but incomplete: with no `bill` / `due` the
  board and the pay link fall back to the total, and *Take part payment* answers that the function does not exist.

## 2026-12-18 — the bill page's *Post* to a room works with no line (0243)
The bill page's **Post** to an in-house guest (`BillClient`, `postToRoomAnywhere`) is kept on the device when the line is down —
"Saved on this device — order #N goes on room R's bill when the line is back" (`[data-room-post-kept]`), the button off — and
posted when it is back, every check made again then (the guest still in, no bill made for the order meanwhile). Online it opens
the stay's folio as before. The rules, the order against the check-out and the tests: front-desk.md (2026-12-18) and
data-and-rls.md 0243.
