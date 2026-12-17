# Housekeeping (hotel / resort only)

**Route** `/housekeeping`
**Files** `app/(app)/housekeeping/page.tsx` · `HousekeepingClient.tsx` · `actions.ts`
**Reads** `rooms`, `bookings`, `housekeeping_tasks`
**Writes** `set_room_condition`, `inspect_room`, `hk_build_sheet`; a task's Start / Done / Give to through
`clean_take` / `clean_done` / `clean_assign` (0111 — [cleaning.md](cleaning.md))

## What it is

The live room-status board in housekeeping's own words, the supervisor's sign-off, the day's task
sheet in one press, and the discrepancy report that used to wait for the night audit.

## How it works

**The four conditions**, in the colours housekeeping boards have used for decades:

| Condition | Colour | Means |
| --- | --- | --- |
| `dirty` | red | needs cleaning |
| `clean` | **amber** | cleaned, not yet inspected |
| `inspected` | green | signed off, sellable |
| `pickup` | blue | occupied, needs a touch-up |

A room is sellable when it is `inspected`, or `clean` if the property has `hk_inspect_required` off.

**The card.** A colour rail down the left edge carries the condition; the pill repeats it in words.
The identity block is the guest or "Vacant", then the since-line, then a hairline, then the actions.
Every state puts its buttons through **one grid** — one action fills the row, three put the one you
will press on top — so a board of thirty rooms is one shape repeated rather than four.

Action tones: *Cleaned* / *Touched up* / *Pass* are green-tinted, *Fail* is outline with red text,
*Pickup* and *Dirty* are plain outline. A filled red *Fail* on thirty cards reads as thirty problems.

**Discrepancies** are computed live in the client: occupied with nobody checked in, a guest checked
in to a room not marked occupied, a room on sale that housekeeping calls dirty, a guest past their
check-out date.

**`hk_build_sheet`** adds a stayover service for every occupied room tonight and a clean for any
dirty room without a ticket.

## Before you edit

