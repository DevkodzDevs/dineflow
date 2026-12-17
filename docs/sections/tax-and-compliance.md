# Tax and compliance (India)

**Route** `/tax`
**Files** `app/(app)/tax/page.tsx` · `TaxClient.tsx` · `Guide.tsx` · `TallyTab.tsx` · `actions.ts` · `lib/gstr1.ts` · `lib/tally.ts` · `lib/einvoice.ts` · `components/einvoice/EInvoice.tsx`
**Reads** `restaurants`, `profiles`, `compliance_filings`, `compliance_docs`, `expenses` (input credit); for the GSTR-1 file
and the Tally credit notes `bills`, `order_items` (+ `menu_items.hsn`), `invoices`, `credit_notes`, `order_channels` (through RLS, pinned for the master)
**Writes** `gst_summary`, `tally_days`, `tally_settings_save` (0105)
**Shared** `packages/shared/src/tax.ts`

## What it is

The GST position for one property, the filing calendar, and a plain-language guide for an owner who
is not an accountant. `Guide.tsx` is the explainer; `TaxClient.tsx` is the working screen.

## How it works

**`gst_summary`** computes the period's output tax from the bills, split the way a GSTR return wants
it. The rates come from the property: `gst_rate` (dining), `room_gst_rate` /
`room_gst_rate_high` / `room_gst_threshold` (India's room-tariff slab), `facility_gst_rate`.

**`gst_scheme`** on the property decides the shape — regular vs composition — and `gst_monthly`
whether returns are monthly or quarterly. `gst_state_code` drives CGST+SGST vs IGST.

**`compliance_filings`** is the calendar: what is due, when, and whether it is done.
**`compliance_docs`** is where the filing paperwork lives — the entry, a link, and since 0189 the **stored copy itself**
(`file_path` in the private `compliance` bucket, `file_name`, `file_bytes`, `file_mime`).

The property's CA can be recorded (`ca_name`, `ca_firm`, `ca_membership_no`, `ca_email`,
`ca_phone`) so the screen can hand them a pack.

## Before you edit

