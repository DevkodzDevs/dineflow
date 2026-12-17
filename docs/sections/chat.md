# Chat — the people of one property talk to each other

**Routes** `/chat` · `/chat?with=<person id>` · `/chat?with=news`
**Files** `app/(app)/chat/page.tsx` · `ChatClient.tsx` · `lib/chat.ts` (the count, the open conversation) ·
`components/chat/ChatKey.tsx` (the top bar's key) · the bell: `lib/notify.ts` (kinds `chat`, `announce`),
`components/shell/Notifier.tsx` (the message card, the announcement banner) · `lib/buzz.ts` (`message`, `announce`)
**Reads** `chat_board` (the screen), `chat_messages` (a conversation, through RLS), `chat_unread` (the count),
`chat_announce_readers` (Seen by)
**Writes** `chat_send`, `chat_read`, `chat_announce`, `chat_announce_remove`, `chat_announce_seen` (all 0213)

## What it is

The owner, 2026-12-02: "a chat option — only the people inside one property chat; each person a separate chat history;
when the top three levels make an announcement, highlight it; chat notifications with vibration." Everyone with a login
at the property can message anyone else there, one to one; each pair's history is theirs alone (not even the owner reads
it). The **owner, managers and supervisors** (role_rank ≥ 60 — not a 2nd-level supervisor) also make **announcements**
to everyone: read only, highlighted until seen, with *Seen by n of N* for the top three.

## How it works

