# Madz — talk to the robot (2026-12-23; a cartoon with a listening switch and a real voice since 2026-12-24)

**Routes** `POST /api/madz`, `GET /api/madz` (is there a real voice?), `POST /api/madz/voice`, `POST /api/madz/ears` · no screen of its own: a small speech bubble over the [pet robot](pet-robot.md)'s head
**Files** `components/shell/MadzTalk.tsx` (the double tap) · `components/shell/MadzBubble.tsx` (the bubble, its own chunk) ·
`components/shell/MadzListen.tsx` (the one wave) · `lib/madz/say.ts` (+ `.test.ts`, how each word is pronounced) · `lib/madz/ears.ts` (+ `.test.ts`) · `lib/madz/sound.ts` · `lib/madz/eleven.ts` (server only, + `.test.ts`) ·
`components/shell/MadzFace.tsx` (its face, shared with Assist) · `lib/madz/link.ts` (+ `.test.ts`, working with Assist) ·
`lib/madz/commands.ts` (+ `.test.ts`) · `lib/madz/understand.ts` (+ `.test.ts`, any wording) · `lib/madz/quick.ts` (answers with no server) · `lib/madz/may.ts` (which screens this person has) · `lib/madz/run.ts` · `lib/madz/press.ts` (the robot presses a button) ·
`lib/madz/voice.ts` (+ `.test.ts`) · `lib/madz/reply.ts` (the reply language) · `lib/madz/tamil.ts` (+ `.test.ts`, dates in
Tamil words) · `lib/madz/ai.ts` · `app/api/madz/route.ts` · one line in `PetRobot.tsx` · the `.mz-*` and `.madz-*`
styles at the end of `app/globals.css` · the *Madz replies in* and *Madz's voice* rows in `RobotControls.tsx` · the Madz parts of `components/assist/Assist.tsx` · three `data-kot-*` attributes on the Kitchen ticket (`KitchenClient.tsx`)
**Reads** with the signed-in person's own sign-in: `dining_tables`, `table_cleanings`, `orders` (+ `order_items`), `bills`
(+ `payments`), `kots`, `rooms` (+ `room_types`), `bookings` (+ `guests`), `housekeeping_tasks`
**Writes** two things itself, with the person's own sign-in and rights: new `dining_tables` rows (owner / manager), and
`merge_orders(p_from, p_into)` — the same function the Orders screen's *Merge* uses. Everything else it "does" by pressing the
real button on the screen (below), so the write is that button's own.

## What it is

**Double-tap (or double-click) the robot: it listens. Double-tap it again: it stops** (Esc also stops it). In between it goes on
listening, ask after ask, with no more taps:

| What you see | When |
| --- | --- |
| one small wave of five bars over its head, a slow ripple running through it | waiting for you. The robot stands still (or hovers) where it was and faces you |
| the same five bars vibrate | you are speaking |
| one hop runs along the bars | it is working the answer out |
| a comic speech bubble with an *On it!* sticker | it is pressing a button for you |
| the answer, each word popping in as it is said, numbers under a highlighter, *Done!* or *Oops!* on the corner | it is answering |
| the wave, slow and a little smaller | **10 s** with nobody speaking: the robot goes about its day. The microphone is still on; speak and it stops where it is |
| the bars sink into dots and fade | switched off |

With nothing asked for **3 minutes**, or when the app was in the background for more than **25 seconds**, it switches itself off (2026-12-25). The answer is short — "Yes! Table 7 is clean and free.", "ஆமாங்க! Bill 23 paid ஆயிடுச்சு." — shown
**and spoken**. It answers in the **reply language** the person picked:

