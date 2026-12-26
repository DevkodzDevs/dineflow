# Design system — `globals.css` and `components/ui`

> Read this before **any** visual change, even a one-line one. These two files are shared by every
> screen in the app; a tweak here lands on fourteen pages at once, which is usually the point and
> occasionally the disaster.

**Files** `app/globals.css` · `components/ui/index.tsx` · `components/ui/flip.tsx` ·
`components/ui/Busy.tsx` · `components/ui/{DataTable,Theme,Ticket,AiButton,PasswordInput,Rail,AnalogClock,Say,Service}.tsx` · `lib/say.ts` · `lib/service.ts`

## What it is

One language: a split-flap clock on a graphite wall. Dark by default (`data-theme="dark"`), with a
light "paper" theme that is a full re-skin, not an inversion, and two more worn as a palette on one of those:
**Royal classic** (`data-theme="paper"` + `data-palette="royal"`, 0119) — navy, burgundy and gold on ivory, no
gradients — and since 2026-11-16 **Ember** (`data-theme="dark"` + `data-palette="ember"`, 0186) — a walnut side menu
with gold chips and bevelled pills, an LED clock, orange light on graphite. **Four themes; all four must be checked** — a
colour that reads on graphite can vanish on paper. (The two colourful themes of 2026-10-18 — `data-theme="colour"`, 0117,
and `data-palette="bright"`, 0118 — were retired on 2026-11-16 by the owner's "keep these four only"; their tokens and
blocks are gone from `globals.css`, 0186 moves any saved row to dark / paper, and an old cookie reads as follow-device.)

`globals.css` is written in labelled blocks. Find yours before you add anything:

| Line | Block | Holds |
| --- | --- | --- |
| ~45 | tokens | `--color-*`, `--radius-*`, `--shadow-*`, `--dur-*`, easings |
| 127 | THE FLIP TILE | `.flip`, `.flap`, `.flip-row`, `.flip-label`, `.flip-stat` |
| 204 | THE DECK | `.deck`, `.wall`, the brand mark, the Assist panel |
| ~272 | cards | `.feather`, `.card`, `.feather.picked`, `.feather-lift`, `.spotlight` |
| ~300 | the glance row | `.stat-row`, `.stat-grid`, `.stat`, `.stat-head/-value/-foot` |
| ~353 | buttons & fields | `.btn-*`, `.chip`, inputs, `.segmented`, `.switch` |
| 454 | the receipt | printed-bill materials — warm paper, always light |
| 489 | THE MONTH GRID | `.cal-grid`, `.cal-cell`, `.cal-num`, `.cal-nav` |
| ~630 | STEPPER | `.stepper` > `.less` / `.n` / `.more` — the till's count control, on tiles and ticket lines |
| 527 | TOOLBARS | `.toolbar`, `.toolbar-group`, `.toolbar-end`, `.chip-rail`, `.icon-btn`, `.tap` |
| 602 | TABLES | `.dt-*` for `DataTable` |
| 662 | LOADERS | `.flip.loader`, `.nav-progress`, `.busy-layer` / `.busy-cover` / `.busy-ring` / `.busy-float` |
| 703 | MOTION | keyframes, reduce-motion |

## Dark and Light, rich and classic (2026-10-20)

The owner: the dark and light colours "feel annoying — use rich and classic colours". The neon system hues are gone
from both; only tokens changed (and the few rules that had the old green written in):

