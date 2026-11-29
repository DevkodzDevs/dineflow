# Neighbours (the local network)

**Route** `/neighbours`
**Files** `app/(app)/neighbours/page.tsx` · `NeighboursClient.tsx` · `actions.ts`
**Reads** `neighbours_cache`, `restaurants`, `profiles`, `ingredients`, `labourers`
**Writes** `network_join`, `network_status`, `network_prices`, `network_demand`, `surplus_post`,
`surplus_feed`, `surplus_claim`, `surplus_close`, `standby_offer`, `standby_feed`, `standby_book`

## What it is

Opt-in cooperation between nearby properties on DineFlow: what ingredients cost around here, who
has surplus stock going spare tonight, and which standby staff are free. A property that has not
joined sees an invitation and nothing else.

## How it works

**Joining is explicit** (`network_join`) and reversible (`network_status`). Until then no data about
the property leaves it.

**What is shared is aggregated, not itemised.** `network_prices` returns what the area is paying
for an ingredient; `network_demand` returns how busy the area is. Neither names a property.

**Surplus** is deliberate and named: `surplus_post` offers a specific quantity, `surplus_feed` lists
what is on offer, `surplus_claim` takes it, `surplus_close` ends it. **Standby** is the same shape
for people.

`neighbours_cache` holds the computed neighbourhood so the screen does not recompute a geographic
query on every load. `district`, `pincode` and `network_alias` on the property control the radius
and the name others see.

## Before you edit

- **This is the one screen where a property's data can reach another tenant.** Every RPC here is a
  deliberate hole in the tenant wall and each one must aggregate or anonymise. Adding a field to a
  network RPC is a privacy decision, not a feature.
- **`network_alias` exists so a property can take part without being named.** Never fall back to
  the real name when the alias is set.
- **Leaving must stop the sharing immediately**, including anything cached.
- **The privacy sheet on this screen is what the owner consented to.** If you change what is shared,
  change that copy in the same commit — and check [legal.md](legal.md).
- **The four section tabs are an even 2×2 on a phone** (`grid grid-cols-2`, 48px tiles, icon and a
  truncating label, left-aligned); from `sm` they are the original wrapping chips. As chips on a
  phone they broke two-and-two at uneven widths. Probe: `five.mjs` (Neighbours at 412/834/1440).
- **A stream's two empty states are the app's `Empty`** (2026-11-29, the owner: "like the Reservations empty design"): fewer
  sharing than `min_contributors` → *Not enough neighbours yet* ("n of m nearby properties sharing · figures show at m", the
  people icon); the stream switched off → *… is switched off* with **Turn it on** (the lock). They were a one-line info card
  and a one-off centred card. design-system.md, *`Empty` from sm up*.

## Verify

```
node dialog-audit.mjs    # "Sharing & privacy" is one of the 35 audited dialogs
node audit-isolation.mjs # tenant isolation — 66 policies, cross-tenant read/write refused
```

- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

## See also

[data-and-rls.md](data-and-rls.md) · [legal.md](legal.md) · [inventory.md](inventory.md)
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
