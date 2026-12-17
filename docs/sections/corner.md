# Staff corner — the team's scoreboard, break games and music

**Routes** `/corner` · `/corner?tab=board|games|music|setup` (`setup` is the owner's; anyone else lands on Board)
**Files**
- Screen: `app/(app)/corner/page.tsx` (fetches; works out `watches`) · `CornerClient.tsx` (the tabs) · `CornerBoard.tsx` · `CornerGames.tsx` · `CornerMusic.tsx` · `CornerSetup.tsx` (the owner's six cards) · `actions.ts`
- The game shell: `play/GameFrame.tsx` (the pane) · `play/useRound.ts` (the server calls) · `play/roundReducer.ts` + test · `play/LockOverlay.tsx` · `play/registry.tsx` (`GAME_COMPONENTS`, `prefetchGames`)
- The games: `games/MenuMaster.tsx` · `games/SuperOver.tsx` · `games/KitchenRush.tsx` · `games/Carrom.tsx` · `games/CarromTable.tsx` · `games/CarromLive.tsx`
- Logic, each with a test: `lib/corner.ts` (types, `GAMES`, `BOUNDS`, settings, `gateOf`) · `lib/corner/kit.ts` (`GameProps`, `seeded`, `startLoop`, `fitCanvas`, `themeColors`, `sfx`, `buzz`) ·
  `scores.ts` · `music.ts` / `musicRead.ts` · `menuMaster.ts` · `superOver.ts` · `kitchenRush.ts` · `photos.ts` · `carromPhysics.ts` · `carromRules.ts` · `carromAI.ts` · `carromLive.ts` · `line.ts`
- Outside the folder: `lib/workSignal.ts` + test (new work → the games) · `components/shell/Notifier.tsx` (one line: `emitWork`) · `public/sw.js` (v27 keeps `df-corner*`) ·
  `packages/shared/src/features.ts` (the `corner` add-on) · `components/shell/sections.ts` (the menu row) · `lib/displayLock.ts` (`NEVER_LOCK`)

**Reads** `corner_board()` (0233, scores from 0234) · `corner_menu()` · `corner_busy()` · `corner_music()` (0235) · `corner_match_list()` / `corner_match_get()` (0236)
**Writes** `corner_settings_save` · `corner_score_void` · `corner_session_start` · `corner_session_end` (0233) · `corner_match_open` / `_join` / `_shot` / `_flag` / `_leave` (0236)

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
| Games | `corner_sessions` done and not voided | the top 3 per game; Carrom only above 0 |

The owner or a manager takes a score off with **Take off** (`corner_score_void`; `CornerBoard`'s `onVoid`).

## The game shell (T4)

`CornerGames` shows the gate (`gateOf`: off → busy → limit → break → open, `data-gate`) and one card per game the owner has on (or *No game is on* when none is); **Play** opens `GameFrame` — a full
screen on a phone, a centred card from 834 px — with a history entry, so Back, Escape and the × all close it. `useRound` runs the round:

- **start** `corner_session_start({p_game, p_client_id})`, a fresh UUID; a network retry sends the same id and replays the same round. Offline (or the call
  fails on the network) and `offline_play` on → a **practice** round with a local seed, never sent. Carrom always starts as practice (see live, below).
- **the lock** — new work for this person's sections locks the round at once: `Notifier.announce()` calls `emitWork(kind)` for `kot`/`ready`/`call`/`online`
  **before** its mute check; `workSignal.ts` passes it on in the tab and to other tabs (`BroadcastChannel` `df-work`). Which kinds a person watches is
  `page.tsx`'s `watches`, mirroring `_corner_watch`: kitchen → `kot`; orders → `ready`, `call`; online-orders → `online`. The round is told `lock`
  (`LockOverlay`, *Back to work*), and the server would also refuse its score (`_corner_busy_at`).
- **hidden tab** pauses; shown again → `corner_busy()`; work since the start locks it, else it resumes.
- **leaving** (pagehide, the ×, unmount) → `corner_session_end(…, 'left')`, fired and forgotten.
- **the clock** is the wall clock against `allowS`; at 0 the game gets `timeUp` and must call `onEnd` at once.
- **the end** → `corner_session_end(…, 'done')` (`practice` for a practice round with a session); the frame shows the server's answer, and
  `router.refresh()` runs once when it closes after a counted round.

`GameProps` = `{seed, allowS, practice, paused, timeUp, menu, onScore, onEnd, session?, locked?, onLive?}`. Every game root fills the stage
(`h-full`, `min-h-0`) and carries `data-game-root={key}`. Sound: `sfx` (WebAudio, mute in localStorage `df-corner-mute`).

## The games

| Game | Rules | Score (the server's bound in `BOUNDS`) |
| --- | --- | --- |
| **Menu Master** (T5) | 10 of this property's priced dishes (`corner_menu()`, cached in localStorage `df-corner-menu`); pick its price; 10 s each; at the end the missed ones to learn | 100 a right answer + up to 50 for speed (50 under 1 s, −1 per 200 ms after). **The server re-marks it** from `stats.answers [{item, price, ms}]` against `menu_items`; needs 8 dishes |
| **Super Over** (T6) | tap as the ball reaches the bat; the gap decides it: ≤45 ms six, ≤100 four, ≤160 two, ≤230 one, ≤330 dot, else out; an innings 70–77 s; the day's target (24–42) from `todayIST` | runs, ≤ 150, 2 a second |
| **Kitchen Rush** (T7) | tickets with dish photos (up to 24 thumbnails in Cache Storage `df-corner-v1`); three lives | ≤ min(9000, 45 × seconds); a perfect play ≈ 7,000. A round that loses three lives in under 20 s is refused as too short — on purpose |
| **Carrom** (T9) | against the computer (Easy / Normal / Hard) or pass and play: **practice**, never scored. First to 5; own coin 1 point and shoot again; the queen 3 if covered on the same or the next shot; the striker in a pocket returns one of your coins | one-device: 0 |

**Retired games.** The corner has four games. Tray Runner (the owner, 2026-12-17) is gone from the code — `RETIRED_GAMES` in `lib/corner.ts` is the one place its key
is named — but **the SQL still knows the key on purpose**: `0233`'s check constraint on `corner_sessions.game`, `_corner_game`, `known` in `corner_settings_save` and
both default lists keep `tray_runner`, no migration was written, and old rounds stay in `corner_sessions`. Three reads therefore strip it, on the read path only:
`asSettings` drops it from a saved list before validating (a list that held only it stays `[]`, and the Games tab says *No game is on* — it does not fall back to all
four), `asBoard` drops the best of any game that is not a current key, and `asScores(v, GAME_KEYS)` (passed by `page.tsx`) drops its ranks so it has no row and no
champion badge. The save path (`validateSettings`) refuses it; the owner's next save of Games writes only the four. A phone with an old cached bundle can still start
a round and the server accepts it — harmless, it ends when the bundle refreshes. To bring a game back, or retire another, change `GAME_KEYS` / `RETIRED_GAMES` and
the SQL together.

**Carrom physics** (`carromPhysics.ts`) is deterministic so two devices agree: a fixed 1/120 s step, only + − × ÷ and `Math.sqrt`, a fixed pair order,
integer shots, positions rounded to 1/100 at rest, `hashBoard` (FNV-1a). The tests pin the opening (`ce11c4ec`), a break shot (`39f702ac`) and a
1,000-shot run (`6e05926b`): **if a change moves these, phones on two app versions disagree in a live match** — change the physics only with a reason.

## Carrom live (T10 — 0236)

`games/CarromLive.tsx`, from Carrom's **Play a colleague**. Two phones, one match; it counts.

- **Lobby** — `corner_match_list()` every 3 s; **Open a table** (`corner_match_open(session)`) or **Join** (`corner_match_join(match, session)`). Needs the round's
  server session: offline it says so. The host is White (first), the guest Black; the guest's board is turned round.
- **A shot** — the shooter simulates it, sends `corner_match_shot(match, seq, {x,vx,vy}, the resting board, hash, next, points, over, winner)` and animates it.
  The other phone replays it from its own board (`replayShot`): a different hash, points or next turn → `corner_match_flag` → *disputed*, nobody scores.
- **Delivery** — the match's private Realtime topic (`crn:…`, `line.ts`: `join`, `shot`, `end`; only the two players can read it, only the database sends)
  and `corner_match_get` every 2 s (5 s while the line is up). The poll is the truth.
- **The end** — the server closes both rounds (`_corner_match_close`): points 0–9 + 10 for the winner, unless either player was locked by new work during
  the match (then *left*). The frame's `onLive` makes the round counted (`LIVE` in the reducer), and its `corner_session_end` reads back what the match wrote.
- **The clock** — whoever is to shoot when their time is up sends a clock shot (the striker not moved): the leader wins, level is a draw.
- **Leaving** — the ×, the page going away or a lock → `corner_match_leave`. The server ends a match nobody moved in 3 min, and a table nobody joined in 10.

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
**Defaults:** games and board on, all four games (the database's own default list still has a fifth, retired key — see *Retired games*), one window Mon–Sun 15:00–17:00, 15 min a day, 5 min lock, offline play on, amounts off, music off.

## The database (0233–0236)

All RPCs return jsonb; writes are `security definer` with a pinned `search_path`. `corner_sessions` is one round (`open` → `done` / `locked` / `over` /
`refused` / `left` / `expired`); `corner_session_end` checks the busy-ness since the start, the time, the per-game `max` and `rate`, the minimum seconds,
re-marks Menu Master, and refuses a one-device Carrom score. `corner_matches` (0236) is a live match; RLS lets a property read its own, the browser writes
nothing. Realtime policy `corner_match_listen`: select only, the two players only. `_corner_rt()` returns true — make it false and both phones poll, no deploy.

## Before you edit

- **`inBreak` / `nextBreakStart` mirror `_happy_hour_pct`** (0224): India time, ISO weekdays, `from` inclusive, `to` exclusive, past midnight belongs to the
  evening's day. Change the SQL and the test together. Every shown time is pinned to `Asia/Kolkata`; the Games tab reads the server's `board.now`.
- **A game's score rules live twice** — the game (`lib/corner/<game>.ts`) and the SQL (`_corner_game`, Menu Master's re-mark). Change both, or the server refuses honest rounds.
- **The lock must stay before the mute check** in `Notifier.announce()`: a muted bell still locks the games.
- **Carrom's physics is a contract between phones** (the pinned hashes above). The foul returns the lowest-index coin — a fixed choice so both agree.
- `back.test.ts` allows *Back to* links in `play/GameFrame` and `play/LockOverlay` — the frame is a full-screen pane over the top bar.
- `corner` is in `NEVER_LOCK` (display-lock.md). A server component cannot hand a Lucide icon to the client: the client resolves the icons.
- Do not add `router.refresh()` after an action — they revalidate `/corner`. The frame's one refresh after a counted round is on purpose (the board's best).
- The words are plain English; Tamil and Hindi through `scripts/i18n-check.mjs --missing` → translate → `--merge`. Not translated yet.

## Verify

```
pnpm lint && pnpm typecheck && pnpm test    # corner, scores, music, each game, carrom physics/rules/AI/live, roundReducer, workSignal, back
```
Browser (rebuild per session, scratchpad): a throwaway `create_demo_sandbox('restaurant')` with `corner` + `signage` on and `break_mode 'any'`, staff
logins (waiter, chef, cashier) made by SQL and deleted in `finally`. Owner: the four tabs at 1920, 1440, 1194, 834, 412 in the four themes, no sideways
scroll, 44 px targets. Waiter: no Setup tab; every game opens, fills the stage and closes, no round left `open`; a Menu Master round played to the end
is `done` with the screen's score. Chef in Super Over: a KOT inserted by SQL shows `[data-lock-overlay=kot]` within 3 s, the round is `locked`, the
Games tab says *busy*, a waiter is not locked. Carrom live: two browsers, open + join, shots both ways, the match `done`, both rounds scored.
**Not checkable here:** music with the screen locked on a phone, and the games' feel on a low-end phone.

## See also

[bar.md](bar.md) (the add-on pattern, the happy hour's windows) · [signage.md](signage.md) (the music library, the private-topic line) ·
[shell-and-nav.md](shell-and-nav.md) (the menu, the Notifier) · [display-lock.md](display-lock.md) · [data-and-rls.md](data-and-rls.md) · [design-system.md](design-system.md)
