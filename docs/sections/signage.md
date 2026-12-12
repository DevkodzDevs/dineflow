# TV signage — the property's pictures, videos and music, in a loop

**Routes** `/settings/signage` (owner, manager; `?remote=<tv id>` opens that TV's Remote) · `/screen/tv/[key]` (the TV, no
sign-in) · `GET /api/screen/tv/[key]` (the TV's fallback) · `POST /api/screen/tv/[key]` (the TV's "now playing", 204)
**Files** `app/(app)/settings/signage/page.tsx` · `SignageClient.tsx` · `MusicLoopEditor.tsx` · `RemotePanel.tsx` · `actions.ts` ·
`app/screen/tv/[key]/page.tsx` · `SignagePlayer.tsx` · `useMusic.ts` · `NowPlaying.tsx` · `app/api/screen/tv/[key]/route.ts` ·
`lib/signage.ts` (+ test) · `lib/signageLine.ts` · the card on `settings/screens/ScreensClient.tsx`
**Reads** `signage_board()` (the page) · `signage_feed(key, have)` (the TV, anon)
**Writes** `signage_media_add` · `signage_media_remove` · `signage_media_rename` · `signage_playlist_save` ·
`signage_playlist_remove` · `signage_music_save` · `signage_music_remove` · `signage_music_mode` · `signage_screen_save` ·
`signage_screen_sound` · `signage_screen_rotate` · `signage_screen_remove` · `signage_screen_schedule` (0219) ·
`signage_remote` (the Remote) · `signage_now` (the TV, anon) — tables `signage_media`, `signage_playlists`, `signage_items`,
`signage_screens`, `signage_slots` (0219), `signage_music_loops`, `signage_music_items` (0229); the public bucket `signage` (0218)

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

- **Music (0229, 2026-12-13 — the owner: "songs … music loop control options")**: songs (MP3, M4A, AAC, OGG, WAV, WebM
  audio; kind `audio`, length read in the browser) sit in the same library and count against the same 250 MB. Chrome calls a
  WAV `audio/x-wav` and an M4A `audio/x-m4a`; `canonicalMime` sends the bucket's own name (the body is re-typed too — storage
  types a Blob by the Blob). A song goes only in a **music loop** (`signage_music_loops` + `signage_music_items`: shuffle,
  repeat all / one / off, a crossfade 0–12 s); `signage_playlist_save` refuses one ("a song goes in a music loop, not a picture
  loop"). The page's Loops card has a **Pictures & videos | Music** switch; the library a **Songs** filter; a song tile says
  "Add to music", a picture "Add to loop". Each TV card has **Sound**: its music loop and **Video sound** (`signage_screen_sound`).
- **On the TV** (`useMusic`): one `<audio>` plays the music loop under the pictures; a video with Video sound on ducks it.
  Songs are kept in `df-signage-v1` with the pictures (fetched once — the probe counts it), so music plays on with no
  internet. Shuffle is a seeded order (`shuffleOrder`, the same on every reload). A TV with music and nothing to show (no
  loop, an empty one) shows **Now playing** (`NowPlaying.tsx`: the place, the song, the next one, progress).
  `data-music-state` / `data-music-track` / `data-music-volume` / `data-line` on the player say what it is doing.
- **Sound before a tap**: a browser may refuse to play sound until someone taps. Then the TV shows "Tap once to start the
  music" (`data-sound-blocked`) and tells the Remote, which says so (`data-remote-notice="blocked"`). A kiosk browser or the
  TV's own autoplay setting avoids it; nothing in a page can.
- **The Remote** (`RemotePanel`, from the TV card or `?remote=`): play / pause, previous / next, volume (− / slider / +),
  shuffle, repeat, tap a song to play it. A press is `signage_remote(screen, op, item, value)` — it updates the screen's
  `playing`, `volume`, `cmd_seq`, `cmd` and broadcasts `remote` on the TV's **private Realtime topic** (`sgn:` + 32 hex of
  sha256(key:id), `_signage_topic`); the TV listens anon (`signageLine.ts`, `setAuth()` first; the policy allows `sgn:%`
  topics only to listen — nobody can send). The TV answers with `signage_now` through `POST /api/screen/tv/[key]` (throttled
  300 ms in the database, 400 ms on the TV) which broadcasts `now`; the Remote shows the TV's song and progress. Measured
  2026-12-13: a press reaches the TV in ~150 ms. While the line is not joined, the feed carries `remote` and the TV asks
  every 10 s instead of 30 (`SIGN_POLL_FAST_MS`); a command older than 60 s is not replayed (`freshCmd`).
- **What waits for a poll**: changing a TV's picture loop (`signage_screen_save`) is not broadcast — it reaches the TV on the
  next 30 s feed. Music and sound changes are (`_signage_poke`).
- **Not wired**: the `show` / `skip` ops exist in `signage_remote` and the player but the Remote has no button for them
  (`show` needs the feed's items to carry `media_id`). Karaoke here means a lyrics video with its own sound while the music
  pauses; a singer queue, guest requests and LRC lyrics are later (decisions.md 2026-12-13).

## Before you edit

- `/screen/tv/<key>` sits beside `/screen/[key]` (the counter TV, the restaurant's own key): the static `tv` segment wins,
  and a signage key is a screen's own (`signage_screens.key`), not `restaurants.screen_key`. `/screen/` and `/api/screen/`
  are already session-free in `middleware.ts`.
- The bucket is **public** on purpose (a TV has no sign-in): an object's address is guessable only with its property id and
  a random prefix. Never put anything private in it.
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
node dry0219.mjs <repo> <worktree>        # 33 checks on the times, rolled back
node dry0229.mjs                          # 65 checks on music + Remote, rolled back
node rt0229.mjs                           # 5 checks: anon joins sgn:, a database send arrives, nobody else can send
node signage-probe.mjs                    # the browser walk (session scratchpad; testing-and-gates.md)
node music-probe.mjs                      # 46 checks: upload, music loop, TV, Remote, offline, tap banner, 4 themes x 5 widths
```

## See also

[guest-facing.md](guest-facing.md) (the counter TV and the waiting-list board) · [data-and-rls.md](data-and-rls.md) (0218) ·
[settings.md](settings.md) · [files.md](files.md) (the same signed-upload pattern)
