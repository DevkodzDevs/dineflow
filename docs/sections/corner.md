# Staff corner — the team's scoreboard, break games and music

**Routes** `/corner` · `/corner?tab=board|games|music|setup` (`setup` is the owner's; anyone else lands on Board)
**Files** `app/(app)/corner/page.tsx` · `CornerClient.tsx` (tabs, Board, Games, Music) · `CornerSetup.tsx` (the owner's five cards) · `actions.ts` ·
`lib/corner.ts` + `corner.test.ts` (types, `GAMES`, `BOUNDS`, `DEFAULT_SETTINGS`, `validateSettings`, `inBreak`, `nextBreakStart`, `gateOf`) ·
`packages/shared/src/features.ts` (the `corner` add-on) · `components/shell/sections.ts` (the menu row) · `lib/displayLock.ts` (`NEVER_LOCK`) · `settings/` (the owner's quick link)
**Reads** `corner_board()` (0233) — one call for the whole screen
**Writes** `corner_settings_save` · `corner_score_void` (0233). From T4 on: `corner_session_start` · `corner_session_end`; `corner_menu` · `corner_busy`

Built 2026-12-17 in worktree `corner` (branch `staff-corner`), in tasks. **T1 (this note) is the foundation only**; T2–T11 follow.

## What it is

The owner's Staff corner (launch.md, *After launch*, 2026-12-17): **A.** a team scoreboard, **B.** short break games, **C.** staff music — for
every staff login. It is an **add-on, off by default** (`corner` in `FEATURES`, group *Team screens*; Master control → Access → Add-ons;
`default_features()` is untouched because `on: false`), the same pattern as the Bar ([bar.md](bar.md)). Every signed-in job has the menu row
(`EVERYONE`, under *Team & work*); only the owner has the **Setup** tab.

## What T1 ships — and what is a placeholder

| Tab | T1 | Later |
| --- | --- | --- |
| **Board** | The owner's prize line (when set), *The scoreboard arrives soon* (or *switched off*), and **Your best scores** from `bests` (empty state when none) | T2 the real scoreboard (day / week / month, everyone) |
| **Games** | A status card from `gateOf` and the five game cards (only those in `settings.games`), every one a disabled **Coming soon** | T4 the game frame and the lock; T5+ the games |
| **Music** | *Music is switched off* (says the owner switches it on in Setup) or *Music for the team arrives soon* | T3 the player |
| **Setup** (owner) | Five cards, each saved on its own — **real** | — |

The Games status line, from `gateOf` (checked in this order): **off** *Games are switched off* · **busy** *New work came in — games open at H:MM*
(+ what locked it) · **limit** *Today's N minutes are used* · **break** *Games open at 3:00 pm* (the next window; *Thu 3:00 pm* when not today in
India; the windows are listed under it; *No break window is set* when there is none) · **open** *Break time — N min left today*.

## Setup (the owner only)

`page.tsx` shows the tab only when `board.me.can_setup`; `saveCornerSettings` refuses anyone but the owner and a property without the add-on,
and the database checks the same. A card sends the **whole** settings (what was last saved, with its own fields changed), validated first by
`validateSettings` (the words the database answers in), and then shows **what the database answers** — normalised — not what it was sent.

1. **Switches** — `games_on`, `board_on`, `music_on`, `music_break_only`, `offline_play`, `show_amounts`.
2. **Break time** — `break_mode` *Set windows* / *Any time*, and up to 6 windows: day chips Mon–Sun (44 px), From, To (`HH:MM`, India time; To before From passes
   midnight; From = To is refused). Windows are kept when the mode is *Any time*. *Set windows* with none is refused, on the screen and by the server (*Add a break window, or set break time to any time*).
3. **Minutes** — `daily_minutes` 5–120 (per person, per India day), `lock_minutes` 1–30 (how long new work pauses the games).
4. **Games** — which of the five; at least one.
5. **Prize** — one line, ≤ 80 characters, blank = none.

## The database contract (0233 — written by the lead, not by this task)

All are RPCs through the server client, all return jsonb.

- `corner_board()` → `{ me:{id,name,role,can_setup,can_void}, settings, in_break, next_break, used_s, remaining_s, lock_until, lock_kind:'kot'|'ready'|'call'|'online'|null, bests:[{game,best,today}], now }`
- `corner_settings_save({p})` → the saved, normalised settings. Owner only; plain-English errors.
- `corner_score_void({p_session})` → `{ok:true}` (owner, manager).
- From T4: `corner_session_start({p_game,p_client_id})` → `{ok:true,session,seed,allow_s,now}` or `{ok:false,why:'off'|'game'|'break'|'limit'|'busy',lock_until,next_break,now}` ·
  `corner_session_end({p_session,p_score,p_stats,p_reason})` → `{ok,status:'done'|'locked'|'over'|'refused'|'left'|'expired',score,best,used_s,remaining_s,why}` ·
  `corner_menu()` → `[{id,name,price,veg,category,photo}]` · `corner_busy()` → `{lock_until,kind}`. Typed in `lib/corner.ts` already, not called yet.

**Settings** = `games_on, board_on, games[] (⊆ the five, ≥ 1), break_mode 'windows'|'any', breaks[{days[1..7],from,to}] (≤ 6), daily_minutes, lock_minutes,
offline_play, show_amounts, music_on, music_break_only, music_loops[] (ids), prize|null`.
**Defaults:** games on, scoreboard on, all five games, windows, one window Mon–Sun 15:00–17:00, 15 min a day, 5 min lock, offline play on, amounts off,
music off, music in breaks only off, no loops, no prize.

**The five games** (`GAMES`, `BOUNDS` = the server's limits per game: `capS`, `maxScore`, `perSecond`, `minS`): `menu_master` (180 s, ≤ 1500), `super_over`
(240 s, ≤ 150, 2/s), `kitchen_rush` (180 s, ≤ 9000, 50/s), `tray_runner` (180 s, ≤ 5400, 30/s), `carrom` (300 s, no score bound). A test keeps `BOUNDS`' keys equal to `GAMES`'.

## Until 0233 is applied (the screen still opens)

The code ships first, the migration after. `page.tsx` reads `corner_board()`; if it is missing (PGRST202 / 42883 / "could not find the function",
`cornerMissing`) the screen shows **The Staff corner needs a database update** and nothing else; any other error shows *The Staff corner did not load* with the
database's words. `actions.ts` answers **"The Staff corner needs a database update that has not been applied yet."** (`CORNER_NEEDS_DB`).
`actions.ts` is `"use server"` — it exports async functions only, so those helpers live in `lib/corner.ts`.

## Before you edit

- **`inBreak` / `nextBreakStart` mirror `_happy_hour_pct`** (0224, [bar.md](bar.md) *Happy hour*): India time, ISO weekdays 1 Mon … 7 Sun, `from` inclusive, `to` exclusive,
  a window past midnight belongs to the ticked day in the evening and to the day *before* in the small hours, `from = to` is no window. They use IST's fixed +5:30 offset
  (no daylight saving), not `Intl`. Change the SQL and the test together.
- **Every shown time is pinned to `Asia/Kolkata`** (`fmtTime`, and the weekday in `whenLabel`). The Games tab reads the *server's* `board.now`, never the browser's clock,
  so the server render and the browser agree (no hydration error); nothing here ticks yet. When T4 adds a live countdown, read the clock after mount.
- **`validateSettings` is strict about kinds, lenient about absence**: a key left out takes its default, a key of the wrong kind is refused. Always send the whole object; `asSettings` / `asBoard` read the database's answer defensively (a bad key falls back to its default, a bad board is `null`).
- **`gateOf` order matters:** off → busy → limit → break → open. A person in a break window with no minutes left sees *limit*, not *break*.
- **Not lockable:** `corner` is in `NEVER_LOCK` (display-lock.md) — a game must not be pinned to a screen as its lock; it is also not in `LOCK_PAGES`.
- The menu row, the page guard and the add-on are three places for one rule (`sections.ts` `FRESH`, `seesFresh`, `FEATURE_ROUTES`); `features.test.ts` pins all three, `positions.test.ts` and `menu-groups.test.ts` the row.
- A server component cannot hand a Lucide icon to the client: `CornerClient` resolves the game icons itself.
- Do not add `router.refresh()` after an action: they `revalidatePath("/corner")` already.
- The words are plain English in the JSX like the rest of the staff app; Tamil and Hindi come from `scripts/i18n-check.mjs --missing` → translate → `--merge` ([design-system.md](design-system.md)). The new strings are not translated yet.

## Verify

```
pnpm lint && pnpm typecheck && pnpm test    # corner.test.ts (settings, windows, gate), features / positions / menu-groups / displayLock tests
node scripts/i18n-check.mjs                 # coverage report only
```
Browser (needs 0233 applied): `/corner` as owner, manager, waiter, chef at 1920, 1440, 1194, 834 and 412, in the four themes; a property without the add-on opening
`/corner` lands home with `?locked=corner` (the layout redirect; `seesFresh` is the page's own); Setup saved and read back; the same as a waiter has no Setup tab and `?tab=setup` shows the Board.

## See also

[bar.md](bar.md) (the add-on pattern, the happy hour's windows) · [shell-and-nav.md](shell-and-nav.md) (the menu, module gating) · [display-lock.md](display-lock.md) ·
[admin-and-membership.md](admin-and-membership.md) (Add-ons in Master control) · [data-and-rls.md](data-and-rls.md) · [design-system.md](design-system.md) (words, themes)
