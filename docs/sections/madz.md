# Madz — talk to the robot (2026-12-23)

**Routes** `POST /api/madz` · no screen of its own: a card that opens beside the [pet robot](pet-robot.md)
**Files** `components/shell/MadzTalk.tsx` (the double tap) · `components/shell/MadzCard.tsx` (the card, its own chunk) ·
`lib/madz/commands.ts` (+ `.test.ts`) · `lib/madz/run.ts` · `lib/madz/ai.ts` · `app/api/madz/route.ts` · one line in `PetRobot.tsx`
**Reads** with the signed-in person's own sign-in: `dining_tables`, `orders` (+ `order_items`), `bills` (+ `payments`), `kots`,
`rooms` (+ `room_types`), `bookings` (+ `guests`), `housekeeping_tasks`
**Writes** two things only, with the person's own sign-in and rights: new `dining_tables` rows (owner / manager), and
`merge_orders(p_from, p_into)` — the same function the Orders screen's *Merge* uses

## What it is

Double-tap (or double-click) the robot on any work screen and Madz opens beside it and listens. Speak or type; the answer comes
out of the robot as a letter that flies to the card and opens into a reply, and the robot reacts (waves when it opens, thinks
while it works, cheers when something was done, looks surprised at a problem). A reply that names a screen opens that screen.

What it understands (English, Tanglish and Tamil; numbers as digits or words):

| Say | Madz does |
| --- | --- |
| "join table 4 and 5", "T4 um T5 um serthu vidu", "டேபிள் 4 டேபிள் 5 ஜாயின் பண்ணு" | merges table 5's open order into table 4's (one order, one bill); if one or both are free it says so and what to do |
| "create 4 tables on the first floor", "add 3 tables in terrace, 6 seats each", "முதல் மாடியில் 5 டேபிள்" | adds that many tables in that area, named after the property's own style (T15, T16… or Table 15… or 15…), 4 seats unless told |
| "is bill 23 paid?", "பில் 23 பே ஆச்சா" | paid (amount, when), part-paid (in / still due), unpaid (opens the bill) or voided |
| "is room 102 clean?", "ரூம் 204 க்ளீனா இருக்கா" | clean and free / being cleaned / blocked for maintenance / occupied by whom, checking out when / reserved; plus an open cleaning task |
| "what about table 7" | free / reserved, or its order: lines, how many still to serve (opens the order) |
| "open the kitchen", "go to billing", "கிச்சன் காட்டு" | opens that screen — only one the person's role can open |
| "what's happening?", "ippo enna nadakuthu" | today's takings, open orders, tables in use, kitchen tickets (late, ready), unpaid bills, rooms — only what the role can see |

Anything else goes to the model (`lib/madz/ai.ts`) **only** when the AI key works and the property has the `ai` add-on; the model
may only pick one of the same commands. With no working key (launch.md A13) the rules above still work.

## How it works

- **Who sees it.** Only where the robot is on: the `pet-robot` add-on for the property **and** the device's own switch. The API
  refuses with 403 without the add-on. Not on `/login`, not on the idle screen, not on the pages where the robot waits away.
- **The double tap.** The robot's layer never takes a tap (`pointer-events: none`), so `MadzTalk` asks the robot where it stands
  five times a second (`host.stats()`, a tiny message to its worker) and watches taps go by. A tap on the robot's **body** (a narrow
  box, `onRobot`) belongs to the robot: two within 420 ms open Madz; a single one is handed on 300 ms later to whatever is under
  the robot (`elementFromPoint` → focus / `click()`), so a button the robot stands on still works. A tap on a menu, sheet, dialog or
  the tab bar (anything at z-index 29 or above) is never touched. Taps beside the robot are never touched.
- **The card** (`MadzCard`, loaded on the first double tap): the browser's own speech recognition in the app's language
  (`df-lang`: `en-IN`, `ta-IN`, `hi-IN`), interim words shown as heard; a mic button and a text box. The phone gets a sheet above
  the tab bar; wider screens a 360 px card beside the robot. Esc or ✕ closes it. It stays open across the screen it opens.
- **The API** (`/api/madz`): signed in, add-on on, 40 asks per 10 minutes per person, 300 characters. Rules first
  (`commands.ts` → `parse`), the model only for what the rules did not catch. Answers `{ say, tone, go?, did?, cmd, by }`.
- **The hands** (`run.ts`): every read and both writes run with the person's own Supabase client, so the database rules, the role
  fences of 0200/0245 and `merge_orders`'s own checks apply exactly as on the screens. In code on top: adding tables is owner /
  manager only; joining needs the floor; bills need money; rooms need rooms; a screen must be one of the role's modules.
- **Times** said back are "12 min ago", "3 h ago", and after a day the date and time in India time (`fmtDate` / `fmtTime`).

## Things that went wrong

- 2026-12-23: the first double tap on the dashboard also clicked the tile under the robot (opened Online orders) — the layer lets
  every tap through. Fixed by owning taps on the robot's body and handing a single one on (above). The probe checks both.
- `host.stats()` kept one waiter: two callers at once (Madz's poll and a probe) left one promise hanging forever. It keeps a list now.
- `\b` does not work before Tamil letters in a JavaScript regex: the Tamil words sit in their own alternation (`(?:\bbill|பில்)`).

## Rules

- Madz never does what the person could not do with the buttons. A new write goes through an existing `security definer`
  function or a table the person may already write, and is listed here and in decisions.md.
- Records are data. Nothing read from the database is ever taken as an instruction.
- Keep the card in tokens and above the robot (z-40); keep the robot's hit box narrow.

## Verify

- `pnpm vitest run lib/madz` — the parser (English, Tanglish, Tamil, numbers in words, table names, next names).
- On local staging: the scratchpad `madz/probe.mjs` (see testing-and-gates.md, 2026-12-23 Madz) — signs in, double-taps, sends
  each command, checks the database, puts back what it changed.
