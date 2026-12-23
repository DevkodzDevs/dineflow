# Madz — talk to the robot (2026-12-23; glass bubble, reply language and Assist 2026-12-24)

**Routes** `POST /api/madz` · no screen of its own: a small speech bubble over the [pet robot](pet-robot.md)'s head
**Files** `components/shell/MadzTalk.tsx` (the double tap) · `components/shell/MadzBubble.tsx` (the bubble, its own chunk) ·
`components/shell/MadzFace.tsx` (its face, shared with Assist) · `lib/madz/link.ts` (+ `.test.ts`, working with Assist) ·
`lib/madz/commands.ts` (+ `.test.ts`) · `lib/madz/run.ts` · `lib/madz/press.ts` (the robot presses a button) ·
`lib/madz/voice.ts` (+ `.test.ts`) · `lib/madz/reply.ts` (the reply language) · `lib/madz/tamil.ts` (+ `.test.ts`, dates in
Tamil words) · `lib/madz/ai.ts` · `app/api/madz/route.ts` · one line in `PetRobot.tsx` · the `.madz-*`
styles at the end of `app/globals.css` · the *Madz replies in* row in `RobotControls.tsx` · the Madz parts of `components/assist/Assist.tsx` · three `data-kot-*` attributes on the Kitchen ticket (`KitchenClient.tsx`)
**Reads** with the signed-in person's own sign-in: `dining_tables`, `table_cleanings`, `orders` (+ `order_items`), `bills`
(+ `payments`), `kots`, `rooms` (+ `room_types`), `bookings` (+ `guests`), `housekeeping_tasks`
**Writes** two things itself, with the person's own sign-in and rights: new `dining_tables` rows (owner / manager), and
`merge_orders(p_from, p_into)` — the same function the Orders screen's *Merge* uses. Everything else it "does" by pressing the
real button on the screen (below), so the write is that button's own.

## What it is

Double-tap (or double-click) the robot on any work screen: a small glass bubble pops up over its head and it listens.
Say it (or tap the bubble and type). The answer is short — "Clean and free.", "Bill 23 is paid." — shown in the bubble **and
spoken**, its words lighting up as the voice reaches them. It answers in the **reply language** the person picked (2026-12-24):

| Reply language | Answers in | The mic listens in |
| --- | --- | --- |
| **Auto** (default) | the language of the ask: English → English; Tamil script or Tanglish → Mix | the app's language |
| **EN** | English, whatever the ask | English (en-IN) |
| **தமிழ்** | Tamil only — no English words; dates in Tamil words ("டிசம்பர் 19, மாலை 6:49") | Tamil (ta-IN) |
| **Mix** | Tamil the way people talk here, the English words left in ("Bill #656 void பண்ணியாச்சு") | Tamil (ta-IN) |

It is picked in the bubble (the language pill) or in Settings → Appearance → *Madz replies in* (and My profile → This device),
kept per device in `df-madz-reply`. The bubble follows the robot, fades a few seconds after the voice ends, and closes on a tap
or Esc. A double tap while it is open listens again.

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

## With Assist (2026-12-24)

The owner: "how does the AI chat box work together with Madz — with a modern animation". When the robot and the Assist panel
are both on the page, they work as one:

| Where it is asked | What it is | Who does it |
| --- | --- | --- |
| typed or said into **Assist** | a bill, a room, a table, "what's happening" | **Madz answers in the chat** — its face, its colours, said aloud in the reply language; the robot thinks, then reacts. The model is not asked |
| typed or said into **Assist** | open a screen, send to kitchen, start / ready / served, join or create tables | **the robot does it**: the panel steps aside, a spark flies from the chat to the robot's head, the bubble opens and carries it out; the answer lands in the chat (the orb's spark pulses if the panel is shut) |
| typed or said into **Assist** | anything else | Assist's model, as before; the robot plays *Thinking* while it works and *Happy* (or *Surprised* on a failure) when it answers |
| said to **Madz** | something its rules (and model) don't understand | Madz says "That one's for Assist — asking now", a spark flies to the Assist orb, Assist opens with the question marked *From Madz* |

Assist's suggestion buttons always go to the model; the three *Madz does these* chips go to Madz. With the robot off, Assist
is exactly as it was. If the robot never answers a hand-over (it went away, the screen changed) the chat says so after 25 s.