| Reply language | Answers in | The mic listens in |
| --- | --- | --- |
| **Auto** (default) | the language of the ask: English → English; Tamil script or Tanglish → Mix | the app's language |
| **EN** | English, whatever the ask | English (en-IN) |
| **தமிழ்** | Tamil only — no English words; dates in Tamil words ("டிசம்பர் 19, மாலை 6:49") | Tamil (ta-IN) |
| **Mix** | Tamil the way people talk here, the English words left in ("Bill 656 void பண்ணியாச்சுங்க") | Tamil (ta-IN) |

There is no text box, language button or speaker button on the bubble (the owner, 2026-12-24): typing is Assist's job, and both
settings are in Settings. The language is picked in Settings → Appearance → *Madz replies in* (and My profile → This device),
kept per device in `df-madz-reply`; next to it *Madz's voice*: Speaks / Silent (`df-madz-voice`, `[data-pet-voice]`). A tap on an
answer puts it away; Madz goes on listening.

When you ask it to *do* something on the screen, the robot flies to that button, lands on it, points — and presses it:

| Say | Madz does |
| --- | --- |
| "send this order to kitchen", "கிச்சனுக்கு அனுப்பு", "kitchen-ku anuppu" | on the till: presses **Send to kitchen** (an empty ticket: "add dishes first"; not on the till: "open the order first") |
| "start cooking T7", "T2 order is ready", "order 650 served", "ஆர்டர் 650 சர்வ் பண்ணியாச்சு" | opens the Kitchen board if needed and presses **Start cooking / Food ready / Served** on that ticket. No table or order named and more than one waiting: "Which one? T7, T11…". Nothing in that column for it: says so |
| "table 4 la order edu", "take order for table 7", "T4 order" | goes to the floor and presses that table's card: a free table opens the till, a busy one its order |
| "parcel order edu", "new parcel" | presses **New parcel** |
| on the till: "two chicken biryani and one coffee", "rendu idli podu" | finds each dish among the till's tiles by its sound and presses it that many times; a dish with sizes asks which |
| "press Print", "add guest button click pannu" | the button with those words on the screen in front — never one in `NEVER` (below) |
| "go back", "scroll down", "மேல போ" | does it |
| "join table 4 and 5", "டேபிள் 4 டேபிள் 5 ஜாயின் பண்ணு" | merges table 5's open order into table 4's (one order, one bill); if one or both are free it says so |
| "create 4 tables on the first floor", "முதல் மாடியில் 5 டேபிள்" | adds that many tables in that area, named in the property's own style, 4 seats unless told |
| "is bill 23 paid?", "பில் 23 பே ஆச்சா", "bill 23 pay aayiducha" | paid / part-paid / unpaid / voided |
| "is room 102 clean?", "ரூம் 204 க்ளீனா இருக்கா" | clean and free / being cleaned / blocked / occupied (by, until) / reserved |
| "is table 7 clean?", "what about table 7" | clean and free / needs cleaning / being cleaned / reserved, or its order |
| "open the kitchen", "கிச்சன் காட்டு" | opens that screen — only one the person's role can open |
| "what's happening?", "ippo enna nadakuthu" | today in two lines — only what the role can see |

Anything else goes to the model (`lib/madz/ai.ts`) **only** when the AI key works and the property has the `ai` add-on; the model
may only pick one of the same commands. With no working key (launch.md A13) the rules above still work.

**Never pressed by voice** (`NEVER` in press.ts): anything that deletes, voids, refunds, cancels, takes or gives money, confirms,
approves, signs out, closes, runs the night audit… Madz says "that one is for your own finger". A misheard word must not be able
to do what cannot be undone. Add a new dangerous button's word there.

## With Assist (2026-12-24)

The owner: "how does the AI chat box work together with Madz — with a modern animation". When the robot and the Assist panel
are both on the page, they work as one:

