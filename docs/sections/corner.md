# Staff corner — the team's scoreboard, break games and music

**Routes** `/corner` · `/corner?tab=board|games|music|setup` (`setup` is the owner's; anyone else lands on Board)
**Files**
- Screen: `app/(app)/corner/page.tsx` (fetches; works out `watches`) · `CornerClient.tsx` (the tabs) · `CornerBoard.tsx` · `CornerGames.tsx` (+ `Lobby.module.css` · `LobbyArt.tsx`) · `CornerMusic.tsx` · `CornerSetup.tsx` (the owner's six cards) · `actions.ts`
- The game shell: `play/GameFrame.tsx` (the full-screen frame) · `play/useRound.ts` (the server calls) · `play/roundReducer.ts` + test · `play/LockOverlay.tsx` · `play/registry.tsx` (`GAME_COMPONENTS`, `NEW_LOOK`, `prefetchGames`) · `play/hud.tsx` + `play/Game.module.css` (the kit) · `play/WorldBackdrop.tsx` · `play/PanelArt.tsx` (the mascot, its own chunk)
- The games: `games/MenuMaster.tsx` · `games/KitchenRush.tsx` · Double Up (new, 0244 — `games/DoubleUp.tsx`, its own task; until it lands the lobby card says *Coming soon* and does not open)
- The look (see **Look** below): `play/Art.tsx` · `play/gameFont.ts` · `lib/corner/art/` (`palette` `svg` `sprite` `people` `food` `lobby` + `art.test.ts`) · `lib/corner/perf.ts` · `lib/corner/look.test.ts` · `public/fonts/Baloo2.woff2`
- Logic, each with a test: `lib/corner.ts` (types, `GAMES`, `BOUNDS`, settings, `gateOf`, `inBreak` / `nextBreakStart` / `breakEndsAt`) · `lib/corner/kit.ts` (`GameProps`, `seeded`, `startLoop`, `fitCanvas`, `themeColors`, `sfx`, `buzz`) ·
  `scores.ts` · `music.ts` / `musicRead.ts` · `menuMaster.ts` · `kitchenRush.ts` · `photos.ts`
- Outside the folder: `lib/workSignal.ts` + test (new work → the games) · `components/shell/Notifier.tsx` (one line: `emitWork`) · `public/sw.js` (v27 keeps `df-corner*`) ·
  `packages/shared/src/features.ts` (the `corner` add-on) · `components/shell/sections.ts` (the menu row) · `lib/displayLock.ts` (`NEVER_LOCK`)

**Reads** `corner_board()` (0233, scores from 0234) · `corner_menu()` · `corner_busy()` · `corner_music()` (0235) (`corner_match_list()` / `corner_match_get()` (0236) are still in the database; nothing calls them now)
**Writes** `corner_settings_save` · `corner_score_void` · `corner_session_start` · `corner_session_end` (0233) (the live-match writes of 0236 are unused since Carrom was retired)

Built 2026-12-17 in worktree `corner` (branch `staff-corner`), tasks T1–T11. Migrations 0233–0236 are applied live.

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
`baloo.variable` and `worldVars("lobby")` inline, so Baloo 2 and the palette never follow the app theme. `GameFrame` is rendered as a **sibling** of the panel, not inside it — the panel is a
container (`container-type: inline-size`) and that would make it the containing block of the frame's `position: fixed`. The layout follows the panel's width (container queries, `cqi`), not the
viewport: 1 card per row under 340 px, 2 per row to 760 px (the odd third card fills its row), 3 across from 760 px; with two games on they stay two across, with one it keeps a card's width.
- **Cards**, in the display order `LOBBY_ORDER` = Kitchen Rush, Menu Master, Double Up (a display constant; `GAME_KEYS` is not reordered): a scene plus a figure drawn with the art kit
  (`LobbyArt.tsx`, a `next/dynamic` chunk that loads after the page; the card is complete and playable without it), the game's name, a hint of at most four words (`GAMES` in `lib/corner.ts`; `corner.test.ts` holds the list)
  and a white **Play** button (44 px; *Practice* offline). The words sit on a dark fade, so white holds on every scene. No emoji icons, no `backdrop-filter`, no CSS `filter`, no animation.
- **Best pill** (`data-best`): *Best today · N* when a round today scored, else *Best · N* (the saved all-time best, `readBest`), else none. Numbers are `toLocaleString("en-IN")` in `translate="no"`.
- **Time ring** (`data-lobby-time`, while games are on): minutes left today as a ring (`live.remaining_s` of `daily_minutes`), and — only when the gate is open and `break_mode` is `windows` —
  *games close at HH:MM* from `breakEndsAt(breaks, at)` (the latest end of the window now holding, following windows that start exactly where one ends, null past 7 days or when none holds).
  `breakEndsAt` mirrors `inBreak` and is pure; with `break_mode "any"` nothing is said.
- Kept exactly: `data-corner-games`, `data-gate`, `data-gate-title`, `data-game`, `data-game-note`, `data-play`, `data-games-empty` (T1), `statusOf`'s words, the 15 s clock, offline Practice, the
  *needs N dishes* notes (cached menu count), `prefetchGames`, the menu cache. The Baloo font is asked for once, online, so the service worker holds it before anyone goes offline.
- The lobby's art (`lib/corner/art/lobby.ts`: `popper`, three 400×400 scenes — Double Up's is a faint 4×4 grid and three plates climbing 2 · 4 · 8, the numbers drawn as strokes, not text) is drawn in the kit and lists itself in `art.test.ts`'s `ALL`. `LobbyArt` reuses Ravi, Selvi and two dishes.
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

`GameProps` = `{seed, allowS, practice, paused, timeUp, menu, onScore, onEnd, session?, locked?}`. Every game root fills the stage
(`h-full`, `min-h-0`) and carries `data-game-root={key}`; a new-look game also pads its root by `var(--hud-top)`. Sound: `sfx` (WebAudio, mute in localStorage `df-corner-mute`).

## The games

| Game | Rules | Score (the server's bound in `BOUNDS`) |
| --- | --- | --- |
| **Menu Master** (T5) | 10 of this property's priced dishes (`corner_menu()`, cached in localStorage `df-corner-menu`); pick its price; 10 s each; at the end the missed ones to learn | 100 a right answer + up to 50 for speed (50 under 1 s, −1 per 200 ms after). **The server re-marks it** from `stats.answers [{item, price, ms}]` against `menu_items`; needs 8 dishes |
| **Kitchen Rush** (T7) | tickets with dish photos (up to 24 thumbnails in Cache Storage `df-corner-v1`); three lives | ≤ min(9000, 45 × seconds); a perfect play ≈ 7,000. A round that loses three lives in under 20 s is refused as too short — on purpose |
| **Double Up** (new, 0244) | a 4×4 slide-and-merge number puzzle on plates (its own task) | ≤ 30,000, 160 a second, a round 10–180 s |

**Retired games.** The corner has three games: Kitchen Rush, Menu Master and Double Up. Tray Runner (the owner, 2026-12-17) and Super Over and Carrom (2026-12-18, with their files, tests and art) are gone from the code — `RETIRED_GAMES` in `lib/corner.ts` is the one place their keys
are named — but **the SQL still knows the keys on purpose**: `0233`'s check constraint on `corner_sessions.game`, `_corner_game` and the old rounds in `corner_sessions` keep them (`0244` adds `double_up`, makes the three games the default and stops the owner's Setup from saving a retired one); retiring needed no migration of its own. Three reads therefore strip it, on the read path only:
`asSettings` drops it from a saved list before validating (a list that held only it stays `[]`, and the Games tab says *No game is on* — it does not fall back to all
three), `asBoard` drops the best of any game that is not a current key, and `asScores(v, GAME_KEYS)` (passed by `page.tsx`) drops its ranks so it has no row and no
champion badge. The save path (`validateSettings`) refuses it; the owner's next save of Games writes only the three. A phone with an old cached bundle can still start
a round and the server accepts it — harmless, it ends when the bundle refreshes. To bring a game back, or retire another, change `GAME_KEYS` / `RETIRED_GAMES` and
the SQL together.

## Double Up (new, 2026-12-18 — key `double_up`, migration 0244 pending)

A 4 × 4 slide-and-join puzzle on a tray of plates, one of the three games the corner keeps (decisions.md). The mechanic is the well-known sliding-number
puzzle; its name, colours, tile style and layout are never used — plates carry our own ramp (`lib/corner/art/doubleUp.ts`) and dish pictures from `food.ts`.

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
- **Screen** (`games/DoubleUp.tsx`, `DoubleUp.module.css`): plates are DOM cards (not canvas) moved by `transform` with a 0.11 s transition; a join pops (scale
  .6 → 1.14 → 1, 0.2 s after the slide), a spawn grows in; the two plates that joined stay as ghosts for 150 ms and fade. Reduced motion: no transition, no
  animation. Colours are `--g-*` from `TRAY_VARS` (felt, tray, wells) and the plate's own `--du-a/-b/-rim/-ink` set inline from `art/doubleUp.ts` (every ink holds 4.5:1,
  `art/doubleUp.test.ts`). Sizes follow the board: `--bs` comes from container units (`cqw`/`cqh`), portrait = board over the little panel, landscape (aspect ≥ 13:10) = the panel
  beside. Swipe is pointer events on the whole play area (24 px, one move per touch, `touch-action: none`), plus arrows and WASD. Panel: Best (local), Biggest, **New board**
  (two taps; the clock keeps running, the score restarts, the seed becomes `seed + deal × 7919`). Plates from 64 up show a dish (dosa, biryani, curry bowl, gulab jamun,
  chilli chicken), from 2048 a chef's crown.
