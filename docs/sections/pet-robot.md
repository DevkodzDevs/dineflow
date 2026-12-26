# Pet robot (add-on, 2026-12-23)

**Routes** none of its own — it rides on every screen of the app's frame, the idle screen and `/login`
**Files** `components/shell/PetRobot.tsx` · `components/shell/RobotControls.tsx` · `lib/petRobot.ts` (+ `.test.ts`) ·
`lib/pet-robot/{host,engine,worker,meshopt.worker,types}.ts` · weather: `lib/pet-robot/{gear,weather}.ts`, `lib/weather/{sky,season,forecast,met}.ts`, `components/shell/{usePetWeather,RobotWeather}`, `app/api/weather` · `public/robot/*.glb` (9 outfits, ~31 MB) · `public/robot/dress-*.webp` (10 tiles)
**Reads** the property's add-on list (`useFeature("pet-robot")`, from `restaurants.enabled_features` / the plan) · `localStorage`
**Writes** nothing to the database. `localStorage` only: `df-pet` (this device's switch, dress, size, pace), `df-pet-signin`, `df-pet-hero`

## What it is

A small 3-D robot that walks, flies and works along the bottom of the screens, dressed for the job of the screen it is on: chef
in the Kitchen, waiter on Orders / Billing / Menu / Bar, front desk on Front desk / Rooms / Reservations, staff on Staff /
Housekeeping / Inventory, manager on the Dashboard, Reports and Settings. On its own idle screen it wears one of four hero suits;
on `/login` it stands big beside the wall. It cheers when something saves, looks surprised at an error, dances when a bill is
paid. Nothing waits on it. A tap goes through it, except on its own body: double-tap the robot and [Madz](madz.md)
listens (it stands still), double-tap again and it stops; a single tap on its body reaches what is under it 300 ms later.

## How it works

- **Two switches, both off by default.** The property needs the `pet-robot` add-on (Master control, group *Extras*,
  `on: false` in `packages/shared/src/features.ts`; no migration). Then each device turns it on for itself in
  **Settings → Appearance** or **My profile → This device** (`RobotControls` — since 2026-12-24 also *Madz replies in*: Auto / EN /
  தமிழ் / Mix, `[data-pet-reply]`, and *Madz's voice*: Speaks / Silent, `[data-pet-voice]`, [madz.md](madz.md); `[data-pet-switch]`, dress cards
  `[data-pet-dress]`, size `[data-pet-size]`, lively `[data-pet-pace]`). Without the add-on the controls are not drawn and
  nothing of the robot is fetched — `PetRobot` imports `lib/pet-robot/host` only when both are on.
- **Mount.** `app/(app)/layout.tsx` draws `<PetRobot />` (not on a view-locked display); `app/(auth)/layout.tsx` draws
  `<PetRobot place="sign-in" />`. Layer: `z-index` 29 on work screens, 9996 over the idle screen, 1 on `/login`;
  `pointer-events: none` always.
- **Its floor** (`lib/pet-robot/floor.ts`, 2026-12-25 — the owner: it was asleep behind *Send to kitchen*). The foot of the screen, the top of a
  phone's tab bar, or the top of a bar above that. Such a bar is marked `data-robot-floor` (the till's cart bar, the Settings save bar
  while it floats, the Files selection): **mark any new bar that floats at the foot of a screen**. Counted only when at least 55 % of the
  screen wide and near the foot. When it comes the robot wakes, hops up and is pleased (`refloor` in engine.ts), walks and naps between
  its ends, and hops down when it goes. The robot's layer (29) is under the bars (30), so anything below the bar's edge is hidden. It also
  keeps from standing behind Assist and the Ready dock (`right`).
- **Its own thread.** `host.ts` starts `engine.ts` in a module worker (`worker.ts`) with an OffscreenCanvas; where a device
  cannot draw 3-D in a worker it runs on the page thread, capped and stepping aside for every tap, key and busy moment.
  The meshopt decoder (WebAssembly) runs **only inside a worker**: in a worker directly, on the page-thread fallback through
  `meshopt.worker.ts`.
- **The guard.** A watchdog restarts a robot that stops drawing (frozen worker, graphics reset, repeated errors) on a fresh
  canvas, twice at most, then it rests for the visit. Smaller devices (≤ 2 GB or ≤ 2 cores) start lighter and keep fewer
  outfits in memory; it draws nothing while the tab is hidden (`visibilitychange`).