- **The stored copy (0189, 2026-11-22 — part of the NAS work; the owner: "tax docs too").** Documents' form has *Stored copy*
  (`[data-doc-file-input]`, PDF or a JPG/PNG/WebP photo, up to 20 MB — the bucket's own limit) beside *Copy link*. The file goes
  **from the browser straight into the private `compliance` bucket** (`putDocFile` in TaxClient: kind read from the first bytes,
  path `<restaurant_id>/<stamp>/<slug>.<ext>`) — storage RLS lets only the owner or a manager write their own folder, and a
  server action would cap it at 2 MB — then `saveDoc` records `file_*` after checking the path is inside this property's folder.
  The card shows a paper-clip chip (`[data-doc-file]`: name, size, and *on the NAS* when Master control's NAS has a finished
  copy — `nas_keeps_files()`, 0190) and **Download** (`docFileUrl`: a five-minute signed link, `download: true`, opened in a new
  tab; the link is never kept). Editing shows the current copy (`[data-doc-file-current]`) with *Replace or remove*; saving with
  no file then clears `file_*` and deletes the object; replacing deletes the old one; **Remove** on the entry deletes its object
  too. Staff who may open Tax but are not owner/manager see the chip but no file field and a disabled Download. The NAS copies
  the bucket when *Photos & documents* is on and `SUPABASE_SERVICE_ROLE_KEY` is on Vercel —
  [admin-and-membership.md](admin-and-membership.md), Data → NAS.


- **Tally (tab `?tab=tally`, 0105).** No connector: `TallyTab.tsx` asks `tally_days(from, to)` (≤ 92 days, owner
  or manager) and writes Tally import XML in the browser with `lib/tally.ts` (6 tests): one **Sales** voucher a
  business day (DF-S-yyyymmdd) — each payment method debited, sales (taxable), service, CGST, SGST, round-off
  credited, anything else (a promise fee, an over-payment) to *Other income* so every voucher balances to the paisa
  — and one **Payment** voucher an expense (DF-E-…; net + input GST debited, Cash or Bank credited). Tally's sign
  rule: debit = `ISDEEMEDPOSITIVE Yes` and a negative `AMOUNT`. A **Ledgers** file (masters, under their usual
  groups) is imported once; a Day book .xlsx checks it. Ledger and company names are saved on the property
  (`tally_ledgers`, only known keys kept).
  **Stays and facilities (0109/0110):** each stay or facility invoice is a Sales voucher of its own (DF-R-n / DF-F-n, on
  its issue date): room lines (SAC 996311) to *Room revenue*, food served to a room (9963 3x) to *Food sales*, the rest
  to *Guest services*; CGST, SGST, round-off credited; each payment debited by how it was paid (read from its words —
  UPI, card, cash, else Other), what is still owed to *Sundry debtors*, a discount to *Discount allowed*. Dining invoices
  are their bills and stay in the daily voucher. The day book has a *Stays* sheet.

- **GSTR-1 JSON (2026-11-09, "your CA gets one file on the 1st").** Returns has a *GSTR-1 JSON* button beside the CSV
  (`[data-gstr1]`, file `GSTR1-<GSTIN>-<MMYYYY>.json`, the offline tool's import format: `gstin`, `fp`, `version`, `hash`
  "hash", then the sections below). `actions.ts` **gstr1Month(month)** gathers the month — who may ask is whoever may open
  Tax at all (the layout's `modulesFor` test: owner, manager, supervisor) or the master, whose reads are pinned to the
  property (`pinTo`, the lib/scoped.ts pattern); PostgREST answers 1,000 rows a call, so every list is paged (`allRows`).
  **No migration**: bills, invoices, credit notes and order lines are read through their RLS; the figures come from the same
  columns `gst_summary` reads. `lib/gstr1.ts` **buildGstr1(input)** is pure and shapes it (13 tests in `gstr1.test.ts`:
  paisa reconciliation, two-decimal amounts, B2B by ctin, HSN by code + rate, document series, DD-MM-YYYY, IST month edges).
  Under the button a line says where the file goes (*Import in the GST offline tool or the portal → Returns → GSTR-1 →
  Import*) and, when `restaurants.ca_email` is set, **Send to CA** (`[data-send-ca]`, a `mailto:` with the subject and the
  month's figures in the body — the files are attached by hand); without an email it links to Profile & CA. After a
  build, `[data-gstr1-result]` prints the file name and what it holds (B2B count, B2CS value, HSN rows, the 9(5) value kept
  out) so the owner can see it agree with the table above.

  **One date basis per section — the one gst_summary (0146) already uses, so the file and the screen never disagree:**
  - *dining bills* → the business day the bill was **paid** (`paid_at`, IST). A dining bill is the tax invoice and is issued
    when settled; gst_summary's dining rows use the same day.
  - *stay, facility and B2B tax invoices* → the day **issued** (`issued_at`, IST): a tax invoice's date is its time of
    supply (CGST Act s.13(2)); gst_summary's stay and B2B rows use it.
  - *credit notes* → the day issued (`created_at`, IST), as gst_summary's `credit_notes` row.

  **Where each rupee goes:** `b2b` (table 4) every invoice with a buyer GSTIN, grouped by that GSTIN, one `inv` each with
  items per rate — a dining bill that has such an invoice is here and **not again** in b2cs (the screen's dining rows count
  it in both places; the file cannot). `b2cs` (table 7, `INTRA`/`OE`, pos = the property's state) the rest per rate: bills by
  their `tax_lines` (an older bill as one part at its blended rate, exactly as gst_summary) and stay / facility invoices
  without a GSTIN. `cdnr` (9B, `ntty` "C") credit notes whose bill had a B2B invoice (buyer read from `invoice_id`); a
  credit note to a walk-in is **netted in b2cs** at its rate — table 7 is net of notes, and an intra-state B2C note has no
  `cdnur`. `nil` (table 8) anything charged at 0% (composition / unregistered / a 0% dish). `hsn` (table 12, `data[]`):
  dishes by `menu_items.hsn` (996331 when none) and rate, quantities summed, each bill's per-rate taxable value shared
  across its dishes of that rate by price × qty (the paise on the largest), so the HSN table adds up to b2b + b2cs to the
  paisa; `uqc` OTH for a 99… SAC, NOS for goods; a stay's lines by their SAC. `doc_issue` (table 13): `doc_num` 1 holds the
  month's BILL- series and INV- series (from, to, totnum, cancel = voided + gaps, net), `doc_num` 5 the CN- series.
  **Section 9(5)** (Swiggy / Zomato / ONDC, `gst_by_operator`): the operator paid the GST, so the value is **kept out of b2cs
  and hsn** exactly as gst_summary keeps it out, and reported in `summary.eco` for the CA; table 14(b) (`supeco.paytx`) wants
  the operator's GSTIN, which DineFlow does not hold, so that entry is written only when one is supplied (`operatorGstins`).
  Facility invoices (`kind = 'facility'`) are in the file though gst_summary's stay rows read only `kind = 'stay'` — none
  exist yet (no function writes that kind); if one ever does, the screen's total and the file will differ by it.
  Phase-III of the portal (2025) splits table 12 into B2B and B2C tabs; the file writes the single `data` list the offline
  tool has always taken — if an import rejects it, that split is the first thing to add.

- **e-Invoice JSON (2026-12-17, no database change — "get the IRN without a GSP").** For a business that crossed ₹5 crore the
  portal wants an IRN on every B2B tax invoice. DineFlow cannot call the IRP (no GSP / API account), so it writes the file the
  portal's **bulk upload** takes. Returns has **e-Invoice JSON** beside the CSV and GSTR-1 buttons (`[data-einvoice]`, the month
  shown), Invoices has the same for the days shown (`[data-einvoice-range]`), and an invoice whose buyer has a GSTIN has **Download
  e-Invoice JSON** (the same button, one invoice). `lib/einvoice.ts` **buildEinvoices** is pure (27 tests in `einvoice.test.ts`);
  `invoices/actions.ts` **einvoiceJson** gathers the invoices (RLS, pinned for the master; who may ask: whoever may open Invoices or
  Tax) and `components/einvoice/EInvoice.tsx` (`useEinvoice`) downloads it and prints what it holds and what it left out. A line
  under the buttons says what the file is for: *Upload this file on the e-invoice portal to get the IRN. Needed only if your turnover
  crossed ₹5 crore.*
  - **Format.** NIC's INV-01, version **"1.1"** (the workbook's attributes, bulk schema, validations and sample on
    einvoice1.gst.gov.in, checked 2026-12-17; the API sandbox pages could not be reached from here, the sandbox.co.in copy of the
    1.1 validations was read instead): a JSON **array** of invoices, each `Version`, `TranDtls` (GST · B2B · RegRev N), `DocDtls`
    (INV · `INV-00012` · DD/MM/YYYY in IST), `SellerDtls`, `BuyerDtls` (+ `Pos`), `ItemList`, `ValDtls`. No nulls — an absent optional
    field is left out. Item: SlNo, PrdDesc, IsServc (Y when the code starts 99), HsnCd, Qty, Unit **OTH**, UnitPrice, TotAmt, Discount,
    AssAmt, GstRt, Igst/Cgst/SgstAmt, TotItemVal. Values: AssVal, CgstVal, SgstVal, IgstVal, Discount, RndOffAmt, TotInvVal.
  - **Exact to the paisa.** Everything is added in whole paise: TotItemVal = AssAmt + taxes; TotInvVal = AssVal + taxes − invoice
    discount + round-off (the portal allows a rupee of tolerance; the file needs none). A line's discount sits on its item (TotAmt −
    Discount = AssAmt; `taxable` since 0100); an invoice older than 0100 has none per line, so its discount is the invoice-level
    `ValDtls.Discount`. The round-off is whatever makes the total the printed invoice's total, and the invoice is **not exported** if that
    is not the round-off it printed (±5 paise) or if its lines' tax is not its header's tax.
  - **Place of supply is the property, so CGST + SGST** whoever the buyer is (IGST Act s.12(3) accommodation, s.12(4) restaurant —
    the same line as "Not IGST" in billing-and-invoices.md, and what the printed invoice shows). `Pos` is the property's state;
    `BuyerDtls.Stcd` is the buyer's own (the first two digits of their GSTIN). The inter-state path (`Pos` = the buyer's state, IGST) is
    built and tested behind `options.pos: "buyer"` and **no screen turns it on**.
  - **Left out, each listed with why** (never a broken file): no GST charged (nil-rated, section 9(5) — the invoice's bill is
    `gst_by_operator` — or composition); **liquor** (outside GST, the state VAT has no field); a buyer GSTIN that is not a GSTIN; lines that
    do not add up to the invoice. A voided invoice is dropped quietly.
  - **The buyer's address is not on the invoice** (it holds name, phone, GSTIN). A stay takes the guest record's address (`guests.address`,
    one line, taken apart: a 6-digit PIN, the town = the last part, a trailing state or *India* ignored). Anything still missing —
    legal name (3+ letters), address, city or town, PIN — is listed against that invoice. On one invoice's page the button opens
    *Buyer details for the e-invoice*; what is typed is **not saved in the database** — this browser keeps it per GSTIN
    (`localStorage df-einv-buyers`) and sends it with the next request, so a company billed often is asked once. A range download
    lists the invoices that need it (each a link to the invoice).
  - **The seller** is the property: GSTIN, legal name (else the name; the trade name when it differs), address (`restaurants.address`
    parsed as above, `pincode` and `district` used first), state from the GSTIN. Missing GSTIN / address / town / PIN, a composition or
    unregistered scheme, or a state that is not the GSTIN's stop the whole file, with the list of what to add.
  - **What the portal still checks that DineFlow cannot:** the buyer's GSTIN being active, the PIN belonging to the state, the
    HSN being in the master, the rate being an allowed one, the document number being new for the financial year, and the 30-day
    reporting window for big filers. A payload over 2 MB is refused by the portal; the screen says so (`tooBig`) — choose fewer days.
  - **Traps.** Document numbers must not start with 0, / or - and are upper case (`INV-…` is fine). `Addr1` and `Loc` need 3+ characters.
    `"` and `\` are stripped from every text. Nothing is written to the database; nothing is sent anywhere.

- **Input credit card (`[data-gst-itc]`, Returns, 2026-11-09).** `page.tsx` sums `expenses.gst_amount` for the month (0105;
  voided ones out, `pinned` for the master) and the card shows output tax (the month's CGST + SGST less credit notes),
  input GST from expenses, and the net — "Credit carried" when input exceeds output. Labelled *estimate — your CA confirms
  eligibility*: a 5% restaurant has no ITC at all, and blocked credits (s.17(5)) are the CA's call. Purchases (0001/0073)
  record no GST, so there is nothing to add from them. A login whose role cannot read expenses sees no card.

- **Tally: credit notes and charges (2026-11-09).** `tallyDays` reads, beside the RPC, the period's `credit_notes` (with
  the bill number) and the paid bills with `charges > 0`, pinned for the master; `lib/tally.ts` writes one **Credit Note**
  voucher a note (DF-CN-n, on its day: sales, CGST, SGST debited; the refund credited to Cash / UPI / Card / Other by
  `refund_method`; a paisa gap to Round off) and credits the day's packing & delivery `charges` to the **sales** ledger, not
  Other income (they are part of the taxable supply). `tallyVouchers(…, stays, credits)`; 4 more tests (14 in all). The
  day book has a *Credit notes* sheet; the totals tile reads *Stays · credit notes*.
  *2026-12-17:* the credit-note read is paged (`allRows`) and a failed one is shown. It was one 1,000-row call whose error
  was dropped, so a failed read gave a file with no refunds in it — the period's sales too high in the books. `tally.test.ts`
  +2: a bill refunded in two notes (the 0237 dry run's ₹1,050 bill — ₹100, then the ₹950 left): each note balances and the
  two undo its Sales voucher ledger by ledger (Food Sales, CGST, SGST, Cash net 0); the file credits CGST 25.00 (*No*) on the
  sale and debits −2.38 and −22.62 (*Yes*) on the notes. Still as built: a note's whole taxable part is debited to the sales
  ledger, its share of a service charge or a round-off included (`credit_notes` does not split them out).
  *2026-12-17 (task T6):* the packing & delivery read is paged too (`allRows`, in `bill_no` order — unique per property, so
  no page skips or repeats a bill) and a failed read returns `{ error }`. It was one `.limit(1000)` call whose error was
  dropped: a busy quarter's charges past the first 1,000 bills — or all of them, on a failed read — never reached the sales
  ledger. `app/(app)/tax/tallyDays.test.ts` (4, a mocked Supabase client): 1,501 charged bills over two IST days are all
  counted (₹15,000 and ₹25; two pages, 0–999 and 1,000–1,999, no `limit`); a failed first read, and a failure on the
  second page, each return the error; the master's read is pinned to the property.

- **A credit note on a bill with liquor (0226, 2026-12-12 — the Bar, T7b).** The note carries `vat_base`, `vat`, `vat_lines`
  (billing-and-invoices.md, 0226). **`gst_summary`**: `credit_notes` adds `vat_base` and `vat`; the **VAT** section nets the
  period's notes out (per rate and in total — a note is not counted as a bill) and says what they took back in `vat.credit`;
  Returns shows a *Credit notes* row in the VAT card (`[data-gst-vat-credit]`) and the CSV a *Less credit notes* row.
  **GSTR-1**: the note's GST part is netted in b2cs as before; its `vatBase` comes off table 8 `ngsup_amt` and
  `summary.nonGst`. **Tally**: the Credit Note voucher debits *Liquor Sales* and *Output VAT* as well. `gstr1.test.ts` +2,
  `tally.test.ts` +2, `print/vat.test.ts` +2.
- **A stay's liquor (0225, 2026-12-12 — the Bar, T7a).** Liquor charged to a room reaches the stay invoice as lines
  `{liquor: true, gst_rate: 0, gst: 0, vat_rate, vat}` and `invoices.vat_base` / `vat` / `vat_lines` (front-desk.md, 0225).
  **`gst_summary`** takes `vat_base` and `vat` out of the stay, B2B and stay totals and adds the stay invoices to the **VAT**
  section (bills ∪ stay invoices; Returns says *Bills + stays*, the CSV too). **GSTR-1**: a stay invoice's liquor lines are never
  b2cs, b2b items or HSN rows; its `vatBase` goes to table 8 `ngsup_amt` — `INTRAB2B` when the buyer has a GSTIN, else
  `INTRAB2C` — and to `summary.nonGst`; `tax/actions.ts` reads `vat_base, vat` and passes `liquor: true` per line.
  **Tally**: a stay's liquor line goes to *Liquor Sales* and its VAT to *Output VAT*; the Ledgers file creates the two when any
  stay line is liquor too (`TallyTab`). `gstr1.test.ts` +2, `tally.test.ts` +2.
- **Liquor: outside GST, the state's VAT on top (0221, 2026-12-11 — the Bar, T2; applied live 2026-12-12).** A bill's liquor part is
  `bills.vat_base`, the VAT on it `vat`, per rate `vat_lines` ([billing-and-invoices.md](billing-and-invoices.md),
  2026-12-11); `tax_lines` stays GST only. Everything here keeps it out of GST and reports it apart:
  - **`gst_summary`** — `dining_totals` leave the liquor out (taxable − `vat_base`, value − `vat_base` − `vat`), and a new
    `vat` {count, base, vat, rates [{rate, count, base, vat}], tin}. Returns shows **Liquor · state VAT**
    (`[data-gst-vat]`, a row a VAT rate and the total, the VAT TIN in the title; only when the month has liquor), and the
    CSV for the CA gets the same rows. The *Outward supplies* table was already "Excludes alcohol (no GST)".
  - **GSTR-1** — a bill's `vat_base` goes to table 8 as **`ngsup_amt`** (non-GST supply; `INTRAB2C`, `INTRAB2B` only for a
    bill with a buyer's invoice — which 0221 refuses for a bill with liquor), never to b2cs or hsn; a liquor line
    (`order_items.vat_rate` set → `Gstr1Item.liquor`) is never an HSN row, even beside a 0% dish; a liquor-only bill
    (`tax_lines` []) does not fall back to a blended GST part. `summary.nonGst` {count, value, vat}; the result line adds
    *liquor ₹… in table 8 as non-GST (VAT ₹… goes in the state VAT return)* (`[data-gstr1-nongst]`). `gstr1Month` reads
    `vat_base, vat` in its own request (a missing column → as before) and `order_items.vat_rate` only when that worked.
    `gstr1.test.ts` 16 (+3).
  - **Tally** — `tallyDays` reads the paid bills with `vat_base ≠ 0`, paged (`allRows` — a bar has more than 1,000 in a
    quarter; a missing column → none, any other failure is shown, never passed over as "no VAT") and, per IST day, the
    liquor's share of the taxable sales — `vat_base × (base − service charge) / base` — and the VAT. `lib/tally.ts` splits
    the day's sales into *Food sales* and **Liquor Sales** and credits the VAT to **Output VAT** (Duties & Taxes); before,
    the VAT would have fallen into *Other income*. The Ledgers file carries the two only when a day has liquor
    (`tallyLedgers(…, bar)`); their names are fixed (`BAR_LEDGERS`) and are not in the editable names, because
    `tally_settings_save` keeps only the keys it knows (renaming them needs a migration). The day book gets *Liquor* and
    *VAT* columns when there is any. `tally.test.ts` 17 (+3): a mixed day balances to the paisa (UPI −1,653 = Food 450 +
    Liquor 900 + Service 135 + CGST 12.38 + SGST 12.38 + Output VAT 143.55 − 0.31).
  - **The CA's calls, left as built:** the non-GST value in table 8 is before VAT; the service charge's liquor share carries
    VAT, not GST. The state VAT return itself is not built — the card and the CSV are its figures.

- **Overview → Registration is a `dl` with an `auto` label column and short labels** ("GST rates",
  "CA"). The rates are a wrapping row of chips. As one line in the display face they could not
  break and ran out of the card at every width, 1920 to 412. The month's three figures are tiles
  in `repeat(auto-fit, minmax(8.5rem, 1fr))`, so they reflow rather than crowd.
- **A document's number wraps, never truncates** — it is what an officer asks for at the counter.
- **Wide tables (Returns, Guide) scroll inside `.table-wrap`.** An empty month shows only its
  sentence — no table at all. A header row of eight columns with nothing under it read as broken on
  a phone, and the note in a `colSpan` row before that was cut mid-word.
- **Returns' month on a phone is one stepper bar** (back · month centred · forward, 44px buttons on a
  `--color-fill` bar) with "CSV for your CA" full width under it; from `sm` they share one row with
  the button pushed right. The card titles' notes ("All sales · GSTR-3B…") stack under the title on a
  phone by the global `.card-title:has(> .footnote)` rule. Probe: `five.mjs`.
- **Every filing card and every document card ends in a footer strip** (`CardStrip`, edge to edge,
  2026-10-13 — the owner marked the old small outline button and text links on an iPad). A filing
  card (`FileRow`: `[data-filing]` with `data-state` due / overdue / filed, strip
  `[data-file-actions]`):
  - **due or overdue:** *Mark filed* on a soft green, then *Open portal* (a link, new tab);
  - **while marking:** the date and the ARN open *inside* the card (`[data-marking]`, two equal
    fields) and the strip turns into *Cancel · Save as filed*. There was no way back out before:
    the fields and a Save button simply replaced the actions;
  - **filed:** the ARN is a line in the card (`[data-ack]`), and the strip is *Open portal* plus, on
    the Calendar only (Returns passes no `onUndo`), *Undo filing* (it was "not filed after all").

  A filing card is `rounded-xl border overflow-hidden flex flex-col`, its content in a `p-4 flex-1`
  div, so in a two-up row both strips sit on the row's foot. On the Calendar it is `raised` (the card
  surface and shadow, like the document cards); inside Returns' card it keeps no surface of its own.
  An overdue card keeps its red wash; `CardStrip`'s green is laid over the card colour so it is not
  olive there.

  A document card (`[data-doc]`, strip `[data-doc-actions]`) is `Card` with `!p-0 overflow-hidden
  flex flex-col`. Its strip is *Open copy* on a soft green (only when there is a link), *Edit*, and
  *Remove* in red (it still confirms). The expiry pill stays top right.

  Probe: `taxstrip.mjs`.
- **The tab rail fades only where it scrolls** (`rail-fade` plus `sm:![mask-image:none]`). Without
  the `!` the unlayered `.rail-fade` rule wins and "Guide" looks faded on a screen where it fits.

- **GST maths lives in `packages/shared/src/tax.ts` and in the RPC**, so the web app, the mobile app
  and the printed invoice cannot disagree. Do not add a second calculation in a client component.
- **A tax figure on a settled bill is frozen.** `gst_summary` reads what was charged; it does not
  re-rate.
- **The room slab is a threshold, not a bracket.** Check `room_gst_threshold` semantics in
  `tax.ts` before changing it — getting this wrong misstates a return.
- **This is not tax advice and the screen must not read like it is.** `Guide.tsx` explains; it does
  not instruct.
- **Known gap:** filing documents are not yet stored in-app, and there is no .docx/PDF export. There
  is no storage bucket and no document library in the project yet.

## Verify

```
pnpm --filter @dineflow/web test      # the shared tax maths; gstr1.test.ts (20), tally.test.ts (23) and einvoice.test.ts (27) — 2026-12-17
pnpm --filter @dineflow/web typecheck
node diag.mjs "/tax?tab=overview@1194|…"   # all six tabs × 1366/1194/1024/834/412: 0 spill,
                                           # 0 overlapping text, 0 text past its card
