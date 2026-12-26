# Guests and customers

**Routes** `/guests` (hotel side) · `/customers` (dining side)
**Files** `app/(app)/guests/page.tsx` · `GuestsClient.tsx` · `app/(app)/customers/CustomersClient.tsx`
· both `actions.ts`
**Reads** `guests`, `customers`, `loyalty_ledger`, `bills`
**Writes** `customer_upsert`, `customers_overview`, `loyalty_adjust`

## What it is

Two registers for two kinds of person. A **guest** stays in a room and has a stay history. A
**customer** eats, has a phone number, and earns loyalty points. A property can have both.

## How it works

**`/guests`** lists everyone who has ever stayed. A row click opens a `Sheet` with the person's
details and their stays; each stay links through to its folio. On a phone the stay rows wrap:

```tsx
<Link className="flex flex-wrap items-center gap-x-3 gap-y-1.5 …">
  <span className="min-w-[12rem] flex-1">…</span>
  <span className="flex items-center gap-3 ml-auto shrink-0">…</span>
```

A VIP carries a star; `preferences` is free text the front desk reads at check-in.

**`/customers`** is the dining register. `customers_overview` returns the aggregate — spend, visits,
last seen — in one call rather than per row. `loyalty_ledger` is append-only: points in, points
spent, each with a reason. `loyalty_adjust` writes a manual correction with a note; it never
overwrites a balance. A refund takes back its share of the points the bill earned as a `reversal`
row, "Refund CN-0001" (0237 — [billing-and-invoices.md](billing-and-invoices.md)); points redeemed
on that bill stay spent. A voided bill gives back the points redeemed on it and takes back what it
earned, never below zero — and (0241, 2026-12-17) its ledger row is what was taken,
not all it earned. `loyalty_adjust` refuses a take larger than the balance ("only N points
available", 0077), so it never needs to stop at zero. Today's only drift on live (8 customers) is one
demo property's balances written without ledger rows ([data-and-rls.md](data-and-rls.md) → 0241).

**Ideas from your sales** (`customers/MarketingIdeas.tsx`, above the filter chips). *Get ideas*
calls `marketingIdeas()`: the last 30 days of order lines (cancelled orders left out) become
`salesFacts` — orders, average ticket, top and slow dishes, quietest and busiest day, a slow daypart
in IST — plus how many customers are lapsed, new, regulars or can redeem points. With
`ANTHROPIC_API_KEY` the model writes up to four campaigns from those facts in the house `VOICE`;
without it (or if the call fails) `readyIdeas` writes them from the same facts and the card says
*from your numbers*. Every idea names an audience that is one of this screen's filter chips
(`inAudience` uses the same rules), so *Send to N · Not seen lately* opens a sheet listing those
people, each with a WhatsApp link carrying the message and their first name. **Nothing is sent and
nothing is written** — the owner presses send in WhatsApp, one at a time. `lib/marketing.ts`, 4
tests.

An idea's offer and timing are wrapping tags, not `Pill`s — a pill is one line, and "A free dessert
with any Meen kuzhambu on Tuesdays" ran out of its card at 834.

Coupons are checked at the till by `coupon_check` (see
[billing-and-invoices.md](billing-and-invoices.md)).

## Before you edit

- **Feedback is a chip on Customers** (`?tab=feedback`, 0103): the last chip, its count the unread notes. It
  swaps the cards for `FeedbackBoard.tsx` — the 30-day average and a 5→1★ spread, *All · Unread · 3★ or less*,
  then one card per note (red edge at 3★ or less, green above), tags, the note, Call / WhatsApp when there is a
  phone and **Mark read** (`feedback_seen`). The search box searches the notes; CSV hides. From `xl` the chip rail
  does not shrink or fade (`xl:shrink-0 xl:![mask-image:none]`) — with six chips the last one was clipped at 1440.

- **Customers is Simple Service (2026-10-15).** `SvcHead` ("People who come back — call or WhatsApp them in one
  tap") with **Add customer** · the occasions card · a 56px search (`placeholder="Name or phone"`, the `/` key) and
  chips with counts — All, Regulars, New, Not seen, Can redeem (when loyalty is on) — and CSV · one card per guest
  (`[data-customer]`): a coloured initial (one of the board's hues, by name), the name (a button,
  `data-open-customer`, opens their record) with *Regular* from three visits, the phone as "98401 22334", three
  boxes — Visits, Spent, Last ("2 days ago", "3 wks ago", red past 60 days) — points when loyalty is on, then
  **Call** and **WhatsApp**. Sixty at a time with *Show more* (up to 1,000 are fetched). The four stat tiles and
  Ideas from your sales sit under the cards now.

- **The loyalty ledger is append-only.** A balance is the sum of the ledger, never a stored number
  somebody can edit. A function that moves a balance writes the same amount to the ledger — what it
  actually moved, after any stop at zero (0237, 0241). Master control → Testing's *Loyalty points match
  their ledger* counts the guests where the two differ.
- **Guests and customers are separate tables on purpose.** Do not merge them; the hotel side needs
  ID and address fields the dining side must not collect.
- **Under India's DPDP Act the property — not DineFlow — is the Data Fiduciary for these people.**
  Adding a field here adds an obligation for every property. See [legal.md](legal.md).
- **`guests-test.mjs` edits a real guest and puts it back.** Any test you add here must restore what
  it touches.

## Verify

```
node guests-test.mjs     # 17 checks, ending with
                         # 'put back: "Arjun Prakash" restored to how it was found'
```

## See also

[front-desk.md](front-desk.md) · [legal.md](legal.md) ·
[billing-and-invoices.md](billing-and-invoices.md)

- **CSV exports neutralise formulas** (`lib/csv.ts`, `csvCell`): a cell starting = + - @ gets a leading
  apostrophe (numbers, negative ones too, are left alone). Customer names arrive from public orders.
  Tax's GST export uses the same helper.

- **Give or take points is a tidy form** (2026-10-20, the owner: "alignment and spacing not good"). `[data-points-form]`:
  a title row (gift icon, one line of why, the balance now as a pill); a **Give / Take back** segmented choice
  (`[data-points-mode]`, `[data-points-mode-pick]`) so nobody types a minus sign — the action still gets the same signed
  number (`loyalty_adjust`); the amount as digits only with a "pts" suffix (`[data-points-amount]`) and quick picks
  +50 / +100 / +200 / +500 (`[data-points-quick]`); **Why** full width (`[data-points-why]`); "Balance after: N points"
  (red under zero) beside the Apply button (`[data-points-apply]`, green "Give N points" / red "Take back N points",
  full width on a phone). The loyalty-off notice is an info row (`[data-loyalty-off]`); no movements is a small empty
  state (`[data-points-empty]`). **Fixed on the way:** after Apply the list reset to `null` and `load()` — which only
  fetches when the list is empty in its own stale closure — never fetched again, so the history stayed a shimmer; it
  now refetches directly.

## Customers as cards or a grid (2026-10-23)

As Staff: a Cards · Table switch beside the search (`df-view:customers`, a pick is kept); the grid from md and the cards on a
phone until one is picked. `CustomersGrid.tsx` (`[data-customers-grid]`): Name (initial, a star for a regular, tags), Phone,
Visits, Spent, Last visit (red past 60 days), Points (with loyalty on), First visit, Birthday — by the grid's own width;
every column sorts; Call and WhatsApp are round keys at the row's end. **A row opens the customer's own sheet** (details, bills,
points) — the same dialog the card's name opens. The cards are untouched.
- **The filter row stays inside the page (2026-12-26).** From 1280 to about 1600 the chips and CSV could not shrink (`xl:shrink-0`) and
  pushed the page 6–18 px sideways; the row now slides inside itself. The search has its own row under 1700px: beside the chips it was squeezed to its icon at 1440.
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.
- **Guests: Cards · Table (2026-10-25, the app's ViewSwitch, `[data-view-switch=guests]`).** The table was 860px wide and a
  phone scrolled it sideways. Cards below md (`[data-guest-card]`): the initial, the name and VIP star, the phone (or email,
  or the ID), what they like, and stays · last stay · lifetime; a tap opens the same sheet. The table from md. A bar shows
  how many guests. `df-view:guests`.
- **A guest's Every stay on a phone (2026-10-26, the owner: "not looking good").** `[data-stays-phone]`: each stay one row — the
  room number on its own tile ("ROOM 207"), the dates as days ("1 Sep → 2 Sep 2026") with the nights, the state as a coloured dot
  and word, the amount and the chevron; under them three figures, First stay · Stays · Total (`[data-stays-sum]`). From sm the
  rows and the sentence are as they were.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **Guest book cards, 2026-10-31 (the owner: "design is not good — equal spacing").** Equal-height cards (`[data-guest-card]`) in
  `minmax(0,1fr)` columns (1 / 2 from sm / 3 from xl / 4 from 1700px), the stat foot pinned to the bottom. Head: a 48px initial on a
  soft wash picked from the name (VIP: amber with a ring, `[data-guest-vip]` pill with a star — champagne turns silver in dark), the
  name, the phone as a `tel:` link (`[data-guest-call]`, 44px on touch; else the email, the ID or "No contact" at the same height). One
  preference line, always there (`[data-guest-pref]`, "No preferences yet" faint). Foot (`[data-guest-stats]`): Stays · Last stay ·
  Lifetime evenly; a guest with no stays gets one "New guest" chip (`[data-guest-new]`) and "Added <date>". The card opens through a
  full-size button under its content (`[data-guest-open]`, `aria-label="Open <name>"`) — `role=button`/`tabIndex` moved there from the
  card div, so the tel link is not nested in a button. Wide screens still open on the Table view; Cards is a tap away.

## 2026-12-19 — /customers is locked to those who hold Customers
`customers` is in `lib/routeModule.ts` ROUTE_MODULE now; before, any signed-in staff member opened the dining register (names,
phones, visits, feedback) by typing the address (A-to-Z test F1, 168 of 245 logins). The data is still readable through the API by
every role of the property — the separate read-policy item (F2), not fixed here. [shell-and-nav.md](shell-and-nav.md)