- **Toasts.** `components/ui` `ToastProvider` also fires `window` `df-toast` (`TOAST_EVENT`, detail `{ text, tone }`);
  `reactionFor` maps it to saved / oops / paid / send; one reaction per 1.2 s.
- **Idle screen.** `IdleScreen.tsx` fires `df-idle-state` (`IDLE_STATE`, `lib/idleScreen.ts`) on and off. On *Madz* (`MadzIdle.tsx`, chosen in
  My profile → Idle screen) the robot moves up to 9996 and changes into a hero suit. On the four pictures it is not there at all (the owner, 2026-12-24):
  `behind` in PetRobot.tsx hides it and pauses its drawing until the picture closes.
- **Sign-in page.** `/login` has no property, so the app frame writes `df-pet-signin = "1"` while signed in to a property with
  the add-on and removes it otherwise (`noteSignIn`). `/login` shows the robot only with that note, the device switch on and a
  screen ≥ 1024 px wide (below that the form is the whole screen). Formal dress on Auto; it reads along the login id and looks
  away from the password. It covers part of the wall's clock and headline, never the form — the owner kept it big (2026-12-23).
- **Caching.** `public/sw.js` serves `/robot/…?v=` cache-first; `next.config.ts` sends `immutable` for `/robot/`;
  `SignedOutCleanup` keeps `/robot/` files on sign-out (they are the same for everyone). Change a `.glb` → bump its `v` in host.ts.

## The weather (add-on `pet-weather`, 2026-12-25)

- **What it is.** The robot dresses for the sky over the property — raincoat, boots and umbrella; storm; sun hat and glasses; wind; shawl and a
  hot drink; cape at night; woollen cap and coat in snow — and the rain, snow, leaves or light fall on the screen and land on its panels. Three
  rounds of previews with the owner: it must be part of the app, never a widget; real cloth; dressing without a jump.
- **When.** An Extras add-on, **off by default**, and it needs `pet-robot`. On a work screen a new sky comes at once, stays **75 s** and eases off; the
  same sky waits 40 min (`due`, `STAY`, `REST` in `lib/weather/sky.ts`). On the robot's own idle screen it stays. Never on `/login`, never over the four
  idle pictures. Each device can turn it off (`df-pet` `weather`); seven buttons in the robot's settings show each one now (`df-pet-sky`).
- **Where it comes from.** `GET /api/weather` → MET Norway, for the property's place (`placeOf`: `attend_lat/lng`, else the older `lat/lng`) rounded to ~1 km. Their terms: a contact in the User-Agent
  (**env `WEATHER_CONTACT`; without it nothing is asked** and the settings say so), never again before `Expires`, then `If-Modified-Since`, and the
  credit line in the settings (CC BY 4.0) — do not remove it. The place never goes to the browser. **On live since 2026-12-26** (the owner's yes): the contact
  is the public website address, never an email. A property with no place is not asked about: its owner gets
  *I am at the property: use this location* in the robot's settings (`[data-weather-here]` → `setPropertyPlace` → `set_attendance_settings`, the same place the
  selfie punch uses; ways and radius untouched), anyone else is told the owner can. **Went wrong:** it read `lat/lng`, which no screen sets, while the text
  sent people to Settings → Attendance, which saves `attend_lat/lng`; the test property had both, so the tests passed. MET Norway has its row in the
  Privacy Policy, section 5.
- **By season (2026-12-26, the owner).** Beside *Real sky*, per device (`df-pet` `sky`, `[data-weather-from]`): `season.ts` picks a sky for the month and the
  hour, again every two hours, from the weather department's four seasons with the odds leaning south. Same pick on every device and reload; no place, no
  request, works offline. No snow; no sun at night. *Real sky* stays the one it starts on.
- **How it is drawn.** In the robot's own worker and canvas (`weather.ts` effects, `gear.ts` clothes). Cloth textures are worked out in slices of 8 ms and the
  shaders compiled **before** the dressing starts; without that the first coat froze the robot for up to 2 s. Clothes hide by **layers**, because engine.ts
  writes `mesh.visible` itself.
- **Roofs.** `roofs()` in host.ts finds the outermost panels by their look (rounded, with a background or an edge), only while there is weather;
  `slide` moves them with a scroll until they are measured again. Snow stops beside a badge on a panel's edge (LATE was half covered).
- Reduced motion: it wears the clothes, nothing falls.
- Measured on staging, Orders at 1194×834@2x: 60 fps, p95 16.8 ms, no long tasks in all seven, also at 4× slower CPU; 4–7 ms a frame in the worker.