| Where it is asked | What it is | Who does it |
| --- | --- | --- |
| typed or said into **Assist** | a bill, a room, a table, "what's happening" | **Madz answers in the chat** — its face, its colours, said aloud in the reply language; the robot thinks, then reacts. The model is not asked |
| typed or said into **Assist** | open a screen, send to kitchen, start / ready / served, join or create tables | **the robot does it**: the panel steps aside, a spark flies from the chat to the robot's head, the bubble opens and carries it out; the answer lands in the chat (the orb's spark pulses if the panel is shut) |
| typed or said into **Assist** | anything else | Assist's model, as before; the robot plays *Thinking* while it works and *Happy* (or *Surprised* on a failure) when it answers |
| said to **Madz** | something its rules (and model) don't understand | Madz says "Ooh, that's one for Assist. Asking now!", a spark flies to the Assist orb, Assist opens with the question marked *From Madz* |

Assist's suggestion buttons always go to the model; the three *Madz does these* chips go to Madz. With the robot off, Assist
is exactly as it was. If the robot never answers a hand-over (it went away, the screen changed) the chat says so after 25 s.

## How it works

- **Who sees it.** Only where the robot is on: the `pet-robot` add-on for the property **and** the device's own switch. The API
  refuses with 403 without the add-on. Not on `/login`, not on the idle screen, not on the pages where the robot waits away.