- **A room card has two shapes, the phone's and the wide one.** Both are in the DOM and one is
  `display: none` at each width, so a width has one grid item per room — a probe must read the
  *visible* card (`offsetParent`), or it finds the hidden copy first.
  - **Phone (below `sm`), as it was:** the number (30px), the guest or "Vacant", the state chip; a
    `min-h-5` line with the since-time and "out MM-DD" / "Due out"; then the **action dock** in one
    row — every move the room allows, all visible (the owner asked for no hidden menu), as equal
    tiles, icon over label (`.dock-tile`, 52px, 56 on touch): Cleaned / Touched up / Pass in green,
    Fail red, Pickup blue, Dirty grey. One to a row under 520px, `auto-fill minmax(15rem)` to 639.
    Probe: `dock.mjs` (390 both themes, 600).
  - **Wide (`sm` and up, `[data-room]`, an `@container`): three quiet rows, 130px at every
    width.** The number in plain display type with the condition as its pill on the right (the
    only colour up top — `COND[...].chip`, dot + word); then the guest (or Vacant / Reserved /
    Cleaning, or the repair note) and the one thing to know — "Due out" in red on the day,
    "Awaiting sign-off", "Out 17 Sep" (`dayMonth`; en-IN says "Sept"), how long ago, or the repair
    state in red; then **the actions as the card's footer strip** (2026-10-12, modelled on the Menu card's footer at
    the owner's request): a hairline across, a band of `--color-fill` at 45% from edge to edge (`-mx-3
    -mb-3`, the card `overflow-hidden`), one equal section per action (`repeat(n, minmax(0,1fr))`) split
    by hairlines, 44px tall (40px below 1280 — iPad and tablet, at the owner's request; 36 was a touch too low), `FOOT` tones — the main move on the green wash, the rest in their colour.
    It replaced the pills below, which read as loose buttons. (The pills were 30px to the eye, `rounded-full`, `!min-h-0` against the 44px button floor). Only the main move (Pass /
    Cleaned / Touched up) has a fill, the green wash (`SEG.go`); Fail, Pickup and Dirty are a
    hairline outline with the word in red / blue / grey, washing with their colour on hover. The
    finger still gets 44px: an invisible `::before` 7px above and below and 2px each side, with
    `min-w-10` (40 + 4) — the `.switch` trick. There is no Ready / Occupied / Sign-off pill — the
    condition pill and the second line say it; a room out of order has one, Back in service.
    Icons beside the words from a 15rem card; text only below (an iPad-portrait third), at 11px with
    6px sides and 3px gaps, so 101's four pills fit in 181px. **Four tries before this were sent
    back:** a 52px tinted number tile with a 2×2 dock (~250px); a 44px tinted tile and filled tiles
    in a row; the same with tile looks mixed in a row; and a full-width outlined bar ("looks like a
    big button"). Each was too heavy — the fix was making the actions smaller, not rearranging them.
    A probe must not read a pill's `scrollWidth`: the `::before` makes it 4px wider than the box.
  - **Three across from `sm`, four from 1800px** (`sm:grid-cols-3 min-[1800px]:!grid-cols-4` — the
    `!` because Tailwind emits the arbitrary `min-[1800px]` before `sm`, which then won at 1920),
    **top-aligned** (`sm:items-start`): every card has the same three rows, so every card is one
    height and every row is level. Between 640 and 1023 the floor's padding (`sm:p-2.5`) and the
    grid gap (`sm:gap-2.5`) give back the few pixels that keep four segments ≥44px in a third.
  Probe: `hk.mjs`.

- **Floors are an accordion** (`openFloor`: a floor number, `"all"` or null). The first floor is
  open; opening another closes it; tapping the open one closes it. The board head is "FLOORS n" and a
  segmented switch, One at a time | All open; tapping a floor while all are open shows just that one.
  Each floor head: its number in a tile (filled when open), bold name, tags for rooms / dirty /
  out of order (or "all clear"), and the chevron in a round button. Probe: `acc.mjs` (1440 dark, 390 paper).

- **On a phone the page is two tabs** — `Segmented` Rooms n | Tasks n (`view` state, `sm:hidden`).
  Rooms holds the discrepancies and the board; Tasks the task panel (To do · In progress · New task tabs, since
  2026-11-04) and Recently done. Each side is hidden with `max-sm:hidden`, so from `sm` both show and there is no
  switch. The switch is not sticky: the TopBar already sticks at top-4 and they would collide.
  Probe: `hktabs.mjs` (390 both themes, 834).

- **An out-of-order room card says why and how it comes back**: the open maintenance task for that
  room number (Waiting for repair / Being fixed, its note and age, or "No repair task open"), and
  Back in service → `setRoomStatus(id, "available")` from `../rooms/actions`, which marks it clean
  so a supervisor still inspects it before it sells. It was an empty dark block on the board.


- **The task sheet is one tabbed panel (2026-11-04 — see the end of this note); Recently done beside it from `xl`.** It
  was two columns with the New task form beside them. The button says "Done" (never "Done · room ready" — it ran out of a
  narrow card); what it does to the room is in its title.

- **Do not use `--color-saffron` or `--color-mint` for the clean/inspected distinction.** Both alias
  to the tint (green) in the dark theme. That is exactly how the board ended up showing amber
  *Clean* pills inside green frames, indistinguishable from the inspected rooms beside them. Use
  `var(--color-orange)` and `var(--color-tint)` explicitly.
- **`mt-auto` belongs on the footer, not on the since-line.** Put it on the since-line and the slack
  a stretched grid row leaves opens up *between* "Vacant" and the timestamp, which reads as a bug.
- **Check-out creates a cleaning task automatically.** Do not add a second one.
- **A task says whose it is (0111).** Start and Done go through `clean_take` / `clean_done` (they refuse a task given
  to someone else, and name who is on it); the card shows *Given to … by …* or *… · since …*; an owner, manager or
  supervisor has a *Give to…* select under the buttons; *Recently done* says *by … · took n min*. `page.tsx` reads
  `profiles` for the names. `setTask` (a direct update) is no longer called here; the `_hk_who` trigger would still
  put the name on it. The same tasks are on the Cleaning board. Someone else's task shows whose it is instead of Start
  and Done (0112). `inspect_room` (0112) also writes the inspection on the clean it inspects and gives a failed
  room's re-clean back to whoever cleaned it; `bump()` revalidates `/cleaning` too.
- **A green "Dirty" button reads as approval**, which is the opposite of what it does.

## Verify

```
node toolbars.mjs        # the condition-count rail at 4 widths
pnpm --filter @dineflow/web typecheck
```

Then shoot the board at 1440 and 412, **in both themes** — the rail colours and the tinted buttons
are the whole point and they are theme-dependent.

## See also

[front-desk.md](front-desk.md) · [rooms-and-reservations.md](rooms-and-reservations.md) ·
[design-system.md](design-system.md)
- **Each room and each task waits on its own answer** (2026-10-18): `act(fn, key)` with the room's or task's id; one
  shared `pending` used to grey the whole floor while any one tap was answering. Build today's sheet and Add task still
  hold the screen.

- **Give to… offers the team the work belongs to (2026-10-21, the owner: "it shows the owner").** `crewFor(task)`: a
  clean, stayover, turndown or pickup → Housekeeping; maintenance → Engineering & maintenance — by `deptOf` (department,
  else position, else role). Never the owner or a manager. With nobody in that team yet, the housekeeping-role and
  general staff. Whoever has it now stays listed. `page.tsx` reads `department, position` for this. **Recently done**
  is one row per task (key card, what, by whom and when, *n min* in green); **New task**'s button is the green
  `svc-btn go` and reads *Choose a room first* until one is. shots39: the clean offered Room Attendant + Floor
  Supervisor, the maintenance task the engineer alone; never the owner or the chef.
- **Short copy** (2026-10-23): subtitles and hints cut to a few words.

- **The phone card, the discrepancies and the room numbers, redrawn** (2026-10-23, the owner: "not looking good"; "the
  numbers like the flap design"). Room numbers are `FlapSpell` tiles — on the phone card (`[data-room-head]`), the wide card,
  the task cards (`[data-task-room]`), Recently done and the discrepancy rows. The phone card's head: the number, then the
  guest (or Vacant / the status) in bold with "condition · since" under it, the condition pill on the right; the out / due /
  repair chips only when there is one. **Discrepancies** are "Needs a look" (`[data-discrepancies]`): an amber head with the
  count, then a row each — the room's tiles, what is wrong in bold, why in a quiet line ("Ravi is past check-out" / "Was due
  out 20 Oct").
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.

## 2026-10-30 — Room status, the bosses' screen (0157)
- **The owner: "change the name — not Housekeeping — and show it only to the owner, manager and supervisor."** The menu, the
  page head and its title, the Staff → Access tick, Assist, the control-room tile and Night audit say **Room status**; the route
  `/housekeeping` and the module key `housekeeping` stay. The employee, front-desk and housekeeping role ceilings and defaults lost
  it (constants.ts, 0157 — `effective_modules` keeps a module only inside the ceiling, so ticks naming it simply stop working), and
  so did every staff-level position list (attendants, trainee, laundry, night auditor, the trades). Attendants work from the
  Cleaning board; their room alerts follow their team, not this module (`kindsFor`). The Laundry Attendant now starts on Cleaning.
- **Fail asks in the app's dialog (2026-10-31)** — `askText` with the reasons Bathroom · Linen · Dust · Smell · Minibar, "Fail room",
  red; `min: 0` because `inspect_room` (0112) takes an empty reason as "Failed inspection" — as the browser's prompt allowed.
- **2026-11-01:** Start is the team's (0158 `clean_take` refuses an owner, manager or supervisor): a boss's task card shows
  Done across the row and gives the task out with Give to…, whose list never holds a boss (`CLEAN_BOSSES`).

- **2026-11-01 — giving tasks out is narrower than signing rooms off (0159).** `page.tsx` passes `canAssign` (`CLEAN_BOSSES`:
  owner, manager, supervisor) beside `canInspect` (still with `supervisor_2`). `canAssign` decides the Give to… select
  (`[data-task-assign]`), the **New task** card, Start (a boss starts only what was given to them) and "X's task — ask a supervisor";
  `canInspect` keeps Pass / Fail / "Supervisor signs off rooms". A Floor Supervisor: Pass / Fail and Start, no Give to…, no New task.
  On a phone the tasks are behind the **Tasks** segment (a probe taps it before counting Start).

## 2026-11-03 — what this board says now decides booking and check-in (0166)
- "A room is sellable when it is `inspected`, or `clean` if the property has `hk_inspect_required` off" is now enforced:
  `check_in` and a booking from today refuse a room that is dirty, being cleaned, owed a touch-up, not inspected where required, out
  of order or still holding a guest (`_room_not_ready`, data-and-rls.md). Front desk's New booking shows the same why on each tile
  (front-desk.md).

## 2026-11-04 — only rooms without a guest on the board; the tasks in three tabs
The owner: "if the room is occupied or the guest is in, don't show that room here"; "Give to on top, Done at the bottom"; "tab
options like To do, In progress and New task only".
- **The floor board shows a room only when no guest is in it** — `guestIn(r)`: a checked-in stay on it (`byRoom`) or `status =
  occupied`. So a floor head's **"n rooms" counts the rooms without a guest**, with a blue **"n in use"** tag
  (`[data-floor-in-use]`) for the rest; a floor whose every room has a guest still folds open to "Every room has a guest"
  (`[data-floor-full]`). The phone's *Rooms n* counts the board too. The condition chips in the toolbar and **Needs a look** still
  read every room. The board no longer offers *Pickup* / *Touched up* (those were only for rooms with a guest): a stayover or a
  touch-up is a task — *Build today's sheet* adds a stayover for every occupied room, and New task lists every room ("· guest in").
- **The task sheet is one panel** (`[data-task-panel]`) with a tab bar (`[data-task-tabs]`, `role=tablist`, each
  `[data-task-tab=todo|doing|new]` with `aria-selected`; Reservations' plain three-part control): **To do** and **In progress**
  with their counts (`[data-task-count]`), **New task** only for `canAssign` (the form, unchanged in what it sends; after Add task
  it goes back to To do and says "Task added"). The chosen list is a grid of cards (`[data-task-list]`, `auto-fill minmax(17rem)`).
  The tinted To do / In progress columns and the separate New task card are gone; **Recently done** sits beside the panel from
  `xl` (340px), under it below.
- **A task card: *Give to…* first, then Start / Done at the foot** (`[data-task-assign]` above `[data-task-actions]`,
  `[data-task-done]`); the actions keep `mt-auto`, so cards in a row end level.

## 2026-12-17 — bosses only: the bosses are offered

`crewFor` offers the owner / manager / supervisor themselves when the property has nobody below them (an owner-run place, the Try Demo), so a task can still be given and finished — the same rule as JobCard `peopleFor`; see cleaning.md.
