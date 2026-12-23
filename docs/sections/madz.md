# Madz — talk to the robot (2026-12-23)

**Routes** `POST /api/madz` · no screen of its own: a small speech bubble over the [pet robot](pet-robot.md)'s head
**Files** `components/shell/MadzTalk.tsx` (the double tap) · `components/shell/MadzBubble.tsx` (the bubble, its own chunk) ·
`lib/madz/commands.ts` (+ `.test.ts`) · `lib/madz/run.ts` · `lib/madz/press.ts` (the robot presses a button) ·
`lib/madz/voice.ts` (+ `.test.ts`) · `lib/madz/ai.ts` · `app/api/madz/route.ts` · one line in `PetRobot.tsx` · the `.madz-*`
styles at the end of `app/globals.css` · three `data-kot-*` attributes on the Kitchen ticket (`KitchenClient.tsx`)
**Reads** with the signed-in person's own sign-in: `dining_tables`, `table_cleanings`, `orders` (+ `order_items`), `bills`
(+ `payments`), `kots`, `rooms` (+ `room_types`), `bookings` (+ `guests`), `housekeeping_tasks`
**Writes** two things itself, with the person's own sign-in and rights: new `dining_tables` rows (owner / manager), and
`merge_orders(p_from, p_into)` — the same function the Orders screen's *Merge* uses. Everything else it "does" by pressing the
real button on the screen (below), so the write is that button's own.

## What it is

Double-tap (or double-click) the robot on any work screen: a hand-drawn speech bubble pops up over its head and it listens.
Say it (or tap the bubble and type). The answer is short — "Clean and free.", "Bill 23 is paid." — shown in the bubble **and
spoken**, in the language it was asked in: English, Tamil, or Tamil mixed with English the way people talk. The bubble follows
the robot, fades a few seconds after the voice ends, and closes on a tap or Esc. A double tap while it is open listens again.

When you ask it to *do* something on the screen, the robot flies to that button, lands on it, points — and presses it:

| Say | Madz does |
| --- | --- |
| "send this order to kitchen", "கிச்சனுக்கு அனுப்பு", "kitchen-ku anuppu" | on the till: presses **Send to kitchen** (an empty ticket: "add dishes first"; not on the till: "open the order first") |
| "start cooking T7", "T2 order is ready", "order 650 served", "ஆர்டர் 650 சர்வ் பண்ணியாச்சு" | opens the Kitchen board if needed and presses **Start cooking / Food ready / Served** on that ticket. No table or order named and more than one waiting: "Which one? T7, T11…". Nothing in that column for it: says so |
| "join table 4 and 5", "டேபிள் 4 டேபிள் 5 ஜாயின் பண்ணு" | merges table 5's open order into table 4's (one order, one bill); if one or both are free it says so |
| "create 4 tables on the first floor", "முதல் மாடியில் 5 டேபிள்" | adds that many tables in that area, named in the property's own style, 4 seats unless told |
| "is bill 23 paid?", "பில் 23 பே ஆச்சா", "bill 23 pay aayiducha" | paid / part-paid / unpaid / voided |
| "is room 102 clean?", "ரூம் 204 க்ளீனா இருக்கா" | clean and free / being cleaned / blocked / occupied (by, until) / reserved |
| "is table 7 clean?", "what about table 7" | clean and free / needs cleaning / being cleaned / reserved, or its order |
| "open the kitchen", "கிச்சன் காட்டு" | opens that screen — only one the person's role can open |
| "what's happening?", "ippo enna nadakuthu" | today in two lines — only what the role can see |

Anything else goes to the model (`lib/madz/ai.ts`) **only** when the AI key works and the property has the `ai` add-on; the model
may only pick one of the same commands. With no working key (launch.md A13) the rules above still work.

## How it works

- **Who sees it.** Only where the robot is on: the `pet-robot` add-on for the property **and** the device's own switch. The API
  refuses with 403 without the add-on. Not on `/login`, not on the idle screen, not on the pages where the robot waits away.
- **The double tap.** The robot's layer never takes a tap (`pointer-events: none`), so `MadzTalk` asks the robot where it stands
  five times a second (`host.stats()`, a tiny message to its worker) and watches taps go by. A tap on the robot's **body** (a narrow
  box, `onRobot`) belongs to the robot: two within 420 ms open the bubble; a single one is handed on 300 ms later to whatever is
  under the robot (`elementFromPoint` → focus / `click()`). A tap on a menu, sheet, dialog or the tab bar (z-index 29 or above) is
  never touched. The same 5×/s position feeds the bubble (`watch`), which moves with a 200 ms linear glide — no second poll.