- **Wiring** (done by the lead at merge, not in this file's commit): a `double_up` entry in `GAME_KEYS`, `GAMES`, `BOUNDS`, `GAME_COMPONENTS`, `LOADERS`, the `NEW_LOOK` set,
  `PILL` in `GameFrame.tsx`, the lobby's icon table; the tray colours are `TRAY_VARS` in `art/doubleUp.ts`; the frame backdrop group (felt) goes in `palette.ts` at merge. The frame's result card does not show the biggest plate (it has
  no `stats`); the game shows it in the "Biggest" chip until the round ends.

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

## Look (the visual redesign, 2026-12-17 — T2 foundation, T3 the frame; the games follow in T5–T8)

Each game has a fixed world, palette and display font that **do not follow the app theme** (decisions.md, 2026-12-17). The frame (T3) is the first thing
that uses the kit; each game moves to it in its own task.

**The frame (T3).** `play/GameFrame.tsx` is no longer a popup: a `position: fixed` box the size of the viewport (`100dvh`, safe areas) at **every** width — no centred card from 834 px.
The root (`data-corner-frame`, `data-corner-world`, `role="dialog" aria-modal`) carries `baloo.variable`, the world's `worldVars()` inline, and the module class `.scope`, which defines
`--g-font` / `--g-body`, **`--hud-h`** (60 px under 640 wide, 72 px above) and **`--hud-top`** (`--hud-h` + the top safe area). Layers, back to front: `WorldBackdrop` (a CSS gradient of the
world's colours, nothing else) · the stage (`data-frame-stage`, `touch-action: none`: the game, or a paper card) · the HUD (`data-frame-hud`, floating over both: × · title pill with the game's
Lucide icon · Practice tag · score chip · time chip, red at 10 s · sound). The HUD bar lets taps through; its controls are 44 px (52 from 640 px). Under 640 px the
title's words go while a round is on (the Ready card names the game), and under 420 px the pill goes too, so × · Practice · Score · Time · sound fits 360 px.
Ready, Not now, the error, the result, *Sending your score…* and the lock are **paper cards** (`PaperCard`, white, ink text, `--g-*` only) centred on the world, so they are the same in the four themes;
the corner's mascot (`PanelArt`, Ravi or Selvi, mood by result) peeks over the Ready and result cards and is its own `next/dynamic` chunk (hidden under 520 px tall). Buttons live in `GameFrame` /
`LockOverlay` (`back.test.ts` allows *Back to* only there). Kept exactly: the history entry and Back / Escape / × closing, the body scroll lock, `key={state.startedAt}`, the sound button's two
labels and every `data-*` hook.
`registry.tsx` `NEW_LOOK` (empty until T5) is the set of games already redrawn: those fill the frame; any other plays inside `.legacy`, a rounded **theme-coloured** card below the HUD on the world's gradient,
so an old game's colours still follow the theme until its task (T8 deletes the set and the card). `kit.ts` `topInset(el)` reads a game root's resolved `padding-top` for canvas code.
The kit (`play/hud.tsx`): `GameButton` (gold / white / soft / dark, `loading` → spinner + `aria-busy`; `gameButtonClass` for a `<Link>`), `Chip`, `Pill`, `Tag`, `PaperCard`, `BigWord` (outline by `text-shadow`), `Bubble`.
**Trap:** the global royal rule `html[data-palette="royal"] :is(h1, h2, h3, .large-title)` weighs (0,2,1), so a single class loses and royal shows Georgia; the heading classes in `Game.module.css` are doubled (`.cardTitle.cardTitle`) on purpose.

**Art module** — `lib/corner/art/`:
- `palette.ts` — the one file that owns colours: `PAL` (groups `ui`, `lobby`, `kitchen_rush`, `menu_master`, `double_up` — a small starter set until the game's own task) and
  `worldVars(world)` → the `--g-*` custom properties (a pair → `-1` top / `-2` bottom; an answer → `-1`, `-2`, `-ink`). The two scope roots
  (the lobby panel, the frame) set them inline; components and CSS modules use `var(--g-*)`, canvas code imports `PAL`. Menu Master's answers are
  pink, blue, yellow and violet (violet where the mock had green, so green means "right" only), with stops a touch deeper than the mock's so the text holds 4.5:1.
- `svg.ts` — `Piece = { svg, w, h, prefix }`, `piece()` (builds the `<svg xmlns viewBox width height>` document), `svgDataUrl()` (memoised `data:` URL). Safe in the page chunk.
- `sprite.ts` — browser only, no DOM at import: `loadSprite(piece, cssW, cssH, dpr)` → an off-screen canvas, cached by size, side ≤ 1024 device px;
  `spriteSize`, `coverRect`, `drawCover`, `clearSprites`. Draw plain shapes until it resolves; re-make only on resize.
- `people.ts` — Ravi and Selvi, redrawn 2026-12-18 after the owner found the first pair poor: big-head proportions, one outline colour
  (`OL`), a shade tone per material, gradient irises, real fists and palm. Moods `idle` / `cheer` / `oops` change the face only — each
  mood part is one line `<g data-mood="brows|eyes|mouth|extra">` (cheer: closed happy eyes + sparkles; oops: worried brows + sweat
  drop), and `art.test.ts` holds every changed line to that. Full length and `*_bust_*` viewBox crops; the batter, bat, bowler and fielder went with Super Over.
- `food.ts` — `plate` and seven dishes (`biryani dosa jamun soda parotta paneer c65`); `plateFor(name, category)` is pure: a keyword table (name first, then category), then a stable hash of the name.
- `kitchen.ts` / `menu.ts` — Kitchen Rush's world (`tile` subway wall, `lamp` heat lamp with a light cone, `tear` ticket edge, `rim0…rim5` six plate rims, hearts, flame, pot, steam, shelf, rack, clock) and Menu Master's
  (`beam`, `curtain` — deep teal on purpose so Ravi's maroon vest stands off it — `podium`, `confetti`, `burst`). `gameArt.test.ts` walks both records (same checks as `art.test.ts`, plus six distinct rim colours).
  `lib/corner/kitchenRushPicture.ts` is the one place a dish picture is chosen for both games: `useDishPicture(photo)` → the cached photo through `cornerPhoto()`, else `drawnDishUrl(name, category)` (the drawn plate) on a missing or failed photo or offline.
- **Kitchen Rush and Menu Master are in `NEW_LOOK`** (T6, T7; 2026-12-18). Engines, hints, `data-*` hooks and scores untouched (`kitchenRush*.test.ts`, `menuMaster*.test.ts` pass unchanged). Layout is by **shape**, not width:
  landscape `(min-aspect-ratio: 20/21)`, portrait `(max-aspect-ratio: 20/21)`, short landscape `(max-height: 520px)` (Kitchen's hint becomes a bubble in the status row), short portrait `(max-height: 700px)`; sizes clamp on `vh`. Kitchen: Selvi on the left
  (cheers on a served ticket, *oops* on a wrong dish or an expired ticket, 900 ms), tickets on a steel rail with a draining bar (`scaleX`), a pass of plates below; hearts and the multiplier pill in the status row. Menu Master: Ravi on a podium
  (landscape only: curtains), the dish card with a veg / non-veg mark, a timer bar, four answer tiles (tick / cross + burst on feedback), the learn list as a paper card. Headings use the triple class (`.name.name.name`) for the royal trap above.
  Moving parts are CSS transforms / opacity only; `prefers-reduced-motion` stops them.
- Each module exports `ART`, a flat record of every finished piece; `art.test.ts` walks them: own xmlns/viewBox/numeric size, ids start with the prefix, every
  `url(#…)` resolves, none of `<text> <filter> <image> <foreignObject> <style> <script>`, no outside link. `lobby` is in that test's `ALL` (T4); the later world modules (`kitchen`, `stage`, Double Up's) are added the same way.
- Shown with `play/Art.tsx` (`<img src="data:…">`, no alt, `aria-hidden`; the only `no-img-element` disable) or rasterised with `loadSprite`. **The page chunk
  (`CornerGames`, `GameFrame`, `hud`, `registry`, `WorldBackdrop`, `page`) may import only `art/palette` and `art/svg`** — `look.test.ts`.
- `lib/corner/perf.ts` — `perfGuard()`: every 120 frames, if more than a quarter took over 24 ms, quality steps down one level (two windows at most, never back up;
  gaps over 250 ms are not counted); `qualityFor(level)`. `kit.ts` `fitCanvas(canvas, maxDpr = 2)` takes the cap.

**The rule, enforced.** A colour literal (hex, `rgb()`, `hsl()`) may appear only under `lib/corner/art/` — `look.test.ts` scans `app/(app)/corner/**` and
`lib/corner/**` (`kit.ts` exempt until T8 deletes `themeColors`). Board, Music and Setup stay on theme tokens. Banned in game screens: `backdrop-filter`, CSS `filter`, SVG filters, blend modes, animated shadows.

**The font — Baloo 2**, display text and numbers only (body stays Manrope). `public/fonts/Baloo2.woff2` (23,412 bytes; the variable font, weights 400–800, Latin + ₹ × · – — ‘ ’ “ ” … − °)
plus `Baloo2-OFL.txt`. Declared in `play/gameFont.ts` with `next/font/local` — `variable: "--font-baloo"`, `weight: "400 800"`, `preload: false` — and **not** in the root layout, so no other route
preloads it (checked: no request on `/login`, one request on a page that uses it). `baloo.variable` goes on the two scope roots; the games' `--g-font` stack starts `var(--font-baloo), var(--font-manrope), …Tamil/Devanagari…`.
Traps: global `h1,h2,h3 { font-family: var(--font-display) }` — put the font on a class on the element; under whole-app Tamil/Hindi letter-spacing is forced normal and h1–h3 line-height 1.32; Baloo digits are not tabular, so Score and Time get a fixed `min-width`.
*How the woff2 was made* (outside the repo; Python is not needed): download `Baloo2[wght].ttf` and `OFL.txt` from `github.com/google/fonts/raw/main/ofl/baloo2/`, then in an empty folder `npm i subset-font` and run
```js
import subsetFont from "subset-font"; import { readFileSync, writeFileSync } from "node:fs";
// text = U+0020–007E plus U+00A0 B7 D7 B0 2013 2014 2018 2019 201C 201D 2026 2212 20B9
const out = await subsetFont(readFileSync("Baloo2.ttf"), text, { targetFormat: "woff2", preserveNameIds: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,16,17] });
writeFileSync("Baloo2.woff2", out);
```
(harfbuzz under the hood, the `wght` axis kept, the name table's copyright/licence/designer fields kept). Checked with `fontkit`: ₹ and × present, axis 400–800, licence fields present. The equivalent with fonttools is
`pyftsubset Baloo2[wght].ttf --unicodes=… --flavor=woff2 --name-IDs='*'`. The service worker needs no change: the font is a hashed `/_next/static/media/` file, cache-first.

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
