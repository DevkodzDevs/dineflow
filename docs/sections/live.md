# Live — the whole property in one picture (0259), and Owner alert (0258)

**Routes** `/live` (owner, manager; the add-on `live`) · the *Owner alert* card on `/security` (the add-on `owner-alert`)
**Files** `app/(app)/live/{page.tsx,LiveClient.tsx,actions.ts}` · `lib/live.ts` (the sums, tested) · `lib/ownerAlert.ts` · `components/security/AlertLimits.tsx` · `components/shell/AutoAssign.tsx`
**Reads** `orders_floor()` + `live_board()`, side by side
**Writes** `ready_send`, `live_undo`, `autopilot_set`, `clean_auto_save`, `alert_limits_set`; by the clock `autopilot_tick`

Both add-ons are off by default: Master control → the property → Add-ons.

## What it is

For an owner or manager who wants one look: every table, the kitchen, every room; what to get ready and when; what today will come to;
which dishes run out and when; and the small jobs the app gives out by itself.

- **Tables** read exactly as on Orders — `lib/floor.ts`, `lib/service.ts`, the same `.st-*` colours (late red, bill violet, free dashed). A
  second colour code for the same table would be a second answer.
- **Get ready:** a party of `party_min` (6) or more gives two steps — the kitchen `kitchen_min` (75) before, the table `table_min` (30)
  before; a guest arriving today whose room is not clean, and has no cleaning job, gives one `room_min` (90) before check-in.
- **Autopilot:** Off · Suggest (a person taps Send) · Auto (the app sends each when due, once: `jobs.ref`, unique). A step is a job on Work
  (`jobs.source = 'auto'`; `created_by` null when the app sent it). **Undo** works while nobody has started: a person's own goes back to
  the list, the app's stays dropped; a table or room given to a free cleaner (0158) comes to whoever tapped Undo — left empty, the next
  minute would only hand it out again. A cancelled booking drops its untouched jobs.
- **Never money:** 0259 writes `autopilot`, `day_shape`, `jobs`, and the two cleaning tables on Undo. `live.test.ts` reads the file and
  fails on any other table.
- **Today** is bills only (not the front desk), a range. The rest of a normal day like this one — the last eight weeks' same weekday, or any day
  of the last four when there are under three — moved by today's pace, which counts for little early and is held between half and double.
  Under 3 days of bills it says so instead.
- **Runs out** uses `menu_stock()` and the last 28 days by the hour, only for dishes with a counted ingredient; at most four.

**Owner alert:** `_owner_alert()` on `audit_events` raises one line in `security_alerts` for a cancelled bill, a cancelled order or dish, a
discount, a refund, a short drawer, cash out — each from the owner's own amount (`alert_limits`, null = off). Not for what the owner did, nor
for tables joined, nor for what the Security Guard (0203) already says. `tellOwnerSoon()` after the action, and `/api/version` once a minute per
server for work synced later, claim untold lines (`owner_alerts_claim`, service role) and send a push; if no phone of the owner's woke, one email to
their **confirmed** address, at most `MAILS_A_DAY` (30) per property. Push is off until the VAPID keys are set, so today it is email.

## Before you edit

- **No extra asking.** `AutoAssign` still sends one request a minute; with `live` on it calls `autopilot_tick()`, which runs
  `clean_auto_assign()` first. One device a minute does the work (`autopilot.ran_at`).
- What a normal day looks like is worked out once a day per property (`day_shape`), so opening the page again reads no history. `live_board()`: 18 ms
  the first time of a day, 4.6 ms after (local staging).
- `_job_who()` was re-created in 0259: a job with source `auto` keeps `created_by` null, else the device that asked would be named.
- The alert trigger swallows its own errors: it must never stop a bill.
- Alert emails go out by the same account as sign-in codes; do not raise the daily limit without looking at Gmail's.
- **Tamil words are long.** "Nothing cut" is not enough: words were breaking in the middle in the room tiles, the times list and the 360 px alert rows
  (2026-12-28). Check with a Range over each word that it stands on one line, 360 to 1920, in Tamil and Hindi.