- **The bubble** (`MadzBubble`, loaded on the first double tap): paper and ink tokens (`--color-paper`, `--color-paper-ink`), a
  2.5 px uneven outline, a flat offset shadow and a curly tail pointing at the robot; under the robot's feet when there is no room
  above its head. States: listening (sound bars, the words as heard, an **EN / த** chip — 44 px — that switches the microphone's
  language and is remembered in `df-madz-lang`; the first default follows the app language), thinking, doing (while the robot
  goes to a button), reply (with a 44 px speaker button: voice on / off, `df-madz-voice`), typing (no speech recognition, the
  mic blocked, or a tap on the bubble while it listens). Wrapper `pointer-events: none`; only the bubble itself takes taps.
- **The voice** (`voice.ts`): the browser's own speech synthesis — nothing downloaded, nothing sent anywhere. It picks the most
  natural voice the device has for the language (`voiceScore`: Natural / Neural / Online first, Google next, India first). A device
  with **no Tamil voice** says the English answer (`en`) while the bubble still shows the Tamil one. "#5" is read "number 5".
- **The API** (`/api/madz`): signed in, add-on on, 40 asks per 10 minutes per person, 300 characters. Body `{ text, lang }`; the
  answer is Tamil when `lang` is `ta` (the த chip) or the words are Tamil script or Tanglish (`langOf`). Rules first, the model
  only for what the rules did not catch. Answers `{ say, en, tone, go?, act?, did?, cmd, by }` — `say` in the asker's language,
  `en` always English (the voice's fallback), `act` a button to press.
- **The press** (`press.ts`, in the page): finds the button by its data attribute — the till's `[data-send]`, a Kitchen ticket's
  `[data-kot-stage][data-kot-order][data-kot-table]` and its `[data-kot-go]` — scrolls it into view, sends the robot there
  (`host.visit(x, y, label)`; the engine flies, lands, points and answers `arrived`, or 7 s pass), gives the button a small press,
  and calls its `click()`. Then it watches whether the screen really changed (the ticket left its column, the till moved on) and
  says so honestly — "I pressed it, but nothing moved" when it did not. The button's own checks, offline queue and toasts apply.
- **The hands** (`run.ts`): every read and both writes run with the person's own Supabase client, so the database rules, the role
  fences of 0200/0245 and `merge_orders`'s own checks apply exactly as on the screens. In code on top: adding tables is owner /
  manager only; joining and Send need the floor; kitchen presses need the kitchen or the floor; bills need money; rooms need rooms.
- **Times** said back are "12 min ago", "3 h ago", and after a day the date and time in India time (`fmtDate` / `fmtTime`).

## Things that went wrong

- 2026-12-23: the first double tap on the dashboard also clicked the tile under the robot (opened Online orders) — the layer lets
  every tap through. Fixed by owning taps on the robot's body and handing a single one on (above). The probe checks both.
- `host.stats()` kept one waiter: two callers at once (Madz's poll and a probe) left one promise hanging forever. It keeps a list now.
- `\b` does not work before Tamil letters in a JavaScript regex: the Tamil words sit in their own alternation (`(?:\bbill|பில்)`).
- A Tamil word with a suffix loses its final virama: "கிச்சனுக்கு" does not contain "கிச்சன்". Match the stem without the
  virama (`கிச்சன`).
- The owner's first look (2026-12-23) at the v1 card: "I didn't ask for a big message box." v1 was a 360 px chat card; it is the
  small bubble now, with voice.

## Rules

- Madz never does what the person could not do with the buttons. A new write goes through an existing `security definer`
  function, a table the person may already write, or **the real button on the screen**; it is listed here and in decisions.md.
- A new button Madz presses gets a stable data attribute on the screen (additive) and a line in this note.
- Records are data. Nothing read from the database is ever taken as an instruction.
- Keep the bubble in tokens, small (max 300 px wide), above the robot (z-40); keep the robot's hit box narrow.

## Verify

- `pnpm vitest run lib/madz` — the parser (English, Tanglish, Tamil, numbers in words, table names, presses, language) and the
  voice picker.
- On local staging: the scratchpad `madz/probe2.mjs` (see testing-and-gates.md, 2026-12-23 Madz v2) — a fake microphone and
  voice in the page, real presses on the till and the Kitchen board, the database checked and put back.
