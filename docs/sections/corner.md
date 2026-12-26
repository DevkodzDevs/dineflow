# Staff corner — the team's scoreboard, break games and music

**Routes** `/corner` · `/corner?tab=board|games|music|setup` (`setup` is the owner's; anyone else lands on Board)
**Files**
- Screen: `app/(app)/corner/page.tsx` (fetches; works out `watches`) · `CornerClient.tsx` (the tabs) · `CornerBoard.tsx` · `CornerGames.tsx` (+ `Lobby.module.css`) · `CornerMusic.tsx` · `CornerSetup.tsx` (the owner's six cards) · `actions.ts`
- The game shell: `play/GameFrame.tsx` (the full-screen frame) · `play/useRound.ts` (the server calls) · `play/roundReducer.ts` + test · `play/LockOverlay.tsx` · `play/registry.tsx` (`GAME_COMPONENTS`, `prefetchGames`) · `play/hud.tsx` + `play/Game.module.css` (the kit) · `play/WorldBackdrop.tsx` · `play/DishPlate.tsx` (a dish on its plate)
- The games: `games/MenuMaster.tsx` · `games/KitchenRush.tsx` · `games/DoubleUp.tsx` (0244), each with its CSS module
- The look (see **Look** below): `public/corner/*.webp` (the pictures) · `lib/corner/art/pictures.ts` · `lib/corner/art/palette.ts` · `art.test.ts` · `lib/corner/look.test.ts` · `play/gameFont.ts` · `public/fonts/RedHatDisplay.woff2`
- Logic, each with a test: `lib/corner.ts` (types, `GAMES`, `BOUNDS`, settings, `gateOf`, `inBreak` / `nextBreakStart` / `breakEndsAt`) · `lib/corner/kit.ts` (`GameProps`, `seeded`, `startLoop`, `fitCanvas`, `themeColors`, `sfx`, `buzz`) ·
  `scores.ts` · `music.ts` / `musicRead.ts` · `menuMaster.ts` · `kitchenRush.ts` · `photos.ts`
- Outside the folder: `lib/workSignal.ts` + test (new work → the games) · `components/shell/Notifier.tsx` (one line: `emitWork`) · `public/sw.js` (v27 keeps `df-corner*`) ·
  `packages/shared/src/features.ts` (the `corner` add-on) · `components/shell/sections.ts` (the menu row) · `lib/displayLock.ts` (`NEVER_LOCK`)

**Reads** `corner_board()` (0233, scores from 0234) · `corner_menu()` · `corner_busy()` · `corner_music()` (0235) (`corner_match_list()` / `corner_match_get()` (0236) are still in the database; nothing calls them now)
**Writes** `corner_settings_save` · `corner_score_void` · `corner_session_start` · `corner_session_end` (0233) (the live-match writes of 0236 are unused since Carrom was retired)

Built 2026-12-17 in worktree `corner` (branch `staff-corner`), tasks T1–T11. Migrations 0233–0236 are applied live; the three games (0244) went live 2026-12-26, and the photo-real look the same day.

## What it is

The owner's Staff corner (launch.md, 2026-12-17): **A.** a team scoreboard, **B.** short break games, **C.** staff music — for every staff login.
It is an **add-on, off by default** (`corner` in `FEATURES`, group *Team screens*; Master control → Access → Add-ons; `default_features()` is untouched
because `on: false`), the same pattern as the Bar ([bar.md](bar.md)). Every signed-in job has the menu row (`EVERYONE`, under *Team & work*); only the
owner has the **Setup** tab. The music also needs the TV signage add-on (`signage`), whose loops it plays.

## Board (T2 — 0234)

`corner_board()` carries `scores: {today, week, last_week}` (null when `board_on` is off); `asScores` reads it, `badgesOf` turns it into the
badges. The week is Monday–Sunday, India time. Owners are never on the board (`_corner_people`).

| Line | From | Rule |
| --- | --- | --- |
| Top sellers | paid bills, credited to `orders.created_by` | top 5; the **amount** only for owner / manager, or everyone when `show_amounts` is on |
| Table turns | dine-in orders with a table, 10 min–4 h | the median minutes; at least 3 a day or 5 a week to rank |
| Reviews | the opener of the newest order at that table in the 6 h before the rating | at least 1 a day or 3 a week; the best review shows **no guest name or phone** |
| Room resets | `table_cleanings` | the median |
| Games | `corner_sessions` done and not voided | the top 3 per game |

The owner or a manager takes a score off with **Take off** (`corner_score_void`; `CornerBoard`'s `onVoid`).

## The lobby (look T4)

The Games tab is a rounded **lobby panel** (`Lobby.module.css`, `data-corner-world="lobby"`, `data-gate`) inside the tab, not full-bleed, and it is **identical in the four themes**: the root carries
`gameFont.variable` and `worldVars("lobby")` inline, so the font and the palette never follow the app theme. `GameFrame` is rendered as a **sibling** of the panel, not inside it — the panel is a
container (`container-type: inline-size`) and that would make it the containing block of the frame's `position: fixed`. The layout follows the panel's width (container queries, `cqi`), not the viewport:
rows with the picture on the right on a narrow panel, three tall cards from 760 px.
- **Cards**, in the display order `LOBBY_ORDER` = Kitchen Rush, Menu Master, Double Up (a display constant; `GAME_KEYS` is not reordered): a photo-real picture, the game's name, a hint of at most four words
  (`GAMES` in `lib/corner.ts`; `corner.test.ts` holds the list) and a copper **Play** button (*Practice* offline). The whole card can be tapped (`.play::after`). The words sit on a dark fade.
- **Best pill** (`data-best`): *Best today · N* when a round today scored, else *Best · N* (the saved all-time best, `readBest`), else none. Numbers are `toLocaleString("en-IN")` in `translate="no"`.
- **Time ring** (`data-lobby-time`, while games are on): minutes left today as a ring (`live.remaining_s` of `daily_minutes`), and — only when the gate is open and `break_mode` is `windows` —
  *games close at HH:MM* from `breakEndsAt(breaks, at)` (the latest end of the window now holding, following windows that start exactly where one ends, null past 7 days or when none holds).
  `breakEndsAt` mirrors `inBreak` and is pure; with `break_mode "any"` nothing is said.
- Kept exactly: `data-corner-games`, `data-gate`, `data-gate-title`, `data-game`, `data-game-note`, `data-play`, `data-games-empty` (T1), `statusOf`'s words, the 15 s clock, offline Practice, the
  *needs N dishes* notes (cached menu count), `prefetchGames`, the menu cache. The display font and the pictures are asked for once, online, so the service worker holds them before anyone goes offline.
- A game with no component in `GAME_COMPONENTS` (it is `Partial`) shows its card with *Coming soon* and a disabled Play; `GameFrame` never renders a missing game.

## The game shell (T4)

`CornerGames` shows the gate (`gateOf`: off → busy → limit → break → open, `data-gate`) and one card per game the owner has on (or *No game is on* when none is); **Play** opens `GameFrame` — the
whole screen at every width (see **The frame**, below) — with a history entry, so Back, Escape and the × all close it. `useRound` runs the round:

- **start** `corner_session_start({p_game, p_client_id})`, a fresh UUID; a network retry sends the same id and replays the same round. Offline (or the call
  fails on the network) and `offline_play` on → a **practice** round with a local seed, never sent. 
- **the lock** — new work for this person's sections locks the round at once: `Notifier.announce()` calls `emitWork(kind)` for `kot`/`ready`/`call`/`online`
  **before** its mute check; `workSignal.ts` passes it on in the tab and to other tabs (`BroadcastChannel` `df-work`). Which kinds a person watches is
  `page.tsx`'s `watches`, mirroring `_corner_watch`: kitchen → `kot`; orders → `ready`, `call`; online-orders → `online`. The round is told `lock`
  (`LockOverlay`, *Back to work*), and the server would also refuse its score (`_corner_busy_at`).
- **hidden tab** pauses; shown again → `corner_busy()`; work since the start locks it, else it resumes.
- **leaving** (pagehide, the ×, unmount) → `corner_session_end(…, 'left')`, fired and forgotten.
- **the clock** is the wall clock against `allowS`; at 0 the game gets `timeUp` and must call `onEnd` at once.
- **the end** → `corner_session_end(…, 'done')` (`practice` for a practice round with a session); the frame shows the server's answer, and
  `router.refresh()` runs once when it closes after a counted round.

`GameProps` = `{seed, allowS, practice, paused, timeUp, menu, onScore, onStat?, onEnd, session?, locked?}` (`onStat`: the game's own number in the bar — tickets, dish 3/10, biggest). Every game root fills the stage
(`h-full`, `min-h-0`) and carries `data-game-root={key}`, padded at the top by `var(--hud-top)`. Sound: `sfx` (WebAudio, mute in localStorage `df-corner-mute`).

## The games

| Game | Rules | Score (the server's bound in `BOUNDS`) |
| --- | --- | --- |
| **Menu Master** (T5) | 10 of this property's priced dishes (`corner_menu()`, cached in localStorage `df-corner-menu`); pick its price; 10 s each; at the end the missed ones to learn | 100 a right answer + up to 50 for speed (50 under 1 s, −1 per 200 ms after). **The server re-marks it** from `stats.answers [{item, price, ms}]` against `menu_items`; needs 8 dishes |
| **Kitchen Rush** (T7) | tickets with dish photos (up to 24 thumbnails in Cache Storage `df-corner-v1`); three lives | ≤ min(9000, 45 × seconds); a perfect play ≈ 7,000. A round that loses three lives in under 20 s is refused as too short — on purpose |
| **Double Up** (new, 0244) | a 4×4 slide-and-merge number puzzle on plates | ≤ 30,000, 160 a second, a round 10–180 s |

**Retired games.** The corner has three games: Kitchen Rush, Menu Master and Double Up. Tray Runner (the owner, 2026-12-17) and Super Over and Carrom (2026-12-18, with their files, tests and art) are gone from the code — `RETIRED_GAMES` in `lib/corner.ts` is the one place their keys
are named — but **the SQL still knows the keys on purpose**: `0233`'s check constraint on `corner_sessions.game`, `_corner_game` and the old rounds in `corner_sessions` keep them (`0244` adds `double_up`, makes the three games the default and stops the owner's Setup from saving a retired one); retiring needed no migration of its own. Three reads therefore strip it, on the read path only:
`asSettings` drops it from a saved list before validating (a list that held only it stays `[]`, and the Games tab says *No game is on* — it does not fall back to all
three), `asBoard` drops the best of any game that is not a current key, and `asScores(v, GAME_KEYS)` (passed by `page.tsx`) drops its ranks so it has no row and no
champion badge. The save path (`validateSettings`) refuses it; the owner's next save of Games writes only the three. A phone with an old cached bundle can still start
a round and the server accepts it — harmless, it ends when the bundle refreshes. To bring a game back, or retire another, change `GAME_KEYS` / `RETIRED_GAMES` and
the SQL together.

## Double Up (new, 2026-12-18 — key `double_up`, migration 0244, live 2026-12-26 after its deploy)

A 4 × 4 slide-and-join puzzle on a tray of plates, one of the three games the corner keeps (decisions.md). The mechanic is the well-known sliding-number
puzzle; its name, colours, tile style and layout are never used — the pieces are glazed dishes on a wooden tray, our own renders (`public/corner/tray`, `d2` … `d4096`).

- **Rules** (`lib/corner/doubleUp.ts`, pure, tests in `doubleUp.test.ts`): a move slides every plate to the edge; two equal plates that meet join into their sum,
  **once per move** (`4 4 8` slides to `8 8`, `2 2 2 2` to `4 4`, the pair nearest the edge first). A move that changes nothing is not a move — nothing spawns, the
  generator is not touched. After a real move one plate spawns on a free cell: a 2 nine times in ten, a 4 one in ten, picked by `seeded()` from `kit.ts` — the same
  seed and the same moves give the same game. Each plate has an id; a join makes a new plate (new id), so the screen slides the same element.
- **Score** = the sum of the plates made by joins (4 + 4 → 8). The round ends when no move is left (`canMove`) or when the frame's clock reaches zero
  (`GameProps.timeUp` → `onEnd` at once). `stats` = `{ biggest, moves }`. A finish in under ten seconds waits for the ten (the server's `minS`).
- **Bounds (0244)** (`BOUNDS.double_up`): `capS 180`, `maxScore 30000`, `perSecond 160`, `minS 10` — loosened from a first 20,000 / 120 after the strong bot below passed both. Checked by simulation in `doubleUp.test.ts`:
  a greedy bot at 6 moves a second for 180 s over 200 seeds scores at most 8,844 (29 % of the cap) and 87.7 points a second (55 % of the rate); a stronger
  expectimax bot (not committed) reaches 22,188 and 123 a second (74 % / 77 %) — a person at about 3–4 moves a second makes 8–9,000, so the bounds never refuse a
  real round and stop tampering, not scripts. If the owner wants scripts stopped too, the bounds are the place to tighten and the server could also check `stats.moves`.
- **Screen** (`games/DoubleUp.tsx`, `DoubleUp.module.css`): the tray is one picture; each dish is a DOM element placed over a well in percent and moved by `transform` (0.13 s). A join pops, a spawn grows in, the two that
  joined stay as ghosts and go. Reduced motion: none of it. The number is text over the glaze (ink per value in `palette.ts`, contrast in `art.test.ts`). Swipe is pointer events on the whole play area (24 px, one move per touch,
  `touch-action: none`), plus arrows and WASD. Under the tray (beside it on a phone held sideways): Best (local) and **New board** (two taps; the clock keeps running, the score restarts, the seed becomes
  `seed + deal × 7919`). *Biggest* is in the frame's bar and on the result.

## Music (T3 — 0235)

`corner_music()` → `{on, why: null|'off'|'signage'|'break', loops [FeedMusic-shaped], choices (the owner only), next_break}`. The Music tab plays the loops
the owner picked in Setup (card 6, *Music loops*, with the line *Play only music you are allowed to play in public.*), from the signage library.
*Music in breaks only* stops it outside the windows. **Keep on this phone** puts a loop's songs in Cache Storage `df-signage-staff-v1` (capped at
200 MB; the list in localStorage `df-corner-kept-v1`); sw.js keeps every `df-signage*` and `df-corner*` cache.

## Setup (the owner only)

`page.tsx` shows the tab only when `board.me.can_setup`; `saveCornerSettings` refuses anyone else and a property without the add-on, and the database
checks the same. A card sends the **whole** settings, validated first by `validateSettings`, and shows what the database answers. Cards: **Switches**
(`games_on`, `board_on`, `music_on`, `music_break_only`, `offline_play`, `show_amounts`) · **Break time** (*Set windows* / *Any time*, up to 6 windows, India
time) · **Minutes** (`daily_minutes` 5–120, `lock_minutes` 1–30) · **Games** (at least one) · **Prize** (≤ 80 characters) · **Music loops**.
**Defaults:** games and board on, all three games (0244 makes the database's own default the same three), one window Mon–Sun 15:00–17:00, 15 min a day, 5 min lock, offline play on, amounts off, music off.

## The database (0233–0236)

All RPCs return jsonb; writes are `security definer` with a pinned `search_path`. `corner_sessions` is one round (`open` → `done` / `locked` / `over` /
`refused` / `left` / `expired`); `corner_session_end` checks the busy-ness since the start, the time, the per-game `max` and `rate`, the minimum seconds,
re-marks Menu Master. `corner_matches` (0236, Carrom's live match) stays in the database with its RLS and Realtime policy, unused.

## Look (photo-real, 2026-12-26)

The owner found the cartoon look of 2026-12-18 unreal and approved this one from a preview first. Everything a player sees is a **photograph or a render**: warm dark wood, a steel pass under copper lamps, white china, a wooden tray of glazed
dishes. Colours are espresso, ivory and copper. No drawn people, no drawn food. Rules, scores, the lock and every `data-*` hook are the same as before. The look **does not follow the app theme** (decisions.md).

**The pictures** — `public/corner/*.webp`, 40 files, about 1 MB in all, listed in `lib/corner/art/pictures.ts` (`SCENES`, `GLAZES`, `FOODS`; `art.test.ts` checks that each file exists and stays small).
- Scenes, plates, cloche, tray and glazes are our own Blender renders. The 14 stock foods are CC0 photographs (WordPress Photo Directory). The Blender script and the originals are kept outside the repo, with the owner's local files.
- Served with `?v=1` and a one-year immutable header (`next.config.ts`). **Change a picture → raise `PICTURES_V`**, or devices keep the old one. `sw.js` keeps them after the first load, so the games look the same offline;
  `prefetchGames` asks for them at idle (not with data saver on).
- **A dish on its plate** — `play/DishPlate.tsx`: the property's own photo (cut round, on the china); no photo → a stock food when the name clearly says which (`stockFood(name, veg)`, never a meat picture for a veg dish); else a **steel cloche**.
  `data-plate="photo|empty|covered"`. The numbers in `DishPlate.module.css` are measured on the renders: a new render needs new numbers. Some menus carry an odd photo (a person, a can); the game shows what the menu has.

**The frame.** `play/GameFrame.tsx`: `position: fixed`, the whole viewport at every width. `.scope` defines `--g-font`, `--g-body`, **`--hud-h`** (72 px; 58 on a phone held sideways) and **`--hud-top`**. Layers: `WorldBackdrop` (a picture) · the stage ·
the bar (`data-frame-hud`: × · score · ring clock · the game's own number · sound). Ready, Not now, error, sending, result and lock are one dark `Sheet`. The result lists the round's facts (`factsOf`, `data-frame-facts`).
A practice round says *Practice score* (`data-practice-chip`). The kit is `play/hud.tsx`: `GameButton` (copper / quiet / icon; `gameButtonClass` for a `<Link>`), `Stat`, `RingClock`, `Sheet`.

**Kitchen Rush**: a ticket keeps its place on the rail when another leaves (`place`), goes out under a *Served* / *Too late* stamp (`data-leaving`), and the plate flies to it. Buttons act on pointer **down** (`press()`); a click counts only from the keyboard.
**Menu Master**: the dish, a time ring round the plate, four china price cards.

**Traps**
- The frame is `overflow: clip`, not only `hidden`: with `hidden` a tap or a focus scrolled the phone's scene 12 px sideways.
- The global `svg { max-width: 100% }` shrinks an SVG wider than its box: the time ring needs `max-width: none` or it sits off the plate.
- `-webkit-line-clamp` cuts the bottom of a "g" and, with padding, shows a slice of the hidden line: give the name a little padding below, and use `nowrap` + ellipsis for one line.
- The royal rule `html[data-palette="royal"] :is(h1, h2, h3, .large-title)` weighs (0,2,1): heading classes are doubled or tripled (`.title.title`, `.name.name.name`) on purpose.

**The rule, enforced** (`look.test.ts`). A colour literal may appear only under `lib/corner/art/`; every `var(--g-*)` used and every CSS-module class named must exist; `backdrop-filter`, CSS `filter` and blend modes are banned in game screens. Only
`transform` and `opacity` move. Board, Music and Setup stay on theme tokens.

**The font — Red Hat Display** (SIL OFL), display text and numbers only; body stays Manrope. `public/fonts/RedHatDisplay.woff2` (21,448 bytes, weights 300–900, Latin + ₹ × · – — ‘ ’ “ ” … − °) and `RedHatDisplay-OFL.txt`. Declared in
`play/gameFont.ts` (`--font-game`, `preload: false`), **not** in the root layout, so no other route loads it. *How it was made* (outside the repo): the variable TTF from `github.com/google/fonts` (`ofl/redhatdisplay`), then `subset-font`:
```js
// text = U+0020–007E plus U+00A0 B7 D7 B0 2013 2014 2018 2019 201C 201D 2026 2212 20B9
const out = await subsetFont(readFileSync("RHD.ttf"), text, { targetFormat: "woff2", preserveNameIds: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,16,17] });
```

**Checked 2026-12-26** (a production build on local staging, signed in): all three games played to the end on a phone and a computer, 60 frames a second; every screen at 1920, 1440, 1194, 834, 412, 375 × 667 and 844 × 390 — nothing off the screen,
no target under 44 px, no console error. Not tried on a real phone or iPad.

## Before you edit

- **`inBreak` / `nextBreakStart` / `breakEndsAt` mirror `_happy_hour_pct`** (0224): India time, ISO weekdays, `from` inclusive, `to` exclusive, past midnight belongs to the
  evening's day. Change the SQL and the test together. Every shown time is pinned to `Asia/Kolkata`; the Games tab reads the server's `board.now`.
- **A game's score rules live twice** — the game (`lib/corner/<game>.ts`) and the SQL (`_corner_game`, Menu Master's re-mark). Change both, or the server refuses honest rounds.
- **The lock must stay before the mute check** in `Notifier.announce()`: a muted bell still locks the games.
- `back.test.ts` allows *Back to* links in `play/GameFrame` and `play/LockOverlay` — the frame is a full-screen pane over the top bar.
- `corner` is in `NEVER_LOCK` (display-lock.md). A server component cannot hand a Lucide icon to the client: the client resolves the icons.
- Do not add `router.refresh()` after an action — they revalidate `/corner`. The frame's one refresh after a counted round is on purpose (the board's best).
- The words are plain English; Tamil and Hindi through `scripts/i18n-check.mjs --missing` → translate → `--merge`. Not translated yet.

## Verify

```
pnpm lint && pnpm typecheck && pnpm test    # corner, scores, music, each game, roundReducer, workSignal, back
```
Browser (rebuild per session, scratchpad): a throwaway `create_demo_sandbox('restaurant')` with `corner` + `signage` on and `break_mode 'any'`, staff
logins (waiter, chef, cashier) made by SQL and deleted in `finally`. Owner: the four tabs at 1920, 1440, 1194, 834, 412 in the four themes, no sideways
scroll, 44 px targets. The lobby can be checked without a database on a throwaway page that renders `CornerGames` with a built `Board`/settings
(`/dine-…`, never committed) and the three rpcs answered by the browser tool: the panel must be pixel-identical across the themes (ignore its four rounded corners), the gate states
(`off`, `busy`, `limit`, `break`, `open`) and the dishes-needed notes show, and the lobby works with one, two or three games on.
In a phone-emulating browser (`isMobile`) the *dev* server can report a 9 px sideways overflow that comes and goes between loads (`innerWidth` 421 on a 412 screen, `scrollX` stays 0, and any DOM change clears it); a production build does not show it. Waiter: no Setup tab; every game opens, fills the stage and closes, no round left `open`; a Menu Master round played to the end
is `done` with the screen's score. Chef in Kitchen Rush: a KOT inserted by SQL shows `[data-lock-overlay=kot]` within 3 s, the round is `locked`, the
Games tab says *busy*, a waiter is not locked.
**Not checkable here:** music with the screen locked on a phone, and the games' feel on a low-end phone.

## See also

[bar.md](bar.md) (the add-on pattern, the happy hour's windows) · [signage.md](signage.md) (the music library, the private-topic line) ·
[shell-and-nav.md](shell-and-nav.md) (the menu, the Notifier) · [display-lock.md](display-lock.md) · [data-and-rls.md](data-and-rls.md) · [design-system.md](design-system.md)