- **The double tap.** The robot's layer never takes a tap (`pointer-events: none`), so `MadzTalk` asks the robot where it stands
  five times a second (`host.stats()`, a tiny message to its worker) and watches taps go by. A tap on the robot's **body** (a narrow
  box, `onRobot`) belongs to the robot: two within 420 ms switch the listening on or off
  (`host.listen` at once, before the bubble's chunk has loaded); a single one is handed on 300 ms later to whatever is
  under the robot (`elementFromPoint` → focus / `click()`). A tap on a menu, sheet, dialog or the tab bar (z-index 29 or above) is
  never touched. The same 5×/s position feeds the bubble (`watch`), which moves with a 200 ms linear glide — no second poll.
- **Standing still** (`listen(on)` in `host.ts` / `engine.ts`). On: it stops on the spot — standing, or hovering without drift —
  faces the person, head a little to one side, and starts nothing by itself: no walk, nap, hop away from a finger or cheer for a
  toast. Caught half over an edge it glides in, so its head is on the screen. A press (*visit*) still flies, then
  it stays there. A new screen or a restarted robot keeps listening. Off: on with its day within 0.6 s.
- **The bubble** (`MadzBubble`, loaded on the first double tap; a cartoon since 2026-12-24 — the owner: "creative, like a
  cartoon"): paper and ink from the theme, two hand-drawn outlines swapped twice a second, a hard comic shadow in `--madz-a`,
  printer's dots in one corner, a tail to the robot's hat (`--tail`; under its feet when there is no room above), the rounded
  *Baloo Thambi 2* letters for Latin and Tamil (`public/fonts`, 69 KB, fetched only when Madz first speaks; SIL Open Font
  License). At most 300 px wide, shrunk to its words. States: `[data-madz-state]`.
- **Listening** (`MadzListen.tsx`, 2026-12-24, third look the same day — the owner on the circle and pill: "even simpler and smaller, just one wave or a
  vibration"). One thing for every state: `MadzWave` (`[data-madz-doodle=listening|hearing|thinking|bye|roaming]`), five bars, 46×26 px, 7 px above the hat,
  no box, no words (`aria-label` says them). It is the same element all the way, so nothing jumps when you start to speak. On a finished answer, with the
  ears open again, it sits on the bubble's own top-right corner (`.mz-corner`), because the bubble is where it would be.
- **The ears** (`ears.ts`). First the browser's own speech recognition, started again after each round; where that does not work,
  a recorder: loudness is judged on the device (`makeVad` learns the room's own hum), and only the seconds with a voice in them go
  to `/api/madz/ears`. **Every browser on an iPhone or iPad except Safari needs the recorder** — `webkitSpeechRecognition` is
  there but always answers `service-not-allowed` — so without the voice key Madz says "open DineFlow in Safari". The same
  message comes when the voice service **refuses** (`heardBack`): a 503/403 from `/api/madz/ears` at once, any other failure twice
  in a row; after that the page sends no more sound for a minute, then tries again (so a key or plan put right is used without a
  reload; the voice's `cloudReady` likewise holds a "no" for `AGAIN_MS`, 60 s — 2026-12-25, the owner fixed key and plan and the
  open page went on with the robot voice and "open Safari"). The routes answer 503 for a refusal that asking again
  will not change (`forGood` in eleven.ts: 401/402/403, or a 400 about the plan, the key, quota or the account) and log the
  service's own reason (`refusal`: its `detail` status and message, keys cut out). The ears are
  shut while Madz thinks and speaks, and while the page is in the background. The recorder **keeps the microphone** from the
  double tap to `close` (double tap off, 3 min with nothing asked, more than 25 s away, a refusal) or until the page is hidden (a locked screen lets it go at once, and the
  sound session with it — `route("off")`, lib/audioSession.ts): a pause only mutes its track (`enabled = false`), and it asks the
  device again only if the track ended (`micLive` — a call took it). 2026-12-25, the owner: Chrome on the iPad showed its
  "microphone allowed" banner after every answer, because every sentence asked for the microphone afresh. **Except on iOS 26.2
  to 27.1** (`crackles`; a hidden version counts as one): there everything a page plays buzzes while an echo-cancelled microphone
  is open, even muted ([WebKit 326286](https://bugs.webkit.org/show_bug.cgi?id=326286), put right in iOS 27.2). When the answer
  will be spoken, the pause lets the microphone go and the resume asks again, so that phone may show its banner per answer. The browser's own
  recognition (Safari, computers) is the browser's to ask for. The words come from ElevenLabs `scribe_v3` (`earsForm`): the
  reply language as `language_code` and the other as `secondary_language_codes` (Tamil and English in one sentence),
  `numbers_format: digits`, `no_verbatim`, and `KEYTERMS` — the app's own words ("Madz", "KOT", "front desk"…; under 100,
  +20 % a clip). A plan or region without v3 → `scribe_v2` with none of the v3 fields (a key or plan refusal is not retried).
- **What it understands without a model** (`parse` in commands.ts; 2026-12-25 additions, from what the owner's iPad heard and
  handed to Assist): numbers said digit by digit or with "hundred" ("one zero two" → 102; three or more single digits in a row are
  one number); a **number on its own** ("102", "102 enna", "check 205") → `number`, and run.ts looks for a room by that number,
  then a table, then a bill, else asks which; the robot's **name** however the ears write it (`NAME`: Madz, Maths, Mads,
  மேட்ஸ்…) — alone it is a hello, in front of an ask it is dropped; "any / pending / how many / irukka / எதாவது / check" with
  orders, bills or KOTs and no number → the summary; a screen's name with *see / kaami / paaru / பார் / காமி* opens it; a word in
  between ("அப்புறம்", "okay") → what Madz can do; "thank you / நன்றி" → `thanks`. None of the new ones count as overheard asks
  (`meantForMadz`). What is still not understood goes to the model (Assist's key) and then to Assist.
- **Any wording** (`understand`, 2026-12-25 — the owner: "go to Pulse menu" had gone to Assist). Before `parse`: asks about the
  screen in front (order, parcel, press, back, scroll). After it: misheard words are put right by sound (`HEARD` for the known
  ones, else the distance between the words' consonants; Tamil letters are read as sounds, so "பல்ஸ்" = "palse" = Pulse) and the
  sentence is read again; then a screen's name in a short sentence; on the till, dishes. A new screen: add it to `SCREENS`/`MORE` in
  commands.ts and its misheard forms to `HEARD`. A real question (`ASKS`: which, why, how, sold…) still goes to Assist.
- **At once.** Opening a screen, pressing a button and small talk are answered in the page (`quick.ts`) with no server call;
  `may` (from `app/(app)/layout.tsx`, the person's own menu) decides which screens. The sentence counts as finished after 220 ms
  when the browser says so, 500 ms when it is already a whole ask, 1.1 s otherwise; the recorder after 500 ms of silence (`END_MS`). The whole answer
  shows at once, the voice follows (2026-12-25, the owner: "the text comes too late to read"; before, words came with the voice).
  A recorded sentence is **answered in the same trip**: `/api/madz/ears?reply=&path=` sends back `reply` with the words
  (`answerAhead`, lib/madz/answer.ts) — only for asks that read, never for making or joining tables or the model, because the
  page may still drop the sentence. A new command that writes must be added to `readsOnly`.
- **Overheard talk.** While the robot is about its day (the small slow wave), people nearby are talking to each other:
  `overheard` (understand.ts) lets through what `meantForMadz` does — its name, a table, an order, a bill, a room or a screen to
  open — and, since 2026-12-25, the same with misheard words when it is short and names what to act on ("order 672 is redy",
  "parcel order edu"). "I will be redy by five" or "pass me the salt" moves nothing.
- **Words popped as spoken.** `speak(say, en, lang, onProgress)` reports how far the voice has got: from the real voice's letter times (`saidAt`), or the voice's word marks
  (`onboundary`) when it gives them, else from the time (many online voices give none; about 62 ms a character in English, 85 in
  Tamil, held at 96 % until the voice ends). With the voice off the words light at reading pace.
- **The reply language** (`reply.ts`): `readReply` / `setReply` (`df-madz-reply`, an event so the bubble and Settings follow each
  other). `micOf` gives the microphone's language, `uiOf` the
  language of Madz's own words before an answer comes back.
- **The voice** (`voice.ts`), best first. **(1) The real one**: `/api/madz/voice` — ElevenLabs, one natural Tamil-and-English
  voice (**Jez**, `MADZ_VOICE`: a calm, clear male Tamil voice that speaks English too, made for help desks — 2026-12-25, the owner: "Madz is a
  man's name, a professional voice"; Janani before, Velan before her; `MADZ_VOICE_ID` on Vercel for another), the same on every device. The model is the acting one
  (`eleven_v4_turbo`): each kind of line carries a direction it does not say aloud — `[warmly] [clearly]` done, `[calmly] [clearly]` for the rest
  (2026-12-24, "clearer": the first directions — cheerful, playful, surprised — acted the words out of shape); 128 kbit/s sound, stability 0.5 (`ACT`, `directed()` in eleven.ts; `mood` in the request) — and `eleven_flash_v2_5` without one if it is refused. On only when the server has `ELEVENLABS_API_KEY` (a **paid**
  plan: the free one refuses library voices through the API — then the server asks again with `FREE_VOICE`, ElevenLabs's own Jessica, on `eleven_flash_v2_5`, which every plan may use: a natural voice with a light American accent instead of the device's robot one, or silence on an iPhone (2026-12-25, `planRefusesVoice`)). The line Madz says is sent there and nothing else; the last 30 lines
  are kept in the page; slower than 6 s or refused → the next. **(2) The device's own** speech synthesis: nothing sent anywhere. Tamil and Mix are
  both said by the Tamil voice, every English word written in Tamil letters first (`device` in say.ts; such a voice skips or spells Latin letters). It picks the most
  natural voice the device has for the language (`voiceScore`: Natural / Neural / Online first, Google next, India first). A device
  with **no Tamil voice** says the English answer (`en`) while the bubble still shows the Tamil one.
- **Pronunciation** (`say.ts`). The bubble shows "Room 102", "₹1,240", "T7"; the voice is given the words people say: "Room one zero
  two", "ஆயிரத்தி இருநூத்தி நாப்பது ரூபாய்", "T seven". Room, table, order and bill numbers are called out in English (650 is "six fifty"), amounts
  and counts are spoken Tamil, a Tamil ending is joined to its word (ready-னு → ரெடின்னு). `pieces` gives one said piece per shown word, so
  `speak`'s `onProgress` can tell how far it has got (`shownAt`; the bubble has not used it since 2026-12-25). An English word a device voice says badly goes into `IN_TAMIL`.
- **A clear voice on a small speaker** (`levelOf` in `sound.ts`). Every real-voice clip is played as it was made, only brought to one loudness (peak 0.92). No filter
  and no compressor: they raised the hiss between the words by 7 to 8 dB, and a high-pass alone pushed a loud clip over full (35 samples). The device's own voice speaks at 0.95 speed and 1.06 pitch (it was 1.03 and 1.15: fast and high is what
  sounded like a machine).
- **Sound on a phone** (`sound.ts`). iPhone and iPad play sound only when a finger's tap started it, and Madz answers after a trip
  to the server. So the lift of the double tap (`unlock`; a press *down* does not count on touch) opens the page's one player and
  wakes the device's voice; Assist's send button does the same.
- **The API** (`/api/madz`): signed in, add-on on, 40 asks per 10 minutes per person, 300 characters. Body `{ text, lang }`, `lang`
  the reply language picked (`auto | en | ta | mix`, anything else is Auto); `replyLang` turns Auto into English or Mix by the
  ask (`langOf`: Tamil script or Tanglish). Rules first, the model only for what the rules did not catch. Answers
  `{ say, en, tone, lang, go?, act?, did?, cmd, by }` — `say` in the reply language (every answer in `run.ts` and `press.ts` is
  written three times: English, Mix, Tamil),
  `en` always English (the voice's fallback), `act` a button to press.
- **The press** (`press.ts`, in the page): finds the button by its data attribute — the till's `[data-send]`, a Kitchen ticket's
  `[data-kot-stage][data-kot-order][data-kot-table]` and its `[data-kot-go]` — scrolls it into view, sends the robot there
  (`host.visit(x, y, label)`; the engine flies, lands, presses and answers `arrived`, or 4.5 s pass), gives the button a small press,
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

- 2026-12-25, the owner once the ears worked: "102" and "menu" went to Assist, and Assist answered "My link to Claude isn't set up".
  Two things. The rules missed numbers said alone or digit by digit, "Maths" for Madz, and "is there any order" (fixed, above).
  And `ANTHROPIC_API_KEY` on Vercel (set 2026-11-15, never changed) is refused by Anthropic (401/403) — the key the owner
  changed was ElevenLabs's. It feeds both Assist and Madz's model, so Madz understood only its rules. The Assist route now logs
  Claude's status and error kind (`assist: Claude answered …`, keys cut out). The fix is a working key from console.anthropic.com.
- 2026-12-24, the owner on the first voice: "the reply feels like an AI, the words are pronounced badly". Three causes: a flat reading model; numbers and
  English words sent as written; two of the four demo lines spoken by the phone's own Tamil voice. Fixed by the acting model, say.ts, and
  answers worded the way a colleague talks (no dash, no "#", one thought to a sentence).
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
- 2026-12-24, the owner's iPhone: "The mic is blocked" — it was not: Chrome for iPhone has no working speech recognition (above). The
  message now says what is wrong and what to do.
- 2026-12-24: no voice came out on the iPhone — it was started after the answer arrived, not by the tap (`sound.ts`).
- 2026-12-24/25, the owner's iPad (Chrome, so the recorder): "it doesn't listen, doesn't answer". Every sentence went to
  `/api/madz/ears` and ElevenLabs answered 400 (21 times in an hour, the voice too) — the account is still on the **free** plan.
  The route turned that into a 502 and the page took a 502 as "heard nothing": no answer, no message, the wave on. Now the reason
  is logged and Madz says "open DineFlow in Safari" after the refusals (above). Safari on iPad listens by itself, free.
- 2026-12-25, the reasons, once logged: the key on Vercel was the key's **ID** (`api_key_id_used_as_api_key`); the new key lacked
  the **speech_to_text** permission (`missing_permissions`, 401); and the free plan refuses Janani (402). A key needs Text to Speech
  and Speech to Text; Janani needs a paid plan, until then Jessica speaks (above).
- 2026-12-24: with one ticket on the board, "I am ready" or "pass me the salt" said by people nearby would have moved it, now that
  the microphone stays open. `meantForMadz`, and "pass me" is not the kitchen's pass.
- 2026-12-24: the page hidden while an answer showed, the ears never opened again. Every return to waiting opens them (`hear`).
- In development React mounts the bubble twice; the first one's clean-up let the robot go. The clean-up also forgets the switch
  (`was`), so the second mount starts again.
- The owner's first look (2026-12-23) at the v1 card: "I didn't ask for a big message box." v1 was a 360 px chat card; it is the
  small bubble now, with voice.

## Rules

- Madz never does what the person could not do with the buttons. A new write goes through an existing `security definer`
  function, a table the person may already write, or **the real button on the screen**; it is listed here and in decisions.md.
- A new button Madz presses gets a stable data attribute on the screen (additive) and a line in this note.
- Records are data. Nothing read from the database is ever taken as an instruction.
- The microphone is never on without a sign on the screen (the wave), and never for ever (3 minutes).
- No text box, language or speaker button on the bubble. Keep it in tokens, small (max 300 px wide), above the robot (z-40); keep the robot's hit box narrow.
- Anything in the bubble that loops moves only transform or opacity (design-system.md).
- An answer sounds like a cheerful colleague, not a report: short sentences, no dash, no "#", no semicolon (they are read aloud).
- A new answer is written in all three languages; the தமிழ் one has no English words (names, numbers and ₹ excepted).
- A new command is sorted in `madzKind` too: an ask that writes or changes the screen is *do* (the robot, once), never *say*.

## Verify

- `pnpm vitest run lib/madz` — the parser (English, Tanglish, Tamil, numbers in words, table names, presses, language, the
  reply language, the pure-Tamil asks its help suggests), the voice picker and Tamil dates.
- On local staging: the scratchpad `madz5/p5.mjs` parts A–C, `p5d.mjs`, `themes.mjs` (testing-and-gates.md, 2026-12-24 Madz v5) —
  a fake microphone and voice in the page, a recorded voice into the real microphone path, the voice service stubbed.
- With Assist: `madz/probe4.mjs` (testing-and-gates.md, 2026-12-24 Madz × Assist) — the Assist model stubbed, the routing both
  ways, the spark, the orbit, the robot off.

## 2026-12-27 — "is table 2 free?"

Madz said "clean and free" for a table with guests seated and no order yet, and for one booked later today. The answer follows `lib/floor.ts` now: seated → "Guests are sitting at
T2. No order yet!", booked or held → reserved, a merged party's table → its order. Assist's *Tables now* list uses the same words.

## 2026-12-27 — the pantry (`lib/madz/pantry.ts`)

"rice 25 kg came", "எல்லாம் வந்துடுச்சு", "tomorrow's order", "stock check" open the right Pantry sheet with what was said already in it
(`askPantry`); "how much rice", "what should I buy", "why is oil low" are answered from the property's own stock. **Madz fills; Save and Send are
always a person's tap.** Only for people whose menu has the Pantry. `pantryAsk` runs in `understand`, after the screen's own asks and before
`parse`, and matches only words of the pantry's list, so "how much sales today" is still Assist's; on the till "1 kg biryani" is still a dish.
While a night question is on the screen `pantryHears` comes first: "ஆமா" keeps the number, "10 தான்" changes it.
The clean text drops full stops, so amounts are read from `unnamed(said)`: "2.5 kg" stays 2.5.