```

Then reconcile `gst_summary` for a demo month by hand against the bills for that month.

`pw/tax-docs.mjs` (scratchpad, 2026-11-22, 24 checks at dark 1440 and paper 412): a throwaway owner signs in, attaches a PDF,
the chip, the row's `file_*`, the object in the bucket, Download's signed link serves `%PDF`, replace/remove clears both, removing
the entry removes the object; the demo property and its objects are deleted after. See testing-and-gates.md, 2026-11-22.

- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

## See also

[billing-and-invoices.md](billing-and-invoices.md) · [legal.md](legal.md) ·
[reports-and-forecast.md](reports-and-forecast.md)
- **By the rate each bill charged (2026-10-29, 0146).** `gst_summary` reads a bill's `tax_lines` (a bill with 5% and 18%
  dishes shows in both rows; it used to divide the tax by the base and print a blended "9.3%"); older bills as before.
  Swiggy / Zomato / ONDC bills are left out of the taxed rows and given as `eco` (section 9(5): the operator paid the GST —
  GSTR-3B 3.1.1(ii)); credit notes issued in the period as `credit_notes` (GSTR-1 9B). The Returns tab shows both in
  *Credit notes · platform sales* (`[data-gst-adjust]`, only when there are any) and in the CSV for the CA. The B2B rows
  had added the bill's service charge to an invoice value that already held it; they use the invoice's own value now.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
