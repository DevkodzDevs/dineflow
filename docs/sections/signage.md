# TV signage — the property's pictures and videos, in a loop

**Routes** `/settings/signage` (owner, manager) · `/screen/tv/[key]` (the TV, no sign-in) · `GET /api/screen/tv/[key]` (the TV's fallback)
**Files** `app/(app)/settings/signage/page.tsx` · `SignageClient.tsx` · `actions.ts` · `app/screen/tv/[key]/page.tsx` ·
`SignagePlayer.tsx` · `app/api/screen/tv/[key]/route.ts` · `lib/signage.ts` (+ test) · the card on `settings/screens/ScreensClient.tsx`
**Reads** `signage_board()` (the page) · `signage_feed(key, have)` (the TV, anon)
**Writes** `signage_media_add` · `signage_media_remove` · `signage_playlist_save` · `signage_playlist_remove` ·
`signage_screen_save` · `signage_screen_rotate` · `signage_screen_remove` · `signage_screen_schedule` (0219) — tables
`signage_media`, `signage_playlists`, `signage_items`, `signage_screens`, `signage_slots` (0219); the public bucket `signage` (0218)

## What it is

Built 2026-12-08 (the owner: "a screen option like the LED TV controller in restaurants and hotels — upload ads, images or
videos and it keeps running in loop mode; whatever we select and run, if we choose loop it keeps looping"). The owner or a
manager uploads pictures and videos, puts them in a **loop** (playlist) — **Loop forever** or **Play once**, a transition, how
a picture fills the screen, how long it stays — and points each **TV** at a loop. The TV opens its own secret link in any
browser (a smart TV, an Android TV box or Fire TV Stick, a mini PC) and plays full screen. An add-on, `signage`, on by default.

## How it works

- **The page** reads everything in one call (`signage_board`, which also makes "Main loop" and "Main TV" on the first visit,
  so there is always a link). The client keeps its own state from each action's answer — nothing revalidates.
- **Upload**: the browser shrinks a picture over 1920 px on its longer side to WebP (`fitWithin`; a GIF goes as it is),
  reads a video's size and length, asks `signageUploadUrl` for a signed address (a server action's body stops at 2 MB), sends
  the file straight to the bucket, then `signage_media_add` registers it — reading the **stored object's own size and type**
  from `storage.objects`, never the browser's. Limits (in the database): 50 MB a file (also the bucket's limit — Supabase
  Free's cap), **250 MB and 300 files a property** (`_signage_cap()` — Supabase Free holds 1 GB for every property
  together; raise it when on Pro), 100 items a loop, 20 loops, 20 TVs. A refused file's object is removed by the action.
- **A loop is saved whole** (`signage_playlist_save`: settings + the items in order, replaced at once). The column is
  `repeats` — `loop` is a PL/pgSQL word and `p.loop` cannot be read inside a function; the JSON both sides read still says
  `loop`.
- **The TV** (`SignagePlayer`): every file is **downloaded once and kept on the TV** (Cache Storage `df-signage-v1`) and
  played from there; files the loop no longer has are deleted. Without that, a 30 MB video looping every two minutes is
  ~20 GB a day against Supabase Free's 5 GB a month. Kept files also play on with no internet. A file plays once it is on
  the TV ("Getting ready… 1 of 4" until the first is). A picture holds its seconds; a video plays to its end (a timer of its
  length + 8 s rescues one that stalls; a broken one is skipped); a loop of one step holds or repeats (`loop` attribute).
  Play once stops on the last step. Transitions: fade or slide (700 ms) or none, two layers.
- **The feed** (`signage_feed`, anon, like `screen_feed`): asked every 30 s with the version the TV has; nothing changed
  answers `{same:true}` (a few bytes). The database's API first; the app's route when that fails (then the direct call
  rests five minutes). It notes `last_seen_at` at most once a minute — the page's Online / Offline (2.5 min) / Not opened
  yet. A new loop starts from its first step; the same loop edited carries on and the next step reads the new list; a
  finished Play once starts again. Null (wrong or rotated key, place closed, add-on off): "This screen was switched off".
