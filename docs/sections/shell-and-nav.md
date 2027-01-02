# The shell — layout, nav and module gating

**Files** `app/(app)/layout.tsx` · `components/shell/Nav.tsx` · `TopBar.tsx` · `PageHeader.tsx` ·
`MasterBanner.tsx` · `packages/shared/src/constants.ts`
**Also** `components/ui/Theme.tsx` · `components/assist/**` · `components/ErrorRecovery.tsx` ·
`components/ServiceWorker.tsx`

## What it is

Everything around the page: the sidebar, the search bar, the theme switch, the bell, the Assist
panel, the master banner, and the rule that decides which screens a person can see at all.

## How it works

### Module gating — one function, four filters

```ts
modulesFor(type, role, enabled, allowed) =
    MODULES_BY_TYPE[type]          // does this kind of property have the screen?
  ∩ ROLE_ACCESS[role]              // may this role ever see it?
  ∩ (enabled ?? all) ∪ ALWAYS_ON   // has the master switched it on for this property?
  ∩ (allowed ?? ROLE_DEFAULT[role]) // did the owner leave the tick? (owner: everything)
                                    // dashboard is always granted
```

All four live in `packages/shared/src/constants.ts` so the web app and the mobile app agree. The
sidebar renders exactly what this returns.

**A fifth filter, for the rows that are add-ons (0175, 2026-11-09).** A menu row whose key names an add-on in
`packages/shared/src/features.ts` — the "fresh" links (Intelligence, Cash & controls, Audit trail, Outlets, Payroll,
Expenses, Checklists, Cleaning, Work records, Display lock, **Bar**), Connections, the Tables screen and Staff feedback — shows only
while the property has it on: `rowsFor`, `freshFor`, `seesFresh` and `endFor` take `features` (`session.features`, resolved
in `requireSession` from the property's own list, else its plan's, else the defaults — [admin-and-membership.md](admin-and-membership.md),
*Add-ons*). A row that is no add-on (Work, My day, Help) ignores the list, and no list at all (tests, the flow-test
catalogue) switches nothing off. The layout enforces it on the server: `featureForPath(path)` maps a route to its add-on
(`FEATURE_ROUTES` — `/frontdesk/night-audit` before `/frontdesk`) and a switched-off one redirects like a locked module
(`?locked=<key>`; the Cleaning board and Work records to `/work`). **Bar** (`/bar`, 2026-12-11) is a "fresh" row under *Orders & kitchen* after the Order board, for the owner, managers, supervisors, cashiers, waiters and the stores — by team (`BAR_TEAMS`: service, stores, finance, management), so a chef or housekeeping supervisor never sees it; [bar.md](bar.md). `FeaturesProvider` hands the list to client components
(`useFeature(key)`: the receipt's extras and branding, the channel cards' push buttons). Each "fresh" page still asks
`seesFresh` / `featureOn` itself, as before.

`ROUTE_MODULE` in `app/(app)/layout.tsx` maps the first path segment to a module key and enforces
the same rule on the server, so a locked screen cannot be reached by typing its URL. A segment not
in that map is open to every signed-in person (e.g. `/membership`, `/home`).

**Where a person lands (2026-10-20).** `landingFor(role, held, position)` (`packages/shared/src/positionAccess.ts`):
everyone but the owner and a manager lands on **My day** (`/home`, [my-day.md](my-day.md)) — after signing in
(`startScreen` in `app/(auth)/actions.ts`), when they reach `/dashboard` (the logo, a link, a sign-in redirect), and
when they open a section they do not hold (`/home?locked=<key>`, which says so in one line). The owner and managers keep
the control room; a manager without it goes to `homeFor` as before. My day is the first row of the menu, the first
place on the phone's bar (`myDayFor` in `sections.ts`; the bar shows it plus three of the person's own) and in ⌘K.

### There is deliberately no `loading.tsx`

Adding one next to `app/(app)/layout.tsx` makes **every screen in the app feel two and a half times
slower**, and it looks like an improvement while it does it.

React throttles how quickly a Suspense fallback may be replaced: once a skeleton has been shown it
stays for roughly 300 ms, so nobody sees it flash. That is right for a fallback that appears because
something is slow, and exactly wrong here, where it appears because something is fast. Measured,
moving between screens: **with the skeleton 331–348 ms; without it 74–131 ms** — the data was on the
device at ~110 ms and the screen did not change until ~330.

The tap is still acknowledged instantly: `<NavProgress>` in the root layout starts a bar on the
click itself, and the previous screen stays up rather than being replaced by a grey imitation of the
next one. **If one route is ever slow enough to need more, give that route its own `loading.tsx`.
Never give one to all of them.**

**The wait is taken before the click instead** (`IntentPrefetch.tsx`, mounted in `app/(app)/layout.tsx`,
2026-10-13). With no `loading.tsx`, Next's own link prefetch fetches nothing useful for these per-request
screens, so a first visit waited for the whole server render after the click. Now a finger touching a menu
link (`pointerdown`) or a mouse resting on one for 70 ms calls `router.prefetch(href)` — with the app
router's own cache that is a *full* prefetch — and the click takes the answer already in flight. Watched:
links inside `nav`, `aside` and the More sheet (`[data-more]`), and any link marked `data-prefetch`; never
other sites, downloads, `/api`, `/logout`, files, the page already showing, or a phone with Save-Data on.
Content lists are left out on purpose: a thumb dragging a list of order cards would fetch a screen per card.
Measured on one build (`perfx.mjs`, the switch is Save-Data): laptop with a 150 ms mouse rest, first visit
click → screen median **160 ms (p90 282) against 443 ms (p90 1,540)** without it; phone (4× CPU, 4G, a
90 ms tap) **420 against 561 ms**. A prefetched screen is reused for 30 s — `staleTimes.static` is 30 for
that reason (it was 180) — and any action that revalidates drops it.

**The tapped menu item lights at once** (`components/shell/useNavPath.ts`, 2026-10-20 — the owner: "options open
slowly"). The sidebar, the phone's tab bar and the More sheet light the item for the page you asked for from the click
itself (a capture listener on internal links), not when that page arrives 200–500 ms later on a phone; the real
pathname takes over as soon as it changes, or after 4 s if the navigation never lands. Measured the same day, phone
profile (`perfx.mjs nav,taps restaurant phone`, 4× CPU, 4G): live site first visit median 610 ms (p90 1,231), this
build 393 ms (p90 581) — the difference is the code not yet deployed.

**A tab-bar tap was a whole-page reload (found and fixed 2026-10-22, the owner: "a lightweight feel").** `useNavPath`
lit the tapped item from a capture-phase click listener — before React's own handler — and a `useSyncExternalStore` change
re-renders synchronously at the next microtask, still inside that click. On the phone's tab bar lighting a tab swaps its
icon for the lifted one (`TabIcon`), so the element under the finger left the page before `<Link>` saw the click: React
found no handler, nothing called `preventDefault`, and the browser loaded the whole document — every script, the layout
and the data again — on **every tab-bar tap**. The sidebar, the rail, the More sheet and Back only recolour, so they were
never hit. Now the store is set a tick later (`setTimeout(…, 0)`), and `TabIcon` is a module-level component (declared
inside `BottomNav` it was a new type every render, remounting every icon). Probe `reload59.mjs`: a mark on `window` must
survive each move — phone tab bar, More tiles, Back; tablet rail (touch); laptop menu — 13/16 before, **16/16** after.
**Rule: never change what is under the pointer from inside a click listener that runs before React's.**

**Taps answered from the device (2026-10-20, second pass — the owner: "every click opens with a delay").**
- **Warm-up** (`useWarmMenus` in `IntentPrefetch.tsx`): while the device is in use (a tap or key in the last 2 min,
  tab visible, not Save-Data / 2G) the phone bar's tabs, then the menu, are fetched ahead one at a time when the
  browser is idle — at most 5, again every 125 s (was 8 / 100 s — see 2026-12-03 below). A kitchen TV left alone fetches
  nothing; nor does a device parked on one screen for 3 rounds.
- **Show, then freshen** (`useFreshOnArrival`): a screen that appeared within 150 ms of its click came from that cache;
  it is re-read in the background 250 ms later (never while one of the page's own actions is answering —
  `actionBusy`), so what is shown is never more than a moment old. `staleTimes` is 120 s for that reason (was 30).
- **The animation library is out of the tap's way**: the page slide-in (`template.tsx`), every tile's rise (`Reveal`,
  so every `StatTile`) and the segmented control's thumb are CSS animations (`df-page`, `df-rise`, `df-thumb` in
  globals.css) — a CPU profile of a phone tap showed framer-motion measuring the page (`measureScroll`,
  `getBoundingClientRect`) for each one; the segmented thumb's `layoutId` slide is now a fade in place.
- Measured on a quiet machine, phone profile, first visit to a screen after 12 s of use (`warmtest.mjs`): median
  **403 ms** against **645 ms** on the live build (Control room 502 against 1,056). Later runs the same day were 2×
  slower for the live site too (the machine was busy), so compare like with like. `motioncheck.mjs` 10/10 after.

### The sidebar at each width

| Width | Menu |
| --- | --- |
| < 768 | no sidebar; `BottomNav`: four sections and **More** (a `Sheet` with every section, the account, Master control and Sign out) |
| 768–1279 (every iPad, both orientations, and tablets) | a 76px **icon rail** with a **hamburger** on top |
| ≥ 1280 | the full 256px menu with a **collapse key**; folded, the 76px rail with an **open key** in the hamburger's place |

**Collapse and open (2026-11-29, the owner: "a collapse option and an open option on the left bar").** `.nav-collapse`
(`[data-nav-collapse]`, Nav.tsx) runs `toggleFold()` (lib/sidebar.ts) — the same stored look (`df-sidebar`,
`df-sidebar-was`) as the switch in Settings → Appearance, so the two never disagree; it is remembered per device and
survives a reload. **Ctrl/⌘ B** does the same from anywhere but a text field. Where browsers allow, the change cross-fades
(`document.startViewTransition`; none under reduced motion). Where it shows — all CSS, globals.css "the collapse key":
- the open looks (Classic, Compact, Floating), from 768: a 36 × 36 glass key at the right end of the property row, level
  with its centre and with the menu rows' right edge; the name stops before it (`.nav-brand` padding). Its 40px target is an
  invisible `::before` ring — `:where(button) { min-height: 40px }` had stretched it into a 32 × 40 slab below the centre.
  **The key must stay positioned** (absolute, or relative on the rail): unpositioned, the ring sized itself to the whole
  sticky panel and swallowed every click on the rail (caught by the probe).
- folded at 1280 and up: a 44 × 44 open key tops the rail and the hamburger is hidden — one click brings the full menu back,
  pushing the page as it always did (not the drawer).
- the icon looks under 1280 (every iPad): no collapse key — the hamburger and its drawer, as before; the open drawer has
  its ✕ and no collapse key.
- Ember: a graphite 34px key inside the property's card, 10px from its right, centred on its 70px (at 36 even "Demo Resort"
  was cut).
- **Master control on the rail** (admins): the shield alone as a 44px key — it used to vanish when folded.
Probe `navfold.mjs`: four themes × 1440 (fold, reload, Ctrl B, a rail icon opens its screen), 1920, 1194, 834 touch —
73/73 on 2026-11-29.

The hamburger opens the whole menu as a **drawer over the page**: `Sidebar` holds `open`, the aside
gets `data-open`, and CSS (globals.css, "the sidebar" block) makes it `position: fixed` at its own
spot and 272px wide. `.nav-spacer` — the element right after the aside — keeps the rail's 76px in
the row so the page underneath does not move; `.nav-scrim` takes the click that closes it. It also
closes on Escape, on picking a screen (the `path` effect), and if the window grows past 1279.
Every link carries `title={label}`, so the rail's icons name themselves on hover.

**Chat in the shell (0213, 2026-12-02 — [chat.md](chat.md)).** `endFor` puts **Chat** (`/chat`) right after the person's own
settings, for everyone, while the `chat` add-on is on; its row carries a count (unread messages + unseen announcements,
`useChatUnread`). The top bar has a **Chat key** beside the bell at every width (`components/chat/ChatKey.tsx`, `chat` prop
from the layout: the add-on on and not the master standing in a property) — orange while an announcement waits. The bell
has two more kinds, `chat` (a card that opens the conversation, `buzz("message")`) and `announce` (a banner that stays,
`buzz("announce")`), drawn in the same top column as the cleaning cards (`JobAlerts`, announcements first); the kitchen
screen station hears announcements only. Display lock never pins `/chat` (`NEVER_LOCK`).

**The menu's last group** (owner, 2026-10-13 — the sidebar's foot had grown to ~200px with Help, Install and
Master control; reshaped 2026-10-20). The last `Group` holds the property's Settings (the owner — it left *Manage*),
then `endFor(role)` from `sections.ts`: **`/me`** — a person's own profile settings, labelled "Settings" for everyone
who cannot open the property's Settings and "My profile" for the owner — **`/voice`**, "Feedback & complaints" (the
owner reads the same screen as "Staff feedback"), and **Help & support, for the owner alone** (the owner, 2026-10-20:
"Help & support only in the owner's menu; the staff get a feedback-or-complaints section to the owner instead";
`/help` sends anyone else to `/voice`). It follows *Insights & control* directly and scrolls with the rest
of the menu (the owner asked for that over a first version that pinned it to the foot of the menu). **The sidebar's foot is now only *My attendance* (when on), *Master control* (admins, full
a shield key on the rail since 2026-11-29) and the account card: 68px, 112px with Master
control** (`navfoot.mjs`). Installing moved to the top bar's button, now at every width. None of the last group is a
module: no `ROUTE_MODULE` entry, no tick in Staff → Access. On a phone they are rows in the More sheet's account block
(`[data-end=me|voice|help]`) — less whichever one the account row already is: the avatar opens `/settings` for the owner
and `/me` for everyone else (`accountHref` in the layout, which was null for anyone without Settings). Ctrl/⌘ K lists the
same rows; `G F` goes to Feedback & complaints, `G H` (the owner only, `owner: true` in `keymap.ts GO`) to Help. While a
reply from DineFlow is unread (the owner's menu only — nobody else has the row):
- the menu row has a red dot on its icon (all the rail shows) and a count beside the label (`NavItem.badge`);
- the More row says "N new", and the More button's count includes it.

It comes from `useSupportUnread(path)` — one `support_unread()` call shared by the sidebar and the tab bar, after the
screen is up. The error screen (`components/ErrorRecovery.tsx`) has a plain-link **Report this problem** →
`/help?kind=problem&from=<path>`. See [help-and-support.md](help-and-support.md).

**A hairline under every menu group but the last** (2026-10-13). *Since 2026-10-28 only on the icon looks — the open menu's heading carries the line ("Every group under a heading", below).* `Group` renders `div.nav-group` (it was
`mb-5`). `.nav-group:not(:last-child)::after` is a 1px white-at-10% line with 12px above and 14px below,
inset 12px — 200px wide in the full menu. On the rail it is 36px wide (margin 8px), centred under the
icons. There the groups' titles are hidden, so the line is the only thing that shows where one group
ends. An empty group renders nothing, so `:last-child` is the last group actually shown. With Settings and
Help & support as their own last group: five lines for a hotel or resort, four for a restaurant. The sidebar is graphite in both themes, so the line is
white, not `--color-separator`. Probe: `navline.mjs`.

### Speed: where a screen change spends its time