## Before you edit

- **No WebAssembly on the page thread.** The page CSP has no `wasm-unsafe-eval`. `engine.ts` imports the decoder **type-only**;
  `worker.ts` hands the real one in. A static import of `meshopt_decoder.module.js` in engine.ts compiles wasm on the page and
  fails there (the first build did: 2 failed loads).
- Do not use the decoder's own `useWorkers()` — minification breaks its inline worker. `meshopt.worker.ts` does that job.
- `globals.css` has `@source not "../public/robot";` — without it Tailwind's scanner reads 31 MB of GLB and the build runs out of memory.
- `three` is pinned exactly (0.183.2, `@types/three` 0.183.1): the GLB loader and the worker build were checked on that version.
- Keep `pointer-events: none` on the layer and keep it below the tab bar / sheets (z 29). Only `MadzTalk` decides about taps on
  the robot, and only on its body ([madz.md](madz.md)); a tap on a menu or sheet above it is never touched.
- `host.stats()` answers every caller waiting for it (Madz polls it 5×/s; a probe may ask at the same moment).
- `host.visit(x, y, label)` (2026-12-23, Madz) sends the robot to a point — it flies, perches with its feet there, and presses in
  one of six ways, never the same twice running (`PRESSES` in engine.ts; `said` names it: "Stamping on Send to kitchen"); the engine answers `{ t: "arrived", id }` at the moment of the press; the promise also resolves after 4.5 s, with reduced
  motion, with the robot asleep for the visit, or when a new screen's mode replaces the errand. A new visit ends the last one.
- `host.listen(on)` (2026-12-24, Madz) holds the robot where it is, facing the person; the host remembers it and sends it again
  after a restart. Anything new that moves the robot by itself must ask `listening` first (`stats().listening` tells a probe).
- **It never sleeps standing** (2026-12-25, the owner). `repose()` in engine.ts turns the bones over the nap clip: on the floor it
  lies on its side or sits, on a card it sits on the edge with its legs down. The models' hips differ a little: look at a few outfits after a change.
- **Coming back from the background** (2026-12-25, the owner's iPad: the robot came back squashed). While an installed app is
  suspended iOS reports passing sizes; one of them was kept, so the picture was drawn for one shape and shown in another. Sizes are
  not read while hidden, and `settle()` measures again 0 / 150 / 500 / 1400 ms after the return and sends it with `force` (the
  engine redraws even if the numbers look the same). **The picture is shown at the size it was drawn**: the engine reports it (`drawn`, on a change and every 2 s) and the page
  sets the canvas to those pixels, never to 100 %, so there is nothing to stretch; if it differs from the box it is drawn again
  (`check`, also every 4 s). The engine resizes the canvas only in the frame that draws into it
  (`fit`): resized before the drawing had begun again, the old picture stood squashed for half a second. Keep it so: a canvas at 100 % is how the squash came. Graphics lost in
  the background are the system's doing: they do not count toward the two restarts, and the restart waits for the return.
- **On its own idle screen it is 46 % of the screen high** (`MODES.idle.size`, 2026-12-25; it was 52 %, the owner found it a little too
  tall there). The whole robot is scaled, never its height alone. `/login` (60 %) and the work screens are as they were.
- Napping or standing about it draws at half the frame rate.
- The model files carry the supplier's branding; check the licence before shipping new ones.

## Verify

```
pnpm --filter @dineflow/web exec vitest run lib/petRobot.test.ts lib/weather     # 15 tests
```

The browser probes are written per session (see [testing-and-gates.md](testing-and-gates.md), 2026-12-23): on local staging
(Docker, `next start`), 61 checks — off without the add-on (nothing fetched), Auto dress on 12 screens of a restaurant and a
resort, four themes, five widths, 44 px to a finger, 14 quick screen moves, sign-out → `/login`. At 4× slower CPU the app's
frame p95 is **16.8 ms with the robot on and off** (3 rounds each, no long tasks); the robot itself 60 fps, ~2.5 ms work in its worker.

## See also

[shell-and-nav.md](shell-and-nav.md) (frame, sw.js, idle screen) · [design-system.md](design-system.md) (toast event, globals.css) ·
[auth-and-session.md](auth-and-session.md) (`/login`, SignedOutCleanup) · [settings.md](settings.md) · [my-profile.md](my-profile.md) ·
[admin-and-membership.md](admin-and-membership.md) (add-on switches)