- **Dark** (`@theme`): surfaces a touch deeper (#15161b / #1d1f26 / #282a33); text warm ivory #f3efe7, stone
  #a8a39a, #75716a; hues are jewel tones a step softer — emerald tint #3fbe7c, ruby #ef7266, sapphire #74a3ec,
  amber #e2a84f, amethyst #b597ee, teal #4fb6c4 (Cleaning's cyan was the loudest thing on the floor). On a card:
  label 14.3, label-2 6.6, label-3 3.4, each hue 5.3–7.8, each hue on its own wash 4.3–5.7.
- **Light** (`[data-theme="paper"]`): warm stone page #efece5, ivory cards #fffdf9, ink #1b1c22; deep emerald tint
  #17794a, ruby #b3302a, sapphire #2356b5, bronze-amber #97580a, amethyst #6c37b3, teal #0d6c7d — all 5.3–7.3 as text
  on a card (the old green was 3.1, which is why paper's pills measured ~2.8 in the table below). **`--color-on-tint`
  is white in paper now**: the main button is emerald with white letters, and the ticked checkbox's mark is drawn in
  `--color-on-tint` (it was a fixed near-black — invisible on royal's navy).
- **Glows follow the theme.** Selection, focus ring, field focus, `.btn-filled`'s shadow, `.btn-tinted`, the loader
  glow, the top progress bar and the wait bars were a fixed `rgb(76 217 100)` / `#4cd964` in every theme; they are
  `color-mix(… var(--color-tint) …)` / `var(--color-tint)` now, so a royal field focuses navy and a colourful one
  magenta. `.flip.live` / `.flip.alert` stay fixed colours (the plates are dark in every theme): #49c785 / #f0786c.
- Theme swatches and the phone bar colour (`Theme.tsx`) follow. The three colourful/royal palettes set their own
  tokens and are unchanged.

## The TV pins dark (2026-11-10, 0179)

`ThemeKeeper` (`components/ui/Theme.tsx`) watches `<html>`'s `data-theme` / `data-palette` and puts the cookie's theme back the
moment anything changes them. A screen page (`app/screen/**`, the counter TV and the waiting-list board) must be dark whatever the
cookie or the OS says, so `app/screen/ForceDark.tsx` marks `<html data-screen-dark>` while it is open and `ThemeKeeper`'s `fix`
resolves to `{ theme: "dark", palette: null }` while the mark is there. Do not add a second observer for this — two keepers
fighting over the attribute hang the page (measured 2026-11-10, the first attempt).

## Dark by default; a chosen theme stays (2026-11-29)

The owner: "dark should be the default; whatever the client chooses must stay — until they change it again it should be the one
they chose." Two things were wrong. **No choice meant "system"**, so a phone or iPad in light mode opened light. And **a choice
could jump back**: `saveTheme` answered ok whatever happened (`rpc` returns its error, it does not throw), and `ThemeSync` put
the login's saved theme back whenever it differed from the device — so a choice whose save failed (offline, a slow database)
or had not landed before the next page reverted to the old theme.
- **Default dark** (`DEFAULT_THEME`, lib/themeLook.ts): `THEME_BOOT`, `readThemeCookie` and `useTheme` fall back to dark; a
  retired or broken cookie reads dark. *Follow device* is still a choice, only never the default.
- **`settleTheme(device, mark, login)`** (lib/themeLook.ts, 6 tests) is the one rule, used by `ThemeSync` and by the `(app)`
  layout's first-paint Ember check: never chosen → the login's theme, else dark; device = login → nothing; nothing saved on the
  login → keep the device's choice and save it; **the device's choice differs from what it last saved → it was chosen since:
  keep it and save it again**; otherwise (the device is still on its last save) → follow the login, a newer choice made on
  another device.
- **`df-theme-saved`** remembers what this device last saved to the login — written only when `saveTheme` says `ok: true`, and
  before a pick on a device that has none (set to what it wore), so a failed first save cannot lose to the login. `/logout`
  deletes it (the next person's saved theme is then taken); `df-theme` stays, so the sign-in page keeps the device's look.
- **Both cookies are renewed for a year on every visit** (`ThemeKeeper`), so a theme kept for a year never expires.
- No database change: `user_prefs` / `set_my_theme` / `session_bundle` as 0078 / 0186.
Probe `theme84.mjs` (scratchpad): 21/21 — a light-mode device opens dark signed out and signed in; Light picked from the top bar
is kept, saved and marked, and stays across Orders, Menu and a reload; an unsaved newer choice (device ember, login paper) is
kept and saved by itself; a second device opens in the saved theme; Royal picked there is followed by the first device; sign-out
forgets the mark and keeps the look. One throwaway demo, deleted.

## Flap numbers (2026-10-20)

The owner picked six split-flap designs (first shown as loaders) and approved them for the numbers people watch all
day. **`components/ui/Flap.tsx`** builds all six on the app's own tile — `Flip` in `components/ui/flip.tsx`, which gained
`say` (what a screen reader hears), `tile` (the `--tile` height), `bare` (no pins), `fast` (quick turns while shuffling)
and `quiet` (not announced as it changes); there is no second tile. The pure parts are `lib/flap.ts` (5 tests).

| Component | What it does | Where |
| --- | --- | --- |
| `FlapShuffle value` | shuffles each digit 3 + i frames, then settles, left → right, when the value changes | Control room counters; every `StatTile` flap (so Front desk's arrivals / departures / in house / rooms ready); Kitchen column counts; Staff "on duty today"; Pantry's finished / running low / enough; Pulse's free tables; Cleaning's on-it / cleaned counts; My day attendance and messages |
| `FlapSpell text` | letters flick and land | Order board "#14 READY" call (and both board counts shuffle); Pulse "Seat now" table (T4); room numbers on Rooms |
| `FlapPercent value` | counts to the % in 8 steps, a bar filling under it | Control room "% full" (resort); each checklist card; My day checklist tile |
| `FlapClock since / at` | `since`: a ticking age, mm:ss then h:mm, amber at `hurry`, red at `late`; `at`: a fixed time on a 12-hour face | Kitchen ticket age (KOT hurry/late minutes); each Pulse party's wait; Reservations booking times; My day "In since" |
| `FlapMini value` | one or two pinless compact tiles (30px and up) | Till cart count and the dish-photo `.qty`; the More sheet's Help count; My day "n new" work badge |
| `FlapBreathe value` | a shuffle count whose tile glows outward from its own edge while `value > 0` (red with `tone="alert"`) | Pulse parties waiting; Online orders new; Order board preparing; Staff feedback new (owner); Cleaning waiting |

**Sizes (after the first browser pass, the same day).** At 17–26px the board's proportions squeezed a lone digit into
a narrow black capsule and the breathing rings were drawn over the digit. Now every small flap — `size="xs"` or given a
`tile` — wears `.flip.compact` and is never under **30px** (`MIN_TILE`, so digits are ~19px): cards .8em wide, digits 64% of
the tile at 600, a tile at least .8 of its height wide. The breathing glow is a ring outside the tile's border — the
tile's `::after` with a 5px `box-shadow`, swelling from 94% to full size while it fades (`flapGlow` moves only opacity and
transform since 2026-10-22; animating the `box-shadow` itself repainted the page every frame) — never over the digits,
with 6px of room kept round it. Sizes by place: kitchen column counts and both board
counts 40px (34 on a phone), KOT age 34, Pulse glance clamp(32–40px), a waiting party's clock 30, the dish-photo `.qty`
32, Pantry levels clamp(34–48px), Cleaning 34, checklist % 34, booking times 32. **Tab-bar and bell counts stay red
pills** — a flap cannot be read at 18px, and anything bigger would cover the icon.

**Rules.** The server and first paint show the settled value — a shuffle runs only on a change after mount, so no
hydration mismatch and no layout shift; a `since` clock is drawn after mount, with an invisible same-size placeholder
until then (the server cannot know the second). One shared 1-second ticker (`useNow`) serves every clock on a page;
a fixed `at` time never subscribes. A screen reader hears `say` — the settled value — never a shuffle frame, and a
ticking clock is `quiet`. Reduce-motion: values swap without flipping, the rings stand still. Tiles stay the dark plate
in every theme (royal's solid overrides for `.flip` / `.flap-*` still apply; `.flap-bar` and the rings are solid). **Money
is never a flap** — amounts stay figures — **with one exception since 2026-11-16: the Control room's stat tiles**, where the
owner asked for the flap design on every number, "On the floor ₹2,155.00" included. There the digits stand on cards in
groups and the ₹, the commas and the paise stay small text beside them, and the figure goes back to plain type by itself
when its card is too narrow (dashboard.md). A value too long for its place falls back to plain text (Pulse's quoted wait
from 100 minutes, a room number over four characters). CSS: the FLAP NUMBERS block at the end of `globals.css`
(`.flip.fast`, `.flip.warn`, `.flip.bare`, `.flap-bar`, `.flap-ap`, `.flap-breathe`, `.qty.qty-flap`).
**Skipped on purpose:** the till's order-line item counts (text in a 60px rail card), kitchen station names (a filter,
not columns), Front desk's occupancy % (a caption under In house — the Control room carries it), Reports targets
(none exist).

## The two colourful themes — retired (2026-10-18 → 2026-11-16)

**Colourful dark** (`data-theme="colour"`, 0117 — magenta on deep indigo, built on dark) and **Colourful light**
(`data-theme="paper"` + `data-palette="bright"`, 0118 — pink and violet on lavender, built on paper) were removed on
2026-11-16 when the owner chose the four above ("keep these only, remove the rest"). Gone with them: their token blocks at
the top of `globals.css`, the COLOURFUL and BRIGHT look blocks at its end, their picker cards, swatches, icons and bar
colours; `lookFor()`, `THEME_BOOT`, the cookie regex and the type unions no longer know the names. What stays true from
them: a surface rule in a palette block skips `div[data-theme] *` (a guest page's own paper box), `.chip:not(.on)` leaves
the chosen chip alone, and `system` never resolves to a palette. Their migrations stand (never edit an applied one);
0186 tightens the check back and moves a saved `colour` to dark and `bright` to paper (the live table had neither).

## Royal classic (2026-10-18, 0119)

The owner's "rich royal colour base with classic feel … don't use multi-gradient … light background based". Worn
as paper plus a palette — `<html data-theme="paper" data-palette="royal">`, `lookFor()` maps it — so paper's rules apply.

- **Tokens** (`html[data-palette="royal"]`): page ivory #faf6ee, cards #fffdf8, `-bg-3` #f2ebdc; ink navy #1a2340,
  label-2 #4b5069, label-3 #847f70; **tint royal navy #1e3a8a with ivory on it (10.3)**; green emerald #15803d, red
  burgundy #9f1239, blue #1d4ed8, orange #a16207, violet royal purple #6b21a8, cyan #0e7490; **saffron is antique gold
  #9a7417** here.
- **The ROYAL block at the end of the file — every surface one solid colour**: the frame and side menu solid navy
  #14213d (a gold hairline where the menu meets the page, a gold marker on the current section); the screen's card
  ivory ringed in gold; cards with gold hairlines; **`.btn-filled` / `.svc-btn.go` solid navy, ivory ink, a gold inner
  line**; flip tiles solid navy plates with gold pins; a figure tile's solid top edge in navy, burgundy, emerald, gold
  in turn.
- **Classic type without a download**: `h1`–`h3` and `.large-title` in Georgia (then Iowan Old Style, Palatino, Book
  Antiqua, Noto Serif, Times — every platform has one; Tamil and Devanagari serifs follow), the PageHeader accent word
  in gold italic, `.eyebrow` in serif small caps. Numbers and flip tiles keep Oswald: their flaps are measured for it.
- **No gradient anywhere**: the block's last rules lay a solid colour over every gradient the app itself draws — the
  flip plates, the spotlight hover, `.hairline-gold`, the loading shimmer, the top progress bar, the wait bars, a dish
  with no photo, Tailwind `bg-gradient-to-*` (the control room's and Tomorrow's brief cards and their gold icon squares),
  arbitrary `bg-[linear-gradient…]` / `bg-[radial-gradient…]`, inline radial glows, the logo well's checkerboard; and
  the inline single-colour fades in Staff (a department's stripe and header) are tiled at 2 px so they read as one
  even colour without touching that screen's code. The printer-slot shadow on a ticket preview is a printed material
  and keeps its shading. `langtheme.mjs` checks every section: no surface blends two colours.
- The phone bar's chosen-section pill, written as the dark theme's green, takes each colourful theme's own tint.

## Words on screen: short and plain (2026-10-22)

The owner: "too much text — short and sweet, crisp, easy for all categories of people". Every string of 50+ characters
was rewritten (819 of them, in 143 files): a hint, subtitle, empty state or help line is **one plain sentence, aim ≤ 60
characters, never over 90**; a long explanation keeps only what a person must know — numbers, deadlines, money, legal and
tax rules, data-loss warnings, what a button does. Active voice, common words, no "please note"/"simply"/"in order to",
no repeating the heading. Measured: 173,977 → 144,033 characters of on-screen English; the long strings 77,274 → 33,912;
29 screens' visible text −21% (Neighbours −42%, Proof −40%, About −37%, Scan −35%). Left as they were on purpose: AI
prompts and schema descriptions, the bill-of-supply wording printed on receipts, the support page's grievance line,
messages to guests (WhatsApp), and data. **Write new copy the same way.** All 645 changed strings were re-translated
(Tamil, Hindi) and merged; coverage 100%. The old translations stay in the dictionaries (the engine also matches server
text the scan does not see), so don't prune them blindly.

**Second pass, same day** (the owner asked whether it was complete — it was not): staff lines still over 90 characters,
Assist's health-check causes and fixes, server messages, the guest pages (booking, ordering, queue, feedback, pay,
check-in, record, install), Master control and the emails — 190 more strings. Long text left by area: Master control
5,901 → 2,858 characters, guest pages 5,157 → 3,271, emails 706 → 467, Assist/API 16,225 → 13,627 (what remains is the
model's own prompts). Left over 90 on purpose: the tax guide's paragraphs (each holds three or four legal rules), the
legal pages, AI prompts, `.select()` column lists, and theme gradients. 41 more strings re-translated; coverage 100%.

## Motion that never stops runs on the compositor (2026-10-22)

The owner asked for "a lightweight feel". A trace of an idle screen on a phone profile (412, 4× slower CPU — `trace60.mjs`)
found the main thread restyling and repainting **~24 times a second with nobody touching anything**, on every screen: the
Assist mark's idle breathing (`am-breathe`, `am-halo`) animated shapes *inside* an SVG, and the browser cannot hand those
to the compositor. Every tap then waited behind that work. Rule, for anything that loops or ticks on its own:

- **Move only `opacity` and `transform`, and only on a box** — an element, a pseudo-element, or a whole outer `<svg>`.
  Never a `<path>`/`<circle>`/`<g>` inside an SVG, never `box-shadow`, `filter`, `background-position`, colour or size.
- Split an SVG into stacked SVGs when one part must move (the Assist mark at idle: glow box, tile, spark, hinge line —
  `components/assist/Mark.tsx`; the clock: face, second hand, cap — `AnalogClock.tsx`). A ring that pulses is a
  pseudo-element with a fixed `box-shadow` that scales and fades (`flapGlow` on `.flap-breathe`).
- A one-off (a flip, an entrance, a short "thinking" state) may stay as it is; it ends.

Measured after (`trace60.mjs`, idle 4 s, `IDLEAT=/orders`): style/paint passes **~97 → 4**, the same screen with every
animation switched off 0. `idle61.mjs` lists every running animation and repeating timer per screen; anything new marked
FOREVER must follow the rule above.

## The whole app in Tamil or Hindi (2026-10-18)

Two more choices beside English and the second-line languages: **தமிழ் — முழுவதும்** and **हिन्दी — पूरा ऐप**
(`df-lang` = `ta-all` / `hi-all`, `LANGS` in `lib/say.ts`, grouped *Words on the buttons* / *The whole app* in the
top-bar menu and in Settings). Every screen is written in English and **stays that way** — nothing in the sections
changed. Instead:

- **`components/ui/FullLanguage.tsx`** (root layout) walks the page and puts the language over every piece of
  English the dictionary knows — text nodes, and `placeholder` / `title` / `aria-label` / `alt` — then keeps a
  MutationObserver on the body, so whatever React draws next (a new screen, a toast, a live count) is translated
  before it paints. One observer for the whole visit; a navigation only asks whether the page is one that stays
  English. Switching back puts the exact English back (every change is recorded; `revert()`).
- **`lib/i18n/engine.ts`** decides what a piece becomes (8 tests): an exact match (whitespace collapsed); the same
  with a trailing `:`/`.` set aside; a **template** (`"{0} min ago"`, `"Room {0} · {1}"`) whose values are kept, or
  translated when they are known words, and may move where the grammar needs them; month and day names in a date.
  Names, dishes, rooms, zones, amounts are not in the dictionary and stay as written — that is right.
- **The dictionaries** are `public/i18n/{ta,hi}.<content-hash>.json` (~5,200 entries each), fetched only on a
  device set to a whole-app language; `LANG_BOOT` (`lib/i18n/scope.ts`) starts the fetch in `<head>` before the
  app's scripts, sets `<html lang>` and holds the page invisible (`data-lang-pending`) until the first pass, so the
  English never flashes — after 2.5 s it shows regardless. `sw.js` caches `/i18n/` for offline.
- **Left in English on purpose** (`ENGLISH_ONLY` in `scope.ts`, and `[translate=no]`): the guest-facing pages (a
  guest reads them on their own phone), the legal pages (the English is binding), Master control, the landing page,
  printed receipts, and the language menus themselves — each choice is shown in its own script so whoever picked the
  wrong one can read their way back. PDFs and the receipt printer stay English: their fonts have no Tamil or
  Devanagari letters.
- **Fonts and spacing** (`THE WHOLE APP IN TAMIL OR HINDI` at the end of `globals.css`): the app's fonts have no
  Tamil or Devanagari, so the stacks name the device's (Noto, Tamil Sangam / Kohinoor, Nirmala, Latha, Mangal) —
  nothing extra is downloaded. `letter-spacing` is forced to normal (it breaks the joined letters; the Devanagari
  headline bar fell apart) and headings get 1.32 line-height (vowel signs were clipped at 1.05).
- **Adding a screen or a string**: `node scripts/i18n-check.mjs` reports coverage (100% on 2026-10-18: 4,529
  strings + 617 templates); `--missing f.json` lists what is new; translate it by `docs/i18n-brief.md` (rules +
  glossary — the same words everywhere: மேசை, அறை, ஆர்டர், பில் / टेबल, कमरा, ऑर्डर, बिल); `--merge f.json` writes
  new hashed files and repoints `lib/i18n/files.ts`. Text the database sends (Tomorrow's labels, an RPC's message)
  is not in the code — walk the screen in Tamil (`langtheme.mjs` writes what is left in Latin letters per section)
  and add it the same way.

**Traps met building it — read before touching `FullLanguage`:**
- **Hydration (React #418).** On a full load React adopts the server's HTML piece by piece; a piece whose text has
  already changed under it is thrown away and drawn again. So text is changed only once React has adopted its
  element (it carries React's `__reactFiber$…` key); the rest waits in `later` and is picked up every 120 ms, for at
  most 8 s. The first run without this logged #418 on two sections.
- **A template is not a sentence.** `"{0} to {1}"` swallowed *"11 dishes have no recipe … in Menu to place them."*
  and came out half-translated. A template's values must look like values — no sentence punctuation, few words,
  fewer still when the template has little text of its own (`fits()` in the engine).
- **English endings glued on in code.** `arrival{n === 1 ? "" : "s"}` leaves a lone "s" text node after the
  translated word — blanked; `"{0} dish{1}"` — a value right after a letter is an ending and is dropped.
- **Headings drawn in two pieces.** `PageHeader` renders *title* + `<em>`*accent* ("Front" + "desk", "Neigh" +
  "bours"): a heading with an `<em>` is translated as one phrase into its first piece (`doWhole`).
- **A short template can match anything** — one with fewer than two letters of its own ("{0} · {1}") is never used.

## How it works

**Tokens, never raw colour.** `var(--color-tint)`, not `#4cd964`. The paper theme redefines every
token; a hard-coded hex survives the theme switch and looks wrong in one of them.

**Careful: some token names lie.** `--color-saffron` is aliased to `--color-tint` (green) in the
dark theme, and `--color-mint` is the same green. A "saffron" border is green. This cost us a whole
housekeeping board that showed amber *Clean* pills inside green frames. If you want amber, say
`var(--color-orange)`.

**Unlayered beats layered.** Rules in `globals.css` are written outside `@layer`, so they win
against Tailwind utilities. That is why `!important` appears in a few places, and why a plain class
like `.stat-grid { gap: 12px }` will beat a `gap-4` utility on the same element.

**Specificity inside the file is source order.** `.flip-stat .flip` and `.flip.sm` are both
`(0,2,0)`; the later one wins. If you add an override, put it after the rule it overrides and say
so in a comment.

**The split-flap rule.** `StatTile` renders short counts as flaps and longer values as a display
numeral:

```ts
const flappable = (v: string) => v.length <= 4 && /^[0-9]+([%/][0-9]*)?$/.test(v);
```

Four characters is two flaps plus a sign. `₹8,85,154.72` is twelve flaps and no card is that wide,
so money stays a figure. **Flaps count things, the numeral states amounts** — that is a rule, not an
accident. Both sit in the same vertical band so a mixed row lines up.

**No-hole rows.** Two patterns, pick by what you know:
- `.stat-row` — flex, `flex: 1 1 158px`. Use when the tile count is unknown; it never leaves a gap
  until the last line holds exactly one tile.
- `.stat-grid` + a count-aware track string (see `TRACKS` in `dashboard/Overview.tsx`). Use when you
  know the count; it is hole-free at every width.
- `.board-row` — flex, `flex: 1 1 300px`, for full panels that must share a top and a bottom.

**Touch.** Under `@media (pointer: coarse)` the kit grows: `.icon-btn` 36→44, `.btn` gets
`min-height: 44px`, `.stepper` buttons 40→44, `.tap`/`.tap-square` exist for anything the kit does
not cover. An inline text
link is exempt from the *width* rule (WCAG 2.5.5) but not from the height rule.

## Before you edit

- **Simple Service — the Dining screens' language (2026-10-15, the owner's "easy for every employee").** The
  SIMPLE SERVICE block at the end of `globals.css`, used by Orders, the till, Kitchen, Reservations, Pulse,
  Online orders, Menu, Pantry and Customers (Billing was put back to its own design at the owner's request):
  - **One colour = one meaning.** `.st-free` (dashed), `.st-new` ordered (blue), `.st-cook` cooking (amber),
    `.st-ready` food ready (green, ringed on the floor), `.st-eat` eating (neutral), `.st-bill` bill printed
    (violet — new tokens `--color-violet`/`-2`), `.st-late` (red), `.st-hold` reserved (amber, dashed), `.st-clean`
    paid and left, being cleaned (cyan, dashed — `--color-cyan`/`-2`, 0111; `--color-sky` is Ordered's blue). Each sets
    `--st` (hue), `--st-2` (wash), `--st-ink` (the hue as text — darkened toward the ink in paper, where a hue on
    its own wash measured ~3:1) and `--st-on` (text on a solid `--st`). `--color-orange-2` is new too. Where a
    table stands is `orderState()` / `isLate()` in `lib/service.ts` (3 tests): a printed unpaid bill, then food
    at the pass, then the fire, then a new ticket; LATE is a dish still waiting or cooking past
    `kds_target_minutes`.
  - **Pieces:** `.svc-btn` (56px; `.xl` 64, `.sm` 44; `.go` green, `.quiet`, `.ink`, `.st` in the state's hue,
    `.no` red) · `.svc-chip` (state chip with a count `<b>`) · `.svc-head` (the screen's icon square, title,
    one sentence — `SvcHead` in `components/ui/Service.tsx`, which also has `StateChip` and `SVC_ICON`) ·
    `.svc-table` (a floor table) · `.svc-steps`/`.svc-step` (1 · 2 · 3) · `.svc-cat` (a category tab — picture and word, 48px) ·
    `.svc-dish` (a picture card: `.pic` 16:10, `.qty` badge, `.flag`) · `.svc-add` · `.kt*`/`.kcol*` (the
    kitchen's paper ticket — it overrides `--color-steel`, `--color-label`, `--color-chili`… inside itself, because
    the paper is light in both themes and a graphite grey on it measured 2.7:1).
  - **Words in English with Tamil or Hindi under them** (`lib/say.ts` `WORDS`, 4 tests; `components/ui/Say.tsx`) — the
    Dining screens, since 0109 the main buttons and tabs of Expenses, Checklists, Payroll, Outlets and Staff, and since
    0111 / 0113 the Cleaning and Work boards. A
    second line ellipsizes rather than overflow, so pick the short floor word ("ஆள் சேர்", not "பணியாளர் சேர்", for *Add
    staff* in a half-width button at 412) and check it with `limits.mjs`, which measures every second line.
    The device's choice is the `df-lang` cookie (like `df-theme`), read by the app layout into `SayProvider`;
    `<Say w="take_order" />` renders English with a `.say-alt` line under it; `LangButton` in the top bar and
    `LangPicker` in Settings → Appearance set it. Only the Dining screens' button words are translated — the
    translations are short floor words and should be read by someone on the floor. `catIcon(name)` guesses a
    category's picture from its name for the till and the Menu chips (`CatIcon` resolves it on the client).
  - **Three traps met building it.** `.svc-steps` sets `display` unlayered, so a plain `lg:hidden` loses — write
    `lg:!hidden`. `:where(button) { min-height: 40px }` is unlayered too: a `min-h-12` on a button comes out 40px;
    write `!min-h-12` (a `.svc-*` class wins on its own). And `cn` from `components/ui` is a client export — a
    server component that calls it crashes ("Attempted to call cn() from the server"); use `clsx` there.
  - **A big button's label never wraps** (`.svc-btn > span`, the English line of `.say`); give the row room
    instead, or let the second-language line ellipsize.

- **Things arrive quickly, and nothing animates a blur** (`enter` in `lib/motion.ts`, 2026-10-13). A screen
  (`pageV`, `app/(app)/template.tsx`) slides in over 160 ms — opacity and 12px, no scale; a tile or section
  (`Reveal`, so every `StatTile`) rises 8px over 160 ms with its caller's stagger capped at 80 ms; list items
  (`itemV`) are 12 ms apart (35 before — a floor of 28 tables took a second to appear); a kitchen ticket keeps
  its spring but not its blur. The old page spring kept a ready screen semi-transparent for ~330 ms after its
  data had arrived, on every tap; and an animated `filter: blur()` repaints the whole blurred layer every
  frame, the most expensive thing to ask of a budget phone. Sheets, flip tiles and press feedback are
  unchanged. `motioncheck.mjs`: every screen reached by a tap ends at opacity 1 with no transform and nothing
  left faded or blurred — both property kinds, both themes, five widths.
- **`Field` ties its label to its control** (`useId` + `htmlFor`, given to a plain input, select or textarea
  child): 48 of 50 inputs on the till, billing and front desk had no accessible name. **Toasts** sit in a
  `role="status" aria-live="polite"` region, so a screen reader announces them.
- **A write that must change a row** goes through `wrote(result, "what to say when nothing changed")` with
  `.select("id")` on the write (`lib/wrote.ts`): a refused write changes no row and returns no error.
- **`Switch` without `label` returns the bare `button role="switch"`** and takes `name` for its
  `aria-label`. Use it inside a row that is a `<label>` (Storefront, Loyalty): the row does the
  tapping. With `label`, it still wraps itself in a label as before.

- **A field inside a grey panel takes the card colour.** Any element with `bg-[var(--color-fill)]`
  gives its inputs/selects/textareas `--color-bg-2` (white in paper) and a hairline — they used to be
  the panel's own grey and disappeared (Settings → Razorpay, Add a table).

- **A field inside a grey panel takes the card colour.** Any element with `bg-[var(--color-fill)]`
  gives its inputs/selects/textareas `--color-bg-2` (white in paper) and a hairline — they used to be
  the panel's own grey and disappeared (Settings → Razorpay, Add a table).

- **Every `<select>` (58) is styled in the DROPDOWNS block of globals.css, nowhere else.** Closed:
  the field surface with a chevron in a 26px round chip (a background SVG, a darker one in paper).
  Open: under `@supports (appearance: base-select)` (Chrome/Edge 135+) the list is a styled
  `::picker(select)` card — 16px radius, shadow, 40/44px option rows, hover wash, `::checkmark` tick —
  springing open via `@starting-style`. **The list is at least as wide as its field**
  (`min-width: anchor-size(width)`, 2026-10-13) — it was as wide as its longest option. Probe:
  `dropdown.mjs` (open, read, pick, both themes) and `dropdown-dialog.mjs` (inside a Sheet).
- **On a tablet the list is ours, the field's width** (`components/ui/TouchSelect.tsx`, mounted in the
  app and Master control layouts, 2026-10-13). The iPad's native menu is as wide as its longest
  option and floats over the middle of the field — New room → Type was a 370px menu on a 780px
  field — and a page cannot size it.
  - **When it takes over:** the browser cannot style the list (`CSS.supports("appearance:
    base-select")` is false — every iPad browser is WebKit), the pointer is coarse and the screen is
    640px or wider. A *tap* on a select is then caught on `touchend` (capture, `preventDefault`: no
    click, no focus, no native menu, no keyboard). A drag of more than 10px is left alone.
  - **What opens:** a `role="listbox"` (`[data-touch-select]`, `.touch-select` in the DROPDOWNS
    block) in a portal, exactly the field's width, 6px under it — or above it when there is more
    room there — up to 340px tall. It has 44px rows, the chosen one tinted and ticked, and group
    labels. The field wears `select[data-open]`, the open ring.
  - **A pick:** the select's value is set through the native setter and `input` and `change` are
    fired, so a React onChange (Tax's *What is it* drives the form) and a form's FormData both see
    it.
  - **Closing:** a tap outside closes the list only (a backdrop at z-70, above a Sheet's z-50).
    Escape is stopped before the dialog's own handler. A scroll elsewhere or a resize also closes it.
  - **Who keeps the native control:** phones (the wheel), mice, keyboards, `multiple`/`size`
    selects, and any select with `data-native`.
  - **Testing it:** Chrome supports base-select, so `fivefix.mjs` hides it from JS with
    `Page.addScriptToEvaluateOnNewDocument` (`CSS.supports` answers false) and taps with
    `Input.dispatchTouchEvent`. That proves the list, the pick and the close. That the iPad's own
    menu stays shut is the `touchend` rule, which only a real iPad can show.
- **Never use the `background:` shorthand on an input/select/textarea rule.** It resets
  `background-image` and `background-repeat`: the hover and focus rules erased the chevron in dark
  and, re-applied by the paper rule, tiled it across the whole box in paper. `background-color` only.
- **The custom `Select` component** matches: 48px, 14px radius, the green focus ring (it was amber),
  the chevron in the same round chip.

- **`.switch` sets its own `min-height: 31px; min-width: 51px`.** It is a `<button>`, so the control
  floor (40px, 44 on touch) stretched it to 51×44 with the 27px knob riding the top edge. The
  finger-sized target is an invisible `::before` (inset -7px -4px → 59×45). Probe: `swprobe.mjs`.

- **Grid children may shrink: `@layer base { :where(.grid) > * { min-width: 0 } }`.** Without it a
  single-column grid on a phone (a bare `grid`, or `lg:grid-cols-…` below lg) sized its one
  implicit track to the widest child's *content* — a scrolling chip rail, a row of buttons — and
  the page column came out 434px on a 390px phone, cut off on the right (Scan, Storefront, Orders,
  Dashboard at 375). It is in the base layer so a `min-w-*` utility on a child still wins.
- **`hidden` loses to unlayered element styling.** The app styles `input[type=checkbox]` unlayered,
  so `className="hidden"` on a checkbox showed it anyway (Storefront had a second tick beside every
  switch). Use the `hidden` attribute plus `style={{ display: "none" }}`.
- **There is no `.btn-primary`.** The kit has `.btn-filled`; a `Link` given `btn btn-primary`
  renders as plain text.
- **Text links get height, not width**: `.card-title a`, `.legal-links a` and `.tap` are 40/44px
  tall with a negative margin so the line does not move. A text link is exempt from the width rule.
- **A `.card-title` with a `.footnote` child stacks on a phone** (under 640px: column, 4px gap). Beside
  the title the note ran down the right in a narrow column and broke the title over two lines (Tax →
  Returns, "Outward supplies"). It applies everywhere the pair is used; from `sm` they share a row.
- **A track that scrolls sideways gets a `Rail`** (`components/ui/Rail.tsx`, imported directly, not
  from the index). It renders the track (`className`: its flex, gap, padding, mask) inside a
  `relative` wrapper (`wrapClassName`) and, **only while something is hidden past the edge**
  (`scrollWidth > clientWidth`, re-measured on scroll, resize and child changes), a `.rail-arrow` on
  the right: a 34px see-through disc (`--color-bg-2` at 66%, blurred, opacity .8, 1 at hover) in a
  40px button, 44 on touch. A tap scrolls ¾ of the track — or straight to the end when less than
  160px would be left after it, so one tap never stops with the last item half under the arrow
  (2026-10-13). At the end it turns round (`data-end`,
  "Back to the start") and a tap goes back to 0. The arrow lives in the wrapper, not the track, so
  the track's fade mask never fades it; it is centred with `top/bottom: 0; margin: auto`, not a
  translate, because buttons scale on `:active`. A track with `pb-*` passes `arrowClassName="!bottom-2"`
  so the arrow centres on the items. While it overflows the track carries `data-rail-more`, whose
  `::after` is a 36px spacer so the last item scrolls clear of the arrow. With `label` the track is
  `role="group"` with that `aria-label` — probes find a rail by it. Used on Rooms (state chips) and
  the till (Order line, Categories, Goes well with). Probe: `rails.mjs`.
- **Copy and share go through `lib/clipboard.ts`, never `navigator.clipboard` / `navigator.share`
  directly.** `copyText(text)` tries the clipboard, falls back to a hidden textarea + `execCommand`,
  never throws and returns whether it worked; `shareText(data)` returns "shared", "cancelled" (the
  person closed the sheet — not an error) or "unavailable" (no share here: copy instead). Seventeen
  call sites wrote the clipboard bare; a refused write was an uncaught error while the button still
  said "Copied", and closing the iPad share sheet threw (Tomorrow's brief, an invoice's Share).
- **A visually hidden file input needs `sr-only !w-px !h-px !min-w-0 !p-0 !border-0`**: the
  unlayered `input` width beats `sr-only`, and the invisible input stuck out of its dialog (Menu →
  From photo, Inventory → Record purchase), the same thing the logo upload hit.
- **`AnalogClock`** is a 100×100 SVG: a ring (`--color-label`) round a face (`--color-bg-2`), 48 minute
  dots (`--color-label-3`), 12 hour bars (12/3/6/9 longer and thicker), rounded hour and minute hands
  in the ink colour, a red second hand (`--color-red`) with a disc near its tip and a red cap. So the
  face is white with a black ring in paper, graphite with a light ring in dark. Hands rotate about
  `50px 50px` in the view box (`transform-box: view-box`); only the second hand has a transition — a
  small overshoot tick, dropped for the one update a day when its angle resets. **Since 2026-10-22 it is three layers in a
  `span.analog-clock`**: the face and the hour and minute hands (the 60 marks are `FACE`, drawn once, not every second),
  the second hand as its own SVG turned as a box about its centre (so the tick is a compositor transition), and the cap on
  top. A transition on a shape *inside* an SVG ran on the main thread for a fifth of every second. Size it with classes
  on the component (`h-16 w-16 md:h-[76px] md:w-[76px]` on the dashboard).
- **`Ticket` (the KOT paper) has a `top`**: `"tear"` (the torn edge, the default — the kitchen board
  uses only this) or `"slot"` (it comes out of a printer slot: no torn edge, the machine's shadow
  across its top, and one mounted after first paint feeds down 44px from behind the machine). The
  machine is `components/receipt/PrinterHead.tsx` — the bill printer's body, vent, LED, slot and
  teeth (`.printer-*` in globals.css, shared with `PrinterOutput`), one slot inset `mx-3.5`. It is
  dark green in both themes, like the bill's.

- **`Sheet` (every dialog) lives in the *visible* viewport, not the layout viewport.** Its frame
  takes `top`/`height` from `window.visualViewport` on resize and scroll, so with an iPad keyboard
  up the dialog shrinks to the space above it instead of losing its title off the top and Save off
  the bottom. The dialog is `max-h-full` of that frame, the header is `shrink-0`, and only
  `.sheet-body` scrolls. The scrim is `fixed` and reaches half a screen past each edge, so a page
  Safari has shifted never shows through undimmed. While open, `html` and `body` are both
  `overflow: hidden`, and both are put back on close. Probe: `dlg.mjs` (8 sizes, including
  1194×420 and 834×560 for the keyboard) and `dialog-audit.mjs` (35 dialogs, 0 with two scrollbars).
- **On a touch screen nothing in a `Sheet` takes focus by itself** (2026-10-13). A field's `autoFocus`
  raised the keyboard as the dialog opened, and the frame then shrank to the strip above it — on an
  iPad with a keyboard case, above a shortcuts bar Safari reports as ~200px taller than it is:
  "Edit ingredient" opened 344px tall in a 588px window, its first label and last field cut off and
  empty screen under it. `Sheet` now blurs a focused field inside it in a layout effect when the
  pointer is coarse — after the fields' own `autoFocus`, still inside the tap — so the dialog opens
  at its own height (up to the screen less 48px, centred; a bottom sheet on a phone) and the keyboard
  comes when a field is tapped. A mouse keeps the cursor in the first field. Keep `autoFocus` on the
  first field of a form: the laptop wants it, and the touch screen no longer pays for it. Probe:
  `dlg2.mjs` (15 — Edit ingredient, New dish, Record purchase at 1000×588, 1194×834, 834×1112,
  412×915 and 1440×900).

- **A utility cannot recolour a kit card.** `.feather`/`.card` set `background` and `box-shadow`
  unlayered, so `bg-[…]` and `ring-…` on the same element silently lose — the till's "selected"
  green ring never rendered for that reason. Add a state class next to the kit rule instead
  (`.feather.picked`, `.feather.filled`) or use an `!important` utility, which does win.

- **Check all five themes.** Set the `df-theme` cookie to `paper`, then `colour`, `bright` and `royal`, and look. Half the colour bugs
  in this app's history only existed in one theme.
- **A grid track must be `minmax(0,1fr)`, not `1fr`.** A grid item defaults to `min-width:auto` and
  refuses to shrink below its content — this pushed the till rail off a phone and overflowed the
  calendar by 258px. Pair it with `min-w-0` on the item.
- **A flex item's `inline-flex` is blockified to `flex`.** Do not detect a button's shape by its
  computed `display`.
- **`mask-image` on a scroller is fine, but scope it.** `.toolbar-group` fades its clip edge only
  when it holds no `input`/`select` and is not `.toolbar-end` — otherwise it fades the right edge of
  a field or of the primary button.
- **A `StatTile` row with no flap tile is `.stat-flat`.** The figure's `--stat-band` min-height
  exists to line a money figure up beside a split-flap tile; on a row of nothing but figures it
  floats the number in 107px of space (Reports at 834). `.stat-flat` on the row sets the band to 0.
- **A slider is `input[type="range"].range`.** The base range is the 6px track with a 28px knob;
  `.range` makes it 44px tall, fills the track in the tint to `--pct` (the screen sets it from
  min/max/value) and turns off the input hover wash and focus ring that would otherwise paint the
  box. The Notifier's volume slider still uses the bare base control.
- **A checkbox is the global 24px box and a radio the global 22px ring — never sized on the element.**
  Both are `appearance: none` and drawn in `globals.css` (`input[type="checkbox"]`,
  `input[type="radio"]`, the mark as `::after`). A utility on the element breaks them: `!w-auto`
  collapsed the Tomorrow buy list's box to 8px wide — a green capsule on a phone — and `w-4 h-4
  accent-saffron` made a 16px native box elsewhere. Three recipes were in use across 24 inputs
  (2026-10-12); all stripped. Probe `cb.mjs` (20 controls on 12 pages × 2 widths).
- **`.toolbar-end` never shrinks, so count its buttons.** It is `flex: 0 0 auto` above 720px; four
  or more actions are wider than the content column at 834 and the primary ran off the page on Menu.
  A `.toolbar:has(> .toolbar-end > .btn:nth-child(4))` rule stacks such a toolbar from 721 to
  1183px and from 1280 to 1363px (the full sidebar takes 256px of the column there) and wraps its
  actions into full rows. Two- and three-button toolbars are untouched.
- **Never add a chart library.** The gauge and the week curve on the dashboard are hand-drawn SVG
  paths on purpose: the control room is the most-opened screen in the app and should not ship a
  plotting engine to draw five arcs.
- **`.flip`'s `--tile` is a height.** The width follows from the character count, so a three-card
  tile (`6/12`) is half again as wide as a two-card one. That overran a 412px phone by 9px until the
  `@media (max-width: 480px)` rules started sizing the row for its widest tile.
- **The housing hugs its cards; it does not host them.** Letting a captionless tile stretch to the
  card put 86px of flaps in a 226px plate — 38% covered — and looked like an empty tray. That is
  exactly the "bare face" the `.6` min-width floor on `.flip` exists to prevent; the comment there
  says so. Do not try it again.
- **A board tile is not a card tile.** `.flip`'s housing starts at `#1c1d24`, which *is*
  `--color-bg-2`, so on a card its top edge is invisible and the 3px near-black border reads as a
  hole punched in the card. `.flip-stat` overrides the housing, the flap halves and the pins for
  card use. On the graphite wall the original is right — leave it alone there.
- **Container query variants work on the Tailwind we have (4.3).** `@[26rem]:flex-row` and
  `@max-[15rem]:` are generated and fire at the right width. `otacards.mjs` measured a strip
  section's `flex-direction` turn from column to row exactly at a 416px card (2026-10-13), and
  Housekeeping's `@[15rem]:` works the same way. An earlier note here said they were not generated;
  that was an older v4. The plain `@container (min-width: …)` block in this file still works too. The
  `@container` *utility* applies `container-type: inline-size`. Keep the units in **rem**: px and rem
  thresholds are not sorted against each other (see `min-[100rem]` on Orders).
- **A card's actions along its foot are `CardStrip`** (`components/ui/index.tsx`, 2026-10-13). It
  draws a hairline across, a tinted band, and one equal section per action split by hairlines, edge
  to edge — the Menu card's footer, which the owner pointed at. `actions: StripAction[]` takes
  `{ key, label, icon, tone?, onClick?, href?, external?, disabled?, aria? }`, up to four. A section
  is a `<button>`, or an `<a>` when it has `href`; `external` opens a new tab. Tones:
  - `go`: the main move, on a soft green. It is
    `linear-gradient(green-2) over --color-bg-2`, so it stays green on a red overdue card; plain
    `--color-green-2` over the red wash came out olive.
  - `red`: removes.
  - `quiet`: the default.

  `data-*` props pass through to the strip (`data-actions`, `data-doc-actions`), and each section
  carries `data-act={key}`. The strip is its own `@container`: while a section would be under ~104px
  (26rem for four, 19.5rem for three, 13rem for two, 6.5rem for one) its icon sits over its word, 56px
  tall; wider, icon beside word, 44px. The icons are 15px. To use it, make it the card's last child
  on a card with no padding of its own: `!p-0 overflow-hidden flex flex-col`, with the content in a
  padded `flex-1` div. Then the strip sits on the bottom edge however tall the grid row makes the
  card. Used by Channels (OTA cards) and Tax (filing and document cards). Housekeeping keeps its own
  copy (`FOOT`, 40px on an iPad at the owner's request); the Menu card's footer is a band of its own (a row of controls, not equal sections).
- **A container query measures the content box.** A 268px card with `p-5` is a 228px container, so
  a `15rem` (240px) threshold never fires on it. Subtract the padding when you pick the number —
  and check the widest row too: a four-across card at 1920 is 271px, one pixel under 17rem.
- **A background and its foreground must travel together.** `.feather` sets `background` in an
  unlayered rule, so a Tailwind `bg-*` utility on the element loses to it — but the matching
  `text-*` wins, because `.feather` does not set `color`. Writing `bg-ink text-on-label` on a card
  therefore applied *only the text half*: `#0a0a0d` on the `#1c1d24` card, **contrast 1.22** where
  WCAG wants 4.5, on every occupied table on the floor plan. Use `.feather.filled` (or
  `.keycard.occupied`), which declare the pair together in this file.
- **A muted colour on an inverting card must derive from `--color-on-label`,** not be a fixed
  value. Both of those classes flip surface *and* text between themes, so a hard-coded
  `rgb(10 10 13 / .62)` secondary line is right in one theme and invisible in the other. Use
  `color-mix(in srgb, var(--color-on-label) 64%, transparent)` and read it as `--card-muted`.

### Measuring colour — two ways a probe will lie to you

Both of these invented failures that did not exist, and cost real time chasing them:

- **`getComputedStyle().color` is not always `rgb()`.** Tailwind's `/alpha` utilities compute to
  `oklab(…)`, and `color-mix()` computes to `color(srgb r g b / a)` — whose components are **0–1,
  not 0–255**. Parsing those as channels turns white-at-64% into near-black. Convert through a
  throwaway element, and scale by 255 when the string starts with `color(`.
- **Start the surface walk at the element, not its parent.** A leaf that paints its own background
  (the nav avatar, a pill) *is* the surface under its own text. Walking up first reports the dark
  gutter behind it and fails a perfectly legible chip.

`audit-contrast.mjs` in the scratchpad does both correctly: it walks every text node in `main`,
composites translucent colours onto the real surface, and applies WCAG's 3.0/4.5 split by size and
weight. Worth rebuilding when you touch colour.

### Known contrast failures, measured 2026-10-08 — not yet fixed

Audited `/orders`, `/rooms`, `/housekeeping` (247 text nodes). None of these are in the card
surfaces; they are the status colours, and they want a decision about the palette rather than a
patch.

| Where | Theme | Measured | Needs |
| --- | --- | --- | --- |
| **The master-mode banner** — "Master mode", the property name, the note | paper | **1.11 – 1.50** | 4.5 |
| Status pills: "Clean" amber on cream, "ready" green on green-tint | paper | 2.74 – 2.97 | 4.5 |
| Count chips (`num opacity-70`) — amber, green, blue, red on their tints | paper | 2.34 – 3.64 | 4.5 |
| The red notification badge — white on `--color-red` at 10px | both | 3.41 | 4.5 |
| "Out of order" pill, red on red-tint | dark | 3.98 | 4.5 |

The banner is the serious one: in the paper theme its text is **effectively invisible** (1.11), and
it sits on every page while a master is acting as a property. The pills and chips are a systematic
issue — a tinted-background pill using its own hue as the text colour is about 3:1 in the paper
theme across the board, so fixing one means fixing the recipe.
- **The stat card is three slots: the label row, the number band, the foot (2026-11-11).** It was
  laid sideways for one commit — number left, words right — which suited an 86px flap tile and
  punished a figure: `₹8,85,154.72` came out at 23px beside a three-line caption. A figure is the
  headline and takes the full line (`.stat-fig`: 34px from 14rem of content, 38px from 16rem, else
  `--fig-narrow` from its own length so nothing overflows a 144px phone card). Until 2026-11-11 the
  caption stood beside the number when it fit and dropped under it when it did not, so one row of
  Tomorrow's four drivers read "[00] of 24 rooms" three times and "[15%]" over "0 comparable days"
  on the fourth (the owner: "alignment issue"). Now the caption always sits in the **foot**
  (`.stat-foot-slot`, `margin-top: auto`): a 2px hairline rule (`.stat-rule`) and the caption
  under it (`.stat-cap`, one line reserved even when there is none), pinned to the card's bottom
  edge, so every card in a row has its label, its number, its rule and its caption on the same
  four lines. A percentage value fills the rule to itself (`percentOf` in `StatTile`) — the number
  is also its meter — in the tint, or the tone's colour (`--stat-hue`). The label row is `min-h-5`
  so a card with the status light and one without start their numbers on the same pixel (it was
  1px off). The tone is that status light at the end of the label row — a 20px tinted halo around
  an 8px dot, pulsing when it is an alert — only when there is a tone; the card carries it as
  `data-tone`, which colours the border, the caption (alert) and the tile's rim and glow. (It was
  an absolute `.stat-pip`; `.pulse-dot`'s `position: relative`, declared later, beat it and dropped
  the alert dot into the flow over the label.) Verified by `harness34.mjs` (testing-and-gates.md):
  309 checks at 1920/1440/1194/834/412 in all five themes.
- **One band for flaps and figures.** `.stat-body { --stat-band }` is the flap tile's height *and*
  the figure's `min-height`, so a counted number and a priced one share a baseline on one row. It
  is the same `cqw` clamp as `.flip-stat .flip { --tile }` — keep the two identical, or point the
  tile at the variable. A container query cannot match the container itself, which is why the
  variable sits on the body inside the card.
- **Stat rows go four-across from `min-[900px]`, not `lg`.** At `md` (768) a 12-character figure
  overflowed a 105px content box by 14px; 900 is the first width where four-up genuinely fits.

## Verify

```
node toolbars.mjs        # 24 checks — chip rails at 4 widths, nothing clipped, no spill
node design-test.mjs     # 21 checks — the till, the invoice pane, the phone sheet
node dialog-audit.mjs    # 35 dialogs, 0 with two scrollbars
pnpm lint && pnpm typecheck && pnpm build
```

Then look at it, in both themes, at 1440 and 412.

## Ember (2026-11-16, 0186)

The owner's "one more theme, exactly like this video" — the Mercato commerce console: a wood-panel menu with a gold chip over
each group and a dark tray under it, bevelled grey pills with a thin left marker (and an arrow only on the rows that open), a drop-down of mono capitals
under the open row, an LED clock; near-black cards with a glossy icon square; a greeting and an avatar pill in the top bar.
Worn like Royal, but on dark — `<html data-theme="dark" data-palette="ember">` — so dark's rules apply and the
palette repaints them; `lookFor()` maps it (6 tests), `THEME_BOOT`, the cookie regex, `lib/auth.ts` and `themeAction.ts`
know the name, and 0186 resets `user_prefs_theme_check` and `set_my_theme` to the four themes (dry-run `dry186.mjs`, 8 checks rolled back;
**applied to the live database on 2026-11-17** — data-and-rls.md; before that the live write was refused to the session). Until it was
applied a person's Ember choice holds on the device (the cookie) but cannot be saved to their login, and a login whose saved
theme is another one is put back to that one on the next page.

- **Tokens** (`html[data-palette="ember"]`, beside the others at the top of `globals.css`): page #111216, cards #1b1c22,
  `-bg-3` #25262e, bezel #0a0a0c; label #f4f2ee / label-2 #a9a8a3 / label-3 #74736e; **tint orange #f07b1d with dark ink on it
  (6.9)**; green #2fcf7f, red #ff6b61, blue #6ea0ff, orange (amber, a step off the tint) #f4a63a, violet #a78bfa, cyan
  #22d3ee; saffron is the orange tint. On a card: label 15.2, label-2 7.1, label-3 3.6, the tint 6.1, every hue 6.1–9.4.
  The white initial on the orange logo key and avatar is 2.8 — it is a mark, not reading text, as in the picture.
- **The EMBER block at the end of the file** is the look; **the shape is React's**: `useEmber(initial)`
  (`components/shell/useEmber.ts`) reads `<html data-palette>` and follows it live, and the app layout passes the cookie's
  (or the login's saved) answer so the first paint already has the right shape. Under it:
  - **The menu** (`Nav.tsx`): the `.deck > aside.ink-panel` is walnut — an inline SVG `feTurbulence` grain, vertical
    streaks, a bronze rim — on a 28px radius with a 10px margin; the property is a dark card with a 44px orange key (**the open drawer's ✕ is a key inside that card**, 2026-11-26, the
    owner: "that cross button design and placing is not looking good" — it was the round frosted key at `right-4 top-6`, which
    is the card's own right edge, so it sat on the card's border with the name under it; now a graphite rounded square 12px in
    from the card's right, centred on its 70px and level with the orange key, 40px / 44px on touch, and the card pads 64px on
    the right so the name ends in "…" before it — Ember and the rail / dock / float-rail drawer only; probe `nav14.mjs`); each
    `.nav-group` is a dark tray and its `.nav-head` a gold chip sitting on the wood 28px above it; every row a 46px
    bevelled pill (`::before` the left marker, orange and glowing when current). **No arrow on a row that does not open** (2026-11-23, the owner: "the drop-down icon only
    where a drop-down is"): every plain row used to draw a down-arrow in `::after`, which read as a drop-down that was not
    there; the only arrow now is a folding row's own button. `navarrow.mjs` checks it. **Rows fold**
    (`subLinksFor`, `sections.ts`): a row that lives inside another's module (Join by QR, the Order board, the Tables
    screen) leaves its place and hangs under that row, and a row with pages under its route carries them (Orders: All
    orders, New order, Phone order; Pantry: Leaks; Online orders: Payouts for the owner and a manager; Front desk: Night
    audit when the add-on is on; Settings: Printers, Screens, Table QR / Room QR + Booking page by the rows the property
    has, Storefront). A folded row's chevron is a `button` beside the link (never inside it); the row you are on opens by
    itself (`subOn` — the deepest sub-link the path is under is lit), a tap on the chevron opens or closes by hand, and a
    new screen folds the rest back. The `.nav-sub` tray is black and inset, its rows Oswald capitals at .2em.
    **Every other theme renders the flat menu exactly as before** — `fold()` is the identity when `ember` is false.
  - **The menu's scroll window has the trays' corners** (2026-11-26, the owner's screenshot circling the four corners): a
    tray the menu had scrolled under was cut square at the window's top, and the "there is more" fade every theme puts on
    `.sidebar-scroll` melted the black tray into the wood at its foot — a brown smear with no corners. On Ember the
    `.sidebar-scroll` has no mask and is `clip-path: inset(0 4px round 18px)` — the nav's 4px side padding, so the clip's
    edges are the trays' edges — and `round 15px` on the closed icon looks (their trays are 15px); a cut tray ends in a
    rounded corner at either edge. Dark, paper and royal keep the fade. Probe `corner9d.mjs` (scratchpad, a temporary
    `/dine-corner9d` page with Nav.tsx's markup): 62/62 — eight looks and widths at rest and scrolled, clip = tray edges,
    nothing whole clipped, the other three themes untouched.
  - **The clock** (`EmberClock.tsx`): between the menu and the foot, only on Ember; the device's time in orange LED
    digits, the date, and `navigator.onLine` as ● Online / ● Offline. Time arrives after mount (the server cannot know
    the device's clock).
  - **The top bar** (`TopBar.tsx`): "Hi, <first name>" on the left from 1024px — one line; **pinned (scrolled), the page's
    name slides up in its place** (2026-11-26, the owner: "show the name only; when I scroll, change it into that page's
    name"; it was "Hi, <name>! Welcome back." over "Everything about today, in one place."). The page's name is the menu's
    own for the row the path is under (`ALL_SECTIONS` + `isOn`, the row the sidebar lights), else `main h1`, else the name.
    Both lines share one grid cell and trade opacity and a 10px slide on `data-show="hi|page"` (from the bar's `stuck`), so
    the line never changes height; reduced motion drops the slide. Probe `top14.mjs` (harness: the real TopBar over a long
    page; 1920 / 1440 / 1194 / 1024 — rest, scrolled, back; none under 1024 or in the other themes); the search as a 44px inset
    pill, the round keys graphite, and the avatar in a pill with the name and the position (`role` is a new prop) from 1280.
  - Cards are a graphite gradient with a black edge and a line of light (`.filled`, `.picked` and `.stat` keep their own);
    a stat's label is plain and its icon square sits top-right in its own colour (orange, violet, green, blue in turn);
    the flip tiles in `main` are black glass with orange digits (`.live`, `.alert` and the loader keep theirs);
    **the digits' glow is in `em`** (`.05em` at .38, `.14em` at .12 — 2026-11-25, the owner: "too much blur, worst on
    iPad"): it was a fixed 12px + 26px at .7/.3, which on a 76px iPad stat tile was nearly twice the glow per digit a
    136px desktop tile got, and haloed the numbers. In `em` it is the same weight at every tile size;
    `.btn-filled` / `.svc-btn.go` an orange gradient with dark ink; the chosen chip orange; the phone bar's pill orange.
- **The icon looks keep their widths and `!important` padding**; Ember only dresses what they leave, cut to the rail’s 52px
  column (dock 80px): a 38px letter key in a 48px card, 44 × 44 pills in trays of 4px padding, trays 10px apart with no
  hairlines, the foot’s avatar centred in a 3px card; no chips, no markers, no chevrons; the drop-downs and the clock
  `rail-hide` (they come back in the drawer). The open row carries an orange bar under it. Compact (212px) tightens the pills
  (22px marker inset, a 30px fold button) and the brand (38px key, 15px name). Measured by `rail-shot.mjs` (scratchpad): rail
  at 1194 and 834, float-rail, dock and compact — the hamburger, the key, every pill and the avatar on one centre line (0px
  spread), pills square and 4px from both tray edges, nothing clipped, no sideways overflow. **The brand key is `.ember-key`**
  (Nav.tsx swaps the class under Ember): the usual `!min-w-9 !h-9` utilities are important inside Tailwind’s layer, and an
  important rule outside a layer loses to them, so the key could not be resized by CSS alone. The fold button is 44px on a coarse
  pointer.

## The six touches (2026-11-16)

The owner's six short videos (kodehelix UI pieces), each placed on the screen it belongs to, approved from mock-ups injected
into the real screens first ("show images, I approve, then apply") and then built. One CSS block, **SIX TOUCHES**, before
EMBER in `globals.css`; the pure parts in `lib/touches.ts` (8 tests: the flow's layout and till slots, the star tone, the seam's
needle, the bell's rule, the import's progress). Tokens throughout; the two night skies (the stars, the orbit) are illustrations
and carry their own blues, as the walnut carries its browns; Royal's solid-colour rule has its overrides at the end of the block.

- **Reports — Where the money went** (`reports/MoneyFlow.tsx`, `[data-money-flow]`): ribbons from how the money came in (by
  order type, `sales_breakdown.by_type`) through the till to how it was paid (`report_summary.payments`), hand-drawn SVG, no
  library; beside it *Spend by head* (`report_extra.expenses`, whoever may see expenses). `sankeyLayout` scales each side to its
  own total (a pending bill is on one side only), biggest first, a 2px floor so a sliver still shows. **Under 40rem of card the
  ribbons would be hairlines, so the same numbers become two lists of bars** (`[data-flow-bars]`; a container query, as the
  Speed-of-service card does). Empty window → the dashed `[data-empty-chart]` box the other charts use. Sits under the
  departments' three cards, above the four KPI tiles. **StatTile gained `spark?: number[]`** (`Spark`, `.stat-spark`): a thin line
  of the figure's days beside the number, the tint going up and amber going down — the Sales tile draws `by_day`.
- **The guest's stars draw a constellation** (`feedback/FeedbackClient.tsx`, `[data-feedback-sky]`): a night-sky strip in the
  white card, five stars that join up as they light, coral to two stars, amber at three, blue from four (`starTone`), the word and
  the score under them; a mouse resting on a star lights the sky up to it. The taps are the same five radios, laid over the sky
  (`.fb-taps`), a fifth of it each and never under 44px (`[data-star]` kept for the probes).
- **Book a room's stitched seam** (`frontdesk/BookingForm.tsx`, `[data-booking-seam]`, styles in its module): the four steps as
  dots on a dashed line across the top of the sheet, sticky under the head with the foot's frosted backing; the thread sewn (a
  dashed line in the tint, no gradient) up to the step being filled, the needle 20px before it, a done step a tick; a tap on a dot
  scrolls that step up under the seam (`scroll-margin-top`); the foot line says *Step 3 of 4 · 2 nights · Room 204 Deluxe*.
- **A ticked duty burns** (`tasks/TasksClient.tsx`, `[data-duty][data-burning]` for 1.3 s): the words go grey behind an ember that
  crosses them (a 300%-wide text gradient sliding, no custom-property animation, so every browser draws it), sparks as box-shadows;
  the card that just became all done flares orange once (`[data-cleared]`, 2.4 s) and stays ringed in green (`[data-clear]`).
  Reduced motion: grey at once, no ember.
- **The menu import's orbit** (`menu/MenuImport.tsx`, `[data-orbit]`): the drop zone is a small planet — the ring is how far along
  the import is (`importProgress`: finished pages over pages asked for), every page still being read a moon on its own orbit (three
  at most), the two ways in (camera / gallery) the same 44px labels inside the zone, and a desktop may drop photos on it. The
  page pills became rows (`[data-import-pages] [data-page-status]` kept): a scanning bar while reading, green with the dish count,
  red *could not read*.
- **The bell rings for real** (`shell/Notifier.tsx`, `.bell-key[data-ringing]` for 1.8 s): a damped swing (`rotate` keyframes from
  the bell's crown), two sound-wave arcs either side, the badge pops; the panel's head says *n new*. **It follows the provider's
  count of live arrivals (`arrived` in the context), not the unread total** — that total also rises when the feed is read back from
  sessionStorage a beat after paint, and a reload must not ring (the first probe run caught exactly that).
- Measured by `pw/touch-probe.mjs` (266 of 266) and `pw/orbit-probe.mjs` (39 of 39) — testing-and-gates.md.

## 2026-12-17 — the Staff corner's games are outside the theme

The break games (Kitchen Rush, Menu Master, Double Up) keep their own colours and font in every theme: the one place the "colours are
tokens, never hex" rule is lifted (decisions.md, 2026-12-17). The hex live only in `lib/corner/art/palette.ts` and the art modules, as `--g-*` custom properties
on the game's own root; a test fails on a colour literal anywhere else in the corner. Their display face, Red Hat Display (since 2026-12-26), is loaded only by the games
(`play/gameFont.ts`, `preload: false`), never by the root layout. Board, Music and Setup stay on theme tokens. Detail: [corner.md](corner.md) → Look.

## 2026-12-13 — the scrollbar (the owner: "an ultra modern scrollbar design")

One block in globals.css (where the old 10px bordered thumb was). Thin and round, from the theme's own tokens (`--color-label-3` /
`-2`, `--color-tint` while dragged), so dark, paper, royal and ember each get theirs; on the graphite panels (`aside.ink-panel`,
`.wall`) a white-at-24% thumb. **Chrome, Edge, Safari:** `::-webkit-scrollbar` — a 12px gutter holding a 4px pill (a transparent
4px border round a `background-clip: padding-box` fill); under a mouse the thumb grows to 8px and brightens (`@media (hover:
hover)`), dragged it takes the tint; on touch the gutter is 8px and nothing grows. **Firefox:** `scrollbar-width: thin` +
`scrollbar-color`, inside `@supports not selector(::-webkit-scrollbar)` — **on purpose only there**: Chrome 121+ ignores
`::-webkit-scrollbar` on any element that sets either standard property, which would cost the hover growth. Nothing is hidden:
the places that hide theirs (the menu's `.sidebar-scroll`, chip rails, the toolbar) say so themselves and were left alone;
`.assist-input` keeps its own. Not seen in Firefox or Safari by the probe (Chrome only) — the rules are standard.

## See also

[testing-and-gates.md](testing-and-gates.md) · [shell-and-nav.md](shell-and-nav.md) ·
[dashboard.md](dashboard.md)

- **`.ci-form`** (end of `globals.css`) — the online check-in form's field border, 16% ink, tint on
  focus. Scoped to that page; see [guest-facing.md](guest-facing.md).

- **`PageHeader actionsInline`** keeps one small action on the title's row on a phone too (Settings'
  Sign out). Without it `.page-actions` is full width under the title below 640px, for rows of
  buttons — leave the default for those.

- **Nothing that arrives with the page is invisible in its HTML (`components/FirstPaint.tsx`, root
  layout).** ~58 `motion` elements (every `StatTile` via `Reveal`, page sections, the top bar) start at
  `initial={{ opacity: 0 }}`, which framer-motion server-renders as `style="opacity:0"` — the page was
  blank until the animation library had loaded, ~1.5 s on a first phone visit. `FirstPaint` provides a
  `PresenceContext` with `initial: false` for the first render only, so those elements render in their
  `animate` state; after mount it switches to the same context without `initial`, so screens opened by
  navigation, sheets and toasts still animate. **The context must stay an object** — swapping it for
  `null` makes framer-motion take a different hook path and React throws #311 on every page.
  Corollary: anything that appears after mount now shows as layout shift (it used to be hidden in the
  fade) — render it at full size from the start (the Notifications card renders with default prefs,
  then loads the device's own).

- **A dialog is as tall as what is in it** (2026-10-20). `Sheet`'s `.sheet-body` is `flex-auto min-h-0` (it was
  `flex-1`): its content's height is the starting size, so the dialog hugs short content in every engine and, only when
  the content is taller than the screen, stops at the frame's edge (`max-h-full` of the visual-viewport frame, less
  `sm:p-6`) and scrolls inside. A 0% basis in a column with no set height left that to the engine. Nothing else about the
  frame, the keyboard handling or the phone bottom sheet changed. If a dialog fills the screen, the fix is usually its
  content (Menu's Photo dialog: a full-width 4:3 photo — see menu.md).

- **Entrances are CSS, not motion components (2026-10-20).** `Reveal` (so every `StatTile`) renders a plain `div.df-rise`
  with `--d` for its stagger, the screen template a `div.df-page`, and `Segmented`'s chosen thumb a `span.df-thumb`
  that fades in place (no `LayoutGroup` / `layoutId`). Same distances and timing as `lib/motion.ts` `enter`; reduced
  motion turns them off. Sheets, toasts, flap tiles and the kitchen's tickets keep framer-motion. Probe:
  `motioncheck.mjs` (every screen ends at opacity 1 with no transform).
  - **`df-page` and `df-rise` fill `backwards`, never `both` (2026-10-21).** With `both` the finished animation kept
    applying its end state, and in Chrome that makes the page wrapper a stacking context. Every `Sheet` is rendered
    inside it, so its z-50 counted only inside the page and the app's top bar and phone tab bar were drawn over every
    dialog: its foot cut off under the tab bar, its top under the bar (the owner's screenshot, the labourer dialog). The
    end state is the element's own, so `backwards` loses nothing. shots38 puts `both` back on `.df-page` and shows the
    dialog's foot covered, then the fix. **Do not give anything that wraps a page an animation with a forwards fill.**
- **Every dialog's footer stays in view (2026-10-21, the owner: "fixed header and footer for all dialogs").** The header
  was already outside the scrolling body. `Sheet` now finds the footer itself (`markSheetFoot` in
  `components/ui/index.tsx`): from `.sheet-body`'s last element down through last children, the first that is a
  button / link-button or a row made only of them, inside a box at least half the content's height. It is marked
  `data-sheet-foot` (again whenever the content changes, a `MutationObserver`), and `globals.css` makes it sticky at the
  foot. **The bar, second version (2026-10-22, the owner: "the dialog footer is not good looking"):** a `::before` behind
  the row (the row itself, one button or several, is not restyled) — frosted `--color-bg-2` at 86% with a 16px blur, a
  hairline and a soft shadow on top, 14px above the row, out to both edges (`--sheet-sx`, the body's side padding) and
  down to the dialog's foot (`--sheet-foot-b`); a 22px margin above the row keeps the bar 8px clear of the last field
  at rest. **`bottom: 0`, not the padding**: a sticky inset is measured inside the scroller's padding, so the first
  version's `bottom: 20px` on top of the body's 20px bottom padding lifted the row 20px into the content at rest (Dishes
  online with one dish: its price cut in half under the bar) and left 40px under it when scrolled — now 20px. The first
  version's box-shadow band also reached 10px above a row that some dialogs put only 4px below their content. Probe
  `dialog57.mjs` (28: seven dialogs × 1440/412 × dark/paper — clear at rest, inside scrolled both ways, 20px under the
  row). **Drag down to close, without stealing the scroll (2026-10-22, the owner).** The whole dialog used to be framer's
  drag handle, so on a phone a swipe meant to scroll a list moved the dialog. Now `drag="y"` has `dragListener={false}`
  and starts only from the grabber (`[data-sheet-grab]`, `touch-none`) and the header (not its buttons); the body scrolls
  as a body; and when the body is already at its top, a downward, mostly vertical pull (touch events — the browser cancels
  pointer events once it pans — on a non-passive listener) moves a pull layer around the dialog (`pullY`) and closes past
  110px or a quick flick, else springs back. A touch inside an inner list that is scrolled, an upward swipe, or a sideways
  swipe (a chip rail) leave the scroll alone. The pull layer is as tall as the frame (the dialog's max height still
  measures against the screen) and `pointer-events: none`, so a click outside still reaches the scrim. Probe `drag58.mjs`
  (real `Input.dispatchTouchEvent` at 412). A dialog that ends with something else (a photo picker, a hint) keeps its buttons in the flow, so
  **end a dialog with its buttons** — the labourer dialog's QR moved above Save · Deactivate for this. shots38: 32
  dialogs (both property kinds, 412 and 1440) on top and whole, header kept at the end of the scroll, 30 with a footer
  that holds (the two without are Menu's photo dialogs).


- **`CardStrip` passes `onClick` to a link action too** (2026-10-21) — a WhatsApp *Send* on a purchase order is an `href`
  that also marks the draft sent.

## Lists that switch between cards and a grid, and how many across (2026-10-23)

`components/ui/ViewSwitch.tsx`: `useViewPref(key, valid)` keeps what is chosen now and this device's default
(`localStorage df-view:<key>`, read after mount); `ViewSwitch` is round segments in a soft track (the shown one raised) and,
with `onKeep`, a **pin** that makes the shown choice the default (filled when it is). A screen whose default is cards on a
phone and the grid from md decides that with CSS (`md:hidden` / `hidden md:block`) until a choice exists — the first paint is
right at every width. Used by Customers (cards/table), Pantry (cards/table, pin), Attendance and OTA channels (1 · 2 · 3
across, pin; three by default). 40px with a mouse, 44 on touch.

**One switch everywhere (2026-10-25, the owner, of Pantry's: "so love it — check the full application and use this design
wherever it is needed").** Since then every list that can be shown two ways uses it, with the pin:

| Screen | Choices | Key | Before |
| --- | --- | --- | --- |
| Orders | Tables · List | `orders` | a Segmented control, every pick saved (`df-orders-view`) |
| Staff → People | Cards · Table | `staff` | its own switch (`df-staff-layout`) |
| Master control → Properties | Table · Cards | `estate` | a CSS-module switch (`df-estate-view`) |
| Menu | List · Cards | `menu` | the width alone (list on a phone, cards from sm) |
| Guests | Cards · Table | `guests` | a table only, 860px — a phone scrolled it sideways |
| Invoices | Cards · Table | `invoices` | a table only, 620px |
| Labour → Wages & payments | Cards · Table | `wages` | a table only, 720px |

`useViewPref(key, valid, { legacy, wideAt })`: `legacy` reads a choice kept under a screen's old key as this device's
default (pinned), so nobody loses what they picked; `wideAt` is the width the screen's own CSS switches at (768 unless
it says — Menu's is 640). A tap now is for this visit; only the pin saves. A new two-way list takes this switch, its
`data` name, its two sides as `ViewSide`, and a toast on the pin.

**Only the side that shows is built (2026-12-26).** Staff, Customers, Guests, Pantry, Invoices and Wages built the cards *and* the
table for every row and hid one with CSS. `<ViewSide of={lay} as="cards|table" className=…>` puts both only in the server's page and
the hydrating render (CSS picks, as before, so the first paint is right at every width); after that, and from the first render when
the screen is opened by a tap, only the shown side exists. `useViewPref` reads the width and the kept default with
`useSyncExternalStore` for this — do not go back to an effect: the tap would build both, then drop one. A probe that looks for the
hidden side's `data-` name no longer finds it. The kept sort of a table is lost when switching to cards and back.

- **A long choice in a select is cut before the arrow** (2026-10-23 — "Engineering & maintenance" ran under the chip). In the
  `appearance: base-select` mode the select is a flex box: its text does not shrink, ellipsis does not apply, and
  `overflow: hidden` clips only at the padding edge. `overflow: clip; overflow-clip-margin: content-box` clips at the content
  box, which ends where the 50px arrow room begins (tested in Chrome before it went in).
- **Back is an icon only** (2026-10-23) — shell-and-nav.md.
- **Short copy** (2026-10-23): the theme picker's hints cut to a few words (Theme.tsx).

- **A one-button dialog footer kept its colour** (2026-10-23, the owner: Done on *Sign-in details* was a pale, washed
  green). When `markSheetFoot` pins a single button (not a row), the button is the sticky element and so its own stacking
  context: the bar's `::before` (z -1) painted over its fill and under its words. `.sheet-body [data-sheet-foot]:is(button,
  a)::after` repaints the fill above the bar with `background: inherit` — variant, hover and theme follow by themselves.
- **`ChipRail`** (`components/ui/ChipRail.tsx`, 2026-10-23): a sideways chip row that fades at an edge it continues past
  and puts a round arrow there (36px, 44px on touch) — the Staff department rail's arrows as a shared piece. Brings the
  `aria-pressed` chip into view on `watch`; `wrapClassName="lg:flex-wrap"` lets a wide screen wrap instead. First used
  by Positions → Level (`[data-level-rail]`).
- **Short copy** (2026-10-23, the owner: "short and sweet, crisp, easy for everyone — the whole app"): page subtitles,
  hints and helper lines cut to a few words across the app; warnings, tax/legal rules and confirm text kept. New strings
  are in the dictionaries (one merge).
- **A fixed set of tiles never leaves a hole in its last row** (`.fill-tiles` in globals.css; 2026-10-24, the owner: "the
  bottom card must fill the empty space — just examples"). Two across on a phone with an odd last tile spanning the row;
  from 640px six tracks, two per tile, so a last row of two is halves and a last row of one spans it; from 1024px five
  across (`.fill-3` stops at three, for a grid in a narrow column). Used by Menu → More tools, Chain's totals, Work
  records' figures and the notification settings' devices (`[data-stations]`, Settings and My profile); Master
  control's figures do the same in `AdminToolbar.module.css`. **Only for fixed sets** — a list that grows with the data
  (rooms, tables, the expense categories) keeps even tiles and a short last row: a room card twice as wide reads as a
  different thing. `pw/gaps96.mjs <restaurant|resort>` signs in a demo, walks every screen the navigation links to at
  412 and 834 and lists every grid of cards whose last row leaves a hole; after this change it lists only those lists.

- **Empty states (2026-10-24, the owner: "these empty sections don't look good").** `components/ui/EmptyState.tsx` (its own
  file — `index.tsx`'s `Empty` stays for the screens not yet moved): a dashed panel washed in the section's hue
  (`hue` tint · blue · orange · violet · cyan · red, tokens only), the section's icon on a tile inside a slowly turning dotted
  ring (still under reduced motion), a bold line, one line on what fills it, and the action that fills it. `size="sm"` is
  the 76px row for a list inside a column. Used on Front desk (Arrivals, Upcoming, In house), the control room's On now,
  Rooms, Facilities and Payroll's month. Pass the Lucide component as `icon` from a client screen. design24.mjs: 146 checks.
- **`Empty` from sm up, and "phone untouched" (2026-10-24, the owner on an iPad: "these marked sections don't look good —
  ultra modern; desktop to iPad only, don't disturb the mobile version").** `index.tsx`'s `Empty` (36 screens) keeps its
  phone form exactly — the card, the ◌ tile, the title and hint. From `sm` the same card draws the section's icon on a tile
  inside a slowly turning dotted ring, a wash of the section's hue with a dot grid fading from the top, and a 23px title.
  `icon` is a **name** (`EmptyIcon`: dish, pantry, invoice, expense, labour, people, orders, qr, …) so a server page can pass
  it; left out, `emptyIconFor(title)` picks one from the title's words, and the hue comes with it. `data-empty` says which.
  **2026-11-29** (the owner: "the empty sections like Reservations' empty design"): `shield` (ShieldCheck, tint), `trail`
  (ScrollText, violet) and `search` (Search, violet) added, and four plain "nothing" lines moved onto `Empty` — the Audit
  trail (*Nothing today / in N days* with **Show 90 days**; *Nothing matches* with **Clear filters**), Security's *Nothing
  suspicious* (`SecurityList`, so `/security` and Master control's `/admin/security` both), and Neighbours' *Not enough
  neighbours yet* and *… is switched off* (**Turn it on**). Probe `empty84.mjs` (scratchpad, a temporary `/dine-empty84` page
  rendering the real AuditClient and SecurityList with no data): 34/34 — each card the reference's (Reservations') ring, 23px
  title in the theme's display face, 48px padding, at 1440 / 834 / 412 and in all four themes; actions 48px; Clear filters
  brings the trail back.
  `EmptyState` takes `from="sm"`: its root is `hidden sm:flex`, so a screen keeps its old phone line beside it
  (`sm:hidden`). That pair is the pattern for "iPad and desktop only": render the phone's element with `sm:hidden` and the
  new one with `hidden sm:…`, or prefix every new class with `sm:` / `lg:` on one element. **A field's font, width, padding
  and border need `!`** — the global `input, select, textarea` rule is unlayered and beats any plain utility
  (`font: inherit` wins over `font-bold`, `width: 100%` over `w-…`). `cn` is `clsx`, not tailwind-merge: two display
  classes on one element both stay, so swap them in code (as `from` does) rather than overriding with `className`.
  Probe: `pw/design141.mjs` (testing-and-gates.md).
## A loader on every tap that waits (2026-10-27, `components/ui/Busy.tsx`)

The owner: "when I click any option and it takes time to open, show a loader for the waiting time". One layer for the
whole app, guest pages included — `NavProgress` (root layout) now lives in `Busy.tsx` and does both the top bar and this,
so **no screen has to remember a spinner**.

- **What a tap's wait is.** A link to another screen in the app: until the address changes (a link whose own handler
  stopped it ends after a second with no screen fetch in flight). **A second link tapped before the first screen came
  ends the first link's ring at once** (2026-12-05, the owner: "two menus both stay loading") — the router drops the
  earlier screen, so only the last one asked for is waited on; before, both rang until the second screen arrived. Anything else (button, tab, switch, tick box's label):
  the requests that start within 150 ms of the tap, and any that starts within 150 ms of the last one ending; it ends when
  the last answer has been *read through* (a clone of the response is read beside the screen's own reader). Only requests a
  tap can cause count — a server action (`next-action`), a screen fetch (`rsc`, **not** `priority: "low"`: that is a
  prefetch — IntentPrefetch's warm-up fires one every ~350 ms and was ringing any tap that landed beside it), a Supabase
  read (`/rest|functions|storage/v1/`) or our `/api/*` — never OfflineProvider's whole-page warm-up GETs, images,
  scripts, or `/api/assist` (its insights load by themselves; its answer streams in front of the person).
- **What shows.** Nothing under 300 ms (a flash reads as a glitch); then at least 350 ms. A **solid** button (background
  ≥ 60% opaque, not big): a ring in its own text colour over its label, in its own background, same radius — the button's
  look, just busy. A tab or other see-through control: lightly frosted, the ring in a round chip (`--c` 28–40px). A **big**
  thing (≥ 140×80, a table card): frosted, a 48px chip in its middle. A **wide short row** (width > 2.5 × height, a sidebar
  item): the chip at its end, the words left alone. If the tapped thing can't be seen — the sheet it was in closed, a sheet
  covers it (checked with `elementFromPoint` at its centre each frame), it scrolled away — the ring floats at the top
  centre (`.busy-float`). The 2px bar along the top runs with any of it.
- **Left alone:** a control that draws its own (`.loader` — `Button loading` —, `.animate-spin`, `[data-loading]`,
  `aria-busy` set by the screen); anything inside `[data-no-busy]` (the opt-out). The ring is drawn outside React (a fixed
  layer appended to `<body>`, positioned every frame while something waits); the tapped element only gains
  `aria-busy="true"` + `data-df-busy` while its ring shows.
- Probe: `pw/busy149.mjs` (testing-and-gates.md). **A probe that delays answers must block the service worker**
  (`serviceWorkers: "block"`) — it answers screen fetches itself and Playwright's route never sees them.
- **Shorter copy (2026-10-29, the owner: "maximum 3 or 4 words, try 2 or 3 — clean and neat").** Subtitles, hints, helper
  lines and empty-state hints cut to two–four words, or removed where they said the obvious. Error and refusal messages,
  steps to follow outside the app, printed and exported text, WhatsApp bodies and tooltips were left as they were.
- **`ask()` — the app's yes/no dialog (2026-10-30, `components/ui/Confirm.tsx`).** Never `confirm()`: `if (!(await ask({ title,
  body, ok, tone: "danger" | "go", icon: "out" | "trash" | "alert" | "check" | "ask" }))) return;`. Title 2–4 words, one short line.
  shell-and-nav.md has the details.

- **Dropdowns have no top or bottom padding (2026-10-30, the owner on an iPad: "the dropdown text is cut in half").** The fields'
  13px above and below with the body's 1.5 line left 18px for a 24px line in a 44px select (14px in a 40px one); WebKit — every
  iPad browser — draws the text from the top of that box and clips the rest; Chrome centres it, so it only showed on the iPad.
  `select` now has `padding-block: 0; line-height: normal`: the height is the box and every engine centres the line (WebKit:
  `seltest.mjs`, `r157.mjs`). Keep a select's own height (`!h-10`, `!h-11`) — do not give one `py-*`.

- **Cards, second pass (2026-10-30):** `.tcard` (Tables), `.tkt-line` (the till's ticket), `.fdt` (the front desk's table
  booking), `.crew-*` (Assign) — one family: the state's colour as `--hue` (always a token), worn as a bar or a stub, a soft glow,
  a pill; hover lifts 1–2px with a shadow in the hue; reduced motion stills it. Notes: orders-and-till.md, front-desk.md.
- **`askText` (2026-10-31, `components/ui/Confirm.tsx`)** — the same card as `ask` with a box for a few words and optional quick chips
  (`[data-ask-text]`, `[data-ask-chip]`): `const why = await askText({ title, placeholder, chips, min, max, ok, tone })` → the trimmed
  words or null. OK stays off until `min` characters (1 by default); on a touch screen the box is not focused until tapped. Never
  `prompt()`.
- **`data-print-root`** marks the one thing a page prints (billing-and-invoices.md).

## 2026-11-01 — a list's last row is not a dialog's footer; touch hover
- `markSheetFoot` (components/ui/index.tsx) follows the body's last child down to find "the row of buttons the dialog ends
  with" and pins it (`[data-sheet-foot]`: sticky, a frosted `::before` 14px above and out to the panel's sides). In *Your
  orders ready* it reached the last ticket's Served key and drew that band round it — the owner's pale box. The walk now
  stops at an `li` or `[data-no-foot]`. A sheet whose content ends in a list keeps no pinned foot.
- `.svc-btn.go:hover`'s brightness is `@media (hover: hover) and (pointer: fine)` only (a tap left it on).
- The ready dock's ticket: `.ready-row` / `.ready-tile` / `.ready-since[data-late]` / `.ready-go` (tokens, `--hue` per dock).

## 2026-11-04 — one phone box: ten digits, an Indian mobile (`components/ui/PhoneInput.tsx`, `lib/phone.ts`)
- The owner: "all phone number fields must allow 10 digits only, like the Indian mobile format." **`PhoneInput`** is every phone box:
  it keeps at most ten digits of whatever is typed or pasted (`phone10`: spaces and dashes go; a pasted +91 / 91 in front of ten digits
  goes, and a trunk 0), `type=tel` with the number pad, `pattern="[6-9][0-9]{9}"` so a plain `<form>` refuses a short number, and
  `aria-invalid` once it is left half-typed (globals.css rings it red). Controlled (`value` + `onValue`) or not (`name` +
  `defaultValue`). **No `maxLength`**: it cut a pasted "+91 98765 43210" to "+91 98765 " before `phone10` saw it (s172 found it).
  `isMobile` / `okPhone` (empty allowed) gate the forms that save on a button: Book (public), Track, Queue, Feedback, Pulse, the rider,
  Reservations' New booking, the storefront, the till (a half-typed guest phone stops Send) and My profile.
- Swapped in (18 files): Book a room, the invoice's Guest sheet, the bill's guest, Customers, Purchasing's supplier, Labour, My profile
  (phone and emergency), the rider, the till's guest (both), Phone orders (its own box and keypad now stop at ten), Pulse, Reservations,
  Scan's labour line, Settings (property phone and the brief's WhatsApp), Staff (phone, emergency), Tax (the CA), and the public Book,
  Track, storefront (both), Feedback and Queue. The feedback page imports the box alone (`@/components/ui/PhoneInput`) to keep the kit
  out of its bundle. Search boxes, the storefront's "last 4 digits" and name boxes are not phone boxes.
- **`Field` ties its label to a `PhoneInput`** as to a plain input (a `fieldControl` mark on the component).
- An existing number stored as "+91 98430 22118" shows as 9843022118 in the box and is saved that way the next time the form is saved.
- `lib/phone.test.ts` (5).

## 2026-11-29 — the demo sweep: every screen, both property kinds, five widths (the owner: "iPad, tablet, laptop, mobile — no screen may break, no unwanted space")
`sweep84.mjs` (scratchpad — testing-and-gates.md): two throwaway demos (resort, restaurant, every section on), all 64 in-app routes
plus an order, a bill, an invoice, a booking and a help page, at 1920 / 1440 / 1194 / 834 / 412, dark, then Ember at 1194 / 834 / 412.
**The iPad widths must emulate a mobile device** (`mobile: true` + touch) or Chrome keeps `pointer: fine` and every touch floor below
reads 40 — the first run's iPad "small" list was that. Measured per page: error card, console errors, failed requests, sideways
scroll, anything past the screen edge outside its own scroller, text drawn over text (on the visible, unclipped part only), blank
bands, mostly-empty panels, page tail, and touch targets under 44. Fixed:
- **`.table-wrap table` 640px floor yields to a table's own `min-w-[…]`** — it outranked the utility, so Reports' Stock consumption
  (4 columns, a 530px card at 1440) scrolled sideways with its Cost column hidden; Night audit's 560 table likewise.
- **Toolbars are 44 on touch** (`.toolbar-group > .btn/.chip/select/input/.segmented`) — their fixed 40 outranked the `.btn` and
  `.chip` touch floors (Rooms, Housekeeping, Labour, Tables, Staff).
- **Card-title links are 44 tall on touch**, not only 44 wide ("Print labels", "Returns →"); **`.dt-search`** and **`input[type=range]`**
  are 44 tall on touch; **`button.svc-chip`** (the Orders filter) 44 on touch.
- Controls with a forced `!min-h-10` / `!h-10` and no touch override got `[@media(pointer:coarse)]:` 44 (Online orders' Map now, the
  till's total, Payroll, Staff's Group by job, Tables' filters and zone, the outlet switcher); Housekeeping's Pass / Fail / Dirty;
  Billing's All chip, Reservations' day arrows, the Tax "Add", Connections "Staff →", My profile "Reset" and Pulse links.
- **The control room's three flip tiles span the row** from 641px (`.flip-row-spread`, dashboard.md); **an order's lines are as
  tall as their cancel** (orders-and-till.md).
Left as designed, and why: the kitchen's empty columns (centred empty states on a 60dvh board), the TV order board, empty report
cards on a demo with no paid bills, the camera frame on Scan, a checkbox whose `<label>` carries the 44 (Cleaning, Night audit,
Booking page, Storefront), the date boxes on Work records (inside a 58px label), and the "section isn't switched on" notice
wrapping on a phone (two inline boxes, not an overlap).

## 2026-12-06 — Lighthouse: entrances start at .01, the sidebar's small line, PasswordInput takes Field's label
- **`df-page` / `df-rise` start at `opacity: .01`, not 0.** The browser does not count a 0-opacity element as painted, so
  a screen's heading (inside the page slide, or the sign-in form's `Reveal`) became the "largest paint" only when the
  160 ms fade ended — and Lighthouse's phone estimate then put the page's whole script in front of it: mobile LCP 5.3–6.5 s
  on /login, /dashboard, /orders though the heading was on screen 0.07–0.17 s after the first paint. At .01 the eye sees
  the same fade and the largest paint is the first paint: LCP 6.5 → 1.1–1.6 s (dashboard), 5.3 → 1.1–1.6 s (orders),
  5.4 → 1.5 s (login). `df-thumb` keeps 0 (it is never the largest thing). Do not put a 0 back.
- **The sidebar's property-kind line** (`Nav.tsx`, "Restaurant" under the name) is `text-white/55`; /45 measured 4.48 on
  #0a0a0d (needs 4.5). Every theme's sidebar is dark (#0a0a0d, royal #14213d, ember #17181d–#25262d), so /55 only gains.
- **`PasswordInput.fieldControl = true`** (like PhoneInput): `Field` hands it its id, so the label names the box — the
  sign-in Password box had no accessible name.

- **`useToast()` keeps one function for the provider's life (2026-12-17, `useCallback`).** It was made anew on
  every render of ToastProvider, which renders again after every action that revalidates the layout — so any effect that
  listed `toast` ran again. **Close shift** reopened on the next, empty shift and the summary it had just shown (with
  Copy / WhatsApp) was gone, the counted cash still in the box ("₹878 over vs ₹0 expected"); **Chat** dropped and re-made
  its live channel. Do not make it unstable again.

## 2026-12-17 — the card's bottom edge reaches the card's sides (`.deck-foot`)

The B22 foot (2026-12-13) sat in main.deck-card's content box, so its two round corners were drawn 32px inside the card (48px
from 1536px): on paper a dark wedge showed on the cream card at the content's left edge while the card's own corner stood
beside it. `.deck-foot` now takes `margin-inline: -2rem` (`-3rem` from 1536px, the card's `md:px-8 2xl:px-12`), and its
`::after` runs 2px past each side with frame-coloured strips, so royal's 1px gold ring does not run on beside the arc.
Checked in paper, dark, royal and ember at 1920, 1440 and 834, scrolled and at rest: the foot spans the card exactly
(main 256–1416 = foot 256–1416 at 1440). Phones have no foot, as before.

## 2026-12-23 — Every toast is also said on `window` (`TOAST_EVENT`, for the pet robot)
- `components/ui` exports `TOAST_EVENT = "df-toast"`; `ToastProvider`'s `push` dispatches it with `{ text, tone }` after showing
  the toast. Nothing else about toasts changed. The pet robot cheers, looks surprised or dances from it ([pet-robot.md](pet-robot.md)).
- `globals.css` has `@source not "../public/robot";` — Tailwind's scanner must not read the robot's 31 MB of 3-D files (the build
  ran out of memory without it). Keep it if `@source` lines are reordered.

## 2026-12-24 — Madz's cartoon (`.mz-*`, end of `globals.css`; the glass bubble of the same day redrawn)
- `.mz-bub` is a comic speech bubble for [Madz](madz.md): `--mz-paper` / `--mz-ink` are the theme's panel and text colours,
  `--madz-a/b/c` the three accents (tint, cyan, violet; green / mint / cyan on `[data-madz-tone=ok]`, red / orange / violet on
  `err`). `.mz-paper` (shadow, dots), two `.mz-line` outlines, `.mz-tail`, `.mz-tag` (sticker), `.mz-w` (one word;
  `[data-on]` said, `[data-key]` highlighted).
- Listening, hearing, thinking, switched off, about its day: `.mz-wave`, five bars in `--madz-a` with a thin `--mz-paper` rim (46×26 px; `[data-madz-doodle]`
  picks the motion: `mz-ripple`, `mz-buzz`, `mz-run`, `mz-sink`; `roaming` is 0.78 of the size), in `.mz-tip` over the hat; `.mz-corner` holds it on a finished answer.
- The only place with its own typeface: *Baloo Thambi 2* (Latin and Tamil files by `unicode-range`), Madz only.
- Every loop is transform or opacity (60 frames a second, no long tasks while listening); all of them stop under reduced motion.
  `.madz-face`, `.madz-eye` and `.madz-orbit` stay for Assist.

## 2026-12-24 — Madz's own idle screen (`components/shell/MadzIdle.module.css`)
- Theme tokens only, so dark, paper, royal and ember each get their own; royal keeps its surfaces one solid colour. The clock is the app's `Flip`.
- Every size is in container units (`cqw` / `cqh` of `.scene`), so the same component is the whole screen and the 86 px tile in My profile (`still`).
- One turn is `--turn` (20 s); panel `--k` wakes at k/5 of it, and what is inside a panel (ticks, bars, the paid stamp) starts with it. Only transform and
  opacity move. In a CSS module a rule needs a class of its own: `[data-k="f"] {…}` alone fails the build.

## 2026-12-24 — Madz × Assist (`.madz-vars`, `.link-*`, `.madz-chat`, end of `globals.css`)
- `.madz-vars` gives Madz's three colours (and the `data-madz-tone` variants) to anything outside the bubble — its face and
  messages in the Assist panel. `.link-orbit` (on the Assist orb while the robot is on): one box turned by `transform`, a thin
  conic arc cut to a ring by a radial `mask` (`-webkit-mask` first) and a spark (`i`) riding it; `[data-link=busy]` turns fast,
  `[data-link=new]` pulses the spark (scale). `.link-spark` is the hand-over spark (fixed, z-70, moved by the Web Animations
  API in `lib/madz/link.ts`, transform and opacity only). `.link-duo` (mark + face in the header), `.link-x` ("× Madz" in a
  gradient), `.madz-chat` (a message with a gradient edge: two backgrounds, `padding-box` / `border-box`), `.link-chip`.
- The Assist panel opens with a `clip-path` circle from the orb's corner — a one-off 0.42 s, not a loop, so the perf rule for
  loops does not apply; nothing loops on `clip-path`.