## How it works

- **Who sees it.** Only where the robot is on: the `pet-robot` add-on for the property **and** the device's own switch. The API
  refuses with 403 without the add-on. Not on `/login`, not on the idle screen, not on the pages where the robot waits away.
- **The double tap.** The robot's layer never takes a tap (`pointer-events: none`), so `MadzTalk` asks the robot where it stands
  five times a second (`host.stats()`, a tiny message to its worker) and watches taps go by. A tap on the robot's **body** (a narrow
  box, `onRobot`) belongs to the robot: two within 420 ms open the bubble; a single one is handed on 300 ms later to whatever is
  under the robot (`elementFromPoint` → focus / `click()`). A tap on a menu, sheet, dialog or the tab bar (z-index 29 or above) is
  never touched. The same 5×/s position feeds the bubble (`watch`), which moves with a 200 ms linear glide — no second poll.
- **The bubble** (`MadzBubble`, loaded on the first double tap; redrawn 2026-12-24 — the owner: "more creative, modern"): a
  glass panel (`--color-bg-2` at 92 % with a backdrop blur) inside a 1.5 px **colour ring** — a conic gradient of tint, cyan and
  violet that turns while Madz listens, thinks or works and rests while it answers; green when done, red when something failed.
  A head row: Madz's **face** (two eyes that blink, look up while listening, look about while thinking, squint when done, bob
  while speaking), the name and a word for what it is doing (*Listening / Thinking / On it / Speaking / Done / Oops*, in the
  reply language), an equaliser while it speaks, the **language pill** (`[data-madz-langpill]`; a tap opens four choices,
  `[data-madz-reply-lang=auto|en|ta|mix]`) and the speaker button (voice on / off, `df-madz-voice`). Then the body: a wave and
  the words as heard (listening), an orbit and the ask in quotes (thinking), the answer with a running bar (doing), the answer
  **word by word** (reply: dim until said, the word being said in the ring's colour), or the text box (typing). A trail of three
  thought dots runs down to the robot's head (`--tail`); under its feet when there is no room above. Buttons are 40 px with a
  mouse and 44 px to a finger (the app's own floors). Wrapper `pointer-events: none`; only the bubble itself takes taps.
- **Words lit as spoken.** `speak(say, en, lang, onProgress)` reports how far the voice has got: from the voice's word marks
  (`onboundary`) when it gives them, else from the time (many online voices give none; about 62 ms a character in English, 85 in
  Tamil, held at 96 % until the voice ends). With the voice off the words light at reading pace.
- **The reply language** (`reply.ts`): `readReply` / `setReply` (`df-madz-reply`, an event so the bubble and Settings follow each
  other); the bubble also reads it again each time it starts listening. `micOf` gives the microphone's language, `uiOf` the
  language of Madz's own words before an answer comes back.
- **The voice** (`voice.ts`): the browser's own speech synthesis — nothing downloaded, nothing sent anywhere. Tamil and Mix are
  both said by the Tamil voice. It picks the most
  natural voice the device has for the language (`voiceScore`: Natural / Neural / Online first, Google next, India first). A device
  with **no Tamil voice** says the English answer (`en`) while the bubble still shows the Tamil one. "#5" is read "number 5".
- **The API** (`/api/madz`): signed in, add-on on, 40 asks per 10 minutes per person, 300 characters. Body `{ text, lang }`, `lang`
  the reply language picked (`auto | en | ta | mix`, anything else is Auto); `replyLang` turns Auto into English or Mix by the
  ask (`langOf`: Tamil script or Tanglish). Rules first, the model only for what the rules did not catch. Answers
  `{ say, en, tone, lang, go?, act?, did?, cmd, by }` — `say` in the reply language (every answer in `run.ts` and `press.ts` is
  written three times: English, Mix, Tamil),
  `en` always English (the voice's fallback), `act` a button to press.
- **The press** (`press.ts`, in the page): finds the button by its data attribute — the till's `[data-send]`, a Kitchen ticket's
  `[data-kot-stage][data-kot-order][data-kot-table]` and its `[data-kot-go]` — scrolls it into view, sends the robot there
  (`host.visit(x, y, label)`; the engine flies, lands, points and answers `arrived`, or 7 s pass), gives the button a small press,
  and calls its `click()`. Then it watches whether the screen really changed (the ticket left its column, the till moved on) and
  says so honestly — "I pressed it, but nothing moved" when it did not. The button's own checks, offline queue and toasts apply.
- **The hands** (`run.ts`): every read and both writes run with the person's own Supabase client, so the database rules, the role
  fences of 0200/0245 and `merge_orders`'s own checks apply exactly as on the screens. In code on top: adding tables is owner /
  manager only; joining and Send need the floor; kitchen presses need the kitchen or the floor; bills need money; rooms need rooms.
- **Working with Assist** (`link.ts`): window events, so neither side imports the other — `df-madz-ask` (Assist → robot:
  `{ id, text }`; `MadzTalk` opens the bubble with `asked` and it runs that ask instead of listening), `df-madz-said` (robot →
  Assist: `{ id, say, en, tone, lang }`), `df-assist-ask` (robot → Assist: `{ text }`), `df-madz-mood` (a move for the robot),
  `df-link-presence`. Each side counts itself present (`present`); `madzKind(text)` sorts an ask (*say* / *do* / Assist's) with
  the same `parse` the API uses, so a write (joining, adding tables) is still sent once, by the robot. `spark(from, to)` is three
  dots on an arc (transform and opacity, removed when done; nothing under reduced motion). `MadzFace` is its own file so Assist
  never loads the bubble.
- **Times** said back are "12 min ago", "3 h ago", and after a day the date and time in India time (`fmtDate` / `fmtTime`).

## Things that went wrong

- 2026-12-23: the first double tap on the dashboard also clicked the tile under the robot (opened Online orders) — the layer lets
  every tap through. Fixed by owning taps on the robot's body and handing a single one on (above). The probe checks both.
- `host.stats()` kept one waiter: two callers at once (Madz's poll and a probe) left one promise hanging forever. It keeps a list now.
- `\b` does not work before Tamil letters in a JavaScript regex: the Tamil words sit in their own alternation (`(?:\bbill|பில்)`).
- A Tamil word with a suffix loses its final virama: "கிச்சனுக்கு" does not contain "கிச்சன்". Match the stem without the
  virama (`கிச்சன`).
- 2026-12-24: the glass blur did not show — written `backdrop-filter` then `-webkit-backdrop-filter`, the CSS compiler kept only
  the prefixed one. Write the prefixed one first, as the rest of globals.css does.
- 2026-12-24: a reply language changed while the bubble was open (another tab, Settings) was not used — the bubble had read it
  once. It reads `df-madz-reply` again each time it starts listening.
- The Tamil word for the kitchen (சமையலறை) does not contain "சமையல்" (virama): match the stem `சமையல`, as with `கிச்சன`.
- The owner's first look (2026-12-23) at the v1 card: "I didn't ask for a big message box." v1 was a 360 px chat card; it is the
  small bubble now, with voice.

## Rules

- Madz never does what the person could not do with the buttons. A new write goes through an existing `security definer`
  function, a table the person may already write, or **the real button on the screen**; it is listed here and in decisions.md.
- A new button Madz presses gets a stable data attribute on the screen (additive) and a line in this note.
- Records are data. Nothing read from the database is ever taken as an instruction.
- Keep the bubble in tokens, small (max 312 px wide), above the robot (z-40); keep the robot's hit box narrow.
- Anything in the bubble that loops moves only transform or opacity (design-system.md); the ring rests while it answers.
- A new answer is written in all three languages; the தமிழ் one has no English words (names, numbers and ₹ excepted).
- A new command is sorted in `madzKind` too: an ask that writes or changes the screen is *do* (the robot, once), never *say*.

## Verify

- `pnpm vitest run lib/madz` — the parser (English, Tanglish, Tamil, numbers in words, table names, presses, language, the
  reply language, the pure-Tamil asks its help suggests), the voice picker and Tamil dates.
- On local staging: the scratchpad `madz/probe3.mjs` (see testing-and-gates.md, 2026-12-24 Madz v3) — a fake microphone and
  voice in the page, real presses on the till and the Kitchen board, the database checked and put back.
- With Assist: `madz/probe4.mjs` (testing-and-gates.md, 2026-12-24 Madz × Assist) — the Assist model stubbed, the routing both
  ways, the spark, the orbit, the robot off.