- **One call per screen.** `page.tsx` asks `chat_board()`: everyone I can talk to (active, this property by profile or by
  outlet access) with our last message and my unread count, the newest first; the last 50 announcements with `seen` and
  `seen_n`; `audience` (everyone but me). A conversation is read on the client as it opens (`chat_messages`, 60 at a
  time, *Earlier messages* for more) and marked read (`chat_read` — the sender's tick turns to ✓✓ live).
- **The address decides what is open** (`useSearchParams`, `?with=`): the bell's card, the banner and the phone's
  notification link straight to a conversation. Below 1024 px one pane shows at a time; opening a conversation from the
  list is a history step (`pushState`), so the phone's back gesture returns to the list; so does the **round arrow** at the top left (`ListKey`: a 36 px circle in a 44 px tap, no word — the owner asked for it compact — with the count of messages waiting in the other chats and unseen announcements on its shoulder, `data-chat-list-key-count`).
  It is not called Back — the top bar's Back is the only Back (`back.test.ts`).
- **Writes are RPCs called from the browser** (`getClient().rpc`), not server actions: a message must leave in one hop,
  and nothing on the server needs revalidating — every screen that shows it is live. Each RPC is `security definer`,
  search_path pinned, and checks the caller (`_chat_rid()`: signed in, one of the property's people, the add-on on).
  A send carries a client id: a resend after a dropped line answers the first row (`replay`), never a second.
- **Live.** The screen and the bell listen with filters — `chat_messages` by `to_id=eq.me` (and `from_id=eq.me` for my
  other devices and the ✓✓), `chat_announcements` by `restaurant_id` — so a message checks only its recipient's devices.
  RLS still decides what arrives. Back to the front after sleep: the board and the open conversation are read again.
- **Alerts** (`Notifier`): a message → a card that opens the conversation (15 s) + `buzz("message")` (two pulses); an
  announcement → an orange banner that stays until opened or closed + `buzz("announce")` (three long). Not rung for the
  conversation already open in front of the reader (`isChatOpen`); on `/chat` only the sound and buzz. In the background,
  the phone's own notification carries `vibrate` (Android) when *System notifications* is on — the list's **Turn on**
  card asks for it. A closed app is reached by **Web Push** (0239, 2026-12-17): after `chat_send` / `chat_announce` the browser calls `POST /api/push/event`, the server checks the row is the caller's own and under five minutes old (under the caller's sign-in, RLS), then pushes the recipient (an announcement: everyone else at the property). Needs the VAPID keys and the service-role key on the server and the device's switch on (shell-and-nav.md, *Web Push*); without them nothing changes.
- **The count** (`useChatUnread`): `chat_unread()` once a screen settles and on return to the front (one call between the
  top bar's key and the menu row), +1 per live event, exact on the Chat screen. The key wears orange while an
  announcement waits.
- **Add-on `chat`** (features.ts, on by default; `default_features()` re-made in 0213). Off: the row, the key and the
  bell's kinds go, `/chat` redirects, every RPC refuses. The master standing in a property is not one of its people —
  no key, and the screen says so.

## Before you edit

- **The spacing system — measured, keep it** (the owner, 2026-12-02: "perfect alignment, spacing and placing"). Every
  edge 16 px in (`G`); every head row 64 px (`HEAD` — the list's search row and a conversation's header end on one line in
  the two panes); every list row 72 px (`ROW`), its background 8 px in, its content 16 px in, a 48 px circle then 12 px
  (`RowText`: title + time on one baseline, line + count under it) — the announcements' row the same shape, so its title
  starts at 76 px like every name; the message box and Send both 44 px on one bottom line; gaps 3 px inside a run of
  bubbles, 12 px between runs, 16 px before a new day. `chat-probe.mjs` measures each of these in pixels at all five widths.
- **The global field style beats a plain class.** `globals.css` gives every input / textarea `min-height: 48px; padding:
  13px 16px; border-radius: 14px` *unlayered*, so `min-h-11`, `px-4`, `rounded-[22px]` lose: the box came out 48 px beside a
  44 px Send. Write them with `!` (`!min-h-11 !py-[10px] !px-4 !rounded-[22px]`), and the search input `!min-h-0 !py-0`. The
  auto-grow adds the 2 px of border to `scrollHeight`.
- **Mark a row with a ring, not a border** — a border (even transparent) moved the announcements' square and title 1 px off
  the people's columns; `ring-inset` takes no room. A new announcement card has one 1 px border always and a ring outside.
- **Never widen `chat_messages_read`.** A manager or the owner must not read two other people's conversation — the dry
  run and the browser probe both check it.
- `chat_board` and the people list count **outlet access** as membership (a chain's owner or manager in this outlet);
  `_chat_member` is the one definition — the RLS, the send and the readers list all use it.
- **A phone (below md) is a messaging app** (the owner, 2026-12-02: "the mobile chat design is not good — upgrade it"):
  the page's big title gives way to the list's own *Chats* heading, the list runs edge to edge (avatars in each person's
  colour, a crown on the top three, ✓/✓✓ on my last message, the announcements as a card); a conversation or the
  announcements **cover the whole screen** (`PANE`: `max-md:fixed`, z-60 — the top bar, the tab bar and Assist stay under
  it), sized to `visualViewport` so the box rides above the keyboard (`useFullScreenOnPhone`, which also stops the page
  behind from scrolling; `data-no-gesture` keeps pull-to-refresh out). Messages from one person within three minutes join
  into one block (tail on the last only); time and ticks float at the end of the last line; a *n new messages* pill when
  scrolled up; **one-tap answers** (`QUICK`: OK 👍, Coming, On my way, Done ✅, Call me, Thank you 🙏) while the box is
  empty; the box is 16 px text so iOS does not zoom. From md the two-pane box keeps `100dvh − 372px`, which leaves the
  Assist button room under Send — re-measure if the page header or Assist moves.
- The search field overrides the global input look (`!border-0 !bg-transparent…`) — without it a second box is drawn.
- In dev, a hydration warning about the root layout script's `nonce` showed on every page until 2026-12-12 (Chrome hides `nonce`
  from the DOM; fixed with `suppressHydrationWarning` — shell-and-nav.md). A probe should no longer need to set it aside.
- Times through `fmtTime` / `fmtDate`, days by IST (`dayOf`) — a date shown without Asia/Kolkata is a hydration error.

## Verify

```
node dry213.mjs        # 74 — 0213 in a rolled-back transaction: two throwaway properties, nine people; pairs private,
                       #      cross-property refused, top three only, Seen by, outlet access, add-on off, flood guard (40/min)
pnpm --filter @dineflow/web exec vitest run lib/chat.test.ts lib/features.test.ts lib/positions.test.ts lib/back.test.ts
node chat-probe.mjs    # 122 — the spacing measured at 5 widths (16 px edges, 64 px heads, 72 px rows, 76 px name line, 44 px box = Send, words not cut); the phone: Chats heading, crowns, full-screen panes, one-tap answer, the round arrow and its live count; two browsers on a private dev server: banner + 3-long buzz on another screen, NEW, Seen by
                       #      1 of 3, message card + 2-pulse buzz, ✓✓ live, no buzz on the open conversation, a manager
                       #      cannot read the pair, 5 widths × 4 themes (worn, not just asked), 44 px taps, Send clear of
                       #      Assist, no console errors but the dev nonce one; removes its property and logins
```

The two scripts live in the session scratchpad ([testing-and-gates.md](testing-and-gates.md)): the probe makes a demo
restaurant (`create_demo_sandbox`) plus a manager, a waiter and a chef by direct SQL, signs in with their own passwords,
and sets `df-theme` with `df-theme-saved` = another theme, or the login's saved theme wins (`settleTheme`).

## See also

[staff-voice.md](staff-voice.md) (the staff's line to the owner — kept apart: anonymous, with a status) ·
[shell-and-nav.md](shell-and-nav.md) (the bell, the top bar) · [data-and-rls.md](data-and-rls.md) (0213) ·
[admin-and-membership.md](admin-and-membership.md) (add-ons)