- **The TV itself**: a tap asks for full screen; the sound button shows for five seconds after a tap (videos start muted
  — browsers refuse sound before a tap; a reload with sound on that is refused plays muted instead of freezing); Wake Lock
  keeps the screen on; the pointer hides; twelve hours on it reloads for a new build only once this app answers.
  **Portrait TVs**: the frame is drawn turned ±90° (`turnFor`), width and height swapped.

- **Times (0219, the owner's next ask: "breakfast ads in the morning, dinner ads at night")**: each TV may have up to 24
  times — days of the week (a bit each, Monday 1 … Sunday 64), from and to (minutes after midnight, **India time**; to
  before from runs past midnight into the next day), and the loop it plays then. Outside every time the TV plays its own
  loop ("Plays"). Times of one TV may not share a minute (the database refuses it, `overlapOf` warns on the page first,
  both split a time the same way: one stretch a day, past Sunday midnight carrying on from Monday). The card lists the
  times, *Other times: <its own loop>* and **Now playing** (from `slotAt` and the page's 30 s clock). A loop deleted takes
  its times with it (cascade; the page drops them from its state too). Saved whole with `signage_screen_schedule`.
- **The TV keeps the times itself**: the feed carries `slots` and every other loop they name (`loops`), and the player
  picks the loop by its own clock each minute (`loopAt` → `weekMinuteIST`). The clock is the **server's**: each answer's
  `at` sets the TV's offset, so a TV with a wrong clock still changes on time, and the first render starts from the feed's
  own `at` (the same on the server and the TV — no hydration mismatch). Every scheduled loop's files are downloaded
  ahead with the TV's own, so a time starting with no internet still plays. A change of loop starts the new one from its
  first step. `data-signage-loop` on the player says which loop is on (the probe reads it).

## Before you edit

- `/screen/tv/<key>` sits beside `/screen/[key]` (the counter TV, the restaurant's own key): the static `tv` segment wins,
  and a signage key is a screen's own (`signage_screens.key`), not `restaurants.screen_key`. `/screen/` and `/api/screen/`
  are already session-free in `middleware.ts`.
- The bucket is **public** on purpose (a TV has no sign-in): an object's address is guessable only with its property id and
  a random prefix. Never put anything private in it.
- `sw.js` passes third-party requests through, so the storage files are never in the app's own cache — the player keeps them.
- `sw.js` passes third-party requests through, so the storage files are never in the app's own cache — the player keeps them.
  Its `activate` must **never delete `df-signage*` caches** (it once deleted every cache but its own, which made each TV
  download its whole loop again after every update — shell-and-nav.md). The player also re-checks its kept files every
  10 minutes and retries a missing one after 60 s.
- **Mounted** reads *Landscape* / *Portrait — picture turned left* / *right*: which way the picture is turned, so a TV hung
  the other way round shows it upside down — the hint under the field says to pick the other portrait.
- Do not give the TV a `setInterval` poll or a server action: the route's address never changes across deploys.

## Verify

```
pnpm --filter @dineflow/web exec vitest run lib/signage.test.ts lib/features.test.ts
node dry0218.mjs <repo> <worktree>        # 54 checks, rolled back (session scratchpad)
node dry0218.mjs <repo> <worktree>        # 54 checks, rolled back (session scratchpad)
node dry0219.mjs <repo> <worktree>        # 33 checks on the times, rolled back
node signage-probe.mjs                    # the browser walk (session scratchpad; testing-and-gates.md)
```

## See also

[guest-facing.md](guest-facing.md) (the counter TV and the waiting-list board) · [data-and-rls.md](data-and-rls.md) (0218) ·
[settings.md](settings.md) · [files.md](files.md) (the same signed-upload pattern)