Measured 2026-10-08. The live site's response headers read `X-Vercel-Id: bom1::iad1::…` — the edge
in Mumbai, **the server functions in Washington DC** (Vercel's default; nothing set a region). The
Supabase project answers this machine in India in ~60 ms (connect 14 ms), so it is in Mumbai. Every
screen therefore crossed the world once to reach the function and then 2–3 more times for its
queries (middleware `getClaims`, the `session_bundle` RPC, the page's own `Promise.all`), at roughly
a quarter of a second each: the 1–2 s "click and wait" people felt.

- **`apps/web/vercel.json` pins functions to `bom1`** — next to the database and the users. Do not
  remove it; if the database ever moves, move this with it.
- **A docs-only push does not build (2026-12-14).** `apps/web/vercel.json` has an `ignoreCommand`. It skips the
  deployment (exit 0) only when everything between the last successful deployment (`VERCEL_GIT_PREVIOUS_SHA`) and
  this commit is under `docs/` or is a `*.md` file. Anything else builds (exit 1): a code file, no previous SHA, a
  redeploy of the same commit, a previous SHA missing from Vercel's shallow clone, or any git error.
  - **It must exit only 0 or 1.** Vercel marks the deployment **ERROR** on any other code. The first version
    (e908521) ran `git diff` bare. `.vercelignore` still listed `.git`, so the clone had no history; `git diff`
    exited 129 and the push failed, while production stayed on the last build.
  - **Now:** the command is wrapped in `if …; then exit 0; else exit 1; fi` with stderr dropped, and `.git` is out
    of `.vercelignore`.
  - **Why:** a docs-only rebuild hit the build-cache flake ("T is not a function", `/` and `/login` 500) four times,
    most recently on 2026-12-12 and 2026-12-13.
  - **Rules:** the command must stay under 256 characters. No page may read a `.md` file at build or run time; if
    one ever does, narrow the exclude.
  - **Proof:** six cases checked locally on real commits (docs-only skip; code, code + docs, first deploy, same
    commit and unknown SHA build).
  - **Effect:** a skipped push shows on Vercel as *Canceled* ("Ignored Build Step"); production stays on the last
    build.
- **`experimental.staleTimes: { dynamic: 30, static: 180 }`** in `next.config.ts` keeps a screen the
  browser rendered for 30 s, so going back to it is instant. Server actions revalidate the paths they
  change, which evicts those at once; live screens re-read through `useLive`.
- Measured on a production build served from India (a stand-in for `bom1`), tapping sidebar links:
  first visit median **134 ms** (103–222), revisit median **21 ms** (11–37). Probe: `navperf.mjs`.

**2026-10-13 — the live site, and what was left** (`perfx.mjs`, `ttfb.mjs`, `par.mjs`, `cpuprof.mjs`; the
numbers are in testing-and-gates.md):

- **The live stalls were cold starts.** One request at a time, every live screen answered in 110–290 ms; the
  first after a quiet spell took 0.76 s, and **six at once took 0.65–1.2 s** (one Reports load took 6.3 s) —
  each request a browser sends while another is running started a fresh instance. Both `vercel.json` files now
  set **`"fluid": true`** (Fluid compute: one warm instance serves many requests at once, and instances are
  kept warm longer). It takes effect on the next deploy; check Settings → Functions shows Fluid on.
- **The offline warm-up copies no tables (2026-10-21).** It used to read menu items, categories, tables, rooms,
  ingredients and labourers into IndexedDB for every login before warming screens — nothing ever read them back
  (`useCached` had no caller), a housekeeper's phone fetched the menu and the pantry, and the master got every property's
  rows. It now warms only the screens the person holds, and nothing at all for a role with none of them.
- **The offline warm-up runs at most every 30 minutes per device** (`df-warmed` in localStorage,
  `lib/offline/OfflineProvider.tsx`). On every opening of the app it fetched up to eleven whole screens in the
  background, right when the person's own first taps were being sent.
- **The sidebar no longer measures itself on a phone.** `useKeepMenuInPlace` (Nav.tsx) read the active row's
  rectangle in a layout effect on every screen change — below 768px the sidebar is `display: none`, yet that
  read forced a layout of the whole new screen inside the commit, before it could paint: ~50 ms of every tab
  bar tap on a mid-range phone (CPU profile). On a phone it now returns at once (`matchMedia`, no layout); on
  a fresh load it still restores the menu before the first paint; between screens it checks the row after the
  new screen has painted.
- **Screens arrive in 160 ms, not ~370** (`pageV`, design-system.md): content was on screen ~120 ms after a
  laptop click but the page spring took it to ~450 ms before it stood still (~640 ms on a phone). Click →
  fully on screen, first visit: laptop **456 → 204 ms**, phone **636 → 502 ms**; a revisit **391 → 116 ms** and
  **484 → 295 ms**.
- **After a server action that revalidates, never call `router.refresh()`.** The action's own response
  carries the re-rendered page (Next re-renders the current route whenever an action revalidates), so the
  refresh rendered the same page a second time — Generate bill, Mark paid, Void, Fire, Move, Cancel a dish,
  a cash move and the night audit all did. `actcheck.mjs` shows each screen changing from the action's answer
  with no second page request. A screen that listens to realtime (an order, a bill) may still refresh once
  when the change arrives; that is the listener, not the button.
### Speed pass — 2026-10-18 (the owner: "no lag, no hang, every click in a fraction of a second")

Measured first (`perfx.mjs`, `ttfb.mjs`, the build's chunk manifest, `restlat.mjs`, `cookchk.mjs`), then fixed:

- **Supabase was back in every screen's first load.** `lib/supabase/lazy.ts` exists so the browser client (~235 kB)
  never sits in the signed-in shell — but the Help & support unread badge (`components/support/useUnread.ts`, in the
  menu on every screen) and `shots.ts` imported `lib/supabase/client` directly, and that put it back. Both go through
  `getClient()` now. **Shell JavaScript 944 → 692 kB.** Nothing imports `lib/supabase/client` except `lazy.ts` — keep
  it so (`grep -rn 'supabase/client"'` should find only lazy.ts).
- **Menu shipped the 220 kB recipe library** to show "a standard recipe is ready" — page.tsx now finds the plates for
  this property's dishes and sends only those (menu.md). **Menu's own JavaScript 234 → 76 kB.**
- **A live screen no longer refreshes over its own tap's answer** (`lib/liveRefresh.ts`, 3 tests). A write came back
  over realtime and the listener started a second whole render 400 ms later while the action's answer — which already
  carries the change — was still arriving. `calmRefresher` holds a refresh while one of the page's own server actions
  is in flight and for 1.2 s after (it counts them by the `next-action` header on `fetch`), coalesces bursts, and keeps
  refreshes `minGap` apart. `useLive` and the order screen's channel both use it; the order screen also signs its socket
  in before joining (it refreshed on every single event and joined unsigned).
- **One tap no longer freezes a board.** Kitchen, Cleaning, Work and Housekeeping each had one `useTransition` whose
  `pending` disabled every button on the screen while any one tap was answering (0.4–1.8 s measured on the kitchen).
  The kitchen's moves are optimistic and hold nothing; Cleaning and Work cards and Housekeeping rooms/tasks each wait on
  their own key (`busy[id]`). Rule: **a board's buttons never share one `pending`.**
- **Four screens ask for the session and their data together** (Outlets, Cash & controls, Intelligence, Online
  orders): they waited for `requireSession()` before starting queries that RLS and the RPCs check anyway; the role gate
  runs when both are back. One round trip instead of two.
- Not the app: the database answers a trivial request in a median 75 ms but sometimes 350–500 ms (Supabase **Micro**,
  shared CPU) — the rare 1–2 s first visit is that. A larger compute size is the owner's call (CLAUDE.md, open items).
- After, local production build: repeat visits median **61–67 ms** laptop (was 121), **214 ms** phone (was 295); taps on
  buttons median **48 ms** (worst 80); idle screens no long tasks; the kitchen board's buttons free 60 ms after a tap.

### The phone's navigation

`BottomNav` shows four sections and **More**, chosen by `barFor()` in `lib/bar.ts` (unit-tested in
`lib/bar.test.ts`): the person's own pins if any are usable, else their role's day (`ROLE_PRIMARY` —
waiter: orders, kitchen, pulse, reservations; chef: kitchen, menu, pantry; cashier: billing, orders,
invoices; housekeeping: housekeeping, rooms, scan; front desk: front desk, rooms, guests,
reservations; store: pantry, scan, labour), else the property default (restaurant: dashboard,
orders, kitchen, billing; hotel/resort: dashboard, front desk, rooms, orders) — always filtered to
what they may open and filled from the menu order. Pins are set in More → **Edit bar** (up to four,
numbered; Reset clears them) and kept per device in `localStorage` (`df-bar-pins`), as Square POS
does. **Late kitchen tickets** (`session.lateKots`) show as a red count on Kitchen, or on More when
Kitchen lives there. Research behind this (Square, Toast Go, Petpooja Captain, Mews, Cloudbeds,
OPERA Cloud; Material and Apple HIG): 3–5 destinations, no scrolling bar, no actions in the bar,
badges only for what needs attention. Probe: `bar.mjs`. More opens a `Sheet` titled Menu
with *every* allowed section as 3-up tiles grouped like the sidebar, then the account card (to
`/settings` when allowed), Master control for admins, and **Sign out** (POST `/logout`). More is
lit while the current page lives under it; the sheet closes on navigation. The old bar was one
sideways-scrolling strip of every section — five fitted, nothing said it scrolled — and a phone
had no way to sign out at all. Probe: `more.mjs` (hotel 390 dark, restaurant 375 paper).

**The bar is a floating capsule (2026-10-22 — the owner sent a picture: "like this image exactly").** It was docked
(2026-10-20), then rounded with "Lift" (2026-10-21: the open icon rose out of the bar in a green circle, labels under
every icon). Now `nav.tabbar` (`[data-tabbar]`, below md; the TAB BAR block in `globals.css`) is a capsule with fully
round ends, `--tabbar-row` (64px — 56 on the first day, the owner asked for it a little taller) tall, floating `--tabbar-gap` — `max(12px, the bottom safe area)` — above the foot and
12px in from each side; a solid `--color-bg-2` surface with a faint label-coloured edge and a soft drop shadow (graphite
in the dark themes, white in paper, a gold edge in royal). **Icons only**: four sections, **More** (☰, `Menu`), and
**the person's avatar** at the end — their initial in the tint, ringed in the ink colour — opening the profile card (`ProfileCard`, 2026-10-23) as the top bar's avatar does. Every icon is in the ink colour; the open one
sits on a soft pill (`.tab-pill`, the label colour at 9%, `[data-tab-pill]`), and a press shrinks the icon (CSS). Names
are each slot's `aria-label` and `title` (translated in Tamil and Hindi like any other), so the old two-line label rule
for long Tamil names is gone. The open pill is 48px tall and up to 60 wide, icons 26px, the avatar 34px; each slot is ≥54 wide even at 360. Counts (late kitchen tickets, Help replies) stay red pills
on the icon. **Don't put Tailwind's bare `group` on a slot**: globals.css has a `.group` card (background, border,
shadow) and every slot came out boxed — the slots use the named `group/tab`.
**`--tabbar`** = the capsule + its gap (0 from md). Every bottom offset on a phone reads it — change the row there, not
in these: `main`'s padding (`pb-[calc(var(--tabbar)+28px)]`), the till's cart bar (`[data-cart-bar]`, `--tabbar + 10px`),
the assistant's button (`--tabbar + 12px`; over the cart bar `--tabbar + 10px + 68px`), Settings' save bar
(`--tabbar + 12px`). Sheets (z-50) still open over the bar (z-30). Tablet and desktop are unchanged. Probe `pill64.mjs`
(43: 412/390/375/360 dark and 412 in the other four themes — floating, round, 6 named unboxed slots ≥44, icons only,
one pill behind the open section, the avatar's link; the end of /orders clears it; a tap moves in place and the pill
follows; More opens the sheet).

### The rest of the shell

- **`TopBar`** — **its entrance is a CSS animation since 2026-11-17** (`.topbar-in`, globals.css): framer-motion's `initial`/`animate` pair wrote opacity 0 / translateY(-8px) into the server HTML and, whenever hydration came late, the client's first paint already had the animated values — React logged an attribute mismatch on whichever screen was open (seen on /work, /controls, /dashboard at 412 in the 2026-11-17 walk, never twice in a row). Search, theme switch, the bell (count comes from `session.lateKots`, already in
  the session bundle — no second query), the avatar.
  **(From 768px superseded 2026-11-26 — *the pinned bar is the card's top edge*, at the end of this note; phones and the installed app unchanged.)** **Pinned, it runs edge to edge** (2026-10-12): `sticky top-[env(safe-area-inset-top)]`; a 1px marker
  above it and an IntersectionObserver set `data-stuck` once it reaches the top, and
  `.topbar[data-stuck]` (globals.css) pulls it out over the main column's padding to the sidebar's
  edge and over the frame's 12px gutter to the screen's right (`--bx` / `--br` per breakpoint: 16/16,
  32/44 from 768, 48/60 from 1536), grows its own padding by the same so nothing inside moves,
  squares it, slims it (5px above and below instead of 8 — the 6px goes to its bottom margin so the
  page does not jump) and puts a hairline under it; a `::before` band fills the iPhone status bar in the
  installed app. At rest it is the floating card. The till's sticky rows measure it
  (`bar.offsetHeight + 12`) — they assumed `top-4` before. Probe: `tbar.mjs` (5 widths + the till, 11).
- **`MasterBanner`** — the amber "viewing X as its owner" strip when a master is acting as a
  property. Real changes, logged.
- **`PageHeader`** — the title block each screen passes its own copy into.
- **`Theme`** — `dark` | `paper` | `royal` (0119, worn as `data-theme="paper"` + `data-palette="royal"`) | `ember` (0186, worn as
  `data-theme="dark"` + `data-palette="ember"`) (`lib/themeLook.ts`) | `system`; `colour` and `bright` were retired 2026-11-16. `THEME_BOOT` and `ThemeKeeper` set and hold both attributes. Until a person chooses, the app follows the device
  (`system` is the default when there is no cookie). A choice (top-bar switch or Settings) is applied
  at once, written to the `df-theme` cookie, and saved to their login through `set_my_theme`
  (`user_prefs`, migration 0078). `session_bundle` returns it as `theme`; `ThemeSync` in the app
  layout adopts it, so a device that has never seen the person opens in their theme. `THEME_BOOT` in
  `<head>` sets it before paint; `ThemeKeeper` in the root layout restores it whenever React re-applies
  the server's `data-theme="dark"` (the old "one page dark, the rest light" bug). Probe: `theme.mjs`;
  `langtheme.mjs` for the colourful theme. `system` resolves to dark or paper only — colourful is always a choice.
- **`FullLanguage`** (root layout, 2026-10-18) — the whole app in Tamil or Hindi; `LANG_BOOT` in `<head>` beside
  `THEME_BOOT`. See design-system.md, *The whole app in Tamil or Hindi*. `sw.js` caches `/i18n/` (the dictionaries,
  content-hashed) cache-first like `/_next/static/`.
- **Each login loads its own data (2026-10-21, the owner: "housekeeping loads only housekeeping").** What the shell
  asks on every screen now follows the person's sections: the Help & support count (`support_unread`) only where Help is
  shown — the owner (`useSupportUnread(path, on)`), which also keeps the Supabase client off other logins' screens;
  Assist's 90-second snapshot reads only the parts the person's sections show (`reach()` in `lib/assist/data.ts` — a
  housekeeper 2 queries of 8, an employee none); the offline warm-up, the bell (`kindsFor`) and the menus already
  followed the modules. Measured (`roles50.mjs`, phone): browser→database calls after landing and one screen — owner 3,
  housekeeper 0, waiter 0, chef 2 (printers); warm-up — housekeeper /rooms /housekeeping, waiter /orders /orders/new
  /pulse, chef /kitchen /tomorrow /scan. Left as they were: `session_bundle` (one call; its late-ticket count is one
  indexed count) and the Control room's room queries for a restaurant (empty, parallel, the owner's screen only).
- **Back, on every screen (2026-10-22, the owner: "a proper back button on every page, in a place that disturbs no
  one, at every size").** `BackButton` (components/shell) is the first thing in the top bar — sticky, so always in
  reach, never over the page: a 36px round icon at every width since 2026-10-23 (no word — the owner: "just the icon"; a fine ring, a top highlight, the arrow leans left on hover; a 44px tap ring via ::before, not `tap-square`, which grew it to 40/44);
  Master control's header has the same, dark. It is not drawn on the person's home (`landingFor` — the Control room, or
  My day for staff; `/admin` for the master). It goes to the screen you came from, never out of the app: a per-tab trail in
  sessionStorage (`df-trail`, `step()` in lib/back.ts) — the browser's own back only when the Navigation API shows that
  screen is the entry behind, else it opens it; nothing on the trail (a page opened straight) → one level up
  (`parentOf`: /orders/new → /orders, a section → home), and going up replaces the trail's last screen so the next Back
  climbs again. **Not `history.state`** — Next rewrites the entry's state on its own refreshes and the numbers drifted
  (Back left the app; tried first). The pages' own back links went (bill, folio, help thread, invoice, payouts, the till,
  an order, Settings → Screens and Table QR, Pulse QR); the kitchen TV board keeps its ✕ — it covers the top bar.
  `lib/back.test.ts` fails if a staff screen draws its own Back again. Probe `back53.mjs`.
  **On a phone, where Back shows, the DineFlow wordmark steps aside** (TopBar `backShown`; its flex space stays): at 360–412 the
  two did not fit beside the icons and the wordmark ran under Install (caught by `back53.mjs` checking every item in the bar
  against every other — the first version checked only Back against the buttons). On home, Back is not drawn and the
  wordmark is there. Tables’ "x min ago" text carries `suppressHydrationWarning`, like the till’s (React #418).
- **`Assist`** — the AI panel, lazy-loaded (`AssistLazy`). Talks to `api/assist` (NDJSON since 2026-10-21 — see
  api-routes.md, *Assist*). The empty panel: *Check for problems* and *Make a PDF* (topic chips from `topics`, only
  what the role holds), the insights, three suggestions, and the privacy line. A reply can carry a live thought line
  (`.assist-thought`, then folded), step chips, finding cards (`[data-finding]`: level, area, what, Why, Fix, the fix
  button and *Open <screen>*; a tapped fix turns to *Fixed*), PDF cards (`[data-assist-pdf]`: Download, and Share where
  `navigator.canShare` takes files) and action buttons. While it works the header line runs a light (`.assist-scan`)
  and *Stop* aborts the stream.
  **With the pet robot on the page it works with Madz (2026-12-24 — [madz.md](madz.md), *With Assist*; `lib/madz/link.ts`).**
  The panel opens out of the orb (a `clip-path` circle growing from the bottom corner, 0.42 s, once — it replaced the slide
  in from the right). The orb wears an orbit (`.link-orbit`), the header shows the Assist mark beside Madz's face and
  "Assist × Madz", the empty panel adds *Madz does these on the screen* (three asks). Typed or said into the box, an ask
  Madz's rules understand goes to Madz, not the model: a question about a bill, room, table or the day is answered by Madz
  in the chat (`[data-assist-msg=madz]`, said aloud, *Read it aloud* to hear it again); one that changes the screen closes
  the panel, a spark flies to the robot and the robot does it — its answer lands in the chat (`wait` until then, 25 s at
  most). Suggestion buttons always go to the model. With the robot off none of this shows and every ask goes to the model.
- **The microphone** (2026-12-24): Madz keeps it open between two double taps on the robot, on any work screen, across page changes
  ([madz.md](madz.md)); it shows a sign on the robot all that time and shuts it in the background.
- **`FlipRow` was deleted (2026-10-10).** It was imported by nothing — `StatTile` covers the screens
  that needed split-flap tiles. Do not bring back a third way to do the same thing.

## Before you edit

- **The language button** (2026-10-15): the top bar has `LangButton` before the theme button — a small menu of
  English / English + தமிழ் / English + हिन्दी for whoever uses the device; it shows அ or अ when one is on. The app
  layout reads the `df-lang` cookie into `SayProvider` (`components/ui/Say.tsx`) so the first paint already has the
  second line. See design-system.md (Simple Service).
- **The keyboard** (owner, 2026-10-15: every Dining section by keyboard). `components/shell/Keys.tsx` (mounted in
  the app layout) is the one listener; `keymap.ts` is the table it reads and its `?` sheet prints. Everywhere:
  **Ctrl/⌘ K** opens *Go to* (type a few letters of any section this person may open, ↑ ↓, Enter — the top bar's
  "Go to a section" opens it too; it used to show ⌘K and do nothing), **G + letter** goes to a section (D O N R P
  L C K B M I T S H — and since 2026-11-27 Q V Y Z U E A W J X F, below), **N** a new order, **?** the list for this screen. On a list (`items` per screen: Orders'
  tables and tickets, Billing, Reservations `data-res`, Pulse `data-table`, Online orders `data-online`,
  Customers `data-customer`, Menu `data-dish`, Pantry `data-ing`, Billing, the till's dishes) **↑ ↓ ← →** (and J K) move a tint outline
  (`[data-kbd-on]`) by where things sit on screen, **Enter** opens it (`open` selector, else the item or its
  first button), **Esc** lets go; the till adds one with Enter and takes one off with Backspace. **/** focuses a
  screen's search (`search`; the till keeps its own), **Ctrl Enter** presses `data-kbd-primary` (the bill's
  Generate / Mark paid; the till keeps its own Ctrl Enter), **[ ]** change the Reservations day; the kitchen
  keeps 1–9 and R. Nothing fires while typing in a field, with a dialog open, or with Alt. Adding a list:
  give it an entry in `SCREENS`, not a new listener. Probe: `keyscheck.mjs` (17).
- **`app/(app)/error.tsx` keeps the shell up when one screen fails** (`ErrorRecovery inline`): the
  sidebar, tab bar and top bar stay, with *Try again*. Before, only the root boundary caught it and
  one failing screen replaced the whole app with a bare card. (Still **no** `loading.tsx` — see
  above.)


- **More opens on the section you are in** (`[data-more]`, `sheetRef` in `BottomNav`): 80 ms after
  it opens, the sheet's own `.sheet-body` scroller brings the `aria-current="page"` tile to its
  middle (smoothly; not `scrollIntoView`, which also nudges the page behind). If the tile is already
  in view nothing moves. It used to open at the top every time, so after choosing Audit trail or
  Settings and coming back, the current section was below the fold (2026-10-12). Probe `more.mjs`.


- **The page is as wide as `--page-max` (1760px, `globals.css`)**, set on the inner `div` of `<main>`
  in `app/(app)/layout.tsx`. It was 1280: on a 1920 screen that left ~190px of empty ground either
  side of every page. At 1920 the content is now 1556px (main 1652 less the 48px `2xl:px-12`); at
  1440 and below the main column is already under 1280, so nothing there changed; a 2560 monitor
  stops at 1760 so lines and cards do not stretch. Grids are `auto-fill`, so wider means more
  columns, not wider cards.

- **The sidebar is not the permission system.** Hiding a link does not protect a route; the RPC
  behind it does its own check. Never rely on the nav for access control.
- **Do not add a screen without adding it to `MODULES_BY_TYPE` and `ROLE_ACCESS`.** A route with no
  module entry is reachable by URL and invisible in the nav, which is the worst of both.
- **`ALWAYS_ON` bypasses the master's enabled set.** Adding to it is a product decision.
- **`.ink-panel` deliberately sets no `position`** — an unlayered rule here would beat Tailwind's
  `.sticky` and unstick the sidebar.
- **Installing — one engine, four places** (2026-10-13). `lib/install.ts` works out, from the user agent
  (and an iPad's touch points), the device, the browser and the shortest way in (`installPlan`; 10 unit
  tests over ~30 real user agents). `useInstall` (`components/shell/useInstall.ts`) adds whether the browser
  has offered its one-tap install (`window.__dfInstall`, caught in `<head>` by `INSTALL_CAPTURE` — which now
  lives in `lib/install.ts`: imported from a client module, the root layout would carry the panel into every
  page), whether this is the installed app, and `df-app` in localStorage (set when the app is installed or
  opened as the app, cleared when the browser offers again — a browser only offers when it is not installed;
  on Android `getInstalledRelatedApps()` can set it too). `InstallPanel` draws the plan, and it is the same in
  the install sheet, `/get`, Settings → *Install on this device* and the sign-in page (`InstallRow`):
  - the browser's offer → one big *Install DineFlow* button (`data-install-now`); accepted, it says where the
    icon is;
  - Chrome, Edge or Samsung Internet before its offer → that browser's own two or three taps (`menu`);
  - Windows in Firefox, Opera… → **one tap to Edge** (`microsoft-edge:<url>`, `data-open-edge`; Edge comes
    with Windows); Android in UC, Mi or Opera Mini, or inside Instagram or Facebook (`; wv)`) → **one tap to
    Chrome** (`intent://…;package=com.android.chrome;S.browser_fallback_url=…`, `data-open-chrome`); Firefox
    on Android → its menu, or Chrome; Firefox on a Mac or Linux → copy the address into Chrome or Edge;
  - iPhone or iPad — Safari, and Chrome, Edge or Firefox from iOS 16.4 → the drawn steps (`IosGuide`); before
    16.4 in another browser → Safari; inside Instagram or WhatsApp → ⋯ → Open in Safari, and Copy;
  - Mac Safari → File → Add to Dock (Safari 16 or older → Chrome or Edge);
  - installed from here already → "Installed on this PC — open it from your Start menu and taskbar" with *Not
    there? Install again*; opened as the app → "You're in the app".
  It replaced three copies that disagreed: one said only Safari can add to an iPhone's Home Screen (wrong since
  iOS 16.4), the Settings card said Firefox does not install on Android.
  **Where it opens from:** the download button in the top bar (`InstallButton`) — at every width since the
  sidebar's *Install the app* row was removed (owner, 2026-10-13; `InstallEntry` is gone), and hidden once
  installed (standalone): **one click runs the browser's install** where it has offered it, otherwise it opens
  the sheet; Settings; and the sign-in page. It is **not** in the phone's More sheet — the owner had that row
  removed (2026-10-12). **The sheet is portalled into `<body>`**: rendered inside the sidebar it opened
  behind the page, and inside the sticky top bar the tab bar and the assistant's button covered it. Don't
  write "⋯" or "⋮" as text — the font draws them as dashes; use the `Glyph` with the Lucide icon.
  **On iPhone and iPad the steps are drawn, not listed** (`IosGuide.tsx`): four screens in the app's tokens —
  the browser's bar with Share ringed, the share sheet with *Add to Home Screen* ringed, the Add dialog with
  *Open as Web App* on and *Add* ringed, and the Home Screen with the DineFlow icon — Next/Back, dots, and a
  swipe. The owner could not follow three lines of text. **The first screen follows the browser**: Safari's
  Share in the bottom bar (iPhone) or top right (iPad); Chrome's at the right end of its address bar, at the
  top; Edge's and Firefox's inside their menu (⋯ / ≡), bottom right. Every iOS browser then hands over to the
  same share sheet. Keep each target and its label inside the 248px drawing — a target at the right edge uses
  `top-end` / `bottom-end`, which anchor the label's right side — and the step count out of it. A true one-tap
  install on iPhone is not possible for a web app — it needs an App Store app (see `apps/mobile`). Probe:
  `install-probe.mjs`. See [guest-facing.md](guest-facing.md) for `/get` and the manifest. **`/get` has a Back key (2026-12-13)**: `components/PublicBack.tsx`, wearing `components/shell/backKey.ts` — the look `BackButton` shares; where it goes: guest-facing.md, *2026-12-13*.
- **(History — superseded the same day by *One install option per device*, below: the browser install and the other
  platform's file are no longer drawn beside a device's own file.)** **The app as a file, one click — `.apk` and `.exe` (2026-10-20; the owner: "a single-click install for the
  .apk and .exe, not only the published installs").** `InstallPanel` now ends with `DownloadFiles`
  (`components/shell/DownloadFiles.tsx`), so all four places get it: on an **Android phone** the `.apk`, on a
  **Windows PC** the `.exe`, is the big tint button *first* (`[data-download=android|windows]`), then "or install
  from the browser" and the plan as before (the browser's one-tap install stays); the other file sits under
  *Another device*; an iPhone, iPad or Mac (which cannot run either) gets both quietly under *For Android phones and
  Windows PCs*. Each is a real `<a href download>`; a file that does not exist keeps its slot greyed — "Coming soon" (`[data-download-soon]`). **Which files exist** is `/api/download` →
  `availableDownloads()` (`lib/installers.ts`, async since 0128): the file uploaded on Master control → App files
  (`app_releases`, public Storage, kept 60 s) wins; then `NEXT_PUBLIC_APK_URL` / `NEXT_PUBLIC_EXE_URL` (or the older
  `NEXT_PUBLIC_DOWNLOAD_ANDROID` / `_WINDOWS`; versions `NEXT_PUBLIC_APK_VERSION` / `_EXE_VERSION`); else the
  file this machine built, streamed by `/api/download/<key>` (the newest `DineFlow-Setup-*.exe` in
  `apps/desktop/dist`, `apps/android-app`'s signed release APK). `/get` dropped its own two file rows for these. The
  Android app is new — `apps/android-app`, a Trusted Web Activity (~600 KB) with
  `public/.well-known/assetlinks.json`; how to build, sign and host both: [docs/install-builds.md](../install-builds.md).
- **The rail range lives in one media query** (`768px`–`1279.98px`) and the hamburger is drawn by
  CSS (`.rail-only`), not by JavaScript — move the breakpoint there, and only there.
- **The spacer must stay the aside's next sibling** (`aside[data-open] + .nav-spacer`). Put anything
  between them and opening the drawer slides the page 76px left.
- **On an iPad-size touch screen the frame scrolls, not the page** (globals.css, `@media screen and
  (any-pointer: coarse) and (min-width: 768px)`). `html, body { overscroll-behavior: none }` (kept,
  in base) does **not** stop WebKit — every iPad browser — from rubber-banding the page itself: past
  the end of any screen the whole app lifted off a band of empty frame (the Assist button and the
  rail's avatar rode up with it, the tell of a page bounce; in Chrome the page ends 12px under the
  card on every screen). WebKit does honour it on an inner scroller, so there html and body are the
  screen's height with `overflow: hidden`, and `body .deck` is `height: 100dvh; overflow-y: auto;
  overscroll-behavior: none` — nothing left to bounce. Things that depend on it:
  - **`body .deck`, never `.deck`:** `<html>` carries the class too (root layout); a bare `.deck`
    rule made the root a scroller and `querySelector(".deck")` returns `<html>`.
  - **The card is top-aligned with a one-screen-plus-one-pixel minimum** (`align-items: flex-start`,
    `min-height: calc(100dvh - 23px)`). The extra pixel is on purpose (2026-10-13): with nothing to
    scroll, WebKit does not treat the frame as a scroller, a swipe on a short screen (Neighbours, the
    Audit trail) went to the page behind it and the whole app bounced off a dark band. Before that: a fixed-height flex row stretched it to exactly one screen
    and the page spilled out under it.
  - **A new page opens at its top:** Next.js scrolls the new segment's first node into view (with
    the window it first sets the document to 0, which does nothing here); a `scroll-margin-top: 100vh`
    on the first three levels under `.deck-card > div` (the `(app)` template's motion div, then the
    page) makes that land on 0 instead of under the sticky top bar.
  - **Back/forward land where you were:** `components/shell/DeckScroll.tsx` remembers the frame's
    position per address and restores it on popstate; the browser only restores the page's own. It
    finds `body .deck` or `body .admin-frame` — Master control has the same frame on an iPad
    (2026-10-13), see [admin-and-membership.md](admin-and-membership.md).
  - **A dialog freezes the frame:** `Sheet` sets `overflow: hidden` on html; `html[style*="overflow:
    hidden"] body .deck` follows it.
  - **Pull to refresh still works:** `Gestures` only starts a pull when `innerCanScrollUp` finds no
    scrolled ancestor — the frame is one. Sticky things (rail, top bar, Settings save bar) stick to
    the frame; fixed ones are unaffected; print is `screen`-only.
  - **Phones keep the page scroll** — locked, the phone's address bar would never collapse.
  - **The iPad keyboard (2026-12-13, the owner: "the keyboard hides what I type; above it only the top bar and a black band").**
    Cause, from this very lock: on iPadOS (WebKit — Chrome on an iPad too) the keyboard shrinks only `visualViewport`, never the
    layout viewport, and the frame is `100dvh` of the layout viewport inside `overflow: hidden` html/body — so WebKit slid the
    layout up to show the field and the frame went with it: top bar, then the body's black under the frame's foot, then the
    keyboard. Fix = `components/shell/KeyboardFit.tsx` (mounted in the `(app)` layout and Master control's, only where a coarse
    pointer exists) + the pure `lib/keyboardFit.ts` (`keyboardOpen`, `frameBox`, `scrollDelta`, `overlap`, `isTypingTarget`,
    unit-tested). While `innerHeight − visualViewport.height ≥ 120px` (not pinch-zoomed) it sets `html[data-kb]`,
    `--vv-h`, `--vv-top`; globals.css then makes `body .deck` / `.admin-frame` `position: fixed; top: var(--vv-top); height:
    var(--vv-h)` — the frame is exactly the visible part and scrolls inside it (same media query as the lock, so phones and mouse
    machines never see it). On `focusin` of a text-like field (and when the keyboard lands under one already focused) it waits
    ~320 ms and `scrollBy`s the field's nearest scroller so the field sits in the middle of what is visible. Closing the keyboard
    removes it all. `Sheet` already followed `visualViewport` for its own frame; it gets the same field scroll. The viewport meta
    also says `interactive-widget=resizes-content` (Next `viewport.interactiveWidget`) — Android Chrome then shrinks `dvh` itself.
    Headless Chrome cannot raise a real keyboard: the 2026-12-13 probe stood a `visualViewport` stub in (height/offsetTop set,
    `resize` dispatched, a text field focused low on /settings in a `hasTouch` context) — it proves the CSS/JS reaction
    (frame = visible part, field inside it, everything reset on close, a mouse machine ignores it), not WebKit's own shifting.
    **To be checked once on the real iPad after deploy.**
  - **The card's bottom edge (2026-12-13, the owner: "bottom feels cut like that; I want it like the top section").** The card
    scrolls with its frame, so the page ran off the foot of the screen with no edge. `div.deck-foot` (last child of
    `main.deck-card`, layout.tsx) is a zero-height `position: sticky; bottom: 12px` box: `::before` paints the frame's colour
    (`--deck-bg`) under that line, `::after` the two 16px (`--radius-xl`) round corners and the card's hairline (`--deck-ring`,
    per theme) — the pinned top bar's corner trick, upside down. So at every width from 768 the page scrolls inside a card whose
    round bottom edge is always on screen, 12px in, like the top. It carries the card's old `md:pb-10` (now `md:pb-0` + `margin-top:
    40px` — a sticky box cannot leave its parent's content box). Works for every menu style (it lives in the card, not beside the
    menu), mouse (window scroll) and touch (frame scroll), `html[data-app]` included. The Settings save bar is `md:bottom-6` (was 4)
    so it clears the band. A phone (<768) is unchanged: no card margins, its floating tab bar is the foot.
  Confirmed in Chrome's emulation only (`deck.mjs`); the bounce itself is WebKit's and has to be
  checked on the iPad once deployed.
- **Gestures (`components/shell/Gestures.tsx`, mounted once in the `(app)` layout, coarse pointer
  only).** *Pull to refresh:* at `scrollY 0`, a downward drag (damped ×0.5) past 72px shows a ring
  that fills with the tint; letting go runs `router.refresh()` in a transition and the ring spins
  until it lands — server data again, client state (typed fields, a ticket) kept. *Edge swipe:* from
  within 28px of the left edge, 84px of travel goes `router.back()`; from the right edge,
  `router.forward()`; an arrow slides out of that edge and fills when letting go will navigate.
  **Edge swipe is on only in the installed app** (`display-mode: standalone` or iOS
  `navigator.standalone`): Safari's edge swipe and Android's system back already do it in a browser,
  and both firing would skip a screen. Neither starts in a field, a `[role=dialog]` (sheets have
  their own drag-down), `[data-no-gesture]`, while the body is scroll-locked, or — for the pull —
  inside an inner scroller that is not at its top. Listeners are passive; nothing calls
  `preventDefault`.
- **Inside the app the body is the frame's dark (`body:has(.deck-card)`), in both themes.** Left at
  the theme's page colour (#ecece7 in paper), iPad Safari showed it as a light band under the card
  whenever its toolbar collapsed and the screen grew past the frame's `min-h-dvh`. Headless Chrome
  never reproduces this — its viewport does not change mid-scroll — so test it by forcing the body
  taller than the frame (`below.mjs`) rather than by looking for a gap.
- **The theme cookie is read in `<head>`.** Anything that decides layout from the theme must be CSS,
  not JavaScript, or it flashes.

## Verify

```
node dashcheck.mjs       # the shell is on every page it measures
node toolbars.mjs        # 24 checks across six screens
node nav.mjs             # 834/1024/1194/1279: icon rail, 44px hamburger, opens over the page
                         # without moving it, Esc / scrim / picking a screen close it;
                         # 1280/1440: full menu, no hamburger; 412: bottom bar
pnpm lint && pnpm typecheck && pnpm build
```

Sign in as a non-owner on a demo property and confirm the sidebar matches the ticks.

## See also

[design-system.md](design-system.md) · [auth-and-session.md](auth-and-session.md) ·
[staff-and-labour.md](staff-and-labour.md)

## The outlet switcher (0106)

`components/shell/OutletSwitcher.tsx` sits in the top bar after Go to, only when `session.outlets` has two or more:
the current outlet's name, a list of the others (own first, then city and membership), and *All outlets, live*
(→ `/chain`). Choosing one calls `switchOutlet` and reloads on `/dashboard`. On a phone it takes the DineFlow
wordmark's place (`max-sm:flex-1`; the wordmark hides) — both did not fit at 412 and overlapped. "Insights & control"
also lists **Outlets** (owner, manager — every supervisor's too until 2026-10-20), **Payroll** (owner, manager),
**Expenses** (0105, the drawer's people of the money teams — below), **Checklists** (0105, everyone), **Cleaning** (0111;
since 2026-10-20 the service and housekeeping teams and the front desk — below) **Work** (0113, everyone) and **Work
records** (0116, owner and managers) — `FRESH` in `sections.ts`. The phone bar may carry Cleaning and Work (`Nav.tsx` offers them beside the modules); `lib/bar.ts`
`DEPT_PRIMARY` puts a generic role's department first (an `employee` in Engineering starts on Work, one in Housekeeping
on Cleaning), with `dept` from the session (0115).

**A screen inside another section can be a menu row of its own** (2026-10-20): `ITEMS` rows are typed `Section` and may
carry `mod`, the module whose tick opens them — **Join by QR** (`pulse-qr` → `/pulse/qr`, mod `pulse`) after Pulse and
**Order board** (`order-board` → `/kitchen/board`, mod `kitchen`) after Kitchen. Sidebar, More sheet and Ctrl/⌘ K filter
with `modOf(item)`; the route itself is gated by the layout's `ROUTE_MODULE` on its first segment, so nothing else
changed. Such a row never fills a gap on the phone bar by itself — only when pinned (`fills` in `BottomNav`). **The lit
row is `isOn(path, href)`, not `path.startsWith(href)`**: a row owns its path and what is under it except a deeper
row's own, so /kitchen/board lights Order board and not Kitchen, and /work-records no longer lights Work too (the bare
`startsWith` lit both). Pins are now checked against what the bar may carry (`onBar`), so a pinned Cleaning or Work
board counts as pinned in Edit bar (it was filtered by modules and dropped).

## Notifications (the bell)

- **`NotifierProvider`** (`components/shell/Notifier.tsx`, inside `ToastProvider` in the `(app)`
  layout, given `mods` and the property type) opens one realtime channel, `df-notify`, 1.5s after
  paint, and listens only for the sections this person holds: `online_orders`, `reservations`,
  `bookings` (not `is_block`), `kots` and `housekeeping_tasks` INSERTs, plus a `kots` UPDATE to
  `ready` within the last minute ("Food ready"), and since 0103 `service_calls` ("A table wants the bill" ·
  water · calling a waiter) and `guest_feedback` rated 3★ or less ("Low rating · 2★"); since 0111 `table_cleanings`
  ("T4 to clean") and, for this person only (`me`, the profile id from the layout), a table or room task given to
  them in the last minute ("Given to you · T4" — kind `assigned`, which needs no module), and since 0112 a room
  finished by someone else ("Room 104 is clean", kind `roomdone`), and since 0113 a job raised for this person's
  department ("High · Tap leaking", kind `job` — supervisors hear every department's; the person's `dept` comes from the
  layout, so `session_bundle` had to carry `department`, 0115) and a job finished ("Done · Tap leaking — Room 104 —
  Washer replaced", kind `jobdone`: the raiser and the department's supervisors). `kindsFor(modules, role)` decides which kinds a
  person can have; listeners are bound **once per table and event**, and `kinds` is keyed by the modules' contents so
  a refresh does not re-join the channel ([cleaning.md](cleaning.md)). These are the tables in the
  `supabase_realtime` publication; RLS decides which rows arrive. Each event the device has switched
  on gets its tone, a toast, and a line in the bell's list (kept in `sessionStorage`, 40 at most);
  with permission and while the tab is hidden, also a system notification through the service
  worker (`sw.js` `notificationclick` focuses the app and opens that section).
- **A table's call is a card, not a toast (2026-10-23, the owner: "a proper notification with the detail").** The
  `service_calls` INSERT looks up the table's name and zone (`tableOf`, cached) — the alert says *T2 wants the bill ·
  Main · asked 1:41 pm*, not "A table…". Every device that hears calls (Owner's phone, Till / waiters; not the Front desk
  station) shows `CallAlert` (`components/shell/CallAlert.tsx`): table, zone, time, minutes waiting, **Later** (hides it
  here) and **On my way** (`answerCall` → `service_call_done` for that table, so the guest's tile turns *On the way*). The
  row's UPDATE to done takes the card off every other device. No backdrop — a waiter mid-order finishes first; bottom on
  a phone above the tab bar, top-right from `sm` at 104px (clear of the top bar); three at most, then "+n more on
  Orders". The phone buzzes (`lib/buzz.ts`). Its words are in the Tamil / Hindi dictionaries. `staffcall.mjs`, 22 checks
  (2026-10-23, against `next start`, signed in as manoooo's waiter): the card in ~0.3–0.5 s at 412 and 1440, naming
  table, zone and time; 44px buttons; On my way → done in the database in <0.4 s and the guest's `dine_call_status` says
  done; answered on another device → the card leaves in ~0.25 s; Later hides it and the call stays open on Orders; all
  five themes read (title ≥14:1, time line ≥6.5:1). A seeded staff login lands on /account/password once its temporary
  password is old — the probe opens the app's own grace window (`profiles.temp_access_until`) for 15 minutes and puts
  it back, never the password.
- **The bell** (`NotificationBell`) replaced the link to /kitchen. Its count is unread events + late
  KOTs; the panel lists late tickets first, then events; closing it any way marks them read. **Since 2026-11-16 it rings for real**
  (`.bell-key[data-ringing]`, design-system.md *The six touches*): a damped swing with two sound-wave arcs and a badge pop when a
  live event lands — on the provider's `arrived` count, not on `unread`, which also rises when the feed comes back from
  sessionStorage after paint; the panel's head carries an *n new* pill (`[data-bell-new]`). Its
  footer, *Sound & alerts*, opens the device settings as a sheet — so a waiter or cook without
  Settings can still choose their tone.
- **Settings are per machine** (`lib/notify.ts`, `localStorage["df-notify"]`): a station (Front desk ·
  Kitchen screen · Till / waiters · Owner's phone) sets the tone and which alerts; changing either
  makes it Custom. A device never set up guesses: phone → Owner's phone, otherwise a restaurant's
  till or a hotel's front desk. Six tones are synthesised with WebAudio (no files); a browser makes
  sound only after a gesture, so the provider arms `armAudioUnlock()` (`lib/notify.ts`): pointerup, touchend, click and keydown
  for the whole visit — **not pointerdown**, which a touch screen does not count as a gesture (that was why phones and iPads
  were silent, 2026-10-23). A tone asks for a `playback` audio session **only while it sounds** (`want("tone")` in
  `lib/audioSession.ts`) so an iPhone's silent switch does not mute it, and resumes any state that is not `running` (iOS
  leaves a context `interrupted`). **The lock screen (2026-12-25, the owner):** a locked iPhone showed "Control room ·
  DineFlow" as a player with a play button — the moment of silence played through an `<audio>` element on the first tap,
  and the `playback` session asked for on every tap, made the page a media player. Now every sound goes through
  `lib/audioSession.ts`: `want(who, kind)` / `want(who, null)`; nobody left → the session is `auto`, `mediaSession` is
  cleared and registered players (`onQuiet`; Madz's) suspend after 1.5 s; a hidden page lets go of all but `music` (the Staff
  corner's songs, whose lock-screen controls are wanted). The silent `<audio>` is played only where `navigator.audioSession`
  does not exist (iOS before 16.4) and is emptied once played. Madz's voice and ears ask the same way (`route()` in
  `lib/madz/sound.ts`), and the ears let the microphone go when the page is hidden.
  On iPhone, system notifications need the Home Screen app. Nothing here is Web Push — a closed app
  hears nothing.
- **The phone wordmark** "DineFlow" in the top bar is a link to `/dashboard`, like the sidebar's
  logo; the layout sends a role without the control room to its first section.
- **"My attendance"** sits above *Install the app* in the sidebar's foot, and above Master control in the More sheet, only when
  the owner has turned on Fingerprint or Selfie (`attend` from `app/(app)/layout.tsx`, never while
  Master control is acting). `/attendance` is not a module in `ROUTE_MODULE`, so every role can open it.
- **"Insights & control"** is a fifth group in the sidebar and the More sheet (`FRESH` in `sections.ts`): Intelligence,
  Cash & controls, Audit trail. They are **not modules** — no `ROUTE_MODULE` entry, no `role_modules`
  row, no tick in Staff → Access. `FRESH[].roles` decides who sees the link; each page redirects the
  rest (`/dashboard?locked=…`) and its RPCs check the role again. See
  [controls-and-intelligence.md](controls-and-intelligence.md).
- **The control links follow the job (2026-10-20 — the owner: "the menu shows only what each job and position needs;
  the internal controls follow the job too").** A `FRESH` row may name the teams it is for (`depts`); then the owner, a
  manager, a supervisor with no team (who runs the whole floor, as on Work) and the people of those teams see it, plus
  any job in `anyDept`. The person's team is `deptOf(role, department, position)` — the one set on them, else their
  position's (`POSITIONS[].dept`), else their role's (the database's `_my_dept()` rule) — worked out once in the
  layout and handed to the sidebar, the phone bar and Ctrl/⌘ K. Now: **Intelligence, Audit trail, Outlets** — owner and
  managers (supervisors lost them); **Cash & controls, Expenses** — owner, manager, and the supervisors and cashiers of
  the money teams (service, front office, finance, management): not a kitchen or engineering supervisor;
  **Cleaning** — the service and housekeeping teams and the front desk: not a chef, a guard, a gardener, a bellboy;
  Payroll and Work records unchanged; Checklists and Work everyone's. **Each page asks the same question**
  (`seesFresh(key, role, dept)`): `/controls` and `/expenses` → `/dashboard?locked=…`, `/cleaning` → `/work` (open to
  everyone, so no loop), `/intelligence`, `/audit` and `/chain` check owner/manager. The RPCs and RLS behind them are
  unchanged (the audit trail's policy still lets a supervisor read through the API; the screen is no longer theirs).
  The modules a job opens by default narrowed too (0126; [staff-and-labour.md](staff-and-labour.md)). Tests: five in
  `lib/positions.test.ts`; the matrix of every role and the main positions before/after is in the 2026-10-20 session
  report (`m126/before.txt`, `after.txt` in the scratchpad).

- **Flap numbers (2026-10-20)** — design-system.md, *Flap numbers*. The More sheet's Help count is a mini flap tile; tab-bar counts (`[data-tab-count]`) and the bell's count (`[data-bell-count]`) stay red pills — a flap is unreadable at badge size.

- **(Partly superseded 2026-11-25 by *Three platforms only*, below: the device's own way is unchanged, but every
  install screen now also lists the other two platforms.)** **One install option per device (2026-10-20 — the owner: "proper install option for all devices, don't show
  unwanted install options").** `installPlanFor(env, state, files)` in `lib/install.ts` (7 tests) decides the ONE way,
  and every surface draws only it — the top bar's icon (`InstallButton`), the sign-in row (`InstallRow`), the install
  sheet, Settings → Install on this device (`InstallApp`) and /get:

  | Device | Shows |
  | --- | --- |
  | running as the app (any display-mode, iOS standalone, DineFlow's Android app — referrer `android-app://cloud.dineflow.app`, kept for the visit in sessionStorage `df-shell` — or the Windows app — UA `Electron/` / `DineFlowDesktop/`) | nothing; Settings says "installed" and keeps one row to /get |
  | installed from this browser before | "Installed — open it from its icon" (+ "Install again") |
  | Android, .apk available | "Download for Android (.apk)" only — not the browser's install as well |
  | Windows, .exe available | "Download for Windows (.exe)" only |
  | Android / Windows, no file yet | the browser's install (one tap, or the menu's taps, or one tap to Chrome / Edge) |
  | iPhone / iPad (iPadOS as a Mac with touch points) | Share → Add to Home Screen, drawn — never a file |
  | Mac, Linux, Chromebook | the browser's install (prompt, Chrome/Edge's address-bar icon, Safari → Add to Dock) — never a file |

  Other devices are ONE compact row, "Install on another device → /get" (`[data-install-other]`); the old list of
  both files under every panel (`DownloadFiles`) is gone. `offersInstall()` hides the top-bar icon and the sign-in row
  once installed, and on a computer whose browser cannot install (Firefox, unknown). A one-tap browser prompt runs from
  the icon only when the browser's install IS the device's way; with a file, the icon opens the sheet. Hooks:
  `data-install-plan=<android|windows|ios|desktop|installed>` and `data-install-primary=<apk|exe|browser|installed|installed-here>`
  on the panel root (`data-steps` keeps the browser plan). The Windows app adds ` DineFlowDesktop/<version>` to its user
  agent (`apps/desktop/main.cjs`) — in the next .exe build; until then `Electron/` does the same job.

- **The menu's headings, rearranged (2026-10-21, the owner: "rearrange every menu under a heading that suits it").** The
  groups are one list, `MENU_GROUPS` / `menuGroups(rows, lead)` in `sections.ts`, used by the sidebar and the phone's
  More sheet alike (each had its own lists before). *Dining* had held eleven unrelated rows, *Manage* and *Insights &
  control* a mix of money, people and reports. Now, in order: (no heading) My day / Control room · Tomorrow · Scan —
  **Rooms & stays** (hotel, resort) Front desk · Rooms · Housekeeping · Guests · Facilities — **Guests & tables**
  Reservations · Pulse · Join by QR · Customers — **Orders & kitchen** Orders · Online orders · Kitchen · Order board ·
  Billing — **Menu & stock** Menu · Pantry — **Team & work** Staff · Checklists · Cleaning · Work · Work records · Labour ·
  Payroll — **Money** Invoices · Expenses · Cash & controls · Tax & GST — **Reports & insights** Reports · Intelligence ·
  Audit trail — **Business & growth** Outlets · Channels · Proof of business · Neighbours — then the last group as before
  (Settings, My profile / Settings, Staff feedback / Feedback & complaints, Help & support). Who sees a row is unchanged
  (`modulesFor`, `freshFor`); an empty group is left out; a row no group names lands in a last *More* group so a new
  section is never lost. `ITEMS`' order is untouched — the phone bar still fills from it. The hairline count above is
  now one per group shown (eight for a restaurant owner, nine for a hotel or resort). `lib/menu-groups.test.ts`: every
  row a person may open appears exactly once, for seven roles × three property kinds. shots44.

- **The phone bar, sample 2 "Lift" (2026-10-21 — five samples, `barsamples.mjs`; a mix of "Lift" with a centre + and Quick
  actions was built, shown and dropped by the owner the same day).** The open tab's icon lifts out of the bar in a green
  50px circle ringed 5px in the page colour (a notch), its label green under it (`.tabbar-lift` pops it into place; off
  under reduced motion); the others are icon over label. The bar is rounded (`border-radius: 12px` — 24px at first, then 8, then the owner settled on 12, a hairline all
  round) and stands **3px off the foot** and **2.5px in from each side** (`bottom-[3px] left-[2.5px] right-[2.5px]` on the nav; `--tabbar` adds the 3px, so every bottom offset
  still clears it). Four tabs and More, pins up to four, as before. shots47: 4 of 4 (412 / 360, dark and paper — the
  bar's foot 3px above the screen's, 12px corners, no +).

### Web Push — notifications when the app is closed (0239, 2026-12-17)

**Files** `lib/webpush.ts` (VAPID + the push request) · `lib/pushEvents.ts` (who hears what, the events) · `lib/pushApi.ts` ·
`app/api/push/{config,subscribe,unsubscribe,muted,latest,test,event}` · `lib/pushClient.ts` · `components/shell/PushSwitch.tsx` ·
`public/sw.js` (v28: `push`, `notificationclick`, `pushsubscriptionchange`) · `scripts/vapid-keys.mjs` · tables `push_subscriptions`, `push_inbox`.

- **Off until two things are set on the server**: `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (`node scripts/vapid-keys.mjs` makes the pair
  and writes it to `apps/web/.env.local` without printing the private key; the **owner** adds both to Vercel → Environment
  Variables and redeploys) and `SUPABASE_SERVICE_ROLE_KEY` (already there). `GET /api/push/config` answers `{enabled}`; with it
  off the switch is not drawn anywhere, `sendPush` is a no-op, no route errors. `VAPID_SUBJECT` (optional) is the contact the push
  services may write to (default: the support mailbox). Rotating the keys makes every device switch on again.
- **The push has no payload** — nothing to encrypt (no library, `node:crypto` only): an ES256 JWT (`aud` = the push service's origin,
  `exp` 11 h ahead, `sub`) in `Authorization: vapid t=…, k=…`, `TTL`, `Urgency: high`, an empty body, 4 s timeout. The service worker
  wakes and asks `POST /api/push/latest {endpoint}` — **as the signed-in person, cookies included** — and `push_take` hands that
  *device's* waiting lines over once (newest five of the last half hour). Failure or nothing waiting → "DineFlow — something new",
  which opens the app. A DineFlow window open **and in front** suppresses the system notification (the page's own alert has told
  them) — except on iPhone/iPad, where a push that shows nothing counts against the site. The notification's `tag` is the bell's own
  `kind:id`, so a phone that heard it both ways shows it once. Tap: focus a window that is open, else open one; the address is
  always one of ours.
- **Which events** (decisions.md, 2026-12-17) are sent from the server code that creates them, after the write, in `after()`,
  never failing it: chat → `POST /api/push/event` (the browser writes chat by RPC; the server re-checks under the caller's RLS:
  theirs, under 5 min); storefront order and table booking → `app/dine/actions.ts`; partner order → the aggregator webhook; prepaid
  order → `prepaySettle`; room booking → `app/book/[slug]/actions.ts` `bookRoom` (the server makes the booking since 0231) and `/api/ota/sync`; **security alerts** are raised by
  database triggers (0203) with no server step, so `sweepSecurity()` reads the newest and pushes them — after a failed sign-in and
  from `/api/version` (every open screen asks every 5 min), at most once a minute per instance. **Known limit:** with every device of a
  property closed *and* no one signing in, a security alert waits for the next open screen.
- **Who hears it** is the bell's rule, on the server: `hears()` = `modulesFor(...)` → `kindsFor(...)` for each active person of the property
  (security: owner and managers only), so nobody is pushed about a screen they cannot open. A device that switched a kind off in
  *Alert me about* is not woken for it (`push_subscriptions.muted`, kept in step by `/api/push/muted`). Chain outlets: only the people
  whose profile is that outlet.
- **Exactly once**: `push_inbox` has one line per device per event (`unique (sub_id, dedupe)`); the upsert answers only the lines it
  inserted and only those devices are woken, so a retried webhook, a second tab or a repeated `/api/push/event` pushes nobody twice.
  A 404/410 from the push service deletes the subscription; eight failures in a row too. Backups never carry either table
  (`NEVER_EXPORTED`).
- **The switch** (`PushSwitch`, inside `NotificationSettings` — Settings → Notifications, My profile → This device, the bell's *Sound &
  alerts*): asks permission, subscribes with the public key, saves the device. States (`data-push-state`): `on`, `off`, `blocked` (allow
  it in the browser's site settings), `needs-install` (iPhone/iPad: add DineFlow to the Home Screen first, iOS 16.4+),
  `unsupported`; hidden when off on the server. *Send a test* (`data-push-test`, six a minute) pushes to the person's own devices.
- **Service-worker version**: `V` is **v28** (v27 was taken by the Staff corner the same day). The cache logic is unchanged, the file is not: browsers fetch the new worker (the file differs
  byte for byte), it `skipWaiting()`s and claims, and the *update available* banner keeps working because it compares the **build id**
  (`/api/version`), not the worker. Worker code runs only in production builds (`ServiceWorker.tsx`) — test push on `next start`.
- **Verify**: `lib/webpush.test.ts` (JWT signature checked with `node:crypto`, header format, 410 clean-up), `lib/pushEvents.test.ts`
  (who hears what), `lib/pushClient.test.ts` (the switch's states); `dry0239.mjs` 52 (the migration, in a rolled-back transaction).

## The sidebar's six looks and the fold (2026-10-23)

The owner: "a minimise for the left bar — icons only — and five or six designs to choose from, fitting every section and
every screen; the iPad keeps its own as its default; the phone is not touched". `lib/sidebar.ts` (3 tests in
`sidebar.test.ts`) holds the looks — **Classic** (`full`, 256px), **Compact** (212px, 36px rows), **Icons** (`rail`, 76px),
**Icons and words** (`dock`, 96px, a small word under each icon), **Floating** (248px on a rounded card 12px off the
edges) and **Floating icons** (`float-rail`). `html[data-sidebar]` carries the look; `SIDEBAR_BOOT` sets it in `<head>`
before the first paint (beside THEME_BOOT and LANG_BOOT): the device's choice (`localStorage df-sidebar`), else `rail`
under 1280 and `full` from 1280 — exactly the old split, so nothing moved for anyone who chooses nothing; the Sidebar keeps
that default in step on resize. globals.css (the sidebar block) draws every look from 768 up — **below 768 nothing
changes** (the bottom bar). The icon looks keep the ☰ drawer and the spacer. **The fold** (`[data-sb-fold]`, the foot of
the menu over the account card): an open look folds to its icon look (Floating to Floating icons), an icon look unfolds to
the one it came from (`df-sidebar-was`). **Menu style** — My profile → This device (`SidebarPicker`, six drawings, *As the
screen* to go back to the default; hidden on a phone). The menu row's word carries `.nav-label` (the dock shows it).

## The avatar opens the profile card (2026-10-23)

The owner: "a click on the profile first shows the name, the position, when they started here and the rest".
`components/shell/ProfileCard.tsx`: the top bar's avatar (`[data-my-profile]`, now a button) and the bottom bar's
(`[data-tab="me"]`) open a sheet before any page — the person in their colour, title and team, then joined (date and "2 yr 3
mth here"), access, staff code, reports to, phone, email (verified or not), the emergency contact, languages and their line
about themselves; **Edit my profile** (/me) and, for the owner, **Settings**. Read when it opens (`myCard` in me/actions.ts),
so no screen carries it. It went straight to Settings (or /me) before.
- **Short copy** (2026-10-23): the install sheet, Send install link and Menu style hints cut to a few words; the step-by-step install instructions (InstallPanel, IosGuide) are unchanged.

- **One profile circle on a phone, a slim Master bar** (2026-10-23, the owner: "why two profile icons — one is enough"):
  below md the top bar's circle (`[data-my-profile]`) is hidden — the bottom bar ends in the same circle, opening the same
  ProfileCard. `MasterBanner` under 640px is one pill-shaped line: "Master mode · <property>" and an **Exit** key (the
  long "viewing … as its owner", "real and logged" and "Back to Master control" from sm up; `.long` / `.short` in
  `MasterBanner.module.css`).

- **Menu style from the sidebar itself, and in Settings** (2026-10-23, the owner: "the sidebar designs are still not applied" —
  they were, locally, but never deployed; and the only way to choose was My profile). The foot now has the fold key and a
  **Menu style** key side by side (`.sb-tools`, `[data-sb-style]`; one over the other on the icon looks), which opens the six
  looks in a sheet (`SidebarPicker inSheet`); Settings → Appearance shows the picker too. The top bar hides its Ctrl K hint
  under 1024px, where the search line is short. sb74: 76/76 — six looks × 1920/1440/1194/834 × restaurant and resort, the
  default (icons under 1280, classic above), the fold both ways, the Menu style key, the phone untouched.

### Speed pass — 2026-10-23 (the owner: "the first load is too slow")

Measured first (`perf75.mjs` live and local, `qtime.mjs`, `explain.cjs`, `nav76.mjs`):
- **Live, a first visit to the control room: first paint 4.3 s.** The server began answering at 0.57 s but finished the
  page at 3.3 s (a fresh instance loading the route's code for the first time), and 371 kB of script came on top (react-dom
  53 kB, Next 46 kB, framer-motion 40 kB — the app's own share is small). The same screen warm: 0.5 s. Other screens cold
  0.8–2.0 s, warm 0.3–0.7 s.
- **Not the database:** `session_bundle` runs in 2.8 ms inside Postgres; each REST call is 80–190 ms from a desk in India,
  nearly all of it the trip, and Vercel (bom1) sits beside Supabase (ap-south-1). The control room's twelve reads together:
  ~240 ms.
- **Fixed — what is not the screen waits for it** (`lib/idle.ts`, `whenSettled(fn, after)`: after the load event and an
  idle moment): Assist's insights (2.5 s after the first screen, 0.9 s after later ones), `/api/download` (1.5 s), the
  support count (1.2 s), and the screen warm-up (3 s, was a fixed 1.5 s from mount). A first load went from ~50 requests to
  ~40, with no `/api/assist` or `/api/download` beside it. Screen to screen locally (frame-timed): median 303 ms.
- **Tried and taken out — a Suspense boundary round the page in the layout.** The shell painted sooner, but the screen
  itself arrived later on every route (the control room's LCP 0.76 → 2.9 s, Menu 0.49 → 2.6 s) and taps slowed to
  0.6–2.2 s. Same lesson as the loading.tsx above: **do not put a boundary round `{children}`.**
- **Left for the owner (outside the code):** make **dineflow.cloud** the primary domain in Vercel → Domains (every visit to
  the bare name is a 308 to www first: +0.2–0.4 s); confirm Fluid compute is on (Settings → Functions); a free uptime
  check on `https://www.dineflow.cloud/api/health?deep=1` every 5 minutes keeps an instance and its database path warm;
  the Supabase compute size (Micro) is the owner's call. pg_cron / pg_net are not installed and were not turned on.

- **The phone's top bar is the top of the screen** (2026-10-23, the owner on an iPhone: "the top bar and the start of the
  page are not visible properly"). Under 768px `.topbar` is one solid bar, square and edge to edge, pinned at 0 and padded
  by the safe area — the clock and battery sit on the bar's colour, never on the page; no glass (`!important` over
  `.material`), the same shape pinned or not. Master mode's band takes the safe area when it is above the bar. iPad and
  laptop keep the floating card. round79: 412 × four screens at rest and scrolled, a 47px emulated safe area, 834/1440 unchanged.
- **The language menu on a phone** opens as a full-width panel under the bar (`[data-lang-panel]`, fixed, 12px in) — anchored to
  the button's right edge it ran off the left of the screen.
- **The opening splash** (`lib/splash.ts` SPLASH_BOOT in <head>, the SPLASH block at the end of globals.css): only when
  DineFlow runs as an app (display-mode standalone/fullscreen, iOS `navigator.standalone`, the Android app's
  `android-app://` referrer), once per launch (sessionStorage `df-splash`). The logo scales in with a soft green glow and a
  widening ring, "DineFlow" rises under it; it leaves once the page has loaded and 1.1 s have passed (4 s at most), fading
  in 0.35 s. Drawn from pseudo-elements of <html> and <body> — nothing in React's tree. `?splash=1` shows it in a tab.
  The logo (16 kB) is fetched only when the splash shows.

- **The error card retries once by itself** (2026-10-24, the owner: "after login the app shows This screen did not load").
  The evening before, the shared database was overloaded by a full-app test run for a few minutes; every screen in that
  window fell to the card and stayed there. `ErrorRecovery` now reloads once after 1.5 s ("Reconnecting…",
  `[data-error-retrying]`), at most once a minute (sessionStorage `df-retried-after-error`); a second failure inside the
  minute shows the card, so a real bug cannot spin. A stale build still reloads at once, as before. **Lesson for testing:**
  dev and live share the database — never run parallel browser suites against it; one browser, paced.

- **Master mode on a phone: one head** (2026-10-24): `.app-head` wraps the band and the top bar; under 768px with the band in it,
  it is one solid sticky head from the very top (the band takes the safe area, the bar sits under it). Elsewhere it is
  `display: contents`.
- **The ready bubbles** (`components/shell/ReadyDock.tsx`, mounted for anyone with Orders): an amber parcel bubble for takeaway,
  delivery and online tickets that are Ready, a green bell for the dine-in tickets the person took (supervisors and up: all), each
  with a count and a soft ring, above Assist on the right; a tap lists them with **Handed over / Served** (`setKotStatus`). Read
  after the screen settles, then live on a `kots` channel and every minute; never on the kitchen's screens.
- **Assist is for the top three, and whoever is given it** (0138): owner, manager, supervisor, or `profiles.assist_access` (the
  owner or a manager switches it in Access). The layout leaves the button out and `/api/assist` (and `/act`) answer 403
  otherwise. **Drag the bubble onto the close mark** that appears at the foot of the screen to put it away on that device
  (`df-assist-hidden`); My profile → This device → Show Assist brings it back; ⌘J still opens the panel.
- **Launching is emerald, never black** (2026-10-24, the owner: "a black screen when the app opens again"). The phone's own
  launch screen comes first: `manifest.json` `background_color` is #0b4a35 (it was #17171c, the black), and the iPhone
  and iPad get launch images — `public/splash/<w>x<h>.png`, 19 sizes from the SE to the 16 Pro Max and the iPads, drawn
  by `pw/launch97.mjs`, linked from `LAUNCH_IMAGES` (lib/splash.ts) as `apple-touch-startup-image`. iOS reads them when
  the app is added to the home screen: **an app added before this keeps a black launch until it is removed and added
  again**. Then the service worker's launch loader if the page is slow (guest-facing.md), then the in-app splash — the
  same emerald, the logo (its own dark tile) in a spinning ring, "DineFlow" — which now leaves once the document is
  parsed and at least 0.6 s have passed (at most 3 s); it waited for every image and 1.1 s. `lib/splash.ts` is outside the
  translation check (its strings are media queries).
- **A menu row an owner-given grant opens** (0140, 2026-10-24): `Section.grant` — Connections (`/connections`, no module; under
  *Business & growth*) and Reports (a module *and* the grant). `rowsFor(mods, role, grants)` in sections.ts is the one filter
  for the sidebar, the phone bar, Go to and `G` + letter (`G X` → Connections); the layout gates the same two segments.
  `grants` ride with the session (`session_bundle`). See connections.md.

- **A locked device has no menu (0141, Display lock — [display-lock.md](display-lock.md)).** When the `df-lock` cookie holds a
  lock the property still allows, the `(app)` layout renders no Sidebar, TopBar (so no Back), BottomNav, Assist or `Keys`,
  wraps the page in `[data-lock-area]` and mounts `DisplayLock` (the guard, the *Locked* pill, the unlock); on a view lock the
  ReadyDock is left out too. The middleware's `lockRedirect` sends any other page back to the locked one. With no cookie the
  layout renders exactly as before. "Display lock" (`/lock`) is a "fresh" link for the owner and managers, under *Devices*.
- **The sidebar on a touch screen (2026-10-25 audit).** Menu rows (and My attendance) are 42px with a mouse and 44px under
  `pointer: coarse`; on the folded rail the fold key is 44 wide (40 with a mouse) and the account link at least 44 wide. Measured
  with real touch emulation (`mobile: true` + touch at 1194 and 834): nothing in the sidebar under 44. The top bar's Back is
  36px drawn with an invisible `::before` making the target 44 — a box-measuring probe reports 36; that is by design.
- **The installed iPad app sits under the status bar, not behind it (2026-10-25, the owner: "the time, day and date and the
  battery look collapsed over the top, and the bottom shows an empty band — iPad only").** Installed, iOS draws the page from
  the top of the screen under a see-through status bar (black-translucent, viewport-fit=cover), but 100dvh there is the screen
  less the status bar: the frame (100dvh from y = 0) put the clock and the battery over the card's top edge and the sidebar's
  first key, and ended a status bar short of the bottom — the dark page showed as a band. `SPLASH_BOOT` (lib/splash.ts) now
  sets `html[data-app]` before the first paint whenever DineFlow runs as an app, every launch. In the iPad frame block
  (globals.css, `any-pointer: coarse` and 768 up) `html[data-app]` pins `body .deck` from `--sat` (=
  `env(safe-area-inset-top)`) to the bottom of the screen (`position: fixed`), so the status bar sits on the frame's own
  colour; the card's minimum is `calc(100% - 23px)` of that frame (not dvh), the sidebar is 100% of it (the floating looks
  100% − 24px), the icon looks' open drawer runs from `--sat` to the bottom, the pinned top bar sticks at the frame's top
  (`top: 0`; its env() offset and `::before` band were for a frame that started under the clock), and Master control's
  `.admin-frame` is pinned the same way. A browser tab (no data-app) and a phone (under 768) are unchanged.
  Probe `pw/ipadapp143.mjs` (testing-and-gates.md).
- **A table's QR order rings like a call (2026-10-27, the owner: "notify the table section, orders and the kitchen").** For
  whoever hears table calls, an `online_orders` INSERT with a table and status new becomes a `CallAlert` card of kind
  `order` (violet, "T1 placed an order", items · total) with **Later** and **Accept · to kitchen** (`acceptOnline` — the KOT it
  makes rings the kitchen as every ticket does). It waits 1.5 s first and is dropped if the order was already accepted (a
  channel set to accept by itself) or refused; an UPDATE out of `new` takes the card off every device. Those staff no longer
  also get the *New online order* toast for it. The Calls setting's hint says so.
- **Call and table-order cards also from a read (2026-10-27, the owner: "a QR order placed — show it like the waiter's
  call").** Realtime rings a card only while the device listens; a phone asleep, on another app or still loading missed it.
  For whoever hears calls, `NotifierProvider` also reads the open `service_calls` of the last 30 minutes and the table orders
  nobody has accepted (online_orders status new, a table, last 3 hours): 2.5 s after opening, whenever the app comes back to
  the front, and every minute — that read is the truth, so a card answered or accepted on another device goes. *Later* or an
  answer keeps a card off this device for the visit (`sessionStorage` `df-call-gone`). A new card from the read buzzes.
- **The tap's wait is shown on the tap (2026-10-27).** `<NavProgress>` moved to `components/ui/Busy.tsx`: besides the top
  bar (which now also ends when a link's handler kept it from going — it used to sit at 94 % until the next screen), a tap
  that waits more than 300 ms gets a ring on the thing tapped — a tab, a menu row (at its end), a card, a button — and a
  floating ring at the top when that thing has gone (the More sheet closed). Still **no `loading.tsx`**. Background
  fetches (IntentPrefetch's `priority: "low"` warm-up, OfflineProvider's page warm-up) never ring. design-system.md has
  the rules.
- **A dropped request or an old tab no longer crashes the screen (2026-10-28, the owner's screenshot: "sometimes the app
  crashes — This screen did not load").** Reproduced (`crash150.mjs`, MODE=before): a server action that throws — the
  network dropped it (Safari "Load failed"), or the tab is older than the deploy ("Server Action … was not found on the
  server") — inside a transition goes to the nearest error boundary. For the guest table page (its slot read runs on
  opening) and for anything in the app's frame (the call cards, the ready bubbles, the display lock, the outlet switcher)
  that is the **root** boundary: the whole screen. The one quiet reload then met the same drop and the card stayed.
  Now: **`lib/reach.ts`** — `reach(() => action(…))` returns `{ error }` instead of throwing ("No connection — check the
  network and try again."; an old tab reloads once to the new build, at most every 30 s; Next's redirect/notFound signals
  pass through). Used by CallAlert, ReadyDock, DisplayLock, OutletSwitcher and the guest pages (StorefrontClient's slots,
  Place order and Reserve; TableCalls; TableOrders' poll; Discover; Track). A screen's own button with no guard still
  reaches `(app)/error.tsx` — and **`ErrorRecovery`** now sorts what it catches by the same tests: a network failure shows
  **Connection lost** (`[data-error-offline]`, *Try now*) and draws the same screen again by itself — `reset()`, not a
  reload — when the phone says it is online, or after 2, 4, 8, 15, then every 30 s (`sessionStorage df-net-retry`); an
  old tab is a stale build (caches cleared, reload); anything else as before, and the card now shows **Details:** — what the
  browser said (`[data-error-detail]`; a server failure keeps its Reference). New server calls on a guest page or in the
  frame: wrap them in `reach`.
- **Every group under a heading (2026-10-28, the owner: "align all menus with proper headings and proper separation" — the
  left sidebar).** The first group (My day / Control room · Tomorrow · Scan) is **Overview**, the last (Settings, profile,
  feedback, Help & support) **Account & help** — both had no title. The heading (`.nav-head`, `[data-nav-head]`, 11px bold
  uppercase at 58% white; royal: gold) carries the group's dividing line, the words then a hairline to the right edge; 20px
  above every group (14 on Compact), 8px to its first row; the words start where the rows' icons start (28px in on
  Classic, 24 Compact, 40 Floating). The icon looks hide the headings and keep the hairline under each group but the
  last. Sidebar only — the phone's More sheet is unchanged. `side150.mjs`.
- **The error card reports what broke (2026-10-29, 0149 — the owner's Stage 2 "error reporting", built in the app instead of
  an outside service).** `ErrorRecovery` sends `report_client_error(kind, path, name, message, digest, ua)` once a visit for
  the same error on the same page (`sessionStorage df-crash:…`), fire and forget; *crash* or *stale* (an old tab — an action
  or chunk this build does not know); never a network drop. Master control → Testing lists them (admin-and-membership.md).
### Speed pass — 2026-10-29 (the owner: "loading and opening speed is very, very important")

Measured first, live (dineflow.cloud, older code) and a local production build, on a fresh demo (`perf153.mjs`,
`signin153.mjs`, `tap153b.mjs`, `flood153.mjs`):
- **A tap is ~0.15 s to the new address and ~0.15–0.2 s more to stand still** when the screen was prefetched — timed inside
  the page (a capture listener on click, `history.pushState` patched). Playwright's own click adds ~0.5 s of actionability
  checks: **time taps from inside the page, never from the test's clock** (the first table read 0.7–1.6 s and was wrong). A
  screen not prefetched waits for its server render: Control room ~0.45–0.5 s; Menu once 2 s (Supabase Micro).
- **Sign-in → first screen live 2.0 s warm, 4.7 s cold.** The sign-in request itself is 1.6 s live — most of it Supabase's
  password check (slow on purpose) and the function waking.
- **The guest's QR menu cold: first paint ~2 s live; warm the whole HTML in ~0.5 s.** The difference is the function waking
  (a cold start), not the page.
- **Every page load fired ~20 screen requests at once** — Next's own prefetch of every `<Link>` on screen (the menu's ~11
  plus the page's), each a server render with database reads, and for these per-request screens they fetch nothing a tap
  can use (the loading.tsx note above). On a phone they competed with the screen being used; on the Micro database with
  everyone else.

Fixed:
- **The menu's links are `prefetch={false}`** (sidebar, phone bar, More sheet, logo, profile, attendance, Master control —
  `Nav.tsx`). IntentPrefetch already does the useful prefetch (a touch, a resting mouse, the idle warm-up of the main
  screens). Screen requests in the 6 s after the Control room loads: **20–22 → 12** (the 12: the warm-up and the page's own
  links). Taps still land from the prefetch cache. Requests in the first 1.5 s of a load: Control room 54 → 44, Orders 55 → 42,
  Billing 47 → 34, Kitchen 52 → 40. **Do not give the menu's links back their default prefetch.**
- **The guest page reads the kitchen's pace (`dine_busy`) beside the menu and slots**, not after them — one database trip
  fewer before anything shows.
- **Sign-in asks "is this the master?" beside working out the landing screen**, and the sign-in gate beside the temporary-
  password check — a trip fewer each.

Left for the owner, outside the code (each measured above): make **dineflow.cloud** the primary domain (Vercel → Domains) —
every visit to the bare name is still a 308 to www first, ~0.3 s; confirm **Fluid compute** is on (Settings → Functions); a free
**uptime ping** on `https://www.dineflow.cloud/api/health?deep=1` every 5 minutes keeps a function warm (cold starts are the
2–4.7 s first loads); the Supabase compute size (**Micro** — the 2 s Menu render, the rare slow sign-in).
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
## 2026-10-30 — the menu key, the profile, the boot guard (replaces the fold-key / Menu-style lines above)
- **☰ becomes ✕.** On the icon looks the menu key (`[data-menu-toggle]`, `aria-expanded`, 44×44) is three drawn lines; open, the
  outer two cross and the middle fades (still under reduced motion); a second tap, the scrim or Escape closes. **Open, the ✕
  moves to the end of the property row** (2026-10-30, the owner: "compact, perfect placing"): absolute at the aside's top right, a round
  glass key 40px (44 on touch), centred on the logo row, the name given `pr-14` so it never runs under it — the drawer's head is one
  line. Closed, ☰ stays at the rail's top as before. shots158 measures it (16px from the edge, centres equal). The open menu is
  the full list at full height, scrolling (shots157: 15 rows in view at 1194×834).
- **The fold key and the Menu style key left the menu foot** (both looks, open or folded; their `.sb-tools`/`.sb-fold` CSS is gone).
  Folding is now a **Collapse menu** switch under the six looks in `SidebarPicker` (`[data-sidebar-fold]`, same `toggleFold()` and
  `df-sidebar`/`df-sidebar-was`), in Settings → General → Appearance and in My profile → This device. There was never a shortcut.
- **Sign out in the profile sheet** (`[data-profile-signout]`, ProfileCard): a **round key in the profile card's head** (top right of
  the coloured band; 40px, 44 on touch; glass, red icon, solid red on hover — the owner: "icon based, in the header"); the same
  `POST /logout`; it asks first in the app's dialog. The foot is Edit my profile (full width) and, for the owner, Settings.
- **The yes/no dialog** (`components/ui/Confirm.tsx`, `ask()`, mounted once in the root layout as `<ConfirmHost/>`): a centred card
  over the blurred scrim, a toned icon tile, a 2–4 word question, one line, Cancel and the action (`[data-ask]`, `[data-ask-no]`,
  `[data-ask-yes]`). Escape / outside = No, Enter on the action = Yes, a destructive question focuses Cancel. **Every `confirm()`
  in the app is now `await ask({...})`** — 20 places plus the admin ones; none is left in app/, components/ or lib/. No host → the
  browser's box. shots157: no native dialog anywhere.
- **The bare "Application error" screen** (an iPhone, after a deploy). The crash log had nothing — it happened before any boundary.
  (1) `components/shell/staleBoot.ts`, first in `<head>`: a script or stylesheet under `/_next/static/` that fails to load, or a
  `ChunkLoadError` thrown or rejected, reloads the page once (sessionStorage `df-reloaded-after-stale-build`, 30 s, shared with the
  error card; storage blocked → never; never on /login or /logout). Needs the nonce if a `script-src` CSP comes. (2)
  `app/global-error.tsx` is plain markup with inline layout and tokens — no imports that can fail — and sorts errors like
  `ErrorRecovery` (old build → reload once; offline → "Connection lost"; else a quiet retry). (3) `components/shell/recover.ts` is
  shared by both: the crash report goes through the browser client, and when that client's own file cannot load (an old build) it
  posts straight to `report_client_error` (anon since 0149, `keepalive`). (4) The service worker (v20): a saved page is served offline
  only if every script and stylesheet it names is cached too, else the reconnect page; the new cache name clears older copies.

- **Room status (2026-10-30, 0157):** the Housekeeping row is *Room status*, the owner's, a manager's and a supervisor's
  (housekeeping.md). `NotifierProvider` takes `position` for the table-to-clean alert (cleaning.md).

## 2026-11-01 — the rail's head; the installed app's drawer; AutoAssign
- **The rail** (icon looks, closed): the group headings are hidden, so the 28px the menu kept under the property's tile read
  as a hole (the owner: "check that gap"). It is 12px and the hairline that ends every group (`nav::before`).
- **The open drawer in the installed iPad app** was only as tall as its head and foot (the property, one row, the profile),
  the menu squeezed out between them: `html[data-app]` gives it `height: auto` between `top: var(--sat)` and `bottom: 0`, and
  now `min-height: calc(100dvh - var(--sat))` so it can never collapse to its content.
- `components/shell/AutoAssign.tsx` (mounted in the layout) asks `clean_auto_assign()` once a minute — cleaning.md.

## 2026-11-02 — the installed iPad's foot band (launch loader, sign-in, app frame)
- **The owner's screenshots: a flat band, one status bar tall, at the foot of the launch loader and of the sign-in page.**
  Measured from them: the band is the page's base colour (#0e4a34 under the loader's gradient, the wall's navy under sign-in), 29pt
  tall. Installed with `black-translucent`, iOS lays the page out a status bar short: `innerHeight` and a fixed box's `bottom: 0`
  stop that far above the screen's foot. The 2026-10-25 frame (`inset: var(--sat) 0 0 0`) moved the top down but assumed
  `bottom: 0` was the foot.
- **lib/splash.ts** now measures it when `data-app` is set: the gap = the screen's height for the orientation − `innerHeight`, used
  only when it equals `env(safe-area-inset-top)` (±4px) — a browser tab, Split View or Stage Manager get 0 — written as
  `html{--sab-gap:Npx}` into `<style id="df-gap">` (not an inline style on <html>: React and the scroll lock own that), on launch,
  DOMContentLoaded, resize and turning. **globals.css** (the iPad frame block): `--sab = -gap`; the frame, the open drawer and
  `.admin-frame` reach down by it (`inset: var(--sat) 0 var(--sab) 0`); the in-app splash's backdrop too.
- **The service worker's launch loader** (`sw.js` boot page, v21): its `.sky` reaches 72px past the window's foot — pure
  decoration, harmless where there is no gap.
- **Not provable headless:** WebKit never matches `(any-pointer: coarse)` and has no status bar; shots163 lifts the shipped rules out
  of that media query, stands in a 24px bar and gap, and checks the frame runs 24 → 858 in an 834 window. Check on the iPad itself.

## 2026-11-03 — offline, Step 1: the outbox and the saved screens, fixed (the owner: "work perfectly offline; sync properly")
Measured first (live, a demo resort, `tap168.mjs`): taps 0.18–1.0 s warm (Dashboard 1.0 s, its server 0.43 s), sign-in 4.1 s, a reload
0.6–0.8 s; the live functions are `bom1`. The cheap speed wins were already in (IntentPrefetch, warm-up, CSS motion, bom1) — the rest
is the server round trip per tap, which only a device-first data layer removes (Step 2, agreed with the owner, with **provisional
offline bills numbered on sync**). Step 1:
- **Wi-Fi with no internet** counted as online, so screens took their online path and the send failed or threw (a crash card).
  `lib/offline/sync.ts`: `isNetworkError` (no answer at all — Chrome "Failed to fetch", Safari "Load failed", Firefox "NetworkError"),
  `markUnreachable` (the 15 s `/api/health` probe brings it back), and **`sendOrQueue(send, queue)`** — offline, or a send with no answer,
  queues and returns null; a refusal is still the screen's. Used by the till (place, Add items), Mark paid, the kitchen (bump, station
  lines, a dish, fire) and the stock count. `flush` stops at a network error (keeps the job's place, no backoff) and waits for the probe.
- **The till sends one `client_id`** with the live call and the queued copy, so a send whose answer was lost and then queued lands
  once; `addItems` forwards it to `order_add_items`. Saved offline, the till **stays put**, clears the ticket and says "Saved on this
  device · sends when online" (it pushed to `/orders?queued=1`, often not on the device).
- **`alreadyDone` narrowed** to duplicate key / already exists / already paid|settled|accepted|recorded: a bare /already/ deleted
  refusals that mean "not done" ("the bill for this table is already out").
- **The pill lists what is on the device** (`[data-offline-waiting]`, `[data-offline-job]`; `[data-offline-list]` opens it) — not only
  held jobs; offline it reads "Working offline · n saved here" in `--color-label` / `--color-on-label` (it was `bg-ink` + white,
  light on light in the dark themes).
- **The warm-up saves each screen's build files** (the `/_next/static` and `static/chunks` names in its HTML) — a screen never opened
  on the device had none and showed the reconnect page offline — and re-warms when the first screen's copy is gone (a worker update
  empties the cache) even inside the half hour.
- **sw.js v22**: a page with no copy of its exact address falls back to the copy of its path (`/orders/new?table=…&add=…` → the till),
  and copies are matched with `ignoreVary` (Next's `Vary: RSC, …` could keep a warm-up copy from matching a navigation).
- Kept on purpose: the sign-in screen still clears saved pages (`SignedOutCleanup` — a shared till must not leak the last shift).
- Pulse: `walkin_add` replays with `client_id` (0168, dineflow-55); the stock count sends `counted_at` (0169, inventory.md).
- Not yet (Step 2/3): screens read their data from the device; generate bill offline (provisional); tables, cleaning, housekeeping,
  front desk, attendance offline; queued orders drawn on the floor and the till's strip. *(2026-11-22: the queued orders on the
  floor and the provisional bill are done — next section.)*

## 2026-11-22 — offline, Step 2 (first half): one till keeps working — order, add dishes, bill, payment (the owner: "the application must work offline too")
Step 1 kept a write and sent it later, but the device could not *see* its own work: an order taken with no line was a count on
the pill, its table still read Free, it could not be added to and could not be billed until the line came back. Now:
- **`lib/offline/local.ts`** (pure, tested) turns the outbox into the floor's own shape. A queued `place_order` is an order with
  the id `local:<client_id>`; a queued add is more dishes on its order; a queued `bill_settle` takes the order off the floor.
  The till puts **`Job.show`** on what it queues (the dishes by name, at the price it showed, the dish's GST rate, where) —
  drawn, never sent. `useJobs()` keeps a screen current with the outbox.
- **Orders** (`OrdersClient`) draws `floorWith(serverOrders, jobs)`: the table is occupied in the "ordered" colour with an *On
  this device* pill (`[data-local-tag]`, `--color-label` / `--color-on-label`), totals include queued dishes, and an order paid
  on the device frees its table. With no line every order opens on **`/billing/local`** (`?c=` an order still here, `?o=` a
  server order) — `/orders/<id>` is one page per order and is never on the device. The floor as the server last gave it is kept
  in IndexedDB (`snap:floor`, `cache` store) for that screen and the till. The billing board's *Ready to bill* does the same.
- **`/billing/local`** (`app/(app)/billing/local`): one page for every order — the order is in the query and read in the browser,
  so the single copy the worker keeps (path fallback, v22) serves them all. `computeBill` on the device: GST per dish, the
  service-charge switch, a discount, split payments, cash keys and change. It is **provisional** — no bill number on the screen
  or the paper ("PROVISIONAL", "** OFFLINE COPY **", a footer saying the number comes on sync). No coupon, points, on-time
  promise or charge-to-room offline: each needs the server. Online, a server order's link goes to its live bill instead.
- **The till** reads its address after mount when it is the device's copy (the copy is drawn for no table): `?local=` adds to an
  order still on the device (strip: "Adding to this table's order"), and offline `?add=` / `?table=` / `?type=` are honoured
  from the floor copy. `menu_items.gst_rate` now rides in the till's menu read.
- **The outbox** (`sync.ts`): `place_order` with `add_to_client` and the new **`bill_settle`** hang on an order that has no id
  yet — `waitsOn()`; `flush` skips them while that order's own job is still in the store (not counted as a try), and `orderOf`
  finds the id by `orders.client_id` once it has landed. `bill_settle` = the server's `generate_bill` (so **the bill takes its
  number from the sequence on sync** — the owner's rule) then `settle_bill`, replay-safe at each step (a bill already there is
  used; a paid one ends the job). `fitPayments`: cash over the server's total is change; **short is never settled** — the bill
  stays unpaid and the job is held with "short by …" (`permanent` now includes it). No migration: orders.client_id is 0004.
  **Since 0238 (2026-12-17) the job fits to the bill's balance** (`balanceDue(total, payments)`): a bill part-paid at the
  counter meanwhile still settles, and short of the balance the job is held with "short by X — the bill came to T (P of it paid
  at the counter) when it synced; take the rest on the bill". **Never word a refusal "already paid"** — `alreadyDone` reads it
  as landed and deletes the job (the first wording did; `local.test.ts` caught it). A part payment itself is line-only (`lineOnly`,
  never queued). [billing-and-invoices.md](billing-and-invoices.md).
- **Wi-Fi with no internet, from the first paint**: a page the worker answers from its copy carries `Server-Timing: df-copy`
  (sw.js `kept`, **v23**); `startSync` reads it from the navigation timing and starts offline, instead of believing
  `navigator.onLine` until the first write failed (the floor then linked to pages that are not on the device).
- **The warm-up keeps a screen only when it is *whole*** (`OfflineProvider`): "warmed in the last half hour" was believed
  whenever the first screen had a copy at all — but the worker's own install keeps every screen's HTML with none of its build
  files. So on a device's first visit (the warm-up ran before the worker controlled the page, its fetches passed the worker by)
  and after **every worker update** (the cache is emptied) no screen opened offline for the next half hour unless someone had
  visited it. Found by `offline.mjs` on its first run: 30 of 30 files missing for `/orders`, `/orders/new`, `/billing/local`.
  Now each screen is checked the way sw.js `whole` checks it, a screen that is not whole is warmed whatever the clock says,
  nothing is warmed until the worker is in charge, and `controllerchange` warms at once.
- **The worker's install could never finish on HTTP/1.1** (the box, a self-hosted server, `next start`). A restaurant has no
  /rooms, /frontdesk or /housekeeping — they redirect, as / and /login do when signed in — and each such answer was dropped
  with its body unread. An unread body holds its connection, the browser allows six per host, and after five the rest of the
  list never got one: `installing` for minutes, 8 of 18 copies, the worker never in charge, **nothing kept at all**. Vercel's
  HTTP/2 hid it. `keep` now cancels a body it does not keep, and the install takes charge after 20 s with what it has.
- **A screen's own page script was never counted** — sw.js `whole` and the warm-up's `files()` matched
  `/_next/static/[^"'\s<>()\\]+`, and every staff screen's script is under `app/(app)/…`. A screen that had only been warmed,
  never opened, was judged whole and then died on its own script with no line (`ChunkLoadError` — exactly what v20 was written
  to stop). The pattern now allows a whole `(name)` segment; a path in `url(…)` or `a.js),(b.js` still does not run on.
- **`fromDeviceCopy()`** (sync.ts) is the test for "this page is the device's copy" — the till uses it, not `navigator.onLine`,
  to decide whether to read its table from the address (Wi-Fi with no internet reads online, and the till sent "Pick a table").
- **What this does not do** (say so when asked): two devices cannot see each other's work with no line — a waiter's phone and a
  kitchen screen need the server between them (the box, `docker-compose.box.yml`, is the answer for a site with poor internet);
  the kitchen screen does not draw this device's queued orders; a bill raised offline is dated when it syncs, so a sale at 23:55
  synced after midnight lands on the next business day; the hotel side (front desk, housekeeping, cleaning, attendance) is Step 3.
- Verify: `local.test.ts` (21); `offline.mjs` **35 passed · 0 failed** and `offline-look.mjs` **264 passed · 0 failed** on
  2026-11-22 against `next start` of a private build (testing-and-gates.md says what each checks). The first three runs of
  `offline.mjs` failed, and each failure was one of the three faults above — none of them was in the new code.

- **A second cron (2026-11-05, 0172):** `apps/web/vercel.json` also runs `/api/cron/backup` at `30 20 * * *` (02:00 IST). admin-and-membership.md → Data.


## 2026-11-10 — the speed check after the November add-ons (the owner: "will all this slow the app down?")
Measured on the live database inside rolled-back transactions (manoooo, 14 tables, 12 waiting): add a walk-in 14 → 17 ms, quote for
four 4 → 6 ms, the floor 5 → 6 ms with 0179 + 0180 — nothing a host would feel. Three things would have cost later, and are changed:
- **TVs called this app every few seconds, for ever** — now they read the database's API directly and slow to 15 s when empty
  (guest-facing.md, the TV bullet; `lib/screenFeed.ts`).
- **Seating a line of big parties re-read the floor for every guest** — 0180's fill reads it once; 541 ms → 12 ms an add on a
  74-table floor with 30 parties nothing fits (data-and-rls.md, 0180 → Speed).
- **The public menu page read the whole menu twice per visit** — once now, and kept 30 s for the visit without a table code
  (guest-facing.md; `lib/keepFor.ts`).
Still the owner's call, unchanged: the database is Supabase Micro; check the Vercel plan's function allowance and that Fluid
compute is on.

## 2026-11-25 — Three platforms only: Windows (.exe), Android (.apk), Apple (iPhone · iPad · Mac)
- **The owner: "only these three in the installation process — Windows .exe, Android .apk, Apple iPhone, iPad and Mac —
  the same in every install section, single install."** `InstallPanel` now draws, on every surface (the top bar's sheet,
  the sign-in row's sheet, Settings → Install on this device, /get): **this device's platform first and big** (the .exe,
  the .apk, or Apple's way), then **"Other devices" — the other two, one row each** (`[data-platforms]`,
  `[data-platform=windows|android|ios]`; the file is a one-click `<a download>` when it exists, else the one line that
  installs it from that device's browser). A Linux PC or Chromebook (`kind: desktop`) gets the three rows under
  "Choose your device" and no browser plan. The old compact "Install on another device → /get" row and /get's
  `OtherDevices` list are gone (the `others` prop with them); the sheet keeps "Send to another device → QR & link".
- **A Mac is Apple now:** `kindFor("mac")` is `ios` (it was `desktop`), so `data-install-plan="ios"` on a Mac. Its way is
  unchanged — Safari → Add to Dock, Chrome/Edge's install. `offersInstall` keeps the Mac rule (Firefox on a Mac: no icon).
- **Apple has no file.** iOS allows no install from a downloaded file; one tap on an iPhone/iPad needs the App Store (or
  TestFlight). `NEXT_PUBLIC_IOS_URL` (an https `apps.apple.com` / `testflight.apple.com` address only — `appStore()` in
  `lib/installers.ts`; optional `NEXT_PUBLIC_IOS_VERSION`) turns it on: `/api/download` answers `ios`, an iPhone or iPad gets
  primary `store` ("Get it on the App Store", `[data-app-store]`), every other device an App Store row. Unset — today —
  Apple devices get the drawn Share → Add to Home Screen (IosGuide), and others the line "Open …/get in Safari → Share →
  Add to Home Screen". The Mac keeps its browser's way even with the link.
- Tests: `install.test.ts` 18 (Mac is `ios`, Linux is `desktop`, the store case). Probe `install3.mjs` (session scratchpad):
  /get as Windows 1920/1440, Android 412, iPhone 412, iPad 834/1194, Mac 1440, Linux 1440 — own platform first, exactly the
  other platforms as rows, no overflow, rows ≥ 44px, no page errors — 64/64; `themes.mjs` all four themes; `sheet.mjs` the
  sign-in row's sheet on Android, iPhone and Windows 1194.

## 2026-11-26 — the pinned top bar is the card's top edge (from 768px)
- **The owner (Ember, on a computer): "when scrolling, that corner does not look good".** Pinned, the bar jumped to the screen's
  very top, square, from the sidebar's edge past the card to the screen's right — while the sidebar stays pinned 10px down
  with round corners and the card (`main.deck-card`, `md:my-3 md:mr-3`) sits 12px in on the frame's dark colour. Measured:
  bar top 0 / sidebar top 10 / bar right 1920 against a card ending at 1908. The two met in a hard, uneven corner.
- **Now** (end of globals.css, `html:not([data-app])`, from 768px): pinned, the bar sits `--tb-pin` (12px) down — where the card's
  top edge was — the card's width exactly (`margin-right: -var(--bx)`, no longer `--br`), round top corners
  (`--radius-xl`), and the frame's colour (`--deck-bg`: #0a0a0d; royal #14213d; ember #0a0a0c — set on `.deck`) above it
  (`::before`) and outside its corners (`::after`, two radial gradients), so the page scrolling up never shows there. At rest
  it is the floating card, as before. Phones (< 768) keep the solid app bar; the installed app keeps `html[data-app]`'s rules.
- **The till** measured the bar as pinned at 0 (`bar.offsetHeight + 12`); PosClient now adds `--tb-pin` read from the bar, so the
  rail and the dish column's sticky rows stay 12px under it (measured: gap 12 at 1920 / 1440 / 1194, ember and paper).
- Probes: `topbar-scroll.mjs` (four themes × 1920 / 1440 / 1194 / 834 / 412, at rest and scrolled: bar top 12, bar right = card
  right, round top corners; 412 unchanged at 0, square), `till-scroll.mjs` (the till's gap).

## 2026-11-26 — Windows: the Microsoft Store before the .exe
- The owner: "'Windows protected your PC' must not show". The .exe is unsigned, and a certificate no longer removes
  SmartScreen at once (EV lost that in 2024; Azure Artifact Signing is not offered in India) — the Store does. With
  `NEXT_PUBLIC_MSSTORE_ID` set (`msStore()` in lib/installers.ts — a 12-character id or nothing; `installers.test.ts` 2),
  `/api/download` answers `msstore`, `installPlanFor` gives a Windows PC primary `msstore` before `exe` (install.test.ts),
  and InstallPanel draws **Get it from Microsoft Store** (`[data-ms-store]`, `msStoreHref` → `ms-windows-store://pdp/?ProductId=…&mode=mini`,
  the Store app's install window); other devices' Windows row links to apps.microsoft.com/detail/<id>. Unset — today — the .exe stays.
  The package: `apps/desktop` → `npm run dist:store` (docs/install-builds.md). Probe `msstore-get.mjs` 17 (a stand-in id).
- **2026-12-02 — the browser's warning, said under the .exe** (the owner's screenshot: Chrome, *"This file isn't commonly
  downloaded and it may be dangerous"* · Delete from history / Download suspicious file). Before SmartScreen, Chrome and
  Edge stop an unsigned installer few people have downloaded; no header or setting removes it — the Store does. Until
  then, when this device's own way is the .exe (`primary === "exe"`), InstallPanel says under the button what to click
  (`[data-exe-warning]`): Chrome *Download suspicious file*, Edge ⋯ (a glyph, never the text) → *Keep* → *Keep anyway*.
  The button's own line still covers SmartScreen (*Warned? More info → Run anyway*). With the Store id set the hint goes
  with the .exe. Probe `exewarn.mjs` (scratchpad, `next start`): /get as Windows Chrome × four themes × five widths —
  primary exe, the hint present and inside the screen, its glyph an svg, the button ≥ 44px, no overflow, no page error;
  Android and iPhone show no hint — 162/162.

## 2026-11-27 — "Update available": what changed, then Update
- **Since 2026-11-30 a version reaches this banner only from Master control → Updates** — sent *staged* by `scripts/release.mjs`,
  put live by *Back up and update* after a checked data backup, and taken back for every device by *Revert*
  (admin-and-membership.md, *Updates*). The banner itself is unchanged: Update, Later, What's new.
- The owner: "after we change something, an installed app must show update available; the client taps Update, sees what
  changed, and it updates properly." Every app (Windows, Android, a Home Screen app, a browser) opens the live site, so a
  deploy IS the update — the screen just did not know. Now `next.config.ts` stamps each build (`NEXT_PUBLIC_BUILD_ID` = Vercel's
  deployment id, else the build time; `NEXT_PUBLIC_BUILT_AT`), inlined into the browser's code, and `/api/version` answers with
  the id now serving. `components/shell/UpdateNotice.tsx`, mounted under the top bar (`(app)/layout.tsx`, not on a locked device)
  and at the top of Master control's `<main>`, asks 10 s after a screen opens, every 5 min, on coming back to the front and on
  `online` (and on the `df-check-update` event — probes use it).
- **A new build:** a banner in the page flow (not floating — the toasts, the offline pill, ReadyDock and Assist already hold the
  corners): "New version ready · N changes" — **What's new** (a Sheet: Master control's notes published after this screen's
  build, `notesSince`) — **Update** — ✕ Later (sessionStorage `df-update-later` = that build, for the visit). Update: *Saving your
  work* (`flush()` of the offline outbox, up to 10 s — what is left stays in IndexedDB and goes after), *Getting the new version*
  (`registration.update()`, wait for the new worker, ≤ 15 s), *Restarting* (localStorage `df-updated` = the build it left, then
  `location.reload()`). The next page shows "Updated — you have the latest DineFlow" with the same notes, once, for 30 s —
  only after the notes have loaded (it changed its line under the reader before), and not if the reload landed on the same build.
- **A newer app file** (App files' current .exe / .apk vs the app's own version — `appUpdate()` in `lib/appUpdate.ts`): "New
  Windows app 1.2.0 · You have 1.1.0" → a Sheet with that file's notes, three steps and **Download** (Windows: `target=_blank`, so
  the app hands the link to the real browser, which saves it; Android: `download`). The Windows app names its version in its user
  agent (`DineFlowDesktop/x`; `Electron/` alone = 1.1.0); the Android app in the fragment of its launch address,
  `#app=android-<versionName>` (made in `apps/android-app/app/build.gradle` — a fragment survives the redirect to /login or /home),
  caught by `INSTALL_CAPTURE` into sessionStorage `df-shell-app` and taken off the address; untagged = 1.0.1. With DineFlow on the
  Microsoft Store (`NEXT_PUBLIC_MSSTORE_ID`) Windows gets no download banner — the Store updates it.
- Hooks: `[data-update-banner=site|app|updated]`, `[data-update-whatsnew]`, `[data-update-go]`, `[data-update-sheet]`,
  `[data-update-now]`, `[data-update-later]`, `[data-update-step]`, `[data-update-download]`, `[data-update-notes]`. Pure logic +
  `appUpdate.test.ts` (13). Probe `update-ui.mjs` 45: same build → nothing; a faked new build → banner, What's new, Later for the
  visit, Update's steps and reload, "Updated" with the notes; 5 widths and 4 themes; Windows 1.0.0 and Android 1.0.1 against newer
  files; the Store case; App files → What's new publish / preview / remove.
- **Lesson:** never `await ask()` inside `startTransition` — a transition holds every update until it ends, so the yes/no never
  shows and the action waits for it for ever. Ask first, then start the transition (App files → What's new → Remove).

## 2026-11-27 — The keyboard on almost every section, and the F-keys
- The owner: "keyboard keys and shortcuts on almost all sections, perfect and proper" — chosen: the letters as they were,
  every list, and the F-keys of Indian billing software. Still one listener (`Keys.tsx`) and one table (`keymap.ts`).
- **F-keys** work from inside a field (they type nothing) but never over a dialog: **F1** the keys (as `?`), **F2** new order,
  **F3** this screen's search (`search`, else any `main` search/find box), **F4** the guest (`[data-kbd-customer]`, the till's
  `button[data-guest]`, the bill's Guest toggle), **F6** Manual bill (only with manual billing for this person), **F7** the till's
  Custom item (the till's own listener), **F8** take payment (`[data-kbd-pay]`, else `[data-kbd-fullcash]` — full cash, then F8
  again marks paid), **F9** print (`[data-kbd-print]`), **F10** the main button (= Ctrl Enter; the till and the manual bill keep
  their own). F1 and F3 are always kept from the browser (its help, its find).
- **A** presses the screen's Add / New (`add` in SCREENS — a button, or a field that gets the cursor — else `main [data-kbd-new]`);
  **Ctrl Enter / F10** press `[data-kbd-primary]`, else the screen's `save`; **/** focuses `search` or any search box; **Esc** with
  nothing highlighted goes from a detail page to its list (`BACK`: an order, a bill, a folio, night audit, an invoice, a help
  request, Leaks, Payouts, a settings sub-page — never the till or the manual bill, where Esc belongs to the form).
- **Enter is strict now:** a screen's `open` that is not inside the item presses nothing (it used to fall through to the item's
  first button), and `noOpen` screens (Expenses, Audit, Labour, Payroll, Room status, Tax, Cash & controls, Intelligence, Work
  records) press nothing — the only button on those rows is a void or a strike.
- **Lists added** (`items`): Tables, Invoices (cards and the table), Front desk, Rooms, Room status, Guests, Facilities
  (`[data-facility]`, Enter = Book), Staff (cards + grid, Enter = Access), Labour (`[data-labourer]`), Payroll, Work and Cleaning
  (Enter = Take / Finish), Work records, Checklists, My day, Feedback, Help, Expenses, Cash & controls, Audit, Intelligence, Tax,
  Outlets, Channels, Connections (Enter = Edit), File Manager (Enter = open). Hooks added for A: `data-kbd-new` on Rooms' + Room,
  Channels' Add channel / Add OTA, Labour's + Labourer, Tax's Add a document; `data-kbd-save` on Settings' Save changes.
- **G letters** come from the person's own menu now (`rowsFor` / `freshFor` / `endFor` + New order and Tables with Orders), not
  a module list of their own: new are **Q** Tables, **V** Invoices, **Y** Front desk, **Z** Room status, **U** Guests,
  **E** Expenses, **A** Staff, **W** Work, **J** Checklists. Ctrl K lists *Manual bill* (F6) when it is on. The `?` sheet has
  *Billing keys* (only the ones that do something here) and *Everywhere* gained A, /, Ctrl Enter.
- Probe `manual-ui.mjs` (testing-and-gates.md): F1/F2/F3/F4/F6/F7/F8/F10, Esc back, G E, G A, G Y, A, /, ↓ on Staff, Tables,
  Rooms, Enter-does-nothing on Audit, a resort's Front desk → folio → Esc.

## 2026-11-27 — Offline: the Manual bill and the daily writes (0199)
- The owner: "manual billing must work offline; everything done offline kept on the device and, once online, updated correctly
  with no mistakes — and mostly the whole application offline." Six more writes go through the outbox (`lib/offline/sync.ts`):
  `manual_order`, `cash_move`, `expense_add`, `room_condition`, `clean_take`, `clean_done` (JobKind in `db.ts`). The screens call
  `lib/offline/daily.ts` (`takeJobAnywhere`, `finishJobAnywhere`, `setConditionAnywhere`, `cashMoveAnywhere`, `addExpenseAnywhere`):
  the server action when the line is up, else the outbox — same answer shape, `{ ok, queued: true }` when kept on the device.
- **Once, and when it happened.** Every queued write carries a client id made on the device (cash and expenses send it online
  too, so a send whose answer was lost and is then queued still lands once) and the moment it was done (`at` / `placed_at`,
  believed by the server only with the id, in the past, within 3 days — `_offline_at`). A room change sent late loses to a newer
  one made elsewhere (`set_room_condition` answers `newer`). `alreadyDone` gained *already done* (a job finished twice is finished);
  `permanent` gained *already on it / is given to / another team / another department / manual billing is off / only the owner /
  cannot* — someone else's job, a switch turned off, a role: held for a person at once, never retried blindly, never dropped.
- **The Manual bill offline**: Make bill → `sendOrQueue(manualOrder, enqueue("manual_order", …, show))` → `/billing/local?c=<id>`
  (the provisional bill, payment → `bill_settle`, which waits for its order: `makesOrder` counts a `manual_order` as an order).
  `localOrders` draws a manual_order job as an order of its own with its lines *served* (no kitchen). The bill is numbered when it
  syncs (the owner's rule since 2026-11-22: GST wants an unbroken run); the order and its lines are dated when typed.
- **Kept on the device** (`OFFLINE_SCREENS`, sw.js `SHELL`, **v24**): `/billing/manual`, `/cleaning`, `/work`, `/expenses`,
  `/controls` added. The last four open by role, not module (`BY_ROLE`); a role that cannot open one gets a redirect, which is
  never kept. Room status: the `x min ago` texts carry `suppressHydrationWarning` — a page opened from the device copy was drawn
  earlier and React threw it away (#418) — the till's rule.
- **A live screen no longer reloads itself offline** (`lib/useLive.ts`, found by offline199 — two reloads in 66 s on Room status):
  its minute timer called `router.refresh()`, which with no line makes Next fall back to a whole-page load from the device copy,
  losing anything half-typed. It refreshes only while `isOnline()` (sync.ts: the browser's word and no unanswered send), and
  once on the `online` event. Room status's task row `x min ago` joined the `suppressHydrationWarning` texts.
- **Still needs the line** (say so when asked): attendance (on purpose), the front desk (check-in / check-out / folio), reservations,
  menu / staff / settings edits, reports, a coupon or points on an offline bill, and the kitchen screen showing another device's
  offline orders (two devices with no line cannot see each other — the box is the answer). A queued write does not redraw the
  list it belongs to until it lands (the toast says *saved on this device*; the shell's pill counts it).
- **Since 2026-12-12 (0228, B6b)** the front desk is kept too: check-in, a folio line, check-out with its payment and a new
  booking (`lib/offline/desk.ts`; jobs `check_in`, `folio_charge`, `check_out`, `booking_new`) — front-desk.md.
- **Since 2026-12-17 (0240)** a badge punch, table bookings and a front-desk room move are kept too — the section at the end.
- Checked: `dry199.mjs` 31; `local.test.ts` + `outbox.test.ts` (+5: a Manual bill as a local order, its bill after it, *already
  done* dropped, *already on it* and *manual billing is off* held); `offline199.mjs` 19 in a real browser with the line cut.

## 2026-11-29 — The script policy: a nonce per request (CSP `script-src`)
- The review's last open item. `middleware.ts` makes a nonce per request (`btoa(crypto.randomUUID())`) and sends
  `script-src 'self' 'nonce-…' 'strict-dynamic' https: 'unsafe-inline'` (+ `'unsafe-eval'` in development only) with
  `frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:` on the response, and
  puts the same policy on the **request** (`content-security-policy`) and the nonce in `x-nonce`: Next reads the request header
  and stamps the nonce on its own scripts; the root layout (`await headers()`) puts it on its six inline boots (STALE, THEME,
  LANG, SIDEBAR, SPLASH, INSTALL_CAPTURE); `SiteView` on its speculation rules. `'strict-dynamic'` lets those load the rest
  (chunks, Razorpay's checkout.js — both are injected by our own code). 'self' / https: / 'unsafe-inline' are only for browsers
  too old to know nonces. JSON-LD blocks are data and need nothing. The old function is now `gate()`; `middleware()` wraps it.
- **The dev "1 Issue" is gone (2026-12-12).** The browser hides a script's `nonce` once the page loads (`getAttribute` gives ""),
  so React reported a hydration mismatch on the six boots on every page — the red *1 Issue* badge of `next dev` (production does
  not report attribute mismatches). Each nonce script now has `suppressHydrationWarning` (that element only; the html element
  already had it). Probe: /login, /dashboard, /billing on a fresh dev server — 0 console errors, no issues badge. A stale dev
  compile can keep showing it on a route compiled before the change: restart `next dev`.
- **Every page is drawn per request** — the price of a nonce. `/blog/[slug]`, `/for/[kind]` and `/book/[slug]` are
  `force-dynamic` (their prebuilt / 60 s copies would carry a stale nonce); only robots.txt and the sitemaps are built ahead.
  The service worker keeps a page **with its headers** (`kept()` copies them), so an offline copy's nonce matches its policy.
- **2026-12-03 — the root layout says so itself: `export const dynamic = "force-dynamic"` (app/layout.tsx).** Without it
  `next build` still tried to pre-render every page that did not declare itself dynamic (`/_not-found`, `/membership`,
  `/orders/phone`…), met `headers()` in the layout and abandoned the page half-way — and that bail-out failed **at random**
  inside Next's own code: `TypeError: P is not a function` / `T is not a function`, a different page each time. A clean copy of
  the same commit passed and failed by turns (≈ 1 build in 3; also with one page at a time — `cpus: 1,
  staticGenerationMaxConcurrency: 1` — so not a race between workers), and a `vercel --prod` on 2026-12-03 failed on it. With
  the line: **6 of 6** builds in a row passed, faster (83–129 s), and `.next/prerender-manifest.json` lists only `/robots.txt`,
  `/sitemap.xml`, `/site/sitemap.xml` — route handlers with their own config, not drawn by the layout. Nothing served changed:
  no page could be made at build time anyway. **A page added later needs no `dynamic` export of its own.**
- **A print window prints from the page that opened it** (`lib/print/transport.ts`, Pulse's queue QR, Settings → Screens'
  feedback QR): an about:blank window takes its opener's policy, so its own `<script>onload=print()</script>` would no longer
  run. **Never write a `<script>` into a window or an HTML string again — and never an inline `on…=` attribute.**
- Removed with it: `app/site/zz-probe/*` and `app/pay/zz-card/page.tsx` — probe fixtures ("deleted before commit") that
  had been committed in 48da162 and were live (`/site/zz-probe` answered 200 with a made-up property); and the
  `.next-dev-14/types` include a private dev build had left in `tsconfig.json` (305421a), which broke the build once its folder
  was gone. Probe: `csp.mjs` (testing-and-gates.md).
- **2026-12-01 — `Cross-Origin-Opener-Policy: same-origin-allow-popups`** (next.config.ts, every response; the 19-point
  security check, docs/security.md). A page another site opens in a new tab gets no `window.opener` back into DineFlow;
  DineFlow keeps its handle to the windows it opens itself — checked in Chrome against `next start`: a print window opened
  from /login is written into and shows the bill. `same-origin` (without allow-popups) would cut the print windows and a
  payment popup off — do not tighten it.

## 2026-12-01 — A screen open across a deploy never reloads under someone's work (`lib/buildGate.ts`)
- **The owner:** "staff working — an order, a room booking — and suddenly the screen goes loading". **Cause:** every live
  screen re-reads itself with `router.refresh()` (useLive on a change, on its timer, when the tab returns; the order screen;
  IntentPrefetch's freshen-on-arrival; the folio's late-fee clock). After a deploy the tab is the old build and the refresh's
  answer the new one; Next answers a build mismatch with a whole-page load (`router-reducer/fetch-server-response.js`:
  `getAppBuildId() !== response.b` → `doMpaNavigation`). The crash log had one live case (a supervisor on /menu, 12 min
  after the 2026-12-01 deploy). An action sent from the old tab fails too ("Server Action … not found") and `reach()` reloads.
- **Now:** all of those refreshes go through `refreshUnlessOutdated()` — it asks `/api/version?build=1` (the build id only,
  no database; the service worker never caches /api/) and: same build → refresh; a different build and nobody busy → one
  `location.reload()` (at most once a minute) so a kitchen keeps receiving tickets; someone busy → no refresh, and
  `df-check-update` brings the *New version ready* banner at once. **Busy is declared, never guessed:** `markBusy(key, on)`
  from the till (`PosClient`, a ticket with dishes or a note), Book a room (open), the manual bill (a typed line). A focused
  input is not busy — a kitchen tablet's search box can stay focused all day. A new screen holding unsaved work should
  mark itself the same way.
- An action from the old tab still has to reload (its id is unknown to the new build) — so the work must survive one:
  the till kept its ticket already (localStorage draft); **Book a room now keeps what is typed** (front-desk.md).
- Probe `skew.mjs` (+ `skew-idle.mjs`): build A and build B in their own dist folders (`NEXT_DIST_DIR=.next-a|.next-b next
  build`), A on :3141, the work typed, then B started on the same port = a deploy; a room updated for a live change, 75 s of
  timers. Before: the front desk reloaded by itself and Book a room — the typed guest — was gone. After: the front desk not
  reloaded, the form open with the name and the banner shown; Confirm on the old screen reloads and the form opens again
  with the name; the till's Send reloads with the dishes kept; an idle kitchen / orders screen loads exactly once (document
  requests counted) and keeps working. Restore `tsconfig.json` / `next-env.d.ts` after private-dist builds.
- **Vercel Skew Protection** (a paid-plan setting — launch list A6) is the platform's own answer: an old tab keeps talking to
  its own deployment until it reloads. Next 15.5 already sends the hooks for it when a deployment id is set (`x-deployment-id`
  on its router requests, `?dpl=` on its files — checked in node_modules/next/dist/client); how to switch it on is Vercel's
  project settings, to be read there, not from memory. This gate stays useful either way.

## 2026-12-02 — Realtime asks for this property's rows only (`lib/liveScope.ts`)
- **The owner:** "20–25 busy restaurants in Chennai at the same time (25 tables, 50 in the queue) — no lag, no hang".
  **Cause:** every realtime binding — `useLive` (16 tables across 17 screens), the bell (`df-notify`, on every screen of
  every device) and the ready dock (`df-ready`, `kots`) — had no filter, so it asked for every change to the table on the
  whole platform. Supabase Realtime checks each change against every listening device (one RLS read each, single
  thread) and RLS drops all but this property's: one order in one restaurant cost a check on every device of every
  restaurant.
- **Now:** each binding carries `restaurant_id=eq.<outlet>` (`liveFilter(table, rid)`). The id comes from the layout's
  `LiveScopeProvider rid={s.restaurant.id}` (`components/shell/LiveScope.tsx`) — the outlet this sign-in works in, the same
  one `auth_restaurant_id()` gives RLS, so nothing a screen used to receive is lost; switching outlet re-joins (rid is in
  each effect's deps). Every watched table has `restaurant_id` (checked in the migrations). **`security_alerts` stays
  unfiltered** — Master control hears every property's and the platform's own rows have no restaurant_id. No provider, or
  an id that is not a uuid → the binding is left unfiltered, as before. The order screen's own channel was already
  filtered (`order_id=eq.`). DELETE events cannot be filtered by Supabase; the rare hard deletes on these tables (a table
  or room removed, a sweep) are read by each screen's timer — since 2026-12-03 its 5-minute net (below).
- **Proved:** `lib/liveScope.test.ts` (3); gates green. The live realtime server joined all 18 filtered bindings
  (`rt-filter-check.mjs`, read-only) — but it also joins a filter on a column that does not exist, so a join proves no
  more than "not refused". **Not yet proved:** that a property's devices still hear its own changes and no longer hear
  another's — that needs two signed-in properties writing, on staging (launch list A5), with a concurrent-load run.
- **Still open for scale:** each event still makes each of the property's live screens re-render on the server (≥ 2 s
  apart, `calmRefresher`); the database is Supabase Free / Micro (launch list A4). Next step after staging: per-property
  Broadcast (`realtime.broadcast_changes` from a trigger, private channels) in place of `postgres_changes`.

## 2026-12-03 — Live screens stop re-reading themselves on a timer; the warm-up stops wasting rounds
- **The owner:** "lag, hang, stuck, jerk, slow". The database answers fast when quiet (place_order 0.1 s, a page ~0.2 s);
  what each open device kept asking for was the drag. Measured (`bg-load.mjs`, testing-and-gates.md): four devices in use —
  Kitchen, Orders and Dashboard parked, one moving Orders ↔ Billing — on the live site: **27.7 server renders a minute**, the
  kitchen alone 8.2 (25 refreshes of itself in 6 min with nothing changed, plus the warm-up's 8 screens).
- **`useLive`'s timer is a net, not a clock** (`lib/useLive.ts`, the rule in `lib/liveTimer.ts`, 5 tests). It refreshed on
  every tick (kitchen and bill 15 s, Orders 30 s, dashboard 60 s) on every device all day. Every watched table is in the
  `supabase_realtime` publication (checked 2026-12-03), so while the channel is joined (`subscribe` status `SUBSCRIBED`)
  each change already arrives as an event: the tick now refreshes only when the channel is not joined (joining, dropped,
  refused — as before) or nothing has refreshed for **5 min** (`SAFETY_MS`) — the net for a hard delete (a filtered binding
  never hears DELETE: a room or dining table removed in settings; nothing deletes order_items or kots) and anything missed.
  A join or re-join more than 3 s after the last render refreshes once to catch up. Tab-return and `online` refreshes stay.
- **Warm-up: 5 screens every 125 s, none on a parked device** (`IntentPrefetch.tsx`). Next keeps a full prefetch 120 s
  (`staleTimes.static`) and a prefetch of a screen it still holds fetches nothing, so the old 100 s rounds did nothing every
  other time, fetched 8 whole screens the rest, and left a tap cold 120–200 s after a round. Rounds now come just after the
  copies expire, and a device that has stayed on one screen for 3 rounds (`PARKED`) warms nothing until it moves.
- **After** (a production build of the branch, same probe, same live database): **10.5 renders a minute** (−62 %); each parked
  screen 1.8 in the first 6 min — two warm-up rounds and the one change — and ~0 once parked; the moving device 2.7 (was 5.8).
  A change written elsewhere (a same-value UPDATE of orders, ingredients, dining_tables) re-rendered every parked screen in
  **2.1 s** (2.7 s before). On a phone each render not made is also a whole-screen re-render not made — the jerk.
- Left as they are (cheap direct reads, one a minute each): the bell's `service_calls` / `online_orders` / `kots` sync and
  `clean_auto_assign`.

## 2026-12-03 — A clock read while drawing: the till's rule everywhere, and Kitchen draws first with the server's time
- **Found after the 0cda663 deploy** (`chat-probe.mjs` 121/122 on the live site, then `h418.mjs`): React #418 on about 1 page load
  in 3 — Kitchen, Billing, Dashboard, Home, both widths — and never on a local build, IST or UTC. **Cause:** an age worked out
  from `Date.now()` while drawing ("0 min" on the server, "1 min" in the browser). Live, the page arrives slowly enough to cross
  a minute between the two draws; React then throws the server's HTML away and redraws the whole page in the browser — on a
  phone, a visible jerk. Reproduced locally only with a slowed network (`h418dev.mjs`, `SLOW=1`: 250 ms, 200 kB/s, a dev
  server with `TZ=UTC`), which prints the differing text: Billing's `<Clock3>1 min / 0 min`; Kitchen's ticket `title`, its
  `warn` class and a whole "N min left" box that one side drew and the other did not. Older code, not from that deploy.
- **The till's rule, now on every such text:** a text that reads the clock carries `suppressHydrationWarning` (Orders and Room
  status already did) — Billing's age, Cleaning, a job card's age, Feedback, Voice, the Testing page, the crash list, Flow tests — and
  Orders' two call-strip `Nm` labels (the next commit). It excuses that element's own text only, one level deep.
- **When the clock decides what is drawn, the marker cannot help:** Kitchen takes `at` (the server's `Date.now()`, page.tsx) and
  draws first with it — `minsSince(iso, now)` / `fmtAge(iso, now)` take an optional clock (lib/format.ts, 1 test) — then the
  device's clock from the first effect, every 15 s as before. A new screen with a time-dependent colour, badge or box does the same.
- **After:** Kitchen and Billing 16/16 clean on the slowed network (were ~1 in 3); gates green, 562 tests in 75 files.
  Live after acc49c2: **4 of 42** loads still threw #418 (Orders, Billing, Kitchen, Chat news — was 8 of 28); 64 more
  slowed local loads of those four were all clean, so the rest did not reproduce here. Orders' `Nm` labels were the one
  clock text left unmarked. Measure live again (`h418.mjs`) before looking further.

## 2026-12-05 — "A menu stays loading; tap another and both stay loading" (the owner)
- **Two rings at once was the tap layer, not two waits.** Tapping B before A's screen came left both rings up until B arrived:
  Busy.tsx ended a link's wait only when the address changed, and the router had already dropped A. Now a new link tap ends
  the older link's ring at once (design-system.md). `twotap.mjs` (testing-and-gates.md): live before **9/12** (both links
  busy, 3 of 3 pairs), the fixed build **12/12**.
- **The long waits are the database's API queue.** The live API (PostgREST) has **10 connections** for every user and screen
  (`pg_stat_activity`: 11 `authenticator` sessions). One full screen fetch (`/orders`) costs **~28 database statements**
  (`pfcost.mjs`: one `session_bundle` + the page's own reads, ~10–14 API requests at once) — so the API serves about one
  screen render at a time. When a slow moment holds the connections, everything queues: Supabase's edge log for 2026-12-05
  shows minutes where even one-row reads waited 5–21 s (median 4.7 s at 12:15 UTC) and PostgREST answered
  **`PGRST003 Timed out acquiring connection from connection pool`** (504). Next's own link prefetches cost nothing (0 calls);
  the warm-up rounds and "show, then freshen" each cost a full screen.
- **Measured and ruled out:** the database is 78 MB and 100 % in cache; its CPU is normal (200k-row loop 36 ms); a commit's
  disk flush ~0 ms over the 80 ms round trip; schema reloads did not run during the stalls (counter unchanged; demo
  sandboxes do not trigger them; Realtime's own DDL is in a schema `pgrst_ddl_watch` skips). Next's scroll-to-top step on
  arrival (`handlePotentialScroll`) looked like the biggest phone cost in a profile, but turning it off changed nothing
  (`abscroll.mjs`: style/layout/paint/script 930/811/1121/3372 ms vs 722/873/1116/3283 ms over 5 screens, CPU ×4) — it only
  moves the new page's first layout earlier. A screen that is warm opens in 0.15–0.36 s on a desktop (`rsc2.mjs`).
- **What would change it:** a larger Supabase compute (launch.md A4 — more connections, more memory) is the direct fix;
  in code, fewer requests per screen (one RPC per screen like `dashboard_figures`) is the lasting one. Vercel's own request
  metrics need Observability Plus (not on this plan) — the Supabase log (`edge_logs`, `response.origin_time`) is the record.
- **First screen done (2026-12-05, 0214):** Orders' seven reads became one request — 29.3 → 9.3 database statements per
  open (orders-and-till.md). The same pattern, screen by screen, is the code side of the fix; busiest first.
- **Three more (2026-12-08, 0215–0217 — the owner: "scaling options venum"):** Control room 36 → 6, Kitchen 18 → 6,
  Billing 15 → 6 database statements per open, each now one request beside the session (dashboard.md, kitchen.md,
  billing-and-invoices.md). What is left for scale is the owner's: a larger compute (launch.md A4) and the load test on
  staging (A5 → B15), which is what turns "should hold" into a number.
- **The server bundle is no longer minified (`experimental.serverMinification: false`, next.config.ts).** Building 0214's
  Orders page made **every page** answer 500 `TypeError: T is not a function`: in the built entry of every page Next's own
  `createServerSearchParamsForServerPage` export was `undefined` (3 of 3 clean builds). The same code with
  `next build --no-mangling` worked, and so did the code before the change — the minifier's renaming, moved by a small edit
  to which modules share a chunk. It is the "P/T is not a function" of 2026-12-01 and 12-03 (above, and testing-and-gates.md);
  the root layout's `force-dynamic` had only moved it from build time out of sight. Now: clean build in 88 s (was 2.2 min),
  /login and / 200, ten main screens 200 with no page error. The browser's code and the middleware are still minified.
  **If "T is not a function" comes back, do not chase it in a page** — check this line is still in next.config.ts.

## 2026-12-06 — Lighthouse (the owner's report on /dashboard: every audit "Error!", NO_FCP)
- **That report was a failed run, not 100 failures.** NO_FCP = Chrome saw nothing painted while Lighthouse watched — the
  tab left the foreground, or the warned-about stored data (IndexedDB) in that profile. The same page measured from a
  clean Chrome (`lhauth.mjs`, testing-and-gates.md) painted in 0.3 s: live 98 / 94 / 100 / 100. Run it in an Incognito
  window, kept in front.
- **`htmlLimitedBots: /.*/` (next.config.ts).** Next 15 streams `<title>` and the description into `<body>` for every
  browser that is not a known bot; Lighthouse (desktop UA) then reported "no meta description" on /login. Now every
  browser gets them in `<head>`. Metadata is static, and the pages that compute theirs (dine, book, site, blog) read it
  through the same `cache()` their page waits for — no later first paint.
- **Measured on the build (2026-12-06):** desktop /dashboard 100 / 100 / 100 / 100, /orders 90–99 / 100 / 100 / 100,
  /login 96 / 100 / 100 / 100. Mobile: Accessibility, Best practices, SEO 100 on all three; Performance /login 93,
  /dashboard 80–85, /orders 71–76. What is left on mobile is **Total Blocking Time** (0.6–2.2 s on Lighthouse's 4×-slowed
  phone CPU): the JavaScript each screen runs while it starts. Lowering that is its own job — less script per screen.
- **The worker no longer empties every cache it does not own (2026-12-08, signage):** `sw.js` `activate` deleted
  every cache but its own `V` — that included `df-signage-v1`, where a TV keeps its pictures and videos, so each app
  update made every TV download its whole loop again (found by the signage probe: Cache Storage empty after a reload).
  It now deletes only caches that are not `V` **and** do not start with `df-signage`. `V` was not bumped (the shell's
  own files did not change). The player also re-checks its files every 10 minutes. [signage.md](signage.md)

## 2026-12-17 — a first visit no longer queues behind 23 page renders (sw.js v26, warm-up)
- **Found walking the live Try Demo:** on a device's first sign-in nearly every screen opened on the launch loader ("Waking
  up DineFlow…") and took 4–24 s; with the service worker blocked the same screens took 0.3–1.5 s, and each server answer
  alone was 0.1–0.4 s. The worker's **install** fetched all 23 `SHELL` pages at once — 23 server renders on the Micro
  database the moment someone signed in — and the screen they had asked for waited behind them past `BOOT_AFTER` (2.5 s).
  Those copies were HTML without their build files, so `whole` never served one offline: pure cost.
- **v26:** `SHELL` is `/icon-192.png` only (the loader's picture). The warm-up (OfflineProvider) still keeps every offline
  screen whole, one at a time — and now starts **20 s after** the page (or the worker taking charge), not at the first idle
  moment, and does not run on a **3G** line unless this is the installed app (`display-mode: standalone`); 2G and Save-Data
  were already skipped. Local build, same sequence with the worker on: /dashboard 0.47 s, /payroll 0.35, /work 0.36, no
  loader (was 4.3 s, loader; /work 24 s).

## 2026-12-17 — the three app fonts ship as woff2 (a first visit on 2G)
- **Measured on 2G** (250 kbps, 800 ms, worker blocked, the live restaurant demo): the first /dashboard is 680 KB over the wire
  and **250 KB of it was the three fonts** — `app/layout.tsx` loaded `Oswald.ttf`, `Manrope.ttf` and `JetBrainsMono.ttf`, which
  Vercel sends gzipped (92 + 68 + 91 KB). Usable at 11.5 s, `load` at 23.6 s; the same screen again with the cache warm is
  35 KB and 1.5 s. Moving inside the app on 2G: Orders 4.6 s, Kitchen 1.0, Billing 0.1, Menu 4.0, Reports 2.9.
- **Now** the layout points at `Oswald.woff2`, `Manrope.woff2`, `JetBrainsMono.woff2` (made losslessly from the same .ttf with
  `wawoff2`; 72 + 54 + 72 KB = 197 KB, ~55 KB less, ~1.8 s on 2G). The .ttf files stay in `public/fonts` (the mobile app keeps
  its own copies in `apps/mobile/assets`). `DMSerifDisplay` (the website) was already woff2; `Fraunces.ttf` is loaded by nothing.

## 2026-12-17 — icon-512 is in the manifest only

`<link rel="icon" sizes="512x512">` (layout.tsx metadata) made Chrome fetch the 83 KB icon beside the first click
inside the app — on a 2G line (250 kbps) about 2.7 s of the /orders move went to it (measured: 185 KB for that click, 83 KB
of it the icon). The tab icon is favicon.png (32) and icon-192; the manifest keeps 192 and 512 for installing. The route
→ module map the layout gates by is `lib/routeModule.ts` now (the dashboard asks it before it offers a link).

## 2026-12-17 — the bell also locks the Staff corner's games (sw.js v27)
- `Notifier.announce()` now starts with `if (kind === "kot" || kind === "ready" || kind === "call" || kind === "online") emitWork(kind);` —
  **before** the mute check, so a muted bell still stops a break game. `lib/workSignal.ts` passes the signal to the game in this tab
  and in other tabs (`BroadcastChannel` `df-work`). Nothing else in the bell changed. [corner.md](corner.md)
- **sw.js v27:** the clean-up of old caches keeps `df-corner*` (the corner's dish thumbnails, `df-corner-v1`) as it keeps `df-signage*`.

## 2026-12-17 — the module gate holds on a click inside the app too (ModuleGate)

The (app) layout's three locks — a module the property or person does not hold, Reports/Connections without the grant, an
add-on switched off — ran on a full load only: the layout is not drawn again on a soft navigation, so a link into a locked
section opened it until the next reload. The three are one pure function now, `lib/routeModule.ts` `gateFor(path, gate)`
(tests in routeModule.test.ts); the layout redirects by it, and `components/ModuleGate.tsx` wraps the page and asks it again
on every `usePathname` change — a locked path draws nothing and `router.replace`s to where a reload would have gone
(`/<home>?locked=<key>`, Cleaning and Work records → /work). It is the screen's lock; the data stays behind RLS and the RPCs.

## 2026-12-17 — offline: a badge punch, table bookings and a room move (0240)
- The same pattern as 0199 / 0228, nothing new invented: the screen's own server action when the line is up, else the outbox, with
  a client id made on the device (sent online too — a lost answer then a replay lands once) and the moment it was done.
  - **Attendance by badge** — `lib/offline/attend.ts`: `badgeOf` (`df:lab:` / `df:staff:`), `punchAnywhere`, `punchWords`. Jobs
    `punch` (a labour badge; now `{ code, client_id, at }` — a job left by the old code without them is sent as before) and the
    new **`staff_punch`**. Scan punches a badge with no line and says anything else needs it (scan.md); Labour's badge field
    likewise (staff-and-labour.md). **Fingerprint / Face ID and selfie stay line-only** (the server checks a one-use challenge, or
    the distance and the photo, at that moment): `PunchPanel` and My day say so plainly.
  - **Table bookings** — `lib/offline/reserve.ts`: `addReservationAnywhere` (job **`reservation_add`**), `setReservationAnywhere`
    (job **`reservation_set`**: seated, done, did not come, cancelled). Confirm (WhatsApp) and review replies stay line-only
    (rooms-and-reservations.md).
  - **A room move** — `desk.ts` `moveRoomAnywhere` (job **`booking_move`**). Availability is checked again when it lands; never a
    double booking (front-desk.md).
- **One thing at a time** (`sync.ts`, exported **`waitsBehind(x, j)`**, unit-tested): a `reservation_set` waits for an earlier `reservation_set`
  of the same reservation, a `booking_move` for an earlier move of the same stay, and a `check_in` for an earlier `booking_move` of its
  stay (the guest is checked in to the room they were moved to). Earlier = `at`, then the job id, so two jobs made in the same
  millisecond never wait on each other. A held job still counts: a held move keeps its stay's check-in back until a person lets it
  go; another stay's jobs go on.
- **`permanent`** gained *turned off, this punch is, not open to you, is booked at, is booked for, meanwhile, already has #, can change
  room, say who, say how many, give the guest, give the date* — refusals held for a person at once, never retried blindly.
- **Kept on the device** (`OFFLINE_SCREENS`): `/reservations` and `/labour` added (by module, as the others; `/scan` already was).
  sw.js not bumped — its own files did not change.
- **Still needs the line:** Fingerprint / Face ID and selfie punches, manual attendance marking, confirming a table booking (it sends
  WhatsApp), review replies, posting a restaurant order to a room (another branch is changing bill payment), the tax invoice,
  cancelling a room booking; changing a stay's dates has no action yet. A queued table booking has no number until it lands and
  cannot be seated before; it sends no WhatsApp when it lands.
- Checked: `lib/offline/more.test.ts` **30** (each new job reaches its own call with the client id and time; 16 refusals held at
  once; the order rules above, a held move, a same-millisecond tie; `badgeOf` / `punchWords`; the helpers online send the client
  id, a "Failed to fetch" queues with the same id and flips the app offline). `dry0240.mjs` 86/86 rolled back (data-and-rls.md).
  `p0240.mjs` 32/32 in a browser with the line cut (the client half; testing-and-gates.md). 0240 was applied live on 2026-12-17.

## 2026-12-20 — offline, checked end to end: things land in the order they were done, and no screen falls over (the owner: "check that everything works offline — order, kitchen, serving, room booking, bar — perfectly")
Two faults in the outbox and one on the screens. Found by reading every write path; proved by unit tests and a browser walk.
- **Out of order after one failed send** (`sync.ts` `waitsBehind`, now asked of **every** job in `flush`). A job that failed once
  backs off (2^tries s) and the pass went on to the jobs after it. A ticket bumped *Start* then *Ready* with no line could land
  *Ready*, then *Start* — the ticket jumped back on the kitchen screen. Now a job waits for an earlier one on the **same thing**:
  a kitchen ticket (`kot_status`, `kot_fire`, and a line bump `item_status`, which now carries its ticket as `kot`; an older line
  bump without it is matched by its dish ids), a table (`table_status`), a housekeeping task (`hk_status`), a cleaning job
  (`clean_take` / `clean_done`). Another ticket or table is never held up.
- **A bill paid offline went ahead of the dishes added before it** — money left the books. A `bill_settle` (or a `room_post`)
  for an order now waits for an earlier `place_order` that adds to that order (`add_to`, or `add_to_client` for an order still on
  the device). Before, if the add had failed once, the server raised the bill without the added dish and `fitPayments` trimmed
  the difference off the payment as "change".
- **Screens fell to "Connection lost" offline.** Some thirty buttons (28 `needsLine` and 4 `answered` call sites) called a server action straight, so with the line gone (or
  Wi-Fi with no internet) the tap threw and the whole screen became the error card mid-service. Two helpers in `sync.ts`:
  **`needsLine(send)`** — offline it answers `NO_LINE` (*No internet — this needs the line*) without sending; with no answer it
  says the same and the app goes offline; a tab older than the build reloads (`reach`). **`answered(send)`** — the same, for one
  handler that sends both kept and line-only writes (Housekeeping's, Cleaning's and Work's `act`): it does not refuse up front,
  so a kept write still queues. Used on: Kitchen Recall; Order detail move / merge / split / cancel order / cancel line;
  Orders accept online order, answer a call, Reserve a table, assign a job; the till's delivery details; the bill's Generate
  (offline it **opens the provisional bill**, `/billing/local?o=`), coupon, void, tax invoice; Day close's expected and close;
  Housekeeping build sheet and add task; Cleaning settings and auto-assign; Rooms save / delete / room type / bulk actions;
  Expenses void; Night audit. The customer look-ups by phone on the till and the bill no longer throw either.
- **Serving offline**: *Served* on the Ready dock and *Mark served* on Order detail were line-only — now kept (`kot_status` /
  `item_status` with `kot`), and the dock hides a ticket whose *served* is on the device. *Fire* on Order detail is kept
  (`kot_fire`). Pulse's hold / seat / add and the QR wait list send through `sendOrQueue` with one client id (the walk-in add
  passes it to `add_walkin`, 0168).
- **Still needs the line** (says so, does not crash): Recall, cancel, move / merge / split, voids, coupons, the tax invoice,
  Day close, Night audit, room setup, Reserve a table from the floor. **Honest limits, unchanged**: two devices do not see each
  other's offline work without a line (the box is the answer); the kitchen screen does not draw this device's queued orders; a
  room booked offline cannot be checked in until it has landed (it has no id until then).
- Checked: `lib/offline/order.test.ts` **13** (against the old `sync.ts` 12 of them fail) and `lib/offline/needsLine.test.ts`
  **6**; `offwalk.mjs` **35/35** in Chrome against local staging with the line cut (testing-and-gates.md, same date). Gates:
  lint 0/0, typecheck, 1095 tests in 108 files, build.

## 2026-12-20 — the database down counts as offline: work is kept on the device and stored when it is back (the owner: "even when the database is down everything must work … otherwise update live")
Measured first (`dbdown.mjs`, local staging, the database API stopped, the internet fine): the kitchen showed the loader, the
floor "Reconnecting…", the till "This screen did not load"; no order or bump could be saved. Only a send with **no answer at all**
was kept; a server that answered "the database is not there" was a refusal, and the outbox counted those as tries — six, about a
minute, and every job was held for a person. sw.js turned every 502/503/504 into the reconnect page on purpose. Now:
- **`lib/offline/down.ts`** (`isDown`, unit-tested): an outage is no answer (`isNetworkError`; the server's "fetch failed"), the
  gateway or the database saying it is not there (HTTP 502/503/504, PGRST000–003, "upstream", "no healthy upstream", pool or
  connection errors, our "The database did not answer"), or **no answer in time** (`inTime`: 15 s for a write that can be kept,
  45 s for one that needs the server, 30 s for an outbox send). A refusal stays a refusal. **A statement timeout is not an
  outage** (the database is there, one query was slow): retried and, after six tries, held, as before — counted as an outage, one
  job that always times out would flip the app offline every 15 s and never be seen by a person.
- **`sync.ts`**: `sendOrQueue` keeps the write when the send throws for an outage, takes too long, or **answers** `{ error }` that
  is one; an error a server action *throws* (a production build hides its message) is checked against `/api/health?deep=1`
  (`serverDown`) — kept only when the database is really not answering, else thrown as before. `needsLine` / `answered` say
  `NO_SERVER` ("DineFlow's server is not answering…") instead of "No internet". `markUnreachable(why)` records `why: "line" |
  "server"`; the pill reads **"Server not answering · working on this device"** for the second. The outbox stops at an outage
  like at no line: keeps its place, counts no try. **The probe (`probeBack`) asks `?deep=1`**: the app goes back to live only
  when the database answers, so the outbox does not empty itself into an outage. A page opened from the device's copy takes the
  worker's reason at once (`Server-Timing: df-copy;desc="server" | "slow" | "line"`, `copyWhy()`) — without it the pill said
  "Working offline" for the 2.5 s the health check takes with the database frozen — and asks `?deep=1` once to be sure.
- **The screens' own offline notes** (front desk board and folio, My day, Reservations) start "DineFlow's server is not
  answering — …" when it is the server (`offLead(why)`, OfflineProvider.tsx); "No internet — …" only when it is the line. A tab older than the build is never taken for an outage (`isSkewError`, reloads as before).
- **sw.js** (cache name unchanged, so no device loses its kept pages): the app tells the worker `{ df: "down" }` /
  `{ df: "up" }`; while down (60 s, renewed), a page with a **whole** copy opens from it at once. A page answered 500/502/503/504,
  or not answered in 12 s, opens its whole copy (was the reconnect page; a page with no copy still gets it, a 500 with no copy is
  shown as the server sent it). The loader holds a page with a whole copy 12 s at most (it was two 20 s rounds: the kitchen sat
  40 s on the loader while its server hung on the database). **Reverses** "a copy would hide that the server is back in a
  moment" — decisions.md, same date.
- **`ErrorRecovery`**: a page that answered 200 and then failed (the error card) asks `?deep=1`; when the database is down it
  marks the app out and reloads once (at most once in 20 s) — the worker then opens the device's copy. **With no copy the card stays
  and waits (2027-01-01, `lib/offline/whenBack.ts`):** it asks every 15 s and opens the screen again once the server answers. The
  root card replaces the app, so nothing there was sending the outbox and kept entries sat until another screen was opened. The
  card must not send them itself: it does not know the device's outlet, and a send could land in the wrong one.
- **`lib/supabase/server.ts`: `db: { retry: false, timeout: 40000 }`.** supabase-js retries every read that gets a 503 three
  times, 1 + 2 + 4 s apart; a page reads several things in turn. A 503 now fails at once (a kept screen opens from the device,
  another gets the card that reloads itself); the timeout only frees the server from a database that hangs. The browser client is
  unchanged (its retries are behind live screens; the outbox has its own 30 s).
- **Still the same**: a screen never kept on the device (warm-up: `OFFLINE_SCREENS`) cannot open while the database is down — it
  shows the card or the reconnect page and opens by itself when the database answers. What two devices did during the outage is
  seen by each other only once it is back. The first page asked for after the database hangs waits up to ~15 s (the loader, then
  the copy); every page after it opens from the device at once.
- Checked: `lib/offline/down.test.ts` **15**; the old outbox tests stub a healthy `/api/health`. `dbdown.mjs` **17/17** with the
  database API stopped and **17/17** with Postgres frozen (testing-and-gates.md, same date); `dbdesk.mjs` (front desk, folio,
  housekeeping, expenses, Pulse, cleaning) **27/27** both ways; `pillshots.mjs` **44/44** (the pill in 4 themes × 5 widths, a
  restaurant and a resort; "saved here" 44 px to a finger, 40 to a mouse — the app-wide floors in globals.css); `offwalk.mjs` still
  35/35. Gates: lint 0/0, typecheck, 1110 tests in 109 files, build.
- Seen, not changed: on a phone the pill covers part of the round button in the bottom-right corner while it shows (it did so
  before as "Working offline").

## 2026-12-21 — The idle screen (`components/shell/IdleScreen.tsx`, `lib/idleScreen.ts`, `lib/idleScenes.ts`)
- Mounted once in the `(app)` layout before `Gestures`, **not on a view-locked device** (`lock?.mode !== "view"`). Off unless this
  device chose a time on My profile → This device (`IdlePicker`, my-profile.md); the choice is `localStorage` `df-idle` and the
  `df-idle` window event.
- A 1 s check: shows once nothing was touched, typed, scrolled or wheeled for the chosen time (capture listeners) while the tab is
  visible, no dialog is open (`[aria-modal="true"]`, `dialog[open]`) and the path is allowed — never `/kitchen`, `/pulse/qr`,
  `/scan`, `/voice`, `/corner/play`, `/lock` or an open bill (`/billing/<id>`) (`idleAllowedOn`).
- The picture is live letters drawn on a canvas (~24 fps, about 5,200 letters a screen whatever its size, a still frame under
  reduced motion); phones get their own tall layout. Its colours are the pictures' own (`PALETTES` in idleScenes.ts), not theme
  tokens — it is art, the same in every theme. Overlay `fixed inset-0`, `100dvh`, z-index 9995, `data-idle-screen`.
- **Waking never presses anything underneath:** the tap is caught on the overlay itself, a key is swallowed in capture (an
  F-key shortcut does not fire), a mouse must move more than 2 px. `announce()` in `NotifierProvider` calls `wakeIdle()`, so any
  alert this person gets takes the screen away.
- **2026-12-21 (later) — two paintings** (`lib/idlePaintings.ts`, pictures in `lib/idle-art/*.webp`): **Calm night** is now a
  painting (it replaced the drawn lake; `calmScene` is gone from idleScenes.ts) and **Crimson ronin** is new — our own painting
  (red maple left, a ronin right, moon top-right), made for DineFlow instead of the samurai video. Each has two styles, **Painting**
  (the picture with motion on top: ripples, a shooting star, fireflies, mist and clouds on Calm night; wind in the canopy and cloak,
  falling maple leaves, mist and moon glow on the ronin) and **Letters** (the same picture as coloured letters, its own tone curve,
  with the same motion). **Restaurant** stays the drawn letters (`idleScenes.ts`, now `DrawnPicture = "kitchen"` only) until its
  painting is made. The pictures are static imports (`/_next/static/media/…`), so the service worker keeps them for offline;
  `drawPainting` returns false until the image is loaded (the overlay stays its own dark colour meanwhile), rebuilds its layers
  only when the size changes, and draws at up to 3× device pixels (drawn letters 2×). Phones get a tall cut (the ronin has its own
  tall picture; Calm night is cut from the wide one around the moon). Frame time measured in Chrome: Painting 1.2–1.9 ms, Letters
  2.0–3.2 ms median (1920 p95 7.8 ms).
- **2026-12-23 — Autumn tree** (`lib/idle-tree/`): our own moving 3-D point cloud — a red tree in the wind on a forest floor,
  falling leaves, wind lines; the camera drifts round it (an orbit on wide screens). It costs nothing until it shows:
  `IdleScreen` `import()`s `lib/idle-tree/run.ts` only when the tree comes on, the points (`build.ts`, seeded, so the same tree
  every time) are built in a Web Worker (`worker.ts`; CSP `worker-src 'self' blob:` already allows it) and handed back as
  transferred arrays, and `scene.ts` draws them with WebGL1. Budget by device (`treeBudget`): 0.3 of the full point count with
  ≤ 2 GB memory, 0.36 on a small screen or ≤ 4 cores, else 0.5. Device pixels capped at 2 and stepped down (2 → 1.5 → 1 → 0.75)
  while frames run over 26 ms; context asked with `failIfMajorPerformanceCaveat` and `low-power`. Closing it terminates the
  worker, deletes every GL object and loses the context, so the GPU memory is given back. No WebGL, no worker, an error or a
  build over 20 s → it shows **Calm night** instead (`treeFailed`). Tests: `lib/idle-tree/tree.test.ts`.
- **2026-12-24 — Madz's own idle screen** (`MADZ_IDLE`, key `madz`; `components/shell/MadzIdle.tsx` + `.module.css`). A fifth choice under the four pictures (a wide
  tile, offered where this device's pet robot is on). It is DineFlow at rest: the mark, the app's flip clock (India's time) and the day, and a curved wall
  of five panels with one line of light going from the order to the bill. `stay` (the layout passes `mods.includes("rooms")`) shows Rooms, Orders,
  Kitchen, Cleaning, Bills; otherwise Orders, Tables, Kitchen, Stock, Bills. **No figures, names or amounts on it**: a guest may see it, and a drawing must not
  be taken for today's numbers. Its code loads only when it is chosen; still under reduced motion. The robot stands in front here and on none of
  the four pictures. (A 3-D restaurant courtyard was here first, for a few hours; the owner did not want it.)

## 2026-12-19 — Customers is gated; nobody is sent home to the page being refused; the logo goes to the person's home
- **`/customers` is in `ROUTE_MODULE`** (`lib/routeModule.ts`). It was missing, so the page only asked for a sign-in: in the A-to-Z
  test 168 of 245 staff logins (kitchen helper, cleaner, guard, plumber, rider…) opened the guest list by its address (F1).
- **`gateFor` never redirects to the segment it refuses**: when the person's home *is* that segment it sends them to My day
  (`/home?locked=…`). The Financial Controller (a manager, position home Reports) without the owner's Reports grant went
  `/reports` → `/reports?locked=reports` for ever — "too many redirects", the whole position locked out (F6).
- **Reports is no place to land without the grant**: the layout works out `home` once, with `reports` left out of the held list
  unless `reportsAllowed`, and hands it to the gate, the top bar and the sidebar; `startScreen` (`app/(auth)/actions.ts`) does the
  same with the bundle's `grants` (the owner holds every grant). A Financial Controller now starts on Billing.
- **The logo and the phone's wordmark go to that home** (`Sidebar home`, `TopBar` wordmark) — both were `/dashboard`, an extra
  redirect for managers without the Control room (F4). Tests: routeModule.test.ts, back.test.ts.

## 2026-12-23 — The pet robot in the frame (an add-on, off by default)
- `app/(app)/layout.tsx` draws `<PetRobot />` (not on a view-locked display). Nothing of it loads unless the property has the
  `pet-robot` add-on and this device switched it on; then the engine runs in a worker of its own. Layer z 29 (under the tab bar
  and sheets), 9996 over the idle screen, `pointer-events: none`. Everything else is in [pet-robot.md](pet-robot.md).
- `IdleScreen.tsx` now fires `df-idle-state` (`IDLE_STATE`, detail true/false) when it comes on and goes off, and
  `lib/idleScreen.ts` has `idleShowing()` — the robot listens; the idle screen itself is unchanged.
- `public/sw.js`: `/robot/…?v=` is served cache-first; `next.config.ts`: `/robot/` is `immutable` for a year (a changed file gets
  a new `v`). Checked on local staging: 14 quick screen moves, median 220 ms, slowest 1.1 s, robot running throughout; app frame
  p95 16.8 ms with the robot on and off at 4× slower CPU.

## Coming back to the app (2026-12-25)

- **`lib/resume.ts` — `onReturn(fn, turn)`.** Until now everything that listened for the return ran in the same instant: the screen's
  refresh (twice, from `useLive`'s timer and its return rule), the bell, the ready dock, chat, the version check and the robot. On the
  owner's iPad that was the lag after minimise → reopen. Now they take turns (`TURN`: screen 250 ms, robot 500, bell 900, dock 1500,
  chat 2200, version 4000). Measured on local staging: 6 requests and two 60 ms long tasks in the first 400 ms → 2 requests and none;
  the total is the same, spread over 2.2 s. **Anything new that re-reads on `visibilitychange` uses `onReturn` with a turn of its own.**
- **The alert sound sleeps** (`lib/notify.ts`). Its player ran from the first tap to the end of the visit, which is how a page holds
  an iPad's sound for itself (other apps' sound, and probably the auto-lock). It now wakes on the first tap once (iOS needs that),
  sleeps, wakes for each tone and sleeps again. There is no wake lock in the app's own screens. Auto-lock itself can only be seen on a real iPad.
- `--sab-gap` (`lib/splash.ts`) is measured again 60 and 600 ms after the return.

## Table QR and Room QR in the menu (2026-12-27)

The owner could not find the codes, and a manager could never open them: they sat under Settings, which is the owner's
module. They are their own rows now — `table-qr` (`/qr/tables`, module orders) and `room-qr` (`/qr/rooms`, module rooms) —
in the first group beside Scan, and on a phone two buttons held at the top of the More sheet
(`[data-menu-codes]`, sticky: the sheet opens scrolled to the section you are on, which hid them). `Section.roles` is the new gate:
**owner and manager only**, whatever Access gives anyone else; `app/(app)/qr/[kind]/page.tsx` checks the same on the server.
`QrBoard.tsx` gets both lists in one read (the Tables | Rooms switch asks nothing); a tap on a card shows that code large
with Share, Save (a 1080 × 1440 picture, `picture.ts`), Print and Open menu; Print all lays out six cards to an A4 page in
`[data-print-root]`. The old `/settings/table-qr` and `/settings/room-qr` redirect here.

## 2026-12-31 — the phone menu in Tamil

"வாடிக்கையாளர்கள்" (Customers) was 140px wide in a 101–119px tile. It is "கஸ்டமர்கள்" now, and Tamil tiles (`.menu-tile`) are 11px with 4px at the
sides. A new section's Tamil name must fit 97px at 11px: about ten letters a word.
## The rare React #418 on a full load — fixed (2026-12-31, A-to-Z finding F5)

A whole-page redraw on a fresh load, about 1 in 7 (live: 3 of 20 sign-in loads on 2026-12-25; also seen on `/`, `/orders`, the
room page, the chat probe). React #418 `args[]=HTML`. **Cause:** React's server writes at most 3,200 bytes of a row and sends
every element after that as a deferred row (`"$L1e"`…). The root layout's `<head>` was ~10 KB of the page's data (six inline
boot scripts, seventeen splash links), so from the thirteenth splash link on, head's children were deferred. `<head>` is the
one element React hydrates as a *scope*: entering it saves the place in `<body>`, leaving restores it. When a deferred child was
not ready as React read head's children, React paused and ran `<head>` again, the second entry saved a place *inside* head, and
`<body>`'s first piece (`div.nav-progress`) met `<meta charset>` — the development build's message said exactly that.
**Fix:** everything in `<head>` is drawn by one client component, `components/HeadTags.tsx`; the server sends only
`<HeadTags nonce=…/>`, nothing in head is deferred, and a not-yet-loaded HeadTags is waited on as one child (head is not run
again). The HTML of `<head>` is byte-for-byte what it was (10,348 characters, nonce and chunk tags aside). **Add a tag to
`<head>` in HeadTags, not in app/layout.tsx.**
- Measured on a local production build (`next start`, Chrome, CPU 4× slower, 150 ms / 1.6 Mbps): 11 of 85 sign-in loads before,
  **0 of 85** after; slow script files only: 4 of 12 before, **0 of 25** after; `/` and `/signup` 0 of 20 each. Slow CSS or fonts
  alone never caused it (0 of 15, 0 of 12) — the script files arriving late are the trigger.
- Not the cause, though it looked like it (12-25): webpack's chunk loader removes the server's `<script src=…chunks…>` tags from
  `<head>` once they load. Stopping that (tried, then dropped) left #418 as common as before; the removal happens on every load.
- Four themes still settle before the first paint (`df-theme` dark/paper/royal/ember → `data-theme` + `data-palette` by the time
  `<body>` is parsed), no CSP report, manifest + 19 splash links + 6 inline scripts in `<head>`, none in `<body>`; widths 1440,
  1194, 834, 412. Probes (scratchpad, not committed): `race.cjs` (count), `split2.cjs` (which file kind), `func.cjs`
  (themes/CSP/nav). Signed-in screens were not walked (staging was off); they share this `<head>` unchanged.
