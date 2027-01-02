# Data, RLS and migrations

**Files** `supabase/migrations/*.sql` (77, applied in order) · `scripts/migrate.mjs` ·
`packages/db/**` · `apps/web/lib/supabase/{server,client,middleware}.ts`

## What it is

One Postgres database (Supabase, Postgres 17.6, `ap-south-1`) holding every property's data, with
row-level security as the wall between them.

## How it works

### Tenant isolation

Every tenant table carries `restaurant_id` and an RLS policy built on `auth_restaurant_id()`, which
reads the caller's claim. **A query that forgets the tenant does not leak — it returns nothing.**
That is safe and it also looks exactly like a bug, so check RLS before you debug the query.

Verified live: 66 policies across 65 tables; cross-tenant read, write and insert all refused.
Re-verify with `audit-isolation.mjs` after any migration that adds a table.

### RPCs are the write path

The browser does not write tables. Every mutation is a Postgres function:

- `security definer`, so it can do its job
- **a pinned `search_path`**, so it cannot be hijacked by a shadowing schema
- **its own permission check inside the function** — never trust the caller
- one transaction, so a half-applied order cannot exist

Read-side RPCs exist too (`customers_overview`, `report_summary`, `session_bundle`…) where one
round trip should answer a whole screen.

### Migrations

Numbered, additive, applied in order. Recent ones give the flavour:

```
0185_websites                 — websites (one row per property, RLS read, no write policy), _website_sections, _features_of,
                                website_setup / website_save (owner) / website_public (anon); default_features + 'website';
                                since 2026-11-16 (edited before it was ever applied): websites.email + links (jsonb),
                                _website_links (the hosts a link may be on), website_index (anon — the sitemap's list);
                                website_public also answers pincode, fssai_no and the pin: lat/lng, else attend_lat/lng;
                                websites.options + _website_options (the extras a client chose: short keys, yes/no, a number
                                or a short plain line); website_hits (a tally per day and kind, RLS read, no write policy),
                                website_hit (anon; counts only where options.stats is on), website_stats (owner, manager);
                                storage bucket `site` (public, 12 MB; the logo bucket's four policies) + _site_file,
                                room_types.photos (default '{}'), website_media_save (owner, manager: gallery + room photos,
                                own files only), websites.domain + website_by_domain (anon — the middleware's lookup);
                                website_plans (four rows, read by any signed-in user, no write policy) and
                                website_subscriptions (own row or master, no write policy; no row = basic) with
                                _website_can / _website_options_for (asked on every save and read), admin_set_website_plan
                                and master_set_website_plan (is_master, logged)
0070_menu_options_variants_addons_combos
0071_tables_move_merge_split_and_courses
0072_customers_loyalty_coupons
0073_purchasing_suppliers_po_grn_wastage
0074_table_qr_ordering_and_sales_breakdown
0075_index_every_foreign_key
0076_storefront_sends_each_addon_once
0077_two_people_at_once
0078_theme_follows_the_person
0079_rush_hour                — set_rush, dine_busy; dine_order re-created from 0074 + pause/ETA
0080_goes_well_with           — menu_pairings(): a security-invoker read; RLS does the fencing
0081_online_checkin_and_room_move — bookings.checkin_token/precheckin; checkin_view/submit (anon,
                                by token); booking_move_room
0082_set_rates_only           — a rate per night, leaving stop-sell and minimum stay alone
0083_brand_logo_storage       — the first Storage bucket: public `brand`, 1 MB, PNG/JPEG/WebP; owner/manager write own folder
0084_role_walls_and_lockdown  — role walls inside a property; internal definer functions out of public reach; v_low_stock invoker
0085_box_tenant_guard_ota_lockdown — box_push scoped to its own property; OTA sync functions service-role only; one payment, one bill
0098_security_hardening       — full audit 2026-10-13: anon reach, cross-property RPCs and FKs, counted code tries,
                                rate limits, module walls, Box token, CSPRNG codes, sign-in throttle (see below)
0099_sample_estate_passwords  — each sample owner its own generated password; the old shared one scrambled
0100_money_and_public_correctness — folio = stay invoice; dining invoice = its bill; no GST without a GSTIN;
                                counters closed + unique bill/invoice numbers; room GST default 5; a lapsed
                                property takes nothing; photo credits; "Push" says nothing was sent
0101_queue_page_name          — queue_place(slug): the public queue page could never find its property
0102_pulse_reads_history_once — table_pulse / table_pulse_for read the 90-day dwell history once
                                (dwell_medians + dwell_pick), not once per dining table; same figures
0103_calls_tokens_screen_feedback — Batch 1 of the Petpooja gap list: service_calls (a table's QR calls a waiter,
                                the bill or water), daily takeaway tokens (orders.token_no, order_tokens,
                                trigger orders_token), restaurants.screen_key + screen_feed (the TV), guest_feedback
                                (private ratings); service_calls and guest_feedback in the realtime publication
0104_screen_key_rotate        — my_screen_key(true) works: gen_random_bytes is extensions.gen_random_bytes
0105_expenses_checklists_payouts_phone_tally — Batch 2: expenses (+ cash_movements link), checklists +
                                checklist_runs, channel_settlements, orders.delivery_address + customers.address,
                                phone_order_card / order_delivery, report_extra, tally_company / tally_ledgers + tally_days
0196_unique_contacts_and_email_codes — unique indexes on profiles (contact email, login email, phone by its last 10 digits;
                                0 repeats on 2026-11-25); _contact_taken; property_email_otps gains purpose / phone / code_plain (read
                                once by email_code_reveal, service role) / used_by; staff_email_code / _verify / staff_create_login_verified;
                                public_email_code / _verify / public_account_create (service role) + account_finish for /signup and /join;
                                the 8-argument admin_create_property_verified (owner phone); contact_available; admin_set_contact_email
                                refuses repeats; join_restaurant's ambiguous `code` fixed (Join with code failed on every call) — dry-run
                                clean (`dry196.mjs`, 68), **applied 2026-11-25** alone. The after-deploy file now also closes the
                                7-argument master create and gates staff_create_login. [auth-and-session.md](auth-and-session.md)
0197_app_updates              — "Update available": app_updates (title ≤ 120, notes ≤ 2000, one change a line), read by anyone
                                (the same words every client sees), written only by app_update_publish / app_update_remove
                                (is_master(), definer, search_path pinned, admin_log) — dry-run clean (`dry197.mjs`, 22),
                                **applied 2026-11-27** alone. [shell-and-nav.md](shell-and-nav.md)
0198_manual_billing           — Manual billing: `restaurants.manual_billing` (off; the owner's — guard_restaurant_update's default,
                                audited by audit_restaurant), `order_items.manual` / `manual_by`. price_line answers a line
                                `{manual:true,name,price}` through `_manual_line` (switch on; owner/manager/cashier; name 1–80;
                                ₹0 < price ≤ ₹1,00,000); a dish-less insert is marked by `order_item_manual` and audited
                                (`price.manual`); the 0150 fence also guards the mark; `manual_order` (typed lines, served, no
                                KOT, client id replay-safe). dine_order builds its own lines, so the website never types a price.
                                No new table → no new policy. dry-run `dry198.mjs` 47/47 rolled back, **applied 2026-11-27** alone
                                (`apply198.mjs`). [billing-and-invoices.md](billing-and-invoices.md)
0199_offline_daily_writes     — Offline daily writes: `_offline_at(p_at, p_client_id)` (believed only with a client id, in the
                                past, within 3 days, else now()); manual_order + p_placed_at; cash_move / expense_add + p_client_id
                                (new `client_id` columns, unique per property → a resend returns the first) + p_at (an expense's
                                cash leaves the drawer of the day it was typed); set_room_condition + p_at (returns 'newer' and
                                changes nothing when the room changed after it — the newer change wins; now returns text);
                                clean_take / clean_done + p_at; rooms_condition_follow keeps a condition_at the update set. Old
                                calls still fit (the new arguments default to null; payroll_pay's positional expense_add too).
                                Attendance is not here on purpose (a claimed time would let anyone clock in). dry199 31/31
                                rolled back, **applied 2026-11-27** alone (`apply199.mjs`). [shell-and-nav.md](shell-and-nav.md)
0200_review_fixes             — The 2026-11-29 full review (built by gen200.mjs from the live bodies). Restrictive role policies:
                                bookings + rate_inventory writes = owner/manager/supervisor(_2)/frontdesk; booking_charges + cashier;
                                labour_payments = owner/manager/supervisor(_2)/cashier; stock_ledger has no UPDATE/DELETE from the
                                API. generate_bill / settle_bill / post_order_to_room refuse chef, store, housekeeping, employee; a
                                typed discount (pct / amount) is cashier/supervisor/manager/owner (coupon and points stay open);
                                settle_bill refuses a payment ≤ ₹0. cancel_line and post_order_to_room refuse an order whose bill
                                is out. dine_award_order_points: own property, accepted only. data_node_call checks the token
                                before the shared throttle; data_export_rows refuses data_settings / temp_passwords /
                                password_otps / contact_otps / data_servers to a node and nulls secret-named columns. 0198/0199
                                follow-ups: _offline_at = least(p_at, now()); clean_done passes done_at and hk_done marks a room clean
                                only if nothing changed it since; _clean_job says "That one was skipped"; a dish-less line is typed
                                only when `dineflow.typed` is on (set by _manual_line) — aggregator lines unmarked. dry200 31/31
                                rolled back, **applied 2026-11-29** alone (`apply200.mjs`); real bills in 60 days were owner/manager.
0201_open_items               — **The membership gate**: `_request_gate()` is PostgREST's `db_pre_request` (`alter role authenticator
                                set pgrst.db_pre_request`): a write (any non-GET) by a signed-in person (`auth.role()` — not
                                current_user, which is the owner inside a definer) of an expired / suspended property is refused;
                                reads, renewal, session and password RPCs pass; the master and anon never gated; an error in the
                                check lets the request through. Facility booking cancelled → reversing folio line
                                (`facility_cancel_reverse`). coupon_check / public_book use the IST date. `attendance_passkey_reset`
                                (owner/manager/supervisor). dry201 17/17 rolled back, **applied 2026-11-29**; proved on the live API
                                (`gate-live.mjs` 7/7: active writes, expired refused for RPC and table, reads and session still work).
                                A new RPC an expired property must call goes into the gate's allow-list.
0202_after_deploy_property_otp — was supabase/pending/after_deploy_property_otp.sql: the old one-step admin_create_property and the
                                7-argument verified one closed to signed-in callers; staff_create_login only through the verified
                                path (or a demo, or Master control). dry202 5/5 rolled back, **applied 2026-11-29** right after
                                the d5187b3 deploy (live smoke 9/9).
0195_property_owner_email_otp — property_email_otps (RLS: master reads, nobody writes directly) + admin_owner_email_code /
                                admin_owner_email_verify / admin_create_property_verified: a new property only with a verified
                                owner-email code — dry-run clean (`dry195.mjs`, 26), **applied 2026-11-25** alone by `apply195.mjs
                                --live`; supabase/pending/after_deploy_property_otp.sql (revoke the old admin_create_property) waits for
                                the deploy. [admin-and-membership.md](admin-and-membership.md)
0194_files_uploads_and_downloads — file_nodes.bucket; files_sync_uploads() (the locked Uploads folder: a locked row for every object
                                the property has in menu / brand / site / compliance / attendance / support — nothing copied);
                                files_keep_download() (Downloads → section → file); files_list / files_put count only the File
                                Manager's own files toward the 500 MB — dry-run clean (`dry194.mjs`, 31), **applied 2026-11-23**
                                alone by `apply194.mjs` (migrate.mjs would have applied 0191 too). [files.md](files.md)
0191_module_walls_remaining   — has_any_module(text[]) + module_wall_insert/update/delete (restrictive) on the 32 tables that had
                                only the tenant wall — written 2026-11-22, dry-run clean (`dry191.mjs`, 119 checks, 15 skipped on
                                empty tables), **never applied; the file was removed 2026-12-01**: 0209 and 0211 (2026-11-30)
                                wall the same tables from a fresh sweep of the code. While it sat in the folder it sorted as
                                pending, so `migrate.mjs --live` would have applied it and re-written 0209's walls with its older
                                lists (and a staging project built from the folder would have differed from live). The number
                                0191 stays unused. Its text is in git history (94bf0d2).
0190_nas_keeps_files          — nas_keeps_files(): one boolean for any signed-in login (a NAS holds a finished copy of the
                                documents) — dry-run clean (5), **applied 2026-11-22** by `dry190.mjs --live`
0189_nas_and_compliance_files — a NAS as a server (kind nas, brand, mirror_files, mirror_buckets, mirror_at/report; the mirror op;
                                data_node_call auth + mirror_list), the private compliance bucket + 4 policies, compliance_docs
                                file_* — dry-run clean (17), **applied 2026-11-22** by `dry189.mjs --live`
0188_no_double_booking_no_replay — btree_gist + an exclusion constraint on bookings (one live booking per room per night) and
                                ingest_online_order that no longer rewrites an order once it has left 'new' — written 2026-11-17, dry-run
                                clean (9), **applied 2026-11-22** by `dry188.mjs --live`
0187_revoke_truncate          — TRUNCATE, REFERENCES and TRIGGER taken from anon and authenticated on every table in public, and
                                from the default privileges for new tables (RLS never governed them) — applied 2026-11-17
0186_theme_ember              — the theme set becomes dark/paper/royal/ember: 'ember' accepted, 'colour' and 'bright' retired
                                (saved rows moved to dark/paper) — **written
                                2026-11-16, dry-run clean, applied to the live database 2026-11-17 by `dry186.mjs --live`** (the 0186 note below)
0119_theme_royal              — user_prefs.theme and set_my_theme accept 'royal' (royal classic); nothing else
0118_theme_bright             — user_prefs.theme and set_my_theme accept 'bright' (colourful light); nothing else
0117_theme_colour             — user_prefs.theme and set_my_theme accept 'colour' (the colourful theme); nothing else
0116_work_by_department       — _my_dept, _work_dept_ok, _work_board_sees; jobs and table_cleanings RLS by department;
                                _clean_job refuses another department's job; clean_board / work_board filtered; work_log
0115_session_department       — session_bundle's profile carries department and position
0114_work_board_key           — work_board: the new jobs under 'work', the cleaning jobs keep 'jobs'
0113_work_jobs                — jobs (every department's work: category → department, priority → due, repeat, a labourer,
                                a note) + _job_who / _job_repeat; job_add / job_assign_labour / job_cancel; the clean_*
                                functions take kind 'job', clean_done an optional note; kots.started_by / ready_by /
                                served_by + _kot_who; work_board
0112_cleaning_inspection      — housekeeping_tasks inspected_by / inspected_at / inspection; inspect_room stamps the clean
                                and gives a failed room back to whoever cleaned it; clean_board adds To inspect, arrival, VIP
0111_cleaning_jobs            — table_cleanings (+ a trigger on dining_tables occupied → free), restaurants.table_cleaning,
                                housekeeping_tasks place / assigned_by / assigned_at / taken_by / taken_at / done_by
                                (+ _hk_who), clean_board / clean_take / clean_done / clean_release / clean_assign /
                                clean_skip / clean_settings_save
0110_tally_stay_ledgers       — tally_settings_save takes room_sales / guest_services / discount / debtors
0109_close_known_limits       — feedback_ip_hits + feedback_submit(…, p_ip_hash) (five an hour per visitor);
                                staff_pay.pf_basic_pct, restaurants.payroll_wage_rule, payroll_runs.wage_rule,
                                payroll_lines.pf_wage, _payroll_pf_wage / _payroll_figures_v2; tally_days returns
                                stays; _copy_menu copies add-ons, their links and combos; chain_overview end dates;
                                admin_match_chain_membership
0108_review_fixes             — the review of 0103–0107: outlets never extend a trial; no screen_key in the
                                session; a separate allowance for anonymous feedback; prototype names refused as
                                positions; checklists count only remaining duties; payouts skip never-accepted
                                orders; payroll — net never below zero, no advance taken twice, the whole cost
                                expensed on pay, nobody but the owner sets their own pay
0107_staff_positions          — profiles.position / position_title / department / reports_to / joined_on +
                                staff_set_position; acting_profile() answers the outlet being worked in
0106_outlets_and_payroll      — Batch 3: restaurants.chain_id, outlet_access, outlet_session; auth_restaurant_id() and
                                session_bundle() answer the outlet this sign-in chose; outlet_* / chain_* RPCs;
                                staff_pay, staff_advances, payroll_runs, payroll_lines + payroll RPCs
0121_after_deploy_secrets     — api_key out of SELECT on both channel tables; request_password_otp closed to API roles
                                (was pending/; applied by hand in the SQL Editor after the deploy, 2026-10-19)
0120_control_room_owner       — effective_modules() gives 'dashboard' to the owner and a manager it was ticked for only
                                (was pending/; applied by hand after the deploy, 2026-10-19 — dashboard.md)
0122_checklists_by_department — checklists.departments (empty = everyone); RLS on checklists and checklist_runs hands
                                a person the lists for everyone and for _my_dept(); a six-argument checklist_save;
                                checklist_tick refuses another department's list (expenses-and-checklists.md)
0123_checklists_by_job_and_position — checklists.jobs (role keys) and .positions (profiles.position keys); a list is
                                for a person whose team, job or position it names (_checklist_for_me(d, j, p)); an
                                eight-argument checklist_save; checklist_tick uses the same rule
0124_staff_voice              — Feedback & complaints: staff_voice, staff_voice_authors (the only place an anonymous
                                item's author is kept; read "own rows" only), staff_voice_replies; the owner reads every
                                item, anyone else their own (not managers); voice_send/reply/set_status/seen/unread;
                                dry-run passed (dry124.cjs, 34), applied 2026-10-20 (staff-voice.md)
0125_my_profile               — profiles.display_name, emergency_name/_phone, about, languages, avatar_tone; my_profile_save
                                writes ONLY the caller's own row and ONLY those columns (+ phone, contact_email — a new
                                one clears contact_verified_at). dry125.cjs 21/21, applied 2026-10-20 (my-profile.md)
0126_menu_by_job              — role_modules.default_set narrowed to each job's own screens; profiles on a position
                                list exactly as the Staff screen wrote it moved to the narrower list (staff-and-labour.md);
                                dry126.cjs 33/33, applied 2026-10-20
0127_staff_leave              — staff_leave (ask / withdraw / decide: leave_request, leave_cancel, leave_decide); read by the
                                person, the owner and managers, and a supervisor for their own team (_leave_mine_to_see,
                                _dept_of); my_payslips() — the caller's own final payroll lines with their month.
                                dry127.cjs 30/30, applied 2026-10-20 (my-day.md, staff-and-labour.md)
0128_app_files                — the public Storage bucket `app-files` (100 MB, .apk/.exe types; only is_master() may
                                write, in android/ or windows/), app_releases (one is_current per platform; anon reads
                                current rows only), app_release_publish / app_release_make_current (Master control
                                only). applied 2026-10-20 — dry128.cjs 19/19 (admin-and-membership.md, docs/install-builds.md)
0129_app_release_links        — app_releases.external_url (https, ≤ 500); file_path and size_bytes nullable, exactly one of
                                file_path / external_url (app_releases_file_or_link); app_release_publish_link (Master
                                control only, https, .apk/.exe by platform, new version) — a file kept on Cloudflare R2.
                                dry129.cjs 17/17, applied 2026-10-20 (admin-and-membership.md, docs/install-builds.md)
0130_login_domain_cloud       — new DineFlow sign-in ids end in @dineflow.cloud (to_login_address, admin_create_property,
                                admin_realign_login_to_code, the two backfills, create_demo_sandbox → @demo.dineflow.cloud),
                                re-created from their live bodies; an id whose name exists on @dineflow.local is refused.
                                Existing .local logins are not moved; sign-in and forgot-password try a bare id on .cloud
                                then .local (login.ts loginCandidates). dry130.cjs 8/8, applied 2026-10-20 (auth-and-session.md)
```

**Re-creating an RPC means copying the latest body, not the first.** 0079 replaced `dine_order`
from its 0074 text plus two lines; check `pg_get_functiondef` before you re-create one, or a fix
made in between is silently undone.

**The procedure, every time:**

1. Write the next-numbered file. Additive only — new tables, new columns with safe defaults, new
   functions. Never drop or rename something a running deploy reads.
2. **Dry-run it inside a transaction you roll back.** Confirm it applies and that
   `audit-isolation.mjs` still passes.
3. Apply with `node scripts/migrate.mjs`.
4. Re-run the gates.

## Before you edit

- **pgcrypto lives in `extensions`, not `public` (0104, 2026-10-17).** A function with `set search_path = public`
  cannot see `gen_random_bytes` — 0103's `my_screen_key(true)` failed on every call ("function
  gen_random_bytes(integer) does not exist") and the owner could never switch an old TV link off. Write
  `extensions.gen_random_bytes(...)` (or `gen_random_uuid()`, which is core). A column default is safe: it is
  resolved when the migration runs. The 0103 dry run did not try the rotation — test every branch of a new RPC.
- **0123 — checklists by job and position (2026-10-20).** Applied before its code, safely: both new columns default to
  `'{}'`, so every list stays as 0122 left it; the five- and six-argument saves the deployed screens call are untouched
  and never write jobs or positions (the eight-argument one has no defaults, so PostgREST's named call picks by key
  count). The RLS policy now calls `_checklist_for_me(departments, jobs, positions)`; 0122's one-argument form is left
  in place, unused. Dry run `dry123.cjs` (23, rolled back); after: 3 saves (5, 6, 8 arguments), the policy on the new
  rule, 0 lists with a job or position audience, `notify pgrst` sent.
- **0122 — checklists by department (2026-10-20).** Applied before its code, safely: every existing list has
  `departments = '{}'` (everyone), so the deployed screens see exactly what they saw; the old five-argument
  `checklist_save` is untouched (the new one has a sixth, `p_departments`, with no default — so PostgREST's named-argument
  call with five keys can only match the old one, and six only the new). Dry run `dry122.cjs` (23, rolled back).
- **0191 — module walls on the rest (2026-11-22; written and dry-run, never applied — superseded by 0209 + 0211 and its
  file removed on 2026-12-01; what follows is the design as it was).** The "~100 tables" in the 0187 entry
  below was an old count: a read-only sweep on 2026-11-22 found **35** tables writable by a signed-in login with nothing but
  `tenant_all` (three of them already narrow: `admin_context` self, `payment_gateways` owner_only, `selftest_runs` admin_only).
  0191 gives the other 32 the `module_wall_*` restrictive policies 0084 gave the menu tables, through
  `has_any_module(text[])` (definer, `effective_modules(auth.uid()) && p`; false for a stranger):
  - **No direct writes at all** (only definer functions write them): `forecast_runs`, `labour_standby`, `loyalty_ledger`,
    `network_settings`, `ota_sync_log`, `print_jobs`, `proof_links`, `purchase_orders`, `purchase_order_items`,
    `rate_inventory`, `surplus_listings`, `walkins`.
  - **Added by a screen, never edited or deleted directly**: `stock_ledger` (inventory / scan / kitchen), `purchases` and
    `purchase_items` (inventory), `labour_payments` (labour), `scan_log` (scan), `reservations` (reservations).
  - **Updated only**: `guests` (frontdesk / guests), `kots` (kitchen / orders), `online_orders` (online-orders), `reviews`
    (reservations).
  - **By the screen that owns them**: `compliance_docs`, `compliance_filings` (tax); `facilities` (facilities);
    `facility_bookings` (facilities / frontdesk); `suppliers` (inventory); `labourers` (insert labour / scan, update labour);
    `ingredients` (insert inventory / scan, update + kitchen); `room_types` (rooms); `rooms` (insert and delete rooms; update
    rooms / frontdesk / housekeeping / scan); `dining_tables` (insert and delete settings; update settings / orders / billing /
    reservations). No delete on facilities, facility_bookings, suppliers, labourers, ingredients, room_types.
  - `apply_ledger` (the trigger on `stock_ledger`) runs as the caller and updates `ingredients` — whoever may add a ledger
    line must be able to update an ingredient, or stock-in from the kitchen breaks.
  - **A new direct write from a screen to one of these tables is refused** unless that screen's module is in the list: an
    insert raises 42501, an update or delete changes 0 rows *silently* — use `wrote()` or check the count. Widen the wall in
    a new migration, or write through an RPC.
  - Still true after 0191: a wall is by module, not by column — anyone holding Rooms (a housekeeping login does) can change
    a room type's `base_rate`, as the Rooms screen itself lets them; anyone holding Online orders can edit an online order's
    amounts. Column fences like 0150's are the next step there.
  - Dry run `dry191.mjs` (rolled back): 96 policies added; for each table and each kind of write, a real login that holds
    the screen passes the wall and one that does not is refused (28 live profiles, 8 roles); anon updates no room; the walls
    name the API roles only. 119 passed, 15 skipped (five tables have no rows).
- **0189 / 0190 — a NAS as a server, the files mirror, the documents' stored copy (2026-11-22; applied the same day).**
  `data_servers` takes kind `nas` with a `brand` (synology / qnap / docker / linux / windows — required for a NAS, ignored
  otherwise), `mirror_files`, `mirror_buckets text[]` (default brand, menu, site, compliance; filtered to `_mirror_buckets()` on
  set), `mirror_at`, `mirror_report`. `data_server_add(p_kind, p_name, p_brand)` replaces the two-argument form (dropped).
  `data_node_commands.op` takes `mirror`, allowed by `data_server_command` only while the switch is on. `data_node_call` gains
  **`auth`** (the route asks whose token this is — id, mirror_files, mirror_buckets) and **`mirror_list {bucket, after}`** (one
  page of 1 000 `storage.objects` of a bucket that server was set to copy, with `public` and `exists`; another bucket is
  refused 42501 even when it does not exist); `done` of a mirror writes `mirror_report` / `mirror_at`. The **`compliance`**
  bucket is private, 20 MB, PDF/PNG/JPEG/WebP, with `compliance_select/insert/update/delete` on storage.objects for owner or
  manager inside `auth_restaurant_id()`'s folder. `compliance_docs` gains `file_path, file_name, file_bytes, file_mime`. 0190
  `nas_keeps_files()` (security definer, stable, authenticated only) is the only thing of `data_servers` a tenant can learn.
  Dry runs `dry189.mjs` (17) and `dry190.mjs` (5), rolled back; both applied with `--live`. The storage policy was also proved
  from a signed-in owner (`nas-e2e.mjs`: own folder accepted, another property's folder refused).
- **0188 — no double booking, no webhook replay (2026-11-17; applied 2026-11-22).** Two of the 2026-11-09 review's open
  defects. `bookings_no_double_booking`: `exclude using gist (room_id with =, daterange(check_in, check_out, '[)') with &&) where
  room_id is not null and status in ('reserved','checked_in')` — the race between `create_booking`, `public_book` and
  `ingest_ota_booking` can no longer end in two live bookings on one room; a checked-out, cancelled or no-show stay does not hold
  the room; the live table had no overlap on 2026-11-17 so it attaches cleanly (needs `btree_gist`, available on Supabase).
  `ingest_online_order`: the 0005 upsert overwrote items/gross/raw on every repeat of an external id; it now updates only while
  the order is `new` and answers a later repeat with the existing id and `replay: true`. Dry-run `dry188.mjs` (9: refused overlap,
  adjacent nights allowed, free again after check-out, another room fine, a repeat while new updates, a repeat after acceptance
  changes nothing, anon may still call it, an unknown token refused) rolled back clean on 2026-11-17; the live write was refused
  to the session that day and went through on 2026-11-22 (`dry188.mjs --live`, the same nine checks inside the transaction).
- **0187 — no TRUNCATE through the API roles (2026-11-17).** The security sweep (read-only SQL over pg_class / pg_policies /
  information_schema, scratchpad `security-sweep*.mjs`) found every table under RLS and no definer function without a pinned
  search_path, but Supabase's default grants had left TRUNCATE / REFERENCES / TRIGGER with anon and authenticated on eight
  newer tables (attendance_*, audit_events, cash_movements, selftest_runs, staff_attendance, v_low_stock) — 45 grants in all,
  which RLS does not fence. 0187 revokes them on every table and from the default privileges. Dry-run `dry187.mjs` (5: 45 → 0,
  SELECT kept, a signed-in read still works, a truncate is refused, the defaults recorded) and applied the same day. What the
  sweep also shows and this does **not** change: ~100 tables carry a `tenant_all FOR ALL` policy plus INSERT/UPDATE/DELETE
  for authenticated, and 113 server actions write tables straight through the person's own session (fenced by tenant only,
  not by role) — the 0150 fence covers bills, invoices, invites, day_closes, business_periods; widening it is the next piece
  of security work (full-review memory, 2026-11-09).
- **0192 — File Manager (2026-11-22) and 0193 — `files_delete` without the temp table (2026-11-23).** `file_nodes` (a
  folder or file in Master control's space, `restaurant_id` null, or a property's; names unique in a folder, case blind;
  RLS read for the space's own people, no write policy), the private bucket `files` (50 MB a file; policies: `master/…`
  for `is_master()`, `<id>/…` for the owner and managers), `files_folders` / `files_list` / `files_mkdir` / `files_rename`
  / `files_move` / `files_put` (the object must be in the space's top folder; 500 MB a property) / `files_delete` (the
  subtree in one statement, the object paths answered; a locked node refuses) / `files_keep_deleted_property` (master;
  the locked *Deleted properties* folder, a subfolder per delete, logged `delete_property.backup`); `default_features()`
  + `'files'`. Dry runs `dry192.mjs` (26; `--live` 27) and `dry193.mjs` (5), both applied live the same day. **0193 exists
  because 0192's `files_delete` emptied a temp table with a bare `delete from …` and the live database's safeupdate guard
  refused it ("DELETE requires a WHERE clause") — a dry run as `postgres` did not catch it, the browser did.** The
  function was re-made (same signature) rather than 0192 edited. [files.md](files.md).
- **0185 — websites: applied to the live database on 2026-11-22, not before.** 0186–0190 had each gone on by their own
  dry-run script, and nobody ran the all-pending `migrate.mjs --live`, so the ledger had a hole under them: no `websites`
  table, no `website_*` function, no `site` bucket, `default_features()` without `website` — Settings → Website said "not
  on this database yet" on the live site. `dry185.mjs` (23 rolled back; `--live` 24, recorded): the four tables with no
  write grant for the API roles (0187's rule holds for tables made after it), the bucket and its four policies,
  `room_types.photos`, the four plans; as a demo owner — the checklist, a save (links kept, options cut to Basic, a domain
  refused with the reason), anon's public read with no id and nothing for an unknown slug, no count on Basic, a demo kept
  out of the sitemap, `website_setup` refused to anon, an owner refused a plan; as the master — a plan assigned and one
  renamed (both logged); back as the owner — the extras kept on Premium, the count on, stats, another host's photo dropped,
  a hidden site answering nothing; the dry rows removed and Standard put back in the `--live` run. **A gap in the ledger is
  invisible from the file numbers** — `select name from _dineflow_migrations` before calling a section broken. Another
  session's untracked 0191 was in the folder that day: `migrate.mjs --live` would have applied it too, so one file by its
  own script.
- **0186 — Ember, and four themes only (2026-11-16).** Accepts `'ember'` and retires `'colour'` (0117) and `'bright'` (0118):
  two `update`s move any saved row to dark / paper first (the live table had 1 dark, 3 royal), then the check and the
  function's guard are reset to `('dark', 'paper', 'royal', 'ember', 'system')`. Dry-run `dry186.mjs` (12: a row planted on
  colour is moved to dark, the check accepts ember and no longer colour/bright, no row is left on a retired theme, the
  function saves ember and the four others, refuses an unknown name and the two retired ones, `session_bundle` carries it,
  the person's row is put back, anon cannot call it) rolled back clean. **Applied to the live database on 2026-11-17** (`dry186.mjs --live`, 12 checks inside the same transaction, then recorded in `_dineflow_migrations`), after the owner said to finish everything; before that applying it had been refused to the session (the
  auto-mode classifier treats a write to the live database as a shared-resource change), so the owner applies it:
  `node scripts/migrate.mjs --live` runs every unapplied file in order — **0185 (websites, another session's work) first**, so
  only once 0185 is meant to go; or the dry-run script with `--live`, which applies 0186 alone and records it in
  `_dineflow_migrations`. Until then the code is safe: `set_my_theme('ember')` raises "unknown theme" and the choice stays
  on the device's cookie only.
- **0119 — royal classic (2026-10-18).** The same widening for `'royal'`; dry-run `dry119.cjs` (6, the same checks).
- **0118 — colourful light (2026-10-18).** The same widening as 0117 for `'bright'`; dry-run `dry118.cjs` (6, the
  same checks). Applied before its code, safely — old code never sends it.
- **0117 — the colourful theme (2026-10-18).** Widens `user_prefs_theme_check` and `set_my_theme`'s guard to
  `('dark', 'paper', 'colour', 'system')`; the policy and grants are 0078's. Dry-run `dry117t.cjs` (6: saves colour,
  the old three still save, an unknown name is refused by the function and by the column check, session_bundle
  carries it, anon cannot call it). Safe to apply before the code that sends it — the old code never sends 'colour'.
- **0116 — work by department (2026-10-18).** The `jobs_read` and `table_cleanings_read` policies now also call
  `_work_dept_ok` (stable, security definer, one `profiles` read). A supervisor with no department passes, so live
  properties — none of whose people have a department yet — lose nothing. `work_log` is owner / manager only.
  Dry run `dry116.cjs` (22).
- **0113 / 0114 / 0115 — Work (2026-10-18).** `jobs`: RLS on, one select policy, no writes for anyone but the functions
  and triggers; in the realtime publication. `job_add` is any signed-in person's, but giving the job to someone is checked
  there too; `job_assign_labour` and `clean_assign` are supervisors'; `job_cancel` is the raiser's, the taker's or a
  supervisor's — its check coalesces nulls (`not (null or false)` is null, which does not raise: a stranger dropped a
  job in the rehearsal before the fix). `clean_done(text, uuid)` was dropped and recreated with `p_note default null`.
  `_kot_who` is a trigger on `kots`, stamped from `auth.uid()` inside the cook's session. `session_bundle` adds two
  fields (0115) and keeps its grants; a definition read back with `pg_get_functiondef` ends without `;` — add one before
  anything that follows. Dry runs: `dry113.cjs` (34), `dry114.cjs` (34), `dry115.cjs` (2).
- **0112 — the inspection loop (2026-10-18).** `inspect_room` keeps its checks and grant (owner, manager, supervisors);
  the re-clean it creates on a fail is given to the last cleaner only while that profile is active. `clean_board`
  returns `inspect` only to whoever may assign, and only where `hk_inspect_required`. Dry run `dry112.cjs` (14).
- **0111 — cleaning jobs (2026-10-18).** `table_cleanings`: RLS on, one select policy (`auth_restaurant_id()`), no
  insert / update / delete for anyone — the trigger and the `clean_*` functions write it; in the realtime publication.
  The trigger is `security definer` and only inserts or closes jobs. `clean_assign` is owner / manager / supervisor /
  supervisor 2 only; `clean_settings_save` owner / manager. Every function is revoked from anon. Dry run: `dry111.cjs`
  (36) — including a waiter refused, a direct insert and update refused, anon reads and calls nothing, another
  property sees nothing. [cleaning.md](cleaning.md)
- **0109 / 0110 — the known limits closed (2026-10-18).** `feedback_ip_hits` has RLS on, no policy and no grants:
  only `feedback_submit` (8 arguments, anon) reads and writes it; the hash is cleaned to hex, the 7-argument
  version still runs every other rule. `admin_match_chain_membership` is platform admin only. `staff_pay_set` takes
  `p_basic_pct` (1–100) and still goes through `_payroll_may`. `tally_days` adds `stays`: issued stay and facility
  invoices of the period with their lines' SAC and taxable value and the folio's payments (as the invoice page reads
  them). Dry runs: `dry109.cjs` (17), `dry110.cjs` (1).
- **0108 — the review of 0103–0107 (2026-10-17).** `session_bundle` now drops `screen_key` as well as `box_token` (the
  TV link is owner / manager only through `my_screen_key`; it reached every role's page payload). `outlet_create`
  refuses an outlet whose membership has lapsed and gives a new outlet made from a trial the same end date, so
  opening outlets cannot extend a trial. `feedback_submit` counts table-less, phone-less notes in their own 15-an-hour
  allowance. `staff_pay_set` / `advance_add` go through `_payroll_may`: only the owner sets their own pay or anyone's
  at or above them. Dry run: `dry108.cjs` (18).
- **0106 changed `auth_restaurant_id()` (2026-10-17).** It now answers `coalesce(_outlet_current(), profiles.restaurant_id)`
  for an active profile — the outlet this sign-in switched to, while `outlet_access` still allows it — and the master
  branches are unchanged. Every policy depends on it; the dry run (`dry106.cjs`, 47) and the four suites were run
  after it. See [chain-and-payroll.md](chain-and-payroll.md).
- **0105 (2026-10-17) — who may do what.** `expenses` is read by owner, manager, supervisor, cashier (the RLS policy
  itself checks the role, not only the property); `expense_void` is owner or manager. `channel_settlements` is read
  and written by owner or manager only. `checklists` / `checklist_runs` are read by the whole property; lists are
  written by owner, manager, supervisor, and anyone may tick. `report_extra` is owner, manager, supervisor (and the
  platform admin); `tally_days` and `tally_settings_save` owner or manager. None of the 0105 functions are anon's.
  **Do not read `restaurants` directly as a signed-in user** — since 0098 that is refused; the session bundle
  (`to_jsonb(r)`) carries `tally_company` / `tally_ledgers` to the page.
- **0103's public writes and their limits.** `dine_call(slug, table_qr, kind)`: anon, idempotent (an open call of the
  same kind is returned with `again:true`), 12 an hour per table, 400 an hour per place; `dine_call_status` shows
  that table's last 30 minutes. `service_call_done(p_id | p_table)`: staff only. `feedback_submit`: anon, rating
  1–5, up to eight tags of 30 characters, 60 an hour per place, 6 an hour per table, 3 a day per phone; the
  phone is stored as digits. `feedback_seen`: staff. `screen_feed(key)` answers only a key of 16+ characters for
  a property in trial or active; `my_screen_key` is owner or manager. Anon reads neither table (no anon policy).

- **0102 (2026-10-13): the pulse reads its history once.** `table_pulse()` and `table_pulse_for(p_rid)` called
  `dwell_minutes()` per dining table — free ones too — each a scan of 90 days of paid dine-in orders; Pulse is
  live, so a 28-table floor did 28 scans per refresh (pg_stat_statements: 7,585 calls, 80 ms average).
  `dwell_medians(p_rid)` returns the medians by party size and sitting from one scan, `dwell_pick()` applies
  `dwell_minutes`' own fallbacks (size + sitting with ≥ 8 visits → size → all → 45). Neither helper is callable
  by anon or authenticated; the two pulse functions keep their grants. `dry102.cjs`: all 14 properties identical
  before and after inside one transaction (the same `now()`); the busiest 114 → 39 ms and `table_pulse_for`
  215 → 32 ms, both including a ~30 ms round trip from India. `dwell_minutes()` is unchanged for its callers.
- **What the database spends its time on** — `pgstat2.cjs` (by function, cumulative) and `pgsnap.cjs save/diff`
  (one run). Development and production share this database, so a diff includes live traffic. 2026-10-13:
  `session_bundle` (102k calls, 14 ms), `kots_needs_live`, `table_pulse`, `menu_pairings`, `menu_stock` — the
  live screens' polling. Timed as an owner, net of the round trip, every heavy function is 0–25 ms at today's
  sizes except the pulse (fixed above); the averages are inflated by spikes on the Micro compute (the same call
  5 ms in one run and 52 ms in the next).
- **0093** — `selftest_runs` (master-only policy, wrapped `is_platform_admin()`), `selftest_db()` and
  `selftest_functions(uuid)` (both raise `42501 master only` for anyone else; anon has no execute).
  `selftest_functions` stands the caller inside the property for the calls and puts the context back
  — the previous property, or none — inside the same transaction (since 0095 through the
  `_acting_*` helpers, for that sign-in only). `dry93.cjs` (10).
- **0095 — a master's "inside this property" is per sign-in** (2026-10-13). `admin_context` held one
  row per account, and every sign-in of the account shared it: an iPad and a laptop, a browser test,
  the Testing console. Open anywhere moved the others; Back anywhere took them out. The next screen
  then found a master inside no property, and `requireSession` (lib/auth.ts) sent it to `/admin`.
  The owner saw "sometimes a menu tap goes back to Master control" while probes signed in as the
  same account opened and left properties against the same database.

  Now `admin_session_context` (`session_id` primary key = the JWT's `session_id`, `user_id`,
  `restaurant_id`) holds one row per sign-in:
  - `auth_session_id()` reads the claim. `auth_restaurant_id()` and `admin_acting_as()` read this
    sign-in's row.
  - `admin_act_as` sets it and tidies away rows of this account's ended sign-ins (never its own).
    `admin_stop_acting` clears it.
  - `seed_property`, `admin_create_property`, `install_sample_estate`, `admin_delete_property` and
    `selftest_functions` go through the internal `_acting_set/_get/_clear` (definer, revoked from
    public/anon/authenticated).
  - A call with no session id keeps the old account-wide `admin_context` row, so nothing that worked
    before stops.
  - The table is read-only to its own master (`user_id = (select auth.uid())`); writes come only
    through the functions.

  Every re-created body came from `pg_get_functiondef` on the day, with only the context lines
  changed. Dry run `dry95.cjs` (19, rolled back): two sign-ins keep their own property through
  Open, Back and the self-test; RLS follows the sign-in; the no-session path, staff, anon and a
  non-master behave as before; a direct write is refused; ended sign-ins are tidied. Browser:
  `twosign.mjs` (10), `openback.mjs` (6). A sign-in opened before 0095 that was inside a property
  through the old row has to press *Open* once more.


- **0092** — `restaurants.stock_draw` (`ticket` | `cook`, check constraint), `consume_recipe()` rewritten
  (draw on insert in ticket mode; credit on `pending → cancelled`; once-only by the ledger's net for the
  line; `dineflow.skip_consume` still honoured), `forecast_day` replaced whole (0025's body plus the
  reorder lines). No new table or policy. `dry92.cjs` (14) — both modes, the credit, the mid-service
  switch, billing after sending, the check constraint, the reorder arithmetic, idempotence.


- **Write policies wrapped: `(select auth_restaurant_id())`, never a bare call** — the same for
  `auth_role()` and `is_platform_admin()`. Bare, Postgres calls the function once per row and cannot
  use the `(restaurant_id, …)` indexes: "the last six paid bills" scanned every property's bills,
  64.7 ms at 2 477 bills and growing with every bill written. **0091** rewrote all 70 such policies
  (an `alter policy` loop over `pg_policies`; idempotent): 2.1 ms. Its dry run counted every one of
  83 RLS tables as owner, staff, another property's owner, master-acting and anon — identical before
  and after. A new migration that adds a policy should use the wrapped form from the start.
  They did not: by 2026-12-23 the self-test counted **47** bare policies again, added after 0091.
  **0247** re-runs the same loop (idempotent). Staging dry run: 13 callers (anon + owner, manager,
  cashier, waiter of three properties) × 149 tables — 1 924 row counts identical before and after,
  bare policies 47 → 0.
- **Don't add up rows in Node.** PostgREST returns at most 1000 rows a request, so a page that sums
  what it fetched is silently wrong past 1000 — and slow long before. Count in SQL: **0089**
  `invoice_summary(p_days, p_kind)` (Invoices' tiles and six-month strip) and **0090**
  `dashboard_figures()` (Control room: takings today, the 7-day curve, top 5 dishes) — both read-only,
  security definer, scoped to `auth_restaurant_id()` and gated by `has_module`. Dry runs: `dry89.cjs`
  (8 — matches the rows; 1 500 extra invoices still exact), `dry90.cjs` (4 — 1 200 bills and 1 500
  dish lines still exact), `dry91.cjs` (4).


- **A new table needs its RLS policy in the same migration.** A table without one is open to every
  tenant, and nothing in the app will tell you.
- **A new column on `restaurants` ships in every session payload.** See
  [auth-and-session.md](auth-and-session.md).
- **Index every foreign key.** `0075` exists because they were not.
- **Never renumber or edit an applied migration.** Write the next one.
- **A `security definer` function without a pinned `search_path` is a privilege-escalation bug**,
  not a style issue.
- **Dates are IST.** The business day runs on `Asia/Kolkata`, not UTC — `todayIST()` and
  `+05:30` offsets in the queries.

- **Eleven tables let the master read every property** (2026-10-21, from `pg_policies`): `addon_groups`, `addons`,
  `combo_items`, `customers`, `loyalty_ledger`, `menu_item_addon_groups`, `menu_variants`, `night_audits`,
  `purchase_order_items`, `purchase_orders`, `suppliers` — their policy ends in `or is_platform_admin()`. A screen that
  reads one without `restaurant_id` shows the master, standing inside one property, every property's rows (the till
  offered other properties' sizes; Customers listed other properties' guests). Pages keep asking in parallel with the
  session and, **for the master only**, ask again pinned (`lib/scoped.ts`: `pinned`, `optionReads`/`optionsFor`) —
  every other login is already one property's by RLS, so it pays no extra round trip. Done on Menu, the till, the kiosk,
  Customers (page and the ideas action), Night audit and Reports; Pantry already pinned its own.
  `lib/scoped.test.ts` fails if a `page.tsx` reads one of these tables unpinned. Writes by `id` are fine as they are.

## Verify

```
node audit-isolation.mjs    # 66 policies, 65 tables, cross-tenant read/write/insert refused
                            # — a scratchpad suite, not in the repo; see testing-and-gates.md
pnpm build
```

`scripts/verify.mjs` replays every migration into an in-memory PGlite instance, which is exactly
the dry-run this section wants — but it currently carries absolute paths from another machine and
does not run here. Fix its paths before relying on it.

## See also

[auth-and-session.md](auth-and-session.md) · [neighbours.md](neighbours.md) (the one deliberate
hole in the wall) · [testing-and-gates.md](testing-and-gates.md)

- **Storage (0083).** `brand` is the only bucket. It is public (logos appear on signed-out pages) and
  enforces its own limits — `file_size_limit` 1 MB, `allowed_mime_types` PNG/JPEG/WebP (no SVG: it can
  carry script) — so a request that skips the app is refused too. Policies on `storage.objects`:
  insert/update/delete only where `(storage.foldername(name))[1] = auth_restaurant_id()::text` and
  `auth_role() in ('owner','manager')`; select on the same folder (to clear old logos). Remove files
  through the Storage API, not `delete from storage.objects` — that leaves the blob behind.

## Role walls inside a property (0084, 0085) — read before adding a table or a direct write

`tenant_all` walls properties off from each other. It does **not** wall roles off inside one: by
itself it lets any active staff login write any row of its own property straight through the API.
On 2026-10-10 a housekeeping login could, in a rolled-back test, make itself owner, change the UPI
ID, and delete 1,388 payments; an owner could give itself a 10-year membership. What now holds:

- **`restaurants`** — `guard_restaurant_update` (BEFORE UPDATE, direct API writes only: it returns
  early unless `current_user` is `authenticated`/`anon`, so RPCs and the service role are untouched):
  membership/plan/trial/enabled_modules/code/login_domain/box_*/rating/is_shadow/network_alias are
  RPC-only; district/pincode/lat/lng any staff (Neighbours); the Tax columns owner/manager/supervisor;
  every other column the owner. Restrictive policies refuse direct INSERT and DELETE.
- **`profiles`, `invites`** — no direct writes at all (restrictive `using (false)` for
  insert/update/delete to authenticated, anon). Staff RPCs (`staff_create_login`, `owner_set_access`,
  `create_invite`, `join_restaurant`) check rank themselves and run as owner.
- **0096 — Help & support.**
  - `support_tickets` (number from an identity; kind, privacy topic, priority, status, consent `allow_access`, context
    jsonb ≤4 KB, `due_by` = 15 days for privacy, rating) and `support_messages` (side user/support, `internal`,
    `event`, `attachments` paths).
  - RLS select: the raiser, the property's owner and manager, every master; internal notes masters only. No direct
    writes.
  - A private bucket `support` (3 MB, PNG/JPEG/WebP): insert and select only in the folder of a request the caller
    can see, `<property>/<request>/…`.
  - Property RPCs: `support_open` (ten an hour), `support_reply`, `support_attach`, `support_set_status`,
    `support_set_access`, `support_rate`, `support_seen`, `support_unread`.
  - Master RPCs (each checks `is_platform_admin()`): `admin_support_list`, `_ticket`, `_reply` (reply or internal
    note, status in the same step), `_set`, `_seen`, `_badge`.
  - Times are `clock_timestamp()`, so a reply and its status event keep their order. Dry run `dry96.cjs` (26).
- **0097** — `support_files_delete` (Storage delete, masters only) and `admin_support_drop_file`. Storage refuses a
  direct `delete from storage.objects`, so files go through the API. Dry run `dry97.cjs` (4).
- **Money** — `payments`: no direct writes. `bills`: no direct insert, update or delete — since 0087
  `guard_bill_update` refuses every direct update ("a bill can only be changed from the till"); a
  void goes through the till's RPC with a reason (0084 had still allowed voiding an unpaid bill). `invoices`: no direct insert/delete; a direct update
  may change only `guest_name/phone/gstin` (`guard_invoice_update`). `day_closes`, `shift_closes`,
  `business_periods`, `night_audits`: no direct delete.
- **Internal functions** revoked from public/anon/authenticated (every caller is itself DEFINER):
  `box_export`, `box_apply`, `demo_user`, `seed_storefront`, `assign_login_domain`, `next_staff_code`,
  `table_pulse_for`, `membership_state_for`, `suggest_staff_login`, `forecast_area_factor`,
  `price_line`, `sweep_expired_temp_passwords`; signed-in only: `staff_login_domain`,
  `network_demand`, `next_labour_code`; service role only: `ical_channels`, `ingest_ota_booking`,
  `ota_log`. `v_low_stock` is `security_invoker`. TRUNCATE/TRIGGER/REFERENCES revoked from the API roles.
- **`box_push`** updates a row only if it is the box's own property's (`where <t>.restaurant_id = r.id`
  on all eleven `do update`s) — menu, category and room-type ids are public.
- **`payments_gateway_ref_once`** — a Razorpay payment id (`pay_…`) settles one bill.
- **`create_invite`** pins `search_path = public, extensions` (it calls pgcrypto); before 0084,
  inviting by code failed with "gen_random_bytes does not exist".

**Adding a direct write from a screen?** It will be refused if it touches a guarded table or column —
that is the point. Route it through an RPC that checks the caller's role, or widen the guard in a new
migration *with a reason*. **Adding a SECURITY DEFINER function?** Since 0098 a new function is *not*
executable by anon or PUBLIC (default privileges changed for role `postgres`): signed-in screens and the
service role get it, a stranger does not. A public-page RPC needs `grant execute on function … to anon`
on purpose. Check the caller inside either way. Re-verify with `dry98.cjs` (63 dry / 57 live),
`walls.cjs` (27) and `t0085.cjs` (7) — see testing-and-gates.md.

## Security hardening (0098, 0099) — 2026-10-13

A full audit of the live database and the app. Each item was shown open on the live database first
(`dry98.cjs` without DRY, every case rolled back), then closed.

- **What anon may run.** 158 security-definer functions were executable with the anon key. Now only
  the public pages' RPCs (`dine_busy/discover/order/reserve/slots/storefront/track`, `public_*`,
  `queue_*`, `checkin_*`, `pay_link*`, `proof_open`, `ical_feed`, `ingest_online_order`), the Box's
  (`box_pull/push/sync`), `create_demo_sandbox`, and the helpers RLS policies call (found by name in
  `pg_policies`) — 28 in all, and 0101's `queue_place`. Signed-in and service-role access is exactly what it was. Internal:
  `next_number` (anyone could bump any property's bill/invoice counters), `accept_online_order_for`
  (anyone could turn any property's online order into a kitchen ticket), `gen_temp_password`,
  `quote_wait(party, property)`. `dine_review` is closed outright (nothing calls it; unlimited
  unverified reviews moved a place's rating). Anon has no INSERT/UPDATE/DELETE on any table, now or for
  tables to come. `sync_state` and `neighbours_cache` read: signed-in only.
- **One property cannot reach another's rows.** `post_order_to_room` (the order must be the property's
  and still open), `place_order` and `reservation_set` (the table), `create_booking` (the room, a chosen
  guest), `set_rate_inventory` (the room type — a rival's booking page could be shown sold out or ₹1),
  `staff_login_domain` (the caller's own property; Master control any), `quote_wait(party)` (always the
  caller's own — the queue's internal `quote_wait(party, property)` is not callable from the API).
  `public_availability` and `public_book` read rate rows of the property's own room types only.
- **`zz_same_property` on every FK between tenant tables** (68 columns, 38 tables): BEFORE INSERT /
  UPDATE OF the FK columns or `restaurant_id`, `_same_property()` (definer, so RLS cannot hide the row
  it looks up) refuses a row that points at another property's row — "room_id belongs to another
  property (rooms)". A missing row is left to the FK. **A new FK between two tenant tables gets no
  trigger by itself:** re-run 0098's section 8 block in the migration that adds it. The one row that
  already crossed (a housekeeping task, from the shared master context 0095 fixed) was deleted.
- **A wrong code is counted.** `verify_password_otp`, `reset_password_with_code`, `staff_verify_contact`
  updated the try counter and then raised — and the raise rolled the update back: unlimited guesses at
  a six-digit code. They now answer `{ok:false, error}` for a wrong code or too many tries; the server
  actions surface `error`. Any new "count, then refuse" must not raise in the same transaction.
- **Codes from the cryptographic generator.** `_random_digits(n)` (56 bits of `gen_random_bytes`) for
  every one-time code; `gen_temp_password()` = Dine + one of 32 words + six digits + a symbol (~160
  million, was ~500,000 from `random()`); invite codes 12 hex characters (48 bits, was 32).
- **Rate limits** — `rate_hits(bucket, at)` (RLS on, no policy) and `_hit(bucket, max, window)`; a hit
  made by a call that later raises is rolled back with it, so only successful calls count:
  `dine_order` 10/h per phone and 300/h per place, at most 100 lines and 99 of a dish; `dine_reserve`
  5/day per phone, 60/h per place; `queue_join` 3/h per phone, 150/h per place; `public_book` 3/day per
  phone, 20/h per property, stays ≤ 30 nights starting ≤ 2 years out, and it refuses stop-sell or a
  sold-out allotment the page itself shows; `dine_track` stops after 10 misses an hour for a phone.
  Names, phones, emails, notes and addresses are cut to length. The guest's address never reaches the
  database; per visitor since 0231 (below): the app's server sends a keyed daily fingerprint to `visitor_gate`.
- **`public_book` works.** It called `next_number('booking')` with no property in the session and
  raised for every guest ("no restaurant context for next_number"). Now `next_number('booking', rid)`.
- **Module walls** (restrictive policies, `(select has_module(…))`): `categories`, `menu_variants`,
  `addon_groups`, `addons`, `menu_item_addon_groups`, `combo_items`, `recipe_items` — Menu;
  `ota_channels`, `order_channels` — Channels; `printers`, `offers` — Settings. `menu_items` by trigger
  (`guard_menu_item_write`): Menu writes anything; Scan may add a dish; Online orders may change only
  `external_refs`. Before, any staff login could reprice the menu, add a 100% offer, or redirect the
  printers through the API.
- **The Box token** left the session payload (`session_bundle` returns `to_jsonb(r) - 'box_token'`) and
  is not selectable by anon or authenticated. **`restaurants` now has column-level SELECT** for those
  roles: a new column must be granted (`grant select (col) on public.restaurants to anon,
  authenticated`) in the migration that adds it, or a screen selecting it gets "permission denied".
  `session_bundle` (definer) sees every column regardless.
- **Partner API keys.** `ota_channels.has_api_key` / `order_channels.has_api_key` (generated). The
  Channels page selects explicit columns without the key and a blank key field keeps the saved key
  (it used to erase it on every save).
- **Sign-in.** `login_gate(login, ip)` / `login_failed(login, ip)` (service role only): ten failures for
  one typed id or thirty from one address in 15 minutes close the form for that id. The lockout check
  (`enforce_temp_password_lockout`) looks at each stale temporary password once (it bcrypt-checked
  every one on every sign-in attempt). `request_password_otp_for(user)` (service role) mints the
  password-change code for the user the session proves. `master_password_is_default()` — the overview's
  red notice. `sweep_expired_demos` is Master control's; `create_demo_sandbox` sweeps by itself.
- **0099** — `install_sample_estate` gives each new sample owner its own `gen_temp_password()`, shown
  once (an existing login keeps its password and comes back null); any account still on the old
  shared password got a random one. Dry run `dry99s.cjs` (8): the estate still builds with the triggers.
- **0121 (was `pending/after_deploy_secrets.sql`), applied 2026-10-19 after the deploy.** It takes `api_key` out of
  SELECT on both channel tables and closes `request_password_otp` to the session. It waited in `pending/` (which
  `migrate.mjs` does not read) because the screens deployed before it still `select *` and still called it. The owner
  ran it and 0120 by hand in the SQL Editor; both were then moved into `migrations/` and recorded in
  `_dineflow_migrations` without running again. Checked after: no API role can read either `api_key`, channel names
  still read, `request_password_otp` not executable by `authenticated`, effective_modules carries the control-room
  rule. Dry run `dry99.cjs` (10). **The password-change code now needs `SUPABASE_SERVICE_ROLE_KEY` on Vercel**
  (`request_password_otp_for`); without it there is no fallback any more.
- Not done here, still open: a nonce-based `script-src` CSP; membership expiry enforced in the
  database rather than only in the layout.

## Money and the public pages (0100, 0101) — 2026-10-13

From the money and GST review. `dry100.cjs` (27) ran each case on the live functions first — a stay paid
in full at ₹7,350 invoiced at ₹7,400 "unpaid"; the folio after check-out at −₹367.50; a dining invoice whose
lines added to ₹1,098.80 against a ₹1,151 total; a property with no GSTIN still charging GST; a lapsed
property taking a table order — then with 0100, all 27 right. Details live in the section notes:
[billing-and-invoices.md](billing-and-invoices.md), [front-desk.md](front-desk.md),
[guest-facing.md](guest-facing.md), [online-and-channels.md](online-and-channels.md).

- `folio_totals`, `generate_stay_invoice`, `generate_dining_invoice` were rewritten whole; every other body in
  0100 is the live text with marked lines changed, written by a session script from `pg_get_functiondef`
  dumps that asserts each replaced string occurs exactly once — a body that had changed since the dump would
  have stopped the script, not reached the database.
- `counters`: no INSERT/UPDATE/DELETE for anon or authenticated. Unique `bills_no_once (restaurant_id,
  bill_no)` and `invoices_no_once (restaurant_id, invoice_no)` (no duplicates existed).
- `restaurants.room_gst_rate` default 5 (was 12; 0066 had fixed the rows but not the default).
- **A public page never reads a table directly.** 0101 exists because `/queue/<slug>` did, got no row as a
  stranger, and turned every guest away. Use an RPC and grant it to anon explicitly.
- The direct-write walls on money tables listed in [billing-and-invoices.md](billing-and-invoices.md): done — 0150 (the
  money fence) and 0211 (module walls on the rest, 2026-11-30).

## Attendance (0086)

- `restaurants.attendance_methods text[]` (check: subset of manual/qr/biometric/selfie, default
  `{manual,qr}`), `attend_lat`, `attend_lng`, `attend_radius_m` (25–2000, default 150). Changed only by
  `set_attendance_settings` (owner; selfie needs a location). `guard_restaurant_update` already keeps
  these columns owner-only on a direct write.
- `labourers.punch_token` — unique, random, the identity in `/attend/<token>`. Readable by the
  property's staff (they hand it out); treat it like a password in anything you log.
- `staff_attendance`, `attendance_punches`, `attendance_passkeys`: **select-only** for the property's
  staff; no direct writes. `attendance_challenges`: no policies at all — service role only.
- `labour_attendance`: restrictive policies now **refuse direct insert/update/delete** to
  authenticated. Use `labour_mark` (manual) / `labour_punch` (QR).
- `_attend(...)` is the one place a punch is written (IST day, in → out → done, refuses a method that is
  off, logs the punch). EXECUTE is the service role's only; `labour_punch`, `staff_punch_code`
  (DEFINER) call it on the caller's behalf.
- Storage bucket `attendance` — private, 1.5 MB, jpeg/webp/png; read by the property's staff through
  `storage.foldername(name)[1] = auth_restaurant_id()`; written only by the server.

## Controls, audit trail, intelligence (0087)

- **`audit_events`** — written only by triggers through `audit_log()` (definer, revoked from the API):
  bills (`discount.give` on insert, `bill.void`), orders (`order.cancel`, `order.merge`), order_items
  (`line.cancel`; a whole-order cancel sets `dineflow.audit_skip_lines` and logs once), payments
  (`payment.take`), stock_ledger (`stock.adjust|waste|opening`), menu_items (`menu.price|availability|
  active`), profiles (`staff.access`), restaurants (`settings.change`, watched columns, changed keys
  only), shift/day closes, cash_movements (`cash.in|out`), purchase_orders (`po.status`). Select for
  owner/manager/supervisor of the property; no insert/update/delete policy at all.
- **`cash_movements`** — select for the property; writes only through `cash_move` (owner/manager/
  supervisor/cashier). `shift_expected` adds `cash_in`, `cash_out`, `cash_drawer`; `shift_close`
  measures against `cash_drawer` and now checks the role.
- **Reasons and names**: `bills.void_reason/voided_by/voided_at`, `orders.cancel_reason/cancelled_by/
  cancelled_at`, `order_items` the same. `void_bill`, `cancel_order`, `cancel_line` are the only ways to
  set them; `guard_bill_update` refuses every direct bill change, `guard_cancel` every direct
  `status = 'cancelled'` on orders and order_items (other status changes pass).
- **`close_day`** sums bills and payments apart (it used to count a split-paid bill once per payment).
- **Read RPCs** `menu_engineering(p_days)`, `exceptions_summary(p_days)`, `day_compare()` — owner/
  manager/supervisor, checked inside. Plate cost = `recipe_items.qty × ingredients.cost_per_unit`.
- Verified by `dry87.cjs` (33 checks, rolled back) — see testing-and-gates.md.

## Dish photos (0088)

`menu_items.image_credit`, `image_source` (the existing `image_url` holds the photo). A public
Storage bucket `menu` (1.5 MB, PNG/JPEG/WebP), one folder per property; insert/update/delete for
owner, manager, supervisor, supervisor_2 and chef in their own folder only; select on their own
folder. `dine_storefront` is 0076's body plus `image_url` on each dish — nothing else changed
(`dry88.cjs`: same payload size without it, anon still has execute).

- **0132 `online_availability` — applied 2026-10-22** (dry run 12/12 first): `menu_items.online_available`, `set_online_available`
  (owner, manager, chef, or a supervisor holding Online orders; a direct table write still needs Menu — guard_menu_item_write),
  `dine_storefront` + `online`, `dine_order` sells an off-online dish only `dine_in`. Additive; the old app ignores it.
- **0131 moved to `supabase/pending/` (2026-10-22)** (applied at last inside **0164**, 2026-11-03; the file is gone) — it was in `migrations/`, so the next `migrate.mjs` (run for 0132) would
  have applied it before its client; apply it by hand after the deploy, as 0120/0121 were.
- **0131 `pulse_seated_walkins` — written and dry-run (6 of 6, rolled back), NOT applied (2026-10-21).** Replaces
  `table_pulse` and `table_pulse_for` (stage *seated*; see reports-and-forecast.md). Apply after the code that knows
  *seated* is deployed: `DATABASE_URL=… node scripts/migrate.mjs`, then `notify pgrst, 'reload schema'`.

- **0133 online orders on/off, 0134 an emergency contact on Add staff, 0135 leave up the ladder** (2026-10-23, all applied;
  dry runs dry133 / dry134 / dry135, 13 + 9 + 18). 0133 and 0135 replace live functions (`set_rush`, `dine_order`,
  `dine_storefront`; `_leave_mine_to_see`, `leave_decide`) — built from `pg_get_functiondef` of the deployed ones so they
  differ only where they say. 0131 is still in `supabase/pending/`.

- **0136 temporary passwords are the owner's** (2026-10-23, applied; dry136 16/16): `profiles.can_issue_passwords`,
  `_may_issue_passwords(me)`, `staff_set_password_right` (owner only, a manager only); `staff_create_login`,
  `staff_reset_password` and `staff_login_details` rebuilt from their live definitions with that one check.

- **0137 stock stops orders, 0138 Assist access, 0139 who took a payment** (2026-10-24, all applied; dry137 7/7, dry138 9/9,
  dry139 1/1). 0137 rebuilds `place_order` and 0138 `session_bundle` from their live definitions with one change each.
- **0140 — Connections, grants, delivery tracking, reports by department (2026-10-24, applied; dry140.cjs 35/35, rolled
  back).** `profiles.grants text[]`, `_grant_allowed`, `staff_set_grant` (the owner only); `session_bundle` rebuilt from its
  live definition (byte-checked against 0138's) with `grants`. `restaurants.delivery_tracking`, `online_orders.track_token`
  (minted with the order; backfilled), the `deliveries` table (tenant read for authenticated; no direct writes — `delivery_assign`
  for staff; `delivery_track`, `delivery_rider_view`, `delivery_rider_set`, `dine_track_token` for anon, each keyed by a
  token alone). `report_departments(p_from, p_to)`: the owner, the grant or the master; at most a year; lists capped.
- **0141 — Display lock (2026-10-25, applied; dry141.mjs 14/14, rolled back).** `restaurants.display_lock jsonb not null
  default '{}'` — `{ "<page key>": "view"|"work" }`; `display_lock_set(p_key, p_mode)` (owner / manager; key and kind checked;
  `display.allow` / `display.disallow` in the audit trail); `display_lock_note(p_action, p_key, p_mode, p_by)` (`lock` needs
  owner / manager; `release` names who — the app checks that person's sign-in first). No new table, so no new policy; both
  granted to authenticated only. [display-lock.md](display-lock.md)
- **Applying to the live database needs `--live` (2026-10-29, item 19).** `scripts/migrate.mjs` prints its target and refuses the
  live project (ref `saffvrkseoakalgxnbgg`) without `--live`. **Staging, when the owner makes it:** a second Supabase project
  (Mumbai, ap-south-1) → `DATABASE_URL=<staging> node scripts/migrate.mjs` builds it from 0001 → `apps/web/.env.local` gets the
  staging URL and anon key (and its service-role key) → everyday work and probes run there; Vercel keeps the live keys; a
  migration reaches live only by a deliberate `--live` after its staging run.
- **0156 — Only bosses give room jobs out (2026-10-30, applied; the dry-run cl156_dry, 24 checks, rolled back: a Room Attendant refused
  on every assign path including a direct API update and a task born assigned; take, give back, done and offline status allowed; a
  waiter refused; a supervisor 2, manager and owner allowed).** `_hk_assign_guard` + `trg_hk_assign_guard` (before insert or update
  of `assigned_to` on `housekeeping_tasks`) — the narrow fix for the old `tenant_all` policy (cleaning.md). Role walls:
  `housekeeping_tasks.assigned_to` → `trg_hk_assign_guard`.
- **0155 — Room charge GST per dish (2026-10-29, applied; dry155 rolled back: one 18% dish and two at the property's 5% →
  ₹64.80 + ₹34.00 = ₹98.80).** `post_order_to_room` asks `bill_tax` (front-desk.md).
- **0154 — Hold on time (2026-10-29, applied; dry156 rolled back, 11 cases).** `reservations.held_at`; `hold_due()`
  (authenticated only, `auth_restaurant_id()`, advisory lock per property); `reservation_set` frees a held table
  (rooms-and-reservations.md).
- **0153 — The delivery webhook says who it is (2026-10-29, applied; checked inside SQL without printing a token: a real
  channel returns its name, a wrong token null).** `channel_hello(token)` (anon, authenticated): label, kind, is_live of the
  channel with that webhook token (8+ characters), nothing else (connections.md).
- **0152 — Public plans (2026-10-29, applied).** `public_plans()` (anon, authenticated): the active plans' key, label, monthly,
  yearly — the front page's pricing. Nothing else of `plans` reaches a visitor.
- **0151 — Plans and paying DineFlow online (2026-10-29, applied; dry151 rolled back: an owner cannot price, cannot call paid,
  cannot write a payment row; the wrong amount is refused; paid extends a year; paid twice is once).** `plans` (read by any
  signed-in person, written by `admin_set_plan` — master only, logged); `plan_for_me()`; `membership_payments` (read by the
  property's owner/manager and the master; no write policy); `membership_checkout_begin` (owner/manager, price from the plan,
  `_hit` 20/h); `membership_checkout_order` and `membership_paid` — **service role only**.
- **0150 — Money fences (2026-10-29, applied; dry150 rolled back, 19 cases + the points case).** `_api_write()`, `fence_*`
  triggers `money_fence` on six tables, `audit_booking_charges` (billing-and-invoices.md).
- **0149 — The crash log (2026-10-29, applied; dry149 rolled back: two reports of one error on two ids → one row, count 2;
  a stale report its own row).** `client_errors` (RLS: read by `is_master()` only; no write policy) and
  `report_client_error(kind, path, name, message, digest, ua)` — security definer, granted to anon and authenticated, cut to
  length, ids folded out of the path, `_hit` limits (30/h a person or a guest page, 2,000/h in all), same error + page within
  a day = count + 1, rows past 30 days cleared now and then.
- **0148 — The guest pays from the table (2026-10-29, applied; dry148 rolled back).** `dine_table_orders` gives `pay` (the
  bill's pay_token while unpaid); `pay_link` gives `charges` and `eco`. Grants unchanged.
- **0147 — The guest's basket makes the bill's sum (2026-10-29, applied; dry147 rolled back).** `dine_storefront` also
  gives each dish's `gst_rate` and the property's `gst_collect` (gst_collectable). Grants unchanged.
- **0146 — Bills that add up (2026-10-29, applied; dry146.sql rolled back: one rate = the old sum over 1,600 bases; a 5% +
  18% till bill, a QR order's quote = its bill, a Swiggy bill with no GST, two credit notes = the bill's tax, the invoice's
  lines = the bill, gst_summary by rate).** `menu_items.gst_rate/hsn` (checked), `order_items.gst_rate/hsn` + trigger
  `order_item_tax` (copied from the dish, never set by hand); `orders.discount_amount/extra_charges/offer_title`;
  `bills.charges/service_charge_on/tax_lines/gst_by_operator`; `bill_tax()` (immutable; authenticated);
  `generate_bill` dropped and recreated with `p_service_charge` (granted to authenticated, not anon);
  `accept_online_order_for` (not granted to API roles), `dine_order`, `generate_dining_invoice`, `gst_summary` (by
  tax_lines; 9(5) and credit notes apart; B2B no longer adds the service charge twice), `close_day` (+ `day_closes.refunds`).
  **`credit_notes`**: RLS read for the property, no write policy — only `issue_credit_note` (security definer, role check,
  reason, for update on the bill) writes it.
- **0145 — A table's QR order, start to end (2026-10-27, applied; dry145.sql rolled back: two rounds at one table → one
  order, two KOTs, each dish with its own guest note; bill → 'bill', paid → 'paid').** `accept_online_order_for`: the guest's
  note on every dish; a table's open, unbilled ticket takes the next round as a new KOT. `dine_table_orders`: stages `bill`
  and `paid` and the bill's total. No table, so no policy; grants unchanged.
- **0144 — A table's QR order (2026-10-27, applied; dry144.sql rolled back: an order at a happy hour places with nothing off,
  at a 10% offer with 10% off, a wrong table code sees nothing).** `dine_order` compared `offer_scope` with text and failed every
  order that carried an offer (since 0074); it compares as text now, and an offer takes money off only when it is a flat % or
  amount, on its days and hours (IST). `dine_table_orders(slug, table code, ids[])` — where a guest's own orders at that table
  stand; security definer, search_path pinned, granted to anon on purpose. No table, so no policy.
- **0143 — Audit fixes (2026-10-25, applied; dry143.mjs 6/6, rolled back).** `display_lock_note` — a release line, like a lock
  line, only from an owner or manager (the app writes it on the releasing manager's own sign-in; the actor is auth.uid()).
  `apply_ledger` — the stock trigger updates `where id = ingredient and restaurant_id = new.restaurant_id` (0098's
  `zz_same_property` already refused a foreign ingredient; now the trigger says so itself).
- **0142 — the deep self-tests (2026-10-25, applied; dry142.cjs 13/13, rolled back).** `selftest_security()`,
  `selftest_integrity()`, `selftest_ops()`, `selftest_dbperf()` — read-only, master-only, security definer with
  search_path pinned, each with its own statement timeout; anon is refused execute. No table, so no policy.
  `selftest_integrity` walks every single-column foreign key between two tables that both carry restaurant_id and counts
  rows whose restaurant differs from their parent's. See admin-and-membership.md, *The deep suites*.
- **0157 — Room status and a table booking's stay (2026-10-30, applied; dry157.mjs 10/10, rolled back).** `role_modules`: the
  employee, frontdesk and housekeeping ceilings and defaults lose `housekeeping` (the screen is now *Room status*, the bosses');
  `effective_modules` trims ticks to the ceiling, no profile rewritten; no `has_module('housekeeping')` exists. `reservations.booking_id`
  → `bookings(id)` on delete set null, indexed; `zz_same_property` rebuilt for reservations with it (another property's stay refused).

## 0158 — ready tickets and whose job (2026-11-01)
- `sync_kot_status`: a ticket whose dishes are all cancelled is `served` with no `served_at`; 30 open ones closed (kitchen.md).
- `_clean_boss(role)`, `_clean_fits(kind, dept, profile)` (execute: authenticated); `clean_take` refuses a job that is not the
  caller's work unless given to them; `clean_board.people[].position`.
- `restaurants.clean_auto_minutes` (int, default 5, 0–240), `clean_auto_save(minutes)` (owner, manager), `clean_auto_assign()`
  (any signed-in member; hands out waiting tables / rooms — cleaning.md). `_hk_assign_guard` and `_hk_who` honour the
  transaction-local `dineflow.auto_assign` flag (not reachable through the API).
- Applied alone (`scratchpad/apply158.mjs`: the file, then its `_dineflow_migrations` row, in one transaction) because
  `scripts/migrate.mjs` would also have run another session's unapplied 0159. Dry-run: `dry158.mjs` 21/21, rolled back.

## 0159 — only a supervisor and above gives jobs out (2026-11-01)
- `_clean_may_assign()` → owner / manager / supervisor (was + supervisor_2): `clean_assign`, `job_add` with an assignee,
  `job_assign_labour`, the 0156 guard, `can_assign`, and acting on someone else's job (`clean_take/done/release/skip`, `job_cancel`).
  `_clean_boss(p_role)` (0158) → the same three, so `_clean_fits` / `clean_take` / `clean_auto_assign` treat a supervisor_2 as their
  team. `inspect_room` unchanged. Dry run `dry159.sql` (rolled back): Selvi (supervisor_2) may=false, boss=false, fits table/room;
  Kannan false; manager, owner true. Applied live with `--live`.

## 0160 — the rooms to inspect follow who may sign off (2026-11-01)
- 0158's `clean_board` with one change: `'inspect'` is built when the caller is owner / manager / supervisor / supervisor_2 (as
  `inspect_room`) instead of when `_clean_may_assign()`, and the board returns `'can_inspect'`. Dry run `dry160b.sql` (inspection
  switched on inside the rolled-back transaction): Selvi can_assign=false, can_inspect=true, 23 rooms; Kannan none. Applied live.

## 0161 — flow tests (2026-11-02)
- `flowtest_admin(p_op, p_rid, p_ref)`: master only (`is_platform_admin`), demo properties only (`demo_expires_at` set) —
  `prepare`, `staff`, `free_table`, `age_job`, `finish` (admin-and-membership.md, *Flow tests*). Execute: authenticated.
  Dry-run `dry161.mjs` 9/9 (rolled back); applied with `migrate.mjs --live`.

## 0162 — checklists per person (2026-11-02)
- `checklists.people` / `people_off` (uuid[]); `_checklist_default(profile, d, j, p)` (any person, 0123's rule);
  `_checklist_for_me(d, j, p, people, off)` (5 args) behind `checklists_read` and `checklist_tick`; `staff_checklists_set(profile, lists)`
  (owner, manager; not for an owner / manager / supervisor; active lists only). Dry runs `dry162b.sql` / `dry162c.sql` (rolled back, as
  `authenticated` — the plain connection skips RLS): Selvi taken off all → sees none, her tick refused; Kannan given a Kitchen list → 9 → 10,
  one entry; Reset → 9; Selvi cannot set lists; an owner target refused. Applied live with `--live`.

## 0163 — a channel order's reference on its ticket (2026-11-03)
- `kots.online_order_id` → online_orders(id), on delete set null (+ partial index). kots' `tenant_all` covers it; written only by
  `accept_online_order_for` (security definer; still revoked from public, anon, authenticated, as 0146). 0098's `zz_same_property`
  rebuilt for kots (0157's pattern): now `online_order_id, order_id`. `accept_online_order_for` = 0146's live body with `notes` null on
  a new order and the ticket linked. Backfill: each accepted online order → the first unlinked ticket of its order made after it was
  placed and holding one of its dishes (6 of 6 on the live data); open orders whose note equals one of their references → null
  (manoooo #1422, 1423, 1425, 1427); billed ones kept. Dry run `dry163.sql` (rolled back): those numbers, a fresh accept writes no note
  and links its ticket, another property's online order on a ticket refused. Applied live with `--live`.

## 0164 — a waiting guest holds a table; 0131 at last (2026-11-03)
- **0131 never reached the database.** It sat in `supabase/pending/` from 2026-10-21 (see below), so `table_pulse` still read a
  table's stage from its open order alone: a party seated through Pulse read *just seated* only until a refresh put the table back
  to Free (the owner: "I set the table and refresh — it is erased"). 0164 carries 0131's `table_pulse` / `table_pulse_for`
  unchanged (the live ones were still the ones it was written against) and `supabase/pending/0131…` is deleted.
- `walkins.held_at`; `walkins.table_id` on a waiting / called guest is now the table **held** for them. `_walkin_free_tables(rid)`
  (no open order; no walk-in or booked party seated there in the last 3 h with nothing ordered since; not held for another guest; no
  cleaning job pending / in progress; no booking today still to come from 30 min before its time; no booking holding it — 0154) and
  `_walkin_fill(rid)` (an advisory lock per property; lapses a hold someone else sat at — an order opened, a walk-in or a booked party
  seated there after it was held; then first come, first served, the smallest free table that seats the party). Both revoked from
  every API role. `walkin_fill()` (authenticated, own property) — the Pulse and Join by QR pages call it on every load.
  `walkin_hold(id, table)` (authenticated): own property, guest waiting or called, the table not in use and not held for someone else.
- Rebuilt from `pg_get_functiondef` with the fill added: `walkin_add` (also returns `table`, `table_id`), `queue_join`, `walkin_set`
  (seated / left hand the hold on; seated with no table named → the held one is marked occupied), `queue_status` (`minutes` 0 for a
  guest holding a table). Triggers (`_walkin_fill_trg`, wrapped — an error never fails the write): `orders` leaving `open`,
  `table_cleanings` done / skipped, `reservations` cancelled / no-show / completed / moved.
- Dry run `dry164.mjs` (17, rolled back, on a fresh demo as its owner): add → T1, the smallest that fits; the guest page reads 0 min;
  every free table held, none twice, none in use; the next guest has none and is quoted a wait; holding another's / an in-use table
  refused; a guest leaves → the waiting guest gets their table; set by hand and read again — kept; seated with no table → occupied and
  `table_pulse` says *seated*; an order paid hands its table on; an order opened at a held table, or a walk-in seated there, lapses the
  hold; grants. Applied live with `--live`.

## 0165 — Add items joins the open order (2026-11-03)
- `order_add_items(p_order_id, p_items, p_note, p_client_id, p_placed_at)` → the order id. Security definer, search_path pinned;
  `auth_restaurant_id()` must own the order (else "order not found"); refused when not open or a bill is unpaid/paid; place_order's
  `_stock_short` check unless offline; courses as place_order. Granted to authenticated, revoked from public/anon. `kots.client_id`
  (+ index) for offline replays; kots' `tenant_all` covers it. Dry run `dry165.sql` (rolled back, `set local role authenticated` with
  the manoooo owner's claims): an open order 3 → 4 tickets, ₹420 → ₹740, notes "Less oil · No onion", the replay added nothing, no new
  order; a billed order, another property's order and anon refused. Applied live with `--live`.

## 0166 — a table or room is used only once it is free (2026-11-03)
- The owner: "a table or a room that is being cleaned takes no order and no booking until the cleaning is done; a table QR too; a
  table that already has an order takes no new one. A room comes to booking free or not by what Room status says."
- Two internal helpers (security definer, search_path pinned, **no grant** — revoked from public, anon, authenticated; read inside the
  calls below): `_table_busy(table)` → null, or why (an open `table_cleanings` job; an open order on it — "T4 already has #12 open — add
  to that order"); `_room_not_ready(room, booking)` → null, or why, in this order: out of order (`status = 'maintenance'`), a guest
  still in it (`occupied`, or another booking `checked_in`), `condition = 'dirty'`, `pickup`, not `inspected` where
  `hk_inspect_required`, `status = 'cleaning'`.
- Redefined from their **live** bodies (pg_get_functiondef), each with only its check added: `place_order` (locks the table row
  first; an order synced from offline — `p_placed_at` set — is never refused), `dine_order` (dine-in: a table being cleaned, or one
  whose open orders all have a bill out), `move_order` (not onto a table being cleaned or with its own open order — Merge),
  `reservation_set` / `walkin_set` (seating), `check_in` (`_room_not_ready`; it was only the inspection), `create_booking` (an
  out-of-order room never; for a stay from today the room must be ready now; its "today" is IST — it was `current_date`, UTC).
- Unchanged on purpose: `split_order` (two orders on one table is a split bill), `merge_orders`, `order_add_items`,
  `accept_online_order_for` (a QR round still pending when the bill prints can still open a second order — left to the owner),
  `hold_due` (holding a table being cleaned is fine; seating it is not). No new table, so no new policy.
- Dry run `dry166.cjs` (scratchpad; rolled back): 41/41 — a restaurant's five tables as its owner (second order refused, offline sync,
  Add items, Split, cleaning → refused, Move both ways, seat booking / walk-in, cleaned → takes an order, the QR as anon: cleaning
  refused, open order joined, bill out refused) and a hotel's four rooms (dirty, out of order, ready, guest still in, inspection
  on / off), and both helpers refused for authenticated and anon. Applied live with `--live`.

## 0167 — order_add_items' printed-bill wording (2026-11-03)
- 0165's body; the printed-bill refusal says "void it to add more" when the order is on a table (0166 refuses a second open order there),
  "start a separate order" otherwise. Checked first that the live body was still 0165's; dry run `dry167.sql` (rolled back, as the owner):
  manoooo #1422 (bill out) → "The bill for #1422 is printed — void it to add more". Applied live with `--live`.

## 0168 — a walk-in added offline is added once (2026-11-03)
- An offline Add on Pulse queues `walkin_add`. The outbox retries a job whose reply never came back, so a send that reached the
  database but lost its answer added the guest twice (found by the offline overhaul). As 0165: `walkins.client_id uuid` (unique per
  property where set); `walkin_add(name, phone, party, client_id default null)` replaces the three-argument one (dropped, so a
  three-named-argument call is not ambiguous) and returns the same answer for an add already in. PulseClient sends
  `client_id: crypto.randomUUID()` in the job; `lib/offline/sync.ts` passes it on. Grants unchanged (authenticated, service_role).
- Dry run `dry168.mjs` (10, rolled back): replay → same id, table and quote, one row; three named arguments still work; no
  client_id → each call adds; anon denied; one `walkin_add` left. Applied live with `--live`; the REST call resolves.

## 0169 — stock_count with counted_at (2026-11-03)
- The one-argument `stock_count(jsonb)` dropped; `stock_count(jsonb, timestamptz default null)` (security definer, search_path pinned,
  the caller's property, granted to authenticated, revoked from public/anon). Dry run `dry169.sql` (rolled back, as the manoooo owner):
  counted 100 an hour ago with −5 since → the shelf 95; the replay counted 0; a plain call still sets the figure; anon refused. Live with `--live`.
- (0168, dineflow-55: `walkin_add(…, p_client_id)` — a replayed walk-in returns the same row; sync.ts sends `a.client_id ?? null`.)

## 0170 — order from the room (2026-11-03)
- `rooms.qr_token` (random, unique, backfilled), `bookings.room_pass` (per stay, set on the first right digits),
  `online_orders.room_id` / `booking_id` (same-property trigger rebuilt with both). No new table; the existing policies cover the
  columns. `room_pass` is in Assist's never-read list (assist.test.ts).
- `dine_storefront` and `dine_order` dropped and recreated with `p_room` (and `p_pass`) defaulted — built from the **live**
  bodies (0147, 0166: the cleaning and bill-out refusals stay); granted to anon, authenticated; revoked from public.
  `accept_online_order_for` (live 0163 body) makes a room order `room_service` on the booking and joins an open one.
  `check_out` refuses with room service open. New `_post_room_order` and the `zz_room_order_served` trigger (after update of
  status on order_items) — both revoked from clients.
- Dry run `dry170.sql` (rolled back, Tan Resort): wrong digits answered and counted; right digits → pass; the pass orders again;
  two rounds → one order, two tickets; served → ₹1,860 + ₹334.80 GST on the folio; check-out refused while a third cooks; 1+5 wrong
  → "too many tries" (the pass still works); after check-out the old pass is refused; the table path unchanged; anon cannot call
  `_post_room_order`. Live with `--live`.

## 0171 — late check-out (2026-11-04)
- **restaurants**: `late_checkout_on` (true), `late_half_after_min` (180), `late_full_after_min` (360) — check
  `restaurants_late_checkout_steps` (0 ≤ half ≤ full ≤ 1439) — and `late_checkout_since` (now() at apply). Owner-only through
  `guard_restaurant_update` like every setting. **bookings**: `late_fee`, `late_label` (frozen at check-out), `late_waived`;
  `fence_bookings` (0150's body) now also refuses API writes to those three.
- `_late_steps(minutes, half, full)` (immutable), `late_checkout(booking)` → jsonb, `late_checkout_waive(booking, bool)` (owner /
  manager / supervisor; checked in only). **`folio_totals` was dropped and made again** — two columns added at the end
  (`late_fee`, `late_label`) — grants as before (authenticated, service_role). A connection that prepared `select * from
  folio_totals(…)` before the change gets "cached plan must not change result type" once; PostgREST wraps its calls, so the app
  does not. `check_out` (0170's body) locks the booking, names the late check-out when the balance is short, and freezes it;
  `generate_stay_invoice` (0100's body) adds the late line. No new table, so no new policy.
- Dry run `dry171.mjs` 40/40 (front-desk.md). Applied with `--live` on 2026-11-04; `late_checkout` over REST as anon → 42501.

## 0172 — DineFlow's own backups (2026-11-05)
- **Bucket** `backups`: private, 50 MB a file (Free's limit), gzip/json; four policies, all `is_master()`.
- **Tables:** `data_backups` (RLS: the master reads; written only by functions), `data_settings` (one row, `id boolean`; no policy and no
  grants — only through functions; holds `offsite_secret` and `supabase_token`), `storage_snapshots` (a row a day).
- **Who may call:** `_data_caller()` = `is_platform_admin()` **or** `auth.role() = 'service_role'` (the nightly run has no sign-in). Not callable
  itself. `data_settings_set` and `data_restore_rows` are the master's only — the service role cannot change settings or restore.
- **Functions:** `data_overview` (and today's snapshot), `data_server`, `data_tables` (keys, `restaurant_id`, columns, FKs, stored files),
  `data_export_rows(table, offset, limit, restaurant)` (5 000 a page; one property = its `restaurant_id`, or `id` for `restaurants`; a table
  without either gives nothing), `data_auth_users` (no `encrypted_password`), `data_backup_log(start|done|fail|verify|offsite|downloaded)` (a run
  stuck *running* 15 min is marked failed at the next start), `data_backup_forget`, `data_settings_get/set`, `data_secrets`,
  `data_restore_rows(table, rows ≤ 2000, apply)`, `data_cleanup(days, apply, only)`. All `security definer`, pinned `search_path`; anon has none.
- **Restore and triggers:** `session_replication_role` cannot be set from a function here (*permission denied to set parameter*, though
  `postgres` may set it directly). So the table's own enabled triggers are disabled **by name** for the call and the same ones enabled after —
  foreign keys, being internal triggers, stay on. The ALTER is transactional and holds an exclusive lock, so no other session ever sees the
  triggers off. Rows are inserted one by one (`on conflict do nothing`, a failure counted, not fatal); generated and identity-always columns are
  left to the database.
- **Checked:** `dry172.mjs` 51/51 — applied in a rolled-back transaction, then the same 51 against the live database after `--live`
  (2026-11-05): the master's reads, settings and secrets, a deleted order line brought back with 10 triggers off and on again and the stock
  ledger and tickets unchanged, the exclusions, clean-up previews and minimums; an owner refused 12 ways, anon 3, the service role allowed to
  read and refused settings and restore.

## 0181 — own online ordering: pay by UPI before the counter sees the order (2026-11-10) — written, NOT yet applied; after 0180
- **The owner:** their own storefront already takes delivery/takeaway with no commission, but a prank or a mis-tap started the
  kitchen before any money moved. **Prepay** holds the order until the guest pays its UPI QR.
- **Switch:** `restaurants.online_prepay` (owner-only, guarded by 0084's trigger — it is not in `locked`). A new column, so the
  migration re-grants `select (online_prepay)` to anon/authenticated (0098 built that grant from the columns then present).
- **The hold:** `online_orders` gains `pay_status` ('none' | 'pending' | 'paid', check constraint `not valid`), `pay_token`
  (unique partial index), `pay_qr_id/url/amount`, `paid_at`. `dine_order` enters the prepay branch only for delivery/takeaway,
  only when `online_prepay` AND a `payment_gateways` row with a secret both exist; it then sets the row 'pending' with a 32-hex
  `pay_token` and returns `{ prepay: true, pay_token, total }` instead of letting the order reach the counter. The counter's
  Online screen drops `pay_status = 'pending'` rows (one `.neq` in `online-orders/page.tsx`), so a held order is invisible until paid.
- **The money (mirror of 0178, same gateway and webhook):** `dine_prepay_gateway`, `dine_prepay_qr_set`, `dine_prepay_settle`
  (each **service-role only**, revoked from anon/authenticated and checking `auth.role()`); `dine_prepay_status` (anon, the pay
  page polls it — total and state, no secret). `qr_code.credited` for a code whose notes carry a `prepay_token` → the webhook
  verifies the property's signature and `dine_prepay_settle` marks the order paid; only then is it an ordinary online order for the
  counter to accept. `_dine_prepay_sweep(rid)` (called at the top of `dine_order`) rejects holds older than 20 min — no cron.
- **Checked:** `dry181.mjs` — 0181 applied in one rolled-back transaction on the live schema (manoooo's pending holds set aside
  inside it): **21 of 21** — the six columns and the switch; every new function pins `search_path`; anon refused on gateway/qr_set/
  settle/sweep, allowed on status; prepay OFF (or no gateway) places a normal order; prepay ON + a test gateway HOLDS the order
  pending with a 32-hex token and no kitchen order; the pay poll shows pending + total and no key; the gateway view refuses anon
  and gives the service role the creds + total; a code is remembered; settle marks it paid and is idempotent; a 30-min-old hold is
  swept to 'rejected' while a paid order is left alone.
- **NOT in 0181:** a refund when the counter rejects a PAID order (the owner refunds from the Razorpay dashboard and cancels for
  now); card on the storefront (UPI QR only); WhatsApp order updates and storefront loyalty/coupon-code (0182 / 0183, planned).

## 0180 — a big party gets two or three tables joined (2026-11-10) — written, NOT yet applied; after 0179
- **The owner:** "8 to 10 people try to book, but we only have 4- and 6-seat tables — how do you seat all 10?" A walk-in larger
  than the biggest table read *No table fits · Join two tables*, `quote_wait` answered null and the fill held nothing for them.
- **Column:** `walkins.table_ids uuid[]` (default `{}`) — the tables joined to `table_id`; the first stays in `table_id` so every
  reader that knew one table still works. walkins' tenant policy covers it.
- **Functions:** `_walkin_pick(rid, party)` — the smallest free table that seats them; else the pair in ONE zone whose seats
  together are the fewest that fit (ties: nearest in the floor order, then by name); else a triple the same way; never more.
  `_walkin_free_tables` (dropped and re-created with `zone, sort_order` in its row; an extra that is held, or that a walk-in
  was just seated at, is not free). `_walkin_fill` reads the free tables ONCE and picks from that list in memory
  (`_walkin_pick_from(free jsonb, party)`, the rule itself; `_walkin_pick` is now a wrapper that reads the list and calls it),
  crossing off each hold; a hold lapses when someone sits at ANY of its tables.
  `walkin_hold(id, table, more default '{}')` and `walkin_set(id, status, table default null, more default '{}')` replace the
  shorter signatures (dropped — a call with the old named arguments would be ambiguous; grants as before: authenticated, and
  service_role on walkin_set); seating checks every table with `_table_busy` (0166) and marks them all occupied; at most three.
  `quote_wait(party, rid)` (0098's body): a slot is a single table that seats them OR a same-zone pair, which frees when its
  later table frees. `table_pulse` / `table_pulse_for` (0164's bodies): an extra a walk-in sits at reads *seated*.
  `_tables_label(table, more)` → "T4 + T5", used by `walkin_add` (also answers `table_ids`), `queue_status` and `screen_queue`.
- **Checked:** `dry180.mjs` — 0179 then 0180 applied in one rolled-back transaction on the live schema, manoooo's live
  walk-ins set aside inside it: 18 of 18 (21 of 21 after the speed change below) — signatures, pinned `search_path`, anon refused on every write and helper;
  quote_wait(8) and (10) answer numbers (two 4-seaters; 6 + 4 on the Terrace); a party of 8 is held two tables in one zone
  with enough seats, a party of 10 too; held pairs are not free for anyone else; queue_status and the board read "T1 + T2";
  seating marks both occupied and table_pulse reads both *seated*; walkin_hold with two more gives three; four refused; a
  table held as someone's extra refused for another; a one-table label has no plus.
- **Speed (2026-11-10, before applying — `time180b.mjs`, rolled back).** The first draft asked `_walkin_free_tables` again for every
  step of the pick (once for a single, twice for a pair, three times for a triple) and the fill asked for every waiting guest.
  With a line of parties nothing could seat: 14 tables and 12 waiting, **124 ms** an add and 271 ms with the line full; 74 tables
  and 30 waiting, **541 ms** and 1112 ms. Now the fill reads the floor once; the pick says "nothing fits" at once when no zone's
  three biggest free tables reach the party (no pairs or triples tried); and inside one fill a party at least as big as one that
  found nothing is not searched again (the list only shrinks). Same floors: **13 ms** and **12 ms**, line full or not.
  `dry180.mjs` is now 21 of 21: `_walkin_pick_from` pins `search_path` and is revoked from anon and authenticated; on a hand-made
  list 2 → the 2-seater, 5 → the 6, 8 → the same-zone pair, 10 and 15 → nothing (never across zones); an empty floor picks
  nothing; two parties of 40 and 45 at the head of the line hold nothing and the couple behind them still gets a table.
  **If you change the rule, change `_walkin_pick_from` and `lib/tables.ts` `pickTables` together** — and keep the early "nothing
  fits" check in step with it (it must never say no where the pair or triple search would say yes).
- **Not in this file:** the same for *reservations* — `reservation_set` and the 0154 hold still take one table, and the
  Reservations seat picker offers only tables with capacity ≥ party. A booking for 10 still needs the host to seat them from
  Pulse. Next piece.

## 0184 — loyalty points earned on an own-storefront order (2026-11-10) — written, NOT yet applied; after 0183
- **The gap:** the loyalty programme (0072) earns points when a COUNTER bill is paid; a delivery / takeaway on the property's own
  page never becomes a counter bill, so it earned nothing. 0184 awards points for such an order when the counter accepts it.
- **`dine_award_order_points(online_order_id)`** (security definer, authenticated + service_role): the own 'website' channel and
  **delivery / takeaway only** (dine-in and room earn at the counter — awarding here too would double-count, and this path never
  runs where `generate_bill` does), the property's `loyalty_enabled` on, a phone present. Points = `round(greatest(0, subtotal −
  discount) × loyalty_earn_pct / 100, 2)` — the same formula `generate_bill` uses. It upserts the customer by phone (inline, so it
  does not depend on the caller's tenant context), adds an 'earn' row to `loyalty_ledger` and bumps the balance. **Idempotent:** one
  'earn' row per order (`loyalty_ledger.online_order_id` + a unique partial index), so a re-accept never double-awards. New columns:
  `online_orders.customer_id`, `loyalty_ledger.online_order_id`. The app calls it from `acceptOnline` (best-effort).
- **`dine_loyalty(slug)`** (anon): `{ enabled, earn_pct, point_value }` while the programme is on, else null — no balance, no secret;
  the storefront shows "You'll earn N points" for a delivery / takeaway basket.
- **Off by default:** `restaurants.loyalty_enabled` is false until the owner switches it on, so applying this changes nothing on its
  own. **NOT here:** redeeming points on the storefront — an anonymous page cannot be shown a phone's balance without a privacy
  design the owner must weigh. Redeeming stays the counter's path (0072).
- **Checked:** `dry184.mjs` — **15 of 15** on the live schema (rolled back): the columns, the unique earn index, both functions pin
  `search_path`, anon is refused awarding and allowed `dine_loyalty`; a ₹400 delivery earns 20 points at 5%, the balance and a single
  ledger row record it, a second award is idempotent; a dine-in order, an order with no phone, and the programme being off each earn
  nothing; `dine_loyalty` is null while off and the rate (no balance) while on.

## 0183 — a coupon code box on the storefront (2026-11-10) — written, NOT yet applied; after 0182
- **One public resolver:** `dine_coupon(p_slug, p_code, p_subtotal, p_mode)` (anon, volatile security definer, pinned
  `search_path`). It matches a typed code against `offers.code` (case-insensitive) for this property and, for a flat_pct /
  flat_amount offer scoped 'delivery' or 'both', returns `{ ok, id, title, code, kind, value, discount, min_order }`; otherwise
  `{ ok: false, error }` with a friendly reason (unknown, switched off, wrong kind of order, not started / ended / not today /
  wrong hours, under the minimum). A bucketed `_hit('coupon:'||rid, 60, '1 hour')` stops a code being guessed from the public page.
- **Nothing new is trusted:** `dine_order` already validates an offer id passed as `p_offer` (scope, days, hours, dates, minimum),
  so the storefront passes the resolved id and the server checks it again at order time. No till code changes — `coupon_check`
  (0072, authenticated) stays as the counter's path. Nothing here writes.
- **Checked:** `dry183.mjs` — **8 of 8** on the live schema (a test coupon set up and torn down inside the rolled-back
  transaction): the function pins `search_path` and anon may call it; a valid code (any case) returns the id and the money off;
  under the minimum, an unknown code, a dining-only code online, and a switched-off code each come back refused with a reason;
  an unknown property is refused, not crashed.

## 0182 — WhatsApp updates for the guest's own online order (2026-11-10) — written, NOT yet applied; after 0181
- **The owner's storefront tells the guest where the order is:** accepted, ready, out for delivery — through the 0177 outbox and
  the property's own number. Three templates (`dineflow_order_accepted`, `_order_ready`, `_order_out`) and one switch
  (`wa_settings.on_order`, default on). Only the 'website' channel (the action checks the channel kind); an aggregator order is
  left to the aggregator's app.
- **Changes (additive, 0177 first):** `wa_settings` gains `on_order`; `wa_outbox`'s `kind` check is dropped and re-added with the
  three kinds; `wa_queue` is re-created with the three kinds in its whitelist, gated on `on_order`; `wa_settings_set` is dropped
  and re-created with a trailing `p_on_order` (a new parameter is a new identity, so the old 11-arg signature is dropped — the
  settings action and screen pass the twelfth); `wa_settings_get` reports `on_order`. The app queues from the counter's own
  actions (`online-orders/actions.ts`: `acceptOnline` → accepted; `setOnlineStatus('ready')` → ready; `assignRider` → out for
  delivery), each with a `dedupe` key (`order:<id>:accepted|ready|out`); a takeaway's `picked_up` sends nothing.
- **Checked:** `dry182.mjs` — 0175 + 0177 + 0182 in one rolled-back transaction: **10 of 10** — the column; `wa_queue` knows the
  three kinds and gates them on `on_order`; `wa_settings_set` has one signature carrying `p_on_order`; on manoooo (whatsapp
  feature + a wa_settings token set inside the tx) an order_accepted and an order_out queue with the right kind, template and
  91-prefixed number; `wa_settings_set(..., p_on_order := false)` saves and `wa_settings_get` reports it; with it off an order
  update is not queued while a reservation still is.
- **Owner action:** create the three templates in Meta verbatim (Settings → WhatsApp → Template texts lists them). Until then Meta
  refuses the send and the outbox row fails — the message is best-effort and never blocks the order.

## 0179 — the waiting list at the door: numbers, requests, WhatsApp consent, the TV board (2026-11-10) — written, NOT yet applied
- **Columns:** `walkins.token_no` (1, 2, 3… per property per IST day, by the `before insert` trigger `walkins_token` →
  `walkin_token_assign()`, whichever path inserts — Pulse, the QR page, an offline replay; the counter is `walkin_tokens`
  (restaurant_id, day, last) as 0103's `order_tokens`, RLS on, no policy, revoked from every API role — only the trigger writes
  it), `walkins.note` (≤140, one line — the trigger folds whitespace and cuts; a check constraint `walkins_note_len` backs it),
  `walkins.wa_ok` (the guest's WhatsApp tick; a host add with a phone counts as yes). walkins' tenant policy (0016) covers them.
- **Functions:** `walkin_add(name, phone, party, client_id default null, note default null)` replaces 0168's four-argument one
  (dropped — a four-named-argument call would otherwise be ambiguous; grants authenticated + service_role, not anon) and answers
  `token_no`; `queue_join(slug, name, phone, party, note default null, wa_ok default false)` replaces 0164's (dropped; anon +
  authenticated + service_role as before — the 0016 grant named the old signature); `queue_status` carries `token_no` and `note`;
  new `screen_queue(key)` for the board, anon-callable like `screen_feed` (0103), keyed by the same `restaurants.screen_key`:
  name, logo, the slug when Listed publicly, the guests *called* today (no, party, the table held, called_at) and *waiting* (no,
  party, since, held, quoted — the minutes they were told, for the board's bars) — **never a name or a phone**. `walkin_set`, `walkin_hold`, `_walkin_fill` and the fill triggers untouched.
- **The database does not send WhatsApp.** The server action behind Table ready / Call next (`pulse/actions.ts setWalkin`) queues
  0177's `table_ready` kind after a successful `'called'` when `wa_ok` and a phone are there; dedupe `walkin:<id>:ready`.
- **0177 was edited before it was applied** for this: the switch `wa_settings.on_table_ready` (default true; in the column grant,
  `wa_settings_set`'s eleventh argument `p_on_table_ready default true`, `wa_settings_get`) and the kind `'table_ready'` in
  `wa_outbox`'s check and `wa_queue`'s list. `dry177.mjs` re-run after the edit: 24 of 24.
- **Checked:** `dry179.mjs` in the scratchpad — applied in a rolled-back transaction with a lock timeout on top of the live
  schema (0175–0178 not yet applied; 0179 does not need them): 21 of 21 — the three columns, RLS on the counter, every function
  pins `search_path`, one signature each of walkin_add / queue_join, anon may call queue_join / queue_status / screen_queue and
  not walkin_add; on manoooo as the owner: numbers run 1, 2, 3 for the day, the note is folded to one line, a phone means
  wa_ok, a 300-character note is cut not refused; as anon: queue_join answers token_no and note, a tick without a phone is not a
  yes, the counter is unreadable, walkin_add refused; the board feed shows the called guest with number and party and the
  waiting ones, carries the slug, never a name or digits of a phone; a wrong key answers null.
- **Apply order:** 0175 → 0177 → 0178 → 0179 → 0180 → 0181 → 0182 → 0183 → 0184, before the code: Pulse calls the five-argument `walkin_add`, the queue page the
  six-argument `queue_join`, the board `screen_queue`. The old code against the new database keeps working (defaults).

## 0178 — the dynamic UPI QR (2026-11-09)
- **Columns:** `bills.pay_qr_id`, `pay_qr_url`, `pay_qr_amount` — the Razorpay single-use UPI code issued for the bill and what it
  asks for. Tenant RLS as the rest of `bills`; the till reads them with the row.
- **Functions:** `pay_link_gateway` (0022's body + the three fields) and the new `pay_link_qr_set(token, id, url, amount)` — both
  service role only (revoked from public, anon, authenticated), definer, pinned `search_path`; the set writes only an unpaid bill.
  No change to `pay_link_settle`: a credited code settles through it, as a card does.
- **Checked:** `dry178.mjs` in the scratchpad — applied in a rolled-back transaction with a lock timeout; the owner refused both
  functions (42501), the service role sets and reads the code, a paid bill refuses the set.

## 0177 — WhatsApp (2026-11-10) — written, NOT yet applied
- **Tables:** `wa_settings` (one row per property: `phone_number_id`, `access_token`, `lang` en|ta|hi, the seven switches
  `on_reservation` / `on_booking` / `on_bill` / `on_day_close` / `on_alert` / `on_shift_reminder` / `on_table_ready` (0179, added
  before this file was applied), `alert_discount_over` ₹500) and
  `wa_outbox` (restaurant_id, to_phone — digits with the country code, kind, template, lang, params jsonb, document_url, status
  queued|sent|delivered|read|failed, attempts, provider_id = Meta's wamid, error, dedupe_key, created/taken/sent/delivered_at).
  Unique (restaurant_id, dedupe_key) where not null; unique provider_id where not null.
- **RLS:** `wa_settings` select for the owner only, and **column-level**: `authenticated` may select every column but
  `access_token` (0121's rule for a partner key — the token is readable by definer functions and the service role alone).
  `wa_outbox` select for owner and manager. Neither table has an insert/update/delete policy: rows change only through the
  functions. `revoke all … from public, anon, authenticated` then the deliberate grants; `service_role` has all.
- **Functions (definer, pinned search_path, anon none):** `wa_settings_set(phone_id, token, lang, 6 switches, line)` — the
  owner, `has_feature('whatsapp')` required; blank token keeps the saved one, 'clear' removes it, blank phone id deletes the
  row. `wa_settings_get()` — owner/manager, never the token (`has_token`). `wa_queue(kind, to, template, params, document_url,
  dedupe, amount)` — any signed-in person of the property; returns the row id or **null** (never raises for "not now"): add-on
  off, no settings/token, the kind's switch off, a bad number (10 digits → 91…, 11–15 digits kept, else refused), a template
  name outside `^dineflow_[a-z_]{2,40}$`, a 'test' from anyone but the owner, an alert whose `amount` is under
  `alert_discount_over`, a non-https document, over 12 params, or 300 queued this hour; dedupe → `on conflict do nothing`.
  **Service role only:** `wa_outbox_take(limit)` (claims queued rows — a row taken over 2 min ago unanswered is claimed again,
  rows whose property lost its token are failed — and returns them WITH `phone_number_id` and `access_token`),
  `wa_outbox_done(id, provider_id, error)` (sent, or queued again up to 3 attempts, then failed), `wa_outbox_status(provider_id,
  status, error)` (the webhook; never moves a row backwards). `wa_outbox_list(limit)` — owner/manager, newest first, ≤ 200.
- **`default_features()`** re-created with 21 keys — 0175's twenty plus `whatsapp`; `features.test.ts` now reads **this** file.
- **Checked:** typecheck, lint and the unit tests (`lib/whatsapp.test.ts`, 11); `dry177.mjs` in the scratchpad **24/24** — 0175
  then 0177 applied in one rolled-back transaction with a lock timeout: 21 defaults, RLS on both tables (`pg_class.relrowsecurity`;
  `row_security_active()` reads false for the bypassing role and is the wrong probe), every function definer and pinned, anon
  none, `access_token` unreadable by authenticated; as the owner: null before settings, `has_token` without the token, a queue,
  the same dedupe key once, an alert under the line dropped and over it queued, a bad number and a foreign template dropped,
  `wa_outbox_list`, the three service-only functions refused (42501), the token column refused; a staff login refused the settings;
  the add-on off → null; as the service role: take, done → sent, status → delivered, a failure re-queued with one attempt.
  Not yet applied: `node scripts/migrate.mjs --live` after 0175.
- **The sender is inline (2026-11-10):** `queueWhatsApp` drains the outbox after the action's response (`after()`) when the server
  holds the service-role key; the cron is a daily sweeper (Vercel Hobby). **A doc edit by script must not use `$'`/`` $` `` in a
  `String.replace` replacement** — the first write of this entry spliced a copy of the whole file into it (repaired by hand).

## 0175 — add-ons (2026-11-09)
- **Columns:** `plans.features text[]` (the add-ons a plan includes; null = the defaults), `restaurants.enabled_features text[]`
  (the property's own list; null = follow its plan). Both locked in `guard_restaurant_update` (an owner's API write → 42501) and
  watched by `audit_restaurant`. No new table, so no new policy.
- **Functions:** `default_features()` (immutable — the `on: true` keys of `packages/shared/src/features.ts`; `features.test.ts`
  reads this file and checks they agree), `effective_features()` (own list, else the plan's, else the defaults, for
  `auth_restaurant_id()`), `has_feature(key)`; the master's `master_set_features(rid, list)` and `admin_set_plan_features(key,
  list)` (`is_master()`, ≤ 64 keys of ≤ 40 chars, `admin_log` `set_features` / `plan.features`). All definer, pinned
  `search_path`, anon has none. `session_bundle` (0115's body) gains `plan_features`. `run_night_audit` (0067's body) adds
  `and not is_block` to the no-show sweep — an imported OTA calendar block is no longer marked no-show and its room reopened.
- **Checked:** `dry175.mjs` in the scratchpad — applied in a rolled-back transaction with a 15 s `lock_timeout`, then the owner
  refused three ways, the master's plan and property lists read back through `effective_features()`, `has_feature()` and
  `session_bundle`, NULL falling back, 65 keys refused, three `admin_log` rows. **A dry-run script must do every statement on
  the transaction's own connection**: the first draft set the JWT claims through the pool (one connection), waited on itself
  and held `restaurants` under an ACCESS EXCLUSIVE lock on the live database until it was killed.

## 0173 / 0174 — servers (2026-11-05)
- **Tables:** `data_servers` (the cloud row `00000000-0000-4000-8000-000000000001` seeded; nodes with `token_hash` = sha256 of a
  `dfn_` + 48-hex token, `token_hint`, keep, nightly, paused, `last_report`), `data_node_commands` (op, args, status queued →
  taken → done|failed, result, error), `data_node_files` (a node's inventory, pk (server_id, name)). `data_settings.active_server`,
  `data_backups.server_id` (default the cloud). RLS on, no grants — only functions.
- **Master (is_platform_admin):** `data_server_add(kind, name)` → {id, token} (own | laptop; at most 12), `data_server_rotate`,
  `data_server_set`, `data_server_delete` (not the cloud; cascades jobs and inventory; records stay unlinked),
  `data_active_server_set(id|null)`, `data_server_command(id, op, args)` (restore / delete / prune logged). Reads for the master
  or a node or the service role: `data_servers_get` (online = seen in 3 min), `data_server_commands`, `data_command_get`,
  `data_server_files`, `data_records`, `data_activity`.
- **The node (anon, by token):** `data_node_call(token, fn, args)` — `poll` (report, inventory, 0174's `deleted`, hands out five
  queued commands), `done`, `tables`, `rows`, `users`, `log`, `restore` (only with a taken restore/restore_preview command naming
  the table; a preview never inserts). `_data_node_id()` reads the per-call GUC; `_data_actor()` is the master who added the node.
- **Checked:** `dry173.mjs` 53/53 rolled back, then live after `--live`; `pw/node173.mjs` 18/18 — the real node against the live
  cloud (a real server row, backup 9 s, verify, report, a property export, a deleted row back from the node's file, prune, delete
  with a `..` path ignored, a wrong token counted), everything put back.

## 0203 / 0204 / 0205 — the Security Guard and the two-step gate (2026-11-29, applied live)

The owner: "top-notch security — a protector so no attacker can do anything." Three migrations, each applied alone.

- **0203 `security_alerts`** — one row per thing worth an owner's look: `restaurant_id` (null = platform), `kind`,
  `severity` (`high` | `medium`), `title`, `detail` jsonb, `dedupe`, `seen_at`. RLS: the master reads all; an owner or
  manager reads their property's. Written only by `_raise_alert` (definer, revoked from everyone), `on conflict do nothing`
  on the dedupe key (one alert per event, or per hour for counts). Marked read by `security_alerts_seen(bigint[])`.
  Triggers, all `after insert`, all wrapped so **the guard never stops the action it watches**:
  - `_guard_audit` on `audit_events`: UPI ID / payee changed (high), GSTIN replaced, staff access changed, ≥ 3 voids in an
    hour, a discount of half the bill or more, ≥ 5 discounts in an hour, ≥ 3 refunds in an hour, a typed price ≥ ₹5,000 or
    ≥ 10 typed prices in an hour, cash out ≥ ₹10,000;
  - `_guard_logins` on `rate_hits`: ≥ 8 failed sign-ins for one login in 15 minutes, ≥ 20 from one address (matched by
    `lower(coalesce(email, ''))` — profiles has no `login_id`);
  - `_guard_platform` on `platform_admins` and `data_servers`: a new master, a new data node.
  `security_alerts` joined the realtime publication (the bell); six tables nothing listens to left it (attendance_punches,
  facility_bookings, invoices, labour_attendance, print_jobs, staff_attendance). Dry run 15/15.
- **0204 `_request_gate`** (the PostgREST `db_pre_request`, hand-written): for a signed-in session whose person has a
  **verified TOTP factor** (`auth.mfa_factors`) and a token still at `aal1`, **every request is refused** — reads too — with
  "Enter the code from your authenticator app to continue", except `is_master`, `login_gate`, `login_failed` and
  `report_client_error` (the sign-in's own). Only after that comes 0201's membership gate, so a session that skipped the
  code cannot use the membership allow-list as a way round. Uses `auth.role()`, not `current_user` (inside a definer
  function `current_user` is the owner — the first version never fired). Any error inside the check lets the request
  through (a broken gate must not take the app down). Dry run 11/11; browser 14/14 (twostep.mjs).
- **0205 `_guard_audit`, quieter** — a GSTIN where there was none is set-up: no alert (every Try Demo opened with one, its
  seed sets a GSTIN); a first UPI ID is a medium "A payment UPI ID was set"; a replaced one stays high. Dry run 6/6.

### The outage of 2026-11-29 — a live migration on a starved disk

Applying 0205 (one `create or replace function`) at ~12:25 UTC took the whole API down for hours: PGRST002 "Could not query
the database for the schema cache", `/api/health?deep=1` 503. Any DDL makes PostgREST reload its schema; the reload's
`SELECT name FROM pg_timezone_names` reads ~1,200 zone files from disk and took 28–90 s, while the `authenticator` role's
`statement_timeout` is 8 s — every retry was cancelled. `select 1` took 3–5 s to connect and nothing was active in
`pg_stat_activity`: the Micro instance's disk was throttled after a day of heavy probing by two sessions. Before the DDL
the API served from its cached schema, so nothing showed.
- **Before any live migration** (CLAUDE.md working rule 2): `select count(*) from pg_timezone_names` must answer well
  under a second, and `select 1` must connect at once. If not, do not apply.
- **If it happens:** restart the project (Supabase dashboard), or — with the owner's approval — `alter role authenticator
  set statement_timeout = '180s'`, `notify pgrst, 'reload schema'`, and back to `'8s'` once it loads.
- **The real fix** is staging (no probing on the live database) and a bigger compute size.

## 0206 — duplicate indexes (2026-11-30, launch list B5, applied live)

Twelve pairs of indexes covered the same columns (catalog query: same table, columns, operator classes, expressions,
predicate, access method; then direction and collation; usage from 96 days of counters, stats reset 2026-08-25). Dropped:
the six exact twins (the copy not backing a unique constraint, else the unused one — `bookings_room_dates_idx`,
`bookings_rid_status_idx`, `business_period_idx`, `print_jobs_queue_idx`, `profiles_restaurant_idx`,
`recipe_items_menu_idx`) and three direction-only twins never used (`forecast_date_idx`, `invoices_restaurant_idx`,
`ledger_ing_idx`). **Kept** the three direction pairs where both are used (`kots`, `orders`, `labour_attendance`): a mixed
`ORDER BY` may need the other direction. No data changes; each line of the file names the definition to recreate it.
Dry run `dry206.mjs` 11/11 (the nine gone, the fifteen kept, no constraint touched, and with sequential scans off the
queries those copies served — bookings by property and status, profiles, invoices oldest first, the stock ledger, recipe
lines — still plan an index). Applied after the disk check (connect 304 ms, time zones 653 ms). **After the apply** the
site's deep health missed one check (503, "no answer in 2500ms", ~40 s after, during PostgREST's schema reload) and
answered 8/8 within 58–555 ms from the next — a short reload is expected after any DDL on this instance.

## 0207 — an online order's price is checked against the menu (2026-11-30, launch list B2, applied live)

`ingest_online_order` took each line's price from the payload. The platform's price is usually the real one — places price
higher on Swiggy and Zomato than in-house — so it is **not** replaced. Now: a line quantity of 0, below 0 or over 500, a
negative price or a negative total refuses the whole order (P0001, a plain reason) before anything is written; each matched
line keeps `menu_price` beside the platform's `price` in `items`; a line under half the menu's price sets the new
`online_orders.price_check` (`{ lines: [{ name, qty, price, menu_price }] }`) and raises a Security alert (`online_price`,
medium, "An online order priced under half the menu — Swiggy #4471"). A repeat while still `new` recomputes it (0188's
rule); an accepted order is left alone. Body: the live 0188 function with these edits only (`gen207.mjs`). Dry run
`dry207.mjs` 14/14; applied alone after the disk check; deep health 10/10 after.

## 0208 — the front desk's cash in the cash-up (2026-11-30, launch list B4, applied live)

A check-out's payment was written only as a negative folio line ("Payment · CASH", kind `discount`); `shift_expected` counted
the restaurant's `payments` alone, so a guest's cash at the desk never reached what the drawer should hold — such a shift
closed "over" by exactly that cash. Now: `booking_charges.pay_method` (cash | upi | card | other; null for anything not a
payment; check constraint; partial index on `(restaurant_id, created_at) where pay_method is not null`); the old check-out
lines got theirs from their own words (4 on the live database); `check_out` sets it; `shift_expected` adds `desk_cash`,
`desk_upi`, `desk_card`, `desk_other`, `desk_total`, and **`cash_drawer` now includes the desk's cash** — `cash`, `upi`,
`card`, `total` keep their meaning (the restaurant's bills); `shift_close`'s summary names "Front desk ₹… (cash ₹…)".
`close_day` (the day's sales report) is unchanged — stays are reported on their invoices. **Not counted: an advance taken at
booking** ("Advance received") records no way of payment (launch list B4b). Bodies: the live functions with these edits only
(`gen208.mjs`). Dry run `dry208.mjs` 12/12 (a real check-out as the signed-in owner: ₹1,000 cash + UPI → drawer ₹0 → ₹1,000,
the restaurant's figures unchanged, the close exact, a laundry line has no way, `bitcoin` refused); applied alone after the
disk check; deep health 8/8 after.

## 0209 — module walls, batch 1 (2026-11-30, launch list B1, applied live)

0098 (section 9) walled the menu's tables, the channels, printers and offers: a **direct** write needs the section that
writes it on screen (`has_module` → `effective_modules`, the screens' own rule; the master acting as the property
included). 0209 extends it to fourteen more, each to the sections the app itself writes it from (every direct write in
apps/web, 2026-11-30): `ingredients`, `stock_ledger` (insert; append-only since 0200) — Pantry or Scan; `suppliers`,
`purchases`, `purchase_items`, `purchase_orders`, `purchase_order_items` — Pantry; `compliance_docs`, `compliance_filings` —
Tax; `labourers` — Labour or Scan; `labour_standby` — Labour; `rooms` — Rooms, Front desk, Housekeeping or Scan;
`room_types` — Rooms; `facilities` — Facilities. Restrictive `module_wall_insert|update|delete` policies, so they only
narrow `tenant_all`; RPCs (run as their owner, no table forces RLS) and the service role are not affected. **A walled
update or delete does not raise — it matches no row**; a walled insert raises "new row violates row-level security".
Dry run `dry209.mjs` 13/13: one login put through owner, waiter, chef, store, housekeeping and front desk with each role's
real `default_set`, nine writes each, every result as the role's sections say (a waiter none; a chef the pantry and rooms
through Scan; a store the pantry, not the tax papers); a supervisor without Tax refused and the same supervisor granted
Tax allowed. **Probe note:** a demo sandbox has slim `enabled_modules` — set them to null or `has_module` says no even to
the owner. Applied after the disk check; health 8/8; 73 module walls in all (33 from 0098 + 40).

**Batch 2 is 0211 (below), applied 2026-11-30.** What was open then: the order and money tables (`orders`, `order_items`, `kots`, `bills` update,
`invoices` update, `online_orders`, `print_jobs`, `walkins`, `reservations`, `customers`, `loyalty_ledger`, `guests`,
`housekeeping_tasks`, `dining_tables`, `facility_bookings`, `reviews`, `night_audits`, `day_closes`, `shift_closes`,
`business_periods`) and the rest (`counters`, `forecast_runs`, `scan_log`, `selftest_runs`, `ota_sync_log`,
`network_settings`, `proof_links`, `surplus_listings`, `payment_gateways`, `admin_context`, `restaurants` update,
`menu_items`). Several already have trigger guards (`menu_items` 0098, `restaurants` 0084, `bills` 0150, `orders` and
`order_items` cancel guards) the policy sweep cannot see — each is checked by hand before it is walled.

## 0210 — a booking's advance says how it was paid (2026-11-30, launch list B4b, applied live)

`create_booking` gains `p_advance_method` (cash | upi | card | other, default null) and writes it as the "Advance received"
line's `pay_method`, so `shift_expected` (0208) counts a cash advance in the drawer. The 10-argument function was dropped
and recreated with the 11th argument defaulted (one `create_booking` for PostgREST); a call without the method — the app
as deployed before — still books and its advance stays uncounted. Grants as before: authenticated and service_role, not
anon. The five advances already written have no way recorded and stay out. Dry run `dry210.mjs` 9/9 (one function, the
grants, a ₹2,000 cash advance → drawer +₹2,000, a UPI advance not in the cash, the old call, no advance no line); applied
after the disk check; deep health 6/6.

## 0211 — module walls, batch 2 (2026-11-30, launch list B1, applied live)

The rest of what a signed-in staff login could write straight through the API with nothing but `tenant_all`. Same pattern
as 0209 (restrictive policies, `(select has_module(…))`), from a fresh sweep of every direct write in apps/web **and
apps/mobile** (the phone app writes kots, order_items, housekeeping_tasks and dining_tables itself):

| Table | Direct insert | Direct update | Direct delete |
| --- | --- | --- | --- |
| `dining_tables` | Settings | Settings, Orders (reserve / free) | Settings |
| `facility_bookings` | Facilities | Facilities | refused |
| `guests` | refused | Front desk, Guests | refused |
| `housekeeping_tasks` | Housekeeping, Rooms, Scan | Housekeeping, Rooms, Scan | refused |
| `kots` | refused | Kitchen | refused |
| `online_orders` | refused | Online orders | refused |
| `order_items` | (fence_order_items) | Orders, Kitchen | (fence_order_items) |
| `orders` | (fence_orders) | refused | (fence_orders) |
| `reservations` | Reservations | refused (`reservation_set`) | refused |
| `reviews` | refused | Reservations (the reply) | refused |
| `scan_log` | Scan | refused | refused |
| `invoices` | (0150) | Invoices (guest details; guard_invoice_update keeps the columns) | (0150) |
| `customers`, `forecast_runs`, `loyalty_ledger`, `network_settings`, `ota_sync_log`, `print_jobs`, `proof_links`, `surplus_listings`, `walkins` | refused | refused | refused |
| `business_periods`, `day_closes`, `night_audits`, `shift_closes` | refused | refused | (already refused) |

"Refused" is a `no_direct_*` policy (`false`, to anon and authenticated — the 0150 style); the rest are `module_wall_*` (to
authenticated). 65 policies; module_wall_* + no_direct_* went 95 → 160. **Left as they are**, each already walled another
way: `bills` (guard_bill_update), `menu_items` (guard_menu_item_write is its module wall), `restaurants`
(guard_restaurant_update, by role and column), `admin_context` (self), `payment_gateways` (owner_only), `selftest_runs`
(admin_only). After 0211 the policy sweep finds **no** table writable with the tenant wall alone. No function that runs as
the caller writes any of these tables (every writing trigger and RPC is security definer — checked 2026-11-30), so the
walls bind direct API writes only. A new direct write from a screen to one of these tables needs its section added in a new
migration, or an RPC.

Dry run `dry211.mjs` 58/58, rolled back: one owner login switched through all 11 roles (enabled_modules nulled) plus the
24 real active staff logins, every walled write tried as each inside an undone sub-block and compared with
`effective_modules` (an insert refused by RLS — or, for shift_closes, by its own fence first; an update/delete matching 0
rows); a waiter's `walkin_add` still works; a waiter serving a ticket moves its lines and the ticket follows (definer
trigger). Whole check ~4 s server-side, so the tables were locked only that long. Applied alone (`apply211.mjs --live`, not
migrate.mjs — 0191 was still in the folder then) after the disk check (pg_timezone_names 73 ms warm) in 245 ms; deep health 6/6 after.
**Not covered by the dry run:** writes on tables with no rows anywhere (the update/delete of day_closes, night_audits,
shift_closes, forecast_runs, ota_sync_log, proof_links, surplus_listings) — their policies are plain `false`.
Seen while sweeping, **fixed 2026-12-01**: the phone app's Rooms queued its three buttons offline with the **room** id as
a dining table (*Mark ready*, `table_status`) or a cleaning task (*Send to cleaning*, *Out for repair*, `hk_status`) — nothing
matched and the change was lost. Now they queue `room_status` (apps/mobile/lib/queue.ts): the online buttons' own writes (ready
= the room's open cleaning tasks done + the room available). `roomjob.mjs` ran those writes through the real API as a signed-in
owner: 5/5. Not run on a device.

## 0212 — caps on the last two public text fields (2026-12-01, the 19-point security check, applied live)

A sweep of the 29 functions a stranger (anon) may call that write rows (2026-12-01, docs/security.md item 6) found every
stored text value cut to length (`left(…, n)`) or checked, and every one rate-limited (`_hit()` per phone / per place,
per-table caps, one review per bill) — except two values stored as sent: `queue_join`'s `p_note` (the queue page calls the
function straight from the browser and limits it to 140 on screen only) and `pay_link_review`'s `p_body` / `p_name` (the pay
page's action cuts them to 500 / 60 before calling; a direct API call did not). 0212 caps them at exactly those screen
limits, so a guest typing on the page never loses a character. Built from the live bodies with only those edits
(`gen212.mjs`); CREATE OR REPLACE kept grants, owner, definer and search_path. Dry run `dry212.mjs` 5/5, rolled back (grants
unchanged; a stranger's 5 000-character note → 140; review body / name → 500 / 60; short text kept as typed and trimmed —
queue_join needs a listed place with a live membership, so the run listed the active places inside the transaction).
Applied alone (`apply-one.mjs --live`) after the disk check (pg_timezone_names 95 ms warm) in 202 ms; deep health 6/6.
**A new public function that stores a visitor's text must cut it to length in the database** — the screen's maxLength
and the action's slice() do not bind someone calling the API directly with the public key.

## 0213 — Chat: one to one, and the top three's announcements (2026-12-02, the owner's choice during the freeze, applied live)

Three tables, RLS on, **no write grant for the API roles** (`revoke all … from anon, authenticated; grant select … to
authenticated`): `chat_messages` (read by its two people only — `from_id` or `to_id` is the caller, inside
`auth_restaurant_id()`; a manager or the owner does **not** read two others' conversation), `chat_announcements` (read by
the property), `chat_announcement_reads` (your own row, or all of the property's for role_rank ≥ 60). The people of a
property are `_chat_member(user, rid)`: an active profile there, or outlet access to it. Ten definer functions, search_path
pinned: `_chat_member`, `_chat_rid` (signed in + member + `has_feature('chat')`, else 42501), `chat_board`, `chat_send`
(client id replay, 2 000 letters, 40 a minute), `chat_read`, `chat_announce` (role_rank ≥ 60, 1 000 letters, 30 a day),
`chat_announce_remove` (author or owner), `chat_announce_seen`, `chat_announce_readers` (≥ 60), `chat_unread` (never
raises). `default_features()` re-made with `'chat'` (features.test.ts now reads 0213). `chat_messages` and
`chat_announcements` joined `supabase_realtime`. Dry run `dry213.mjs` **74/74**, rolled back (two throwaway properties,
nine people). Applied alone with `migrate.mjs --live` (the only unapplied file) after the disk check (pg_timezone_names
78 ms warm); the live API answered `chat_unread` to anon with *permission denied* (the schema was reloaded), an existing
read in 0.15 s. [chat.md](chat.md)

## 0214 — the Orders floor in one request (2026-12-05, the owner: "a menu click stays loading", applied live)
`orders_floor()` — `language sql stable`, **security invoker** (each read runs as the caller through the same row policies
the seven separate requests went through; it sees nothing more), search_path pinned, `revoke … from public, anon`, granted to
authenticated. Returns `{tables, orders (with bills[] and order_items[]), calls, cleans, people, qr, merged_from}` — the same
lists and shapes `orders/page.tsx` read as seven API requests. Why: the live API has **10 database connections** for every
user and screen (shell-and-nav.md, 2026-12-05); seven at once for one screen made taps queue. No table, no write, no policy.
Dry run `dry0214.mjs` **12/12**, rolled back (counts equal to direct reads as a demo owner, only that property's rows, anon
refused, the function gone after rollback). Applied alone with `migrate.mjs --live` after the disk check (pg_timezone_names
931 → 71, 393, 392, 392 ms); the API answered the first call 404 in 1 s (schema reloading), then 401 to anon in 49–153 ms.
Live through the API as a demo owner (`cmp0214.mjs`): all seven lists **identical** to the seven reads (with a call, a
cleaning and a QR order added), 8/8; 15.8 ms inside the database on one connection. The page falls back to the seven reads if
the call fails, so code and migration can ship in either order. [orders-and-till.md](orders-and-till.md)

## 0215–0217 — the Control room, Kitchen and Billing in one request each (2026-12-08, the owner: "scaling", applied live)
`dashboard_board()` (plpgsql — `dashboard_figures()` sits in an exception block, so a login without the Control room gets
`figs: null` as before), `kitchen_board(p_since timestamptz, p_recent timestamptz)`, `billing_board(p_from timestamptz)` — all
`stable`, **security invoker** (every read runs as the caller through the same row policies the separate requests went
through), search_path pinned, `revoke … from public, anon`, granted to authenticated. The kitchen's cook name and the billing
people list are scoped to `auth_restaurant_id()`, as the page scoped them to the session's property. No table, no write, no
policy. Same reason as 0214: 10 database connections for everyone; a screen's requests × every device's live refreshes.
Dry runs (rolled back): `dry0215.mjs` 37/37 (restaurant and resort), `dry0216.mjs` 13/13, `dry0217.mjs` 11/11. Each applied
alone with `migrate.mjs --live` after the disk check (pg_timezone_names warm 68–83 ms; the first call on a fresh connection
425–630 ms); the API answered anon *permission denied* straight after each (schema reloaded). Live through the API as fresh
demo owners (`same.mjs`): all three equal to the old reads, 38/38. Statements per open: Control room 36 → 6, Kitchen 18 → 6,
Billing 15 → 6. [dashboard.md](dashboard.md) · [kitchen.md](kitchen.md) · [billing-and-invoices.md](billing-and-invoices.md)

## 0218 — TV signage (2026-12-08, the owner's choice during the freeze, applied live)
Tables `signage_media`, `signage_playlists` (the loop flag is the column `repeats` — `loop` is a PL/pgSQL word and
`p.loop` fails inside a function; the JSON still says `loop`), `signage_items`, `signage_screens` (each with its own
random `key`). RLS on; `revoke all` from anon and authenticated, `select` back to authenticated with a policy of this
property + owner/manager; every write is a security definer RPC (search_path pinned) that checks the role and
`has_feature('signage')` itself (`_signage_rid()`). The public bucket `signage` (50 MB a file, pictures and MP4/WebM
only) with storage policies for owner/manager inside `<auth_restaurant_id()>/`. `signage_media_add` reads the size and
type from `storage.objects`, not the browser; 250 MB and 300 files a property, 100 items a loop, 20 loops, 20 TVs.
`signage_feed(p_key, p_have)` is anon (like `screen_feed`): null for an unknown key, a closed place or the add-on off;
`{same:true}` when the version matches; `last_seen_at` written at most once a minute. `default_features()` re-made
with `signage` (features.test.ts reads this file).
Dry run (rolled back): `dry0218.mjs` 54/54 — the first visit's Main loop and Main TV, the stored size and type, another
property's path / a missing object / a text file / `..` refused, the 250 MB and 50 MB caps, 100 items, the feed's
same / changed / wrong key / new link / no loop answers, a waiter and another owner refused, no direct writes, anon
refused on everything but the feed, the storage policies, the add-on off. (The 300-file, 20-loop and 20-TV limits are
not exercised.) Applied
alone with `migrate.mjs --live` after the disk check (pg_timezone_names ~80 ms): 227 ms; the API answered straight after.
[signage.md](signage.md)

## 0219 — TV signage times (2026-12-08, the owner's go after 0218, applied live)
`signage_slots` (screen, loop, `days` 1–127 a bit each from Monday, `start_min` / `end_min` 0–1439 India time and not
equal — `end` before `start` runs past midnight; position) with the 0218 pattern: RLS, `revoke all`, `select` to
authenticated for this property's owner/manager, writes only through `signage_screen_schedule(screen, slots)` (definer,
search_path pinned, `_signage_rid()`), which saves one TV's list whole: 24 at most, each loop this property's, and no two
times sharing a minute of the week — each day ticked is a stretch `[from, from + length)` from Monday 00:00, past Sunday
midnight carried on from Monday (`lib/signage.ts` `slotSpans` splits the same way). Screen and loop deleted → their
times go (cascade). `signage_board()` gives each TV its `slots`; `signage_feed()` adds `slots` and `loops` (every
other loop they name, with items) and puts the times and those loops' `updated_at` into its version — `playlist` /
`items` unchanged, so a TV page from before still plays. A missing key's `jsonb_typeof` is null, so the shape check
coalesces each (found by the dry run: a time with no loop got through to the loop check).
Dry run (rolled back): `dry0219.mjs` 33/33 — times saved in order, back to back and other-day times allowed, overlaps
refused (same day, past midnight, round the week), bad days / from = to / 24:00 / no loop / not a list / 25 times /
another property's loop refused, a waiter and another owner refused, anon and direct writes refused, RLS, the feed's
times and loops (each loop once; the TV's own not repeated), an edit to a scheduled loop changing the version (inside one
transaction `now()` stands still — the dry run ages `updated_at` first), a loop or TV removed taking its times. Applied
alone after the disk check (pg_timezone_names 82 ms warm): 172 ms; the API knew the function straight after.
[signage.md](signage.md)
## 0220 — bar measures: a size draws its share of the recipe, a bottle knows its price (2026-12-11, the Bar's first piece; applied live 2026-12-12)
Three columns, three functions re-made from their live bodies; **no table, no policy, no grant**. `menu_variants.recipe_mult
numeric(10,4) not null default 1` (check > 0: how many times one of the size draws the dish's recipe — every existing size
is 1, so nothing sold today draws differently), `ingredients.liquor_kind text` (null, or whisky, rum, vodka, gin, brandy,
tequila, wine, beer, liqueur, other — a check) and `ingredients.pack_cost numeric(12,2)` (≥ 0, one full pack). Who may write
them is who may write the row: `menu_variants` keeps `tenant_all` + the Menu wall (0098), so a size's multiple has its
price's rule; `ingredients` keeps `tenant_all` + the Pantry/Scan wall (0209). `consume_recipe()` multiplies the recipe and a
combo's parts (not add-ons) by the line's size's multiple — by `variant_id`, else by `variant_name` within the dish
(`accept_online_order_for` writes only the name), else 1; the cancel credit is untouched (the ledger's own net for the
line). `_stock_short()` counts a line as qty × its size's multiple (no size named = the default, `price_line`'s rule) and
compares the pantry's cover **unrounded** — `menu_stock()`'s rule without its floor, so the last 375 ml sells a ×12.5 half
bottle; with every multiple 1 it answers exactly as before (for whole n, n > ⌊c⌋ ⟺ n > c). `_copy_menu()` carries the
multiple under its `p_prices` rule. CREATE OR REPLACE kept owner, grants, definer and search_path (checked in the dry run).
**Not changed:** `kots_needs` and `menu_stock` still count one recipe a line.
Dry run `dry0220.mjs` **30/30** in one transaction, rolled back, two demo sandboxes made inside it: pg_timezone_names 73 ms
warm; the DDL 169 ms, the two tables locked 628 ms (DDL → rollback; the checks ran server-side in one 427 ms round trip). One
ticket of 30 ml / 60 ml / Bottle moved the bottle −30 / −60 / −750 (1 500 → 660 ml); cancelling the three pending lines
credited +30 / +60 / +750; a dish with no sizes drew exactly as before (8 lines with a combo and an add-on, 14 ledger rows
identical) and the stock block answered 18 of 18 inputs word for word as before; from one 750 ml bottle 25 pegs passed and
the 26th was refused (*Probe Peg (0 left — Probe Whisky is out)*, through `order_add_items` too); 13 × 60 ml refused
*Probe Peg · 60 ml (12 left)*; a line naming only the size (an online order's) drew 3 × 60 ml = −180; an offline order
(`placed_at`) never refused; a waiter changed 0 / 0 / 0 rows, a chef 1 / 1 / 1, a store keeper 0 / 0 / 1 (a size's price,
its multiple, a bottle's price); 0, −2, *whiskey* and −1 refused by the checks (23514); afterwards no column, no 0220
body, no sandbox left. **Code and migration ship in either order**: without 0220 the Menu page falls back to its old sizes
read, and the dish and pantry editors write the new columns only when a value is set, changed or cleared — and that needs
0220. [menu.md](menu.md) · [inventory.md](inventory.md)

## 0221 — bar VAT: liquor outside GST, the state's VAT on top (2026-12-11, the Bar's T2; applied live 2026-12-12)
Eight columns, one new function, fifteen re-made from their live bodies (`pg_get_functiondef`, 2026-12-11); **no table, no
policy**. `menu_items.tax_class text not null default 'gst'` (check gst | liquor) and `vat_rate numeric(5,2)` (null = the
property's; 0–100); `restaurants.bar_vat_rate numeric(5,2) not null default 0` (0–100) and `bar_vat_tin text` (≤ 30), with
**`grant select (bar_vat_rate, bar_vat_tin) on restaurants to anon, authenticated`** — 0098 built the column grant from the
columns then present, so a new column is unreadable without it; `order_items.vat_rate numeric(5,2)` (null = a GST line);
`bills.vat_base`, `vat numeric(12,2) not null default 0` and `vat_lines jsonb not null default '[]'`. Who writes them:
`guard_menu_item_write` lets only the owner or a manager set or change `tax_class` / `vat_rate` (anyone else holding the Menu
keeps every other edit); the two settings are the owner's (`guard_restaurant_update` leaves a column it does not list to the
owner); `order_item_tax` pins a line's `vat_rate` (and `gst_rate` 0 for liquor) at insert and keeps it on update — its trigger
now fires on `update of gst_rate, hsn, vat_rate`. **New:** `bill_vat(groups, base)` (immutable, invoker, `authenticated` and
`service_role` only, as `bill_tax`). **Re-made:** `order_item_tax`, `guard_menu_item_write`, `audit_restaurant` (watches the
two settings), `generate_bill` (the base split food / liquor by value, the larger taking the paise; GST on food, VAT on
liquor; `total = round(base + CGST + SGST + VAT)`), `post_order_to_room` and `_post_room_order` (no liquor to a room — the
trigger one leaves the order open), `issue_credit_note` and `generate_dining_invoice` (refuse a bill with VAT),
`dine_storefront` and `dine_order` (no liquor), `gst_summary` (liquor out of the GST totals, `vat` apart), `orders_floor`
(a line's `vat_rate`), `pay_link` (`vat`), `report_extra` (`vat`; net sales without it), `selftest_integrity` (a bill's sum
counts VAT). CREATE OR REPLACE kept owner, grants, definer, search_path and volatility (checked: 15 of 15).
Dry run `dry0221.mjs` **26/26** — 0220 then 0221 in one transaction, a demo sandbox made inside it, rolled back:
pg_timezone_names 77 ms warm, 0 other active queries; 0220 applied in 43 ms, 0221 in 84 ms; locks held 575 ms (DDL → checks
in one 414 ms round trip → rollback); whole transaction 2.3 s. Every existing dish, line, bill and property read gst / no VAT
(0 rows off the default). Two food-only bills made before the migration and again after: every money column the same to the
paisa (800.00, 1,536.00). Whisky ₹1,000 at 14.5% → VAT 145, GST 0, **₹1,145**; ₹500 food + ₹1,000 whisky, 10% off, service
10% → food 495 + CGST 12.38 + SGST 12.38, liquor 990 + VAT 143.55, round-off −0.31, **₹1,653**; two GST and two VAT rates
(base 2,271.06 = food 634.26 + liquor 1,636.80; VAT 61.38 + 148.34) → **₹2,528**; composition → GST 0, VAT 145, ₹1,645. A chef
holding the Menu still edits a price but cannot make a dish liquor; a waiter's direct write of a line's VAT is ignored (pinned);
a manager sets a dish's VAT but not the Bar VAT; tax_class *beer*, VAT 101 and Bar VAT −1 refused (23514). A liquor order to a
room refused (order left open), a food one still posts (₹500 + ₹25); room service with liquor not posted when served; a refund
and a tax invoice on a liquor bill refused, on a food bill both still work; the storefront lists 0 liquor dishes, a whisky-only
basket is "empty", a mixed one loses the whisky. `gst_summary` dining taxable 1,861.86 (expected), VAT base 3,626.80 / VAT
498.27 per rate with the TIN; `report_extra` net sales 5,487.77 = 6,126 − 69.98 − 69.98 − 498.27; `selftest_integrity` flags 0
of 4; `orders_floor` carries the VAT rate; `pay_link`'s lines add up to 1,653; a dish's VAT changed later reaches only the next
line; the Bar VAT change is audited. Afterwards no column, no new body, the trigger as before, no sandbox, no login.
**Before applying:** re-read the fifteen live bodies — if another migration has changed one since 2026-12-11, re-make that
function in 0221 from the new body with the same 0221 edits (each is marked `-- 0221`), and dry-run again. Apply 0220 first.
**Code and migration ship in either order**: every new read falls back on a missing column, the Settings and dish fields show
only when the columns are there. [billing-and-invoices.md](billing-and-invoices.md) · [tax-and-compliance.md](tax-and-compliance.md)

## 0222 — bar setup: pour sizes, the Bar category, a brand in one call (2026-12-11, the Bar's T3; applied live 2026-12-12)

- `restaurants.bar_measures jsonb not null` (default 30 ml + 60 ml, must be an array; SELECT granted like 0221's columns).
  `guard_restaurant_update` is re-created **from the live body** plus two lines: owner or manager may write it, and a direct
  write is cleaned to the same rules (`_bar_measures_clean`). `audit_restaurant` (0221's body) also watches it.
  0221 did not touch the guard — `bar_vat_rate`/`bar_vat_tin` are owner-only by the guard's default rule for unlisted columns.
- `bar_setup_save(p_vat_rate, p_vat_tin, p_measures) → jsonb` and `bar_add_brand(p jsonb) → uuid`: definer, `search_path
  public`, revoked from public/anon. Order of checks: signed in → owner/manager → `has_feature('bar')`. The VAT rate and TIN
  stay the owner's (a manager sending a different value gets 42501). One advisory lock per property serialises them.
  `_bar_category(rid)` (no client may run it) reuses a station spelt "bar" in any case and a category called Bar, else adds them.
  A brand = a pantry line (ml, `pack_qty`, `liquor_kind`, `pack_cost`, `cost_per_unit` rounded to the paisa — the column is
  numeric(12,2), so the Pantry's value of a bottle can be off by a few rupees; the Bar screen values by `pack_cost`), a dish
  in Bar (`tax_class 'liquor'`, not online, station from the category), one recipe line of the smallest size, one variant per
  size with `recipe_mult = ml / smallest`, and opening stock as one `stock_ledger` row, reason `opening`.
  Through the Bar a manager can add a dish and a pantry line without the Menu or Pantry module — the Bar is its own module.
- Dry run `dry0222.mjs` **27/27** — 0220, 0221, 0222 in one transaction: pg_timezone_names 75 ms warm, 0 other active
  queries; applied in 195 / 148 / 44 ms, locks held 977 ms. Bar off → both refuse; no second category on a second save;
  manager VAT change refused; waiter and cashier refused; 10 bad measure lists refused; a 750 ml brand gives ×1/×2/×25 and
  1500 ml, a 60 ml peg sold leaves 1440, a full bottle then 690; 22 refusals created nothing; another property sees nothing.
  Rolled back: no columns, functions, sandboxes or logins left; guard and audit back to their live md5. Apply 0220 → 0221 → 0222.
- **Applied live 2026-12-12** (the owner's go), one file at a time, each in one transaction with lock_timeout 3 s, after the
  disk check (pg_timezone_names 70 ms warm; earlier the same day 1.6–7.3 s while a full walk loaded the database — nothing
  was applied then): 0220 in 388 ms, 0221 in 342 ms, 0222 in 265 ms; the API (dine_storefront) answered 200 straight after
  each, and at +2 s and +5 s. No migration had touched the fifteen 0221 functions since 2026-12-11 (the log's last entry
  before was 0219, 2026-12-08, which re-makes none of them). The code went live with them (Dineflow-main, same day).

## 0223 — the Bar's blind count and register; the pantry count gets a role check (2026-12-12, the Bar's T4)

- **What was wrong.** `stock_count` (0017/0169) had no role check: anyone signed in could rewrite any stock and was told the gap. The
  owner's fourth Bar decision (2026-12-11) is a **blind** closing count — only the owner, managers and the bar manager see the gap.
- **New.** `bar_counts` + `bar_count_lines` (RLS on; SELECT only for `_bar_sees_gap()`; no INSERT/UPDATE/DELETE grant — the RPC writes).
  `_bar_can_count()` = the Bar page's rule (owner, manager; or supervisor/supervisor_2/cashier/waiter/store of service, stores, finance,
  management via `_my_dept()`). `_bar_sees_gap()` = owner, manager, or an active profile with `position = 'bar_manager'`.
  `bar_count(p_counts, p_note)` locks each bottle row, keeps expected and counted, writes one `adjustment` per bottle with a gap
  (`ref_type 'bar_count'`, `ref_id` = the count, `unit_cost`), and answers the gap only to `_bar_sees_gap()`. `bar_register(from, to)`
  (≤ 93 IST days; gap people only): per bottle opening/received/sold/wasted/count gap/other/closing in ml from the ledger; sold by
  measure from the liquor `order_items` under the dish's own name (a line's `name_snapshot` already carries its size); the counts.
- **`stock_count` re-made from its live body** (md5-checked in the dry run) with two blocks only: owner/manager or `has_module('inventory')`,
  and a liquor bottle there only for `_bar_sees_gap()` ("Bottles are counted in Bar → Count."). A store keeper still counts the pantry.
- **Known limit.** `ingredients.current_stock` stays readable to staff through the API (the pantry's RLS is unchanged); the blindness is
  on the screens (Bar → Stock hides the shelf from anyone who may not see the gap).
- Dry run `dry0223.mjs` **43/43** in one rolled-back transaction: applied in 75–148 ms; owner count 1,380 → 1,300 = −80 ml, −₹213.33;
  a bartender's count saved with no gap in the answer, reads 0 counts, cannot open the register, cannot use the pantry count any more
  (the old hole) or write `bar_counts`; the bar manager sees all three; a chef is refused; a store keeper counts the pantry but not a
  bottle there; the register gives received 1,500 / sold 120 / count gap −80 / closing 1,300 and 60 ml × 2 = 120 ml, ₹700, VAT ₹70;
  add-on off → both refused. After ROLLBACK nothing of 0223 was left and `stock_count` was byte-for-byte as before.
- **Applied live 2026-12-12** with `apply1.mjs` (pg_timezone_names 670 / 486 / 162 ms, the only pending file, lock_timeout 3 s): 487 ms; the
  API answered 200 at once, +2 s and +5 s; PostgREST sees both new functions (anon → 42501, not "function not found"). A browser walk
  on a demo restaurant (owner 1440, bartender 412, bar manager 834) then passed 22 checks, including no non-zero `current_stock` in the
  bartender's page payload.

## 0224 — the Bar's happy hour: the real price on the line (2026-12-12, the Bar's T6)

- **What was wrong.** A bar could not sell drinks cheaper at set hours. The storefront's `happy_hour` offer kind (0015) changes no price
  anywhere (every money path takes only `flat_pct` / `flat_amount`, an offer has no item scope, liquor never reaches the online paths), and
  a bill discount typed at 7 pm came off the food too while the VAT and the register disagreed with what was poured.
- **What is new.** `restaurants.bar_happy_hour jsonb` (null = never set; `{on, days[isodow], from, to, pct}`, one weekly window, India
  time, `to` before `from` runs past midnight — the small hours belong to the day before; pct 1–90; column SELECT grant as 0222).
  `order_items.list_price` — the menu price a happy hour lowered. `_happy_hour_pct(rid, at)` — the % off at a moment, 0 when off or
  unreadable (never a failed order). Trigger **`zz_happy_hour`** BEFORE INSERT on `order_items`: a liquor line (`vat_rate` set — 0221
  pins it) that is not manual is stored at `round(price × (100 − pct)/100, 2)` with `list_price` = the menu price. Named so it fires after
  `money_fence`, `order_item_manual`, `order_item_tax`, `trg_set_rid` and before `zz_same_property` (same-event triggers fire by name). The
  moment is the order's own `created_at` when the order was made in the same transaction (`place_order` stamps `synced_at = now()`), so an
  order taken offline is priced at the time it was taken; otherwise `now()` (Add items — an offline Add items synced later is priced at
  sync). `bar_happy_hour_save(jsonb)`: owner or manager, the add-on on, plain-English refusals; `{"on": false}` keeps the window.
  `fence_order_items` re-made from its live (0198) body with `list_price` added to both sides — the API cannot change it.
- **Why a trigger and not `price_line`.** `price_line` feeds the till, Add items, the QR paths and the offline replay; a trigger on the
  insert covers every path with one rule and leaves `price_line`'s live body alone. Everything that reads `price_snapshot` — the bill
  and its VAT base, the register's measures, sales breakdown, menu engineering — sees the charged price; no bill-level discount.
- Dry run `dry0224.mjs` **30/30** in one rolled-back transaction (0224 applied in 46–84 ms): the fence's live body is 0198's and 0224's
  is it + `list_price` only; trigger order `money_fence, order_item_manual, order_item_tax, trg_set_rid, zz_happy_hour, zz_same_property`;
  six refusals; Fri 22:00→01:00 20 %: Fri 23:00 → 20, Sat 00:30 → 20, Sat 01:00 / Fri 21:59 / Sat 23:00 / Thu 23:00 → 0; on now 50 %:
  a 60 ml peg ₹175 (list ₹350), the food beside it at its menu price, Add items 30 ml ₹90 (list ₹180), the bill's VAT base ₹440 → ₹44 at
  10 %; outside the window ₹350; taken offline 2½ h ago inside the window → ₹175; the API cannot set `list_price` (42501); off → 0; a
  bartender refused, a manager allowed, the add-on off refused. After ROLLBACK nothing of 0224 was left and the fence was as before.
- **Applied live 2026-12-12** in 280 ms (pg_timezone_names 656 → 106 → 78 ms warm, lock_timeout 3 s); the API answered 200 at +0/+2/+5 s;
  `bar_happy_hour_save` as anon → 401 42501. Browser walk on the branch against it **21/21**: the owner's refusal with no day ticked,
  on now 50 %, the rum tile ₹90 struck ₹180, the size chooser ₹90 / ₹175, two 30 ml stored at ₹90 with list ₹180, the order page and
  the bill say Happy hour (VAT 10 % on ₹180 = ₹18), off keeps the window and the tile is back to ₹180; Setup card at 412 paper, every
  control ≥ 44 px, no sideways scroll. Demo deleted by id, 0 left.

## 0225 — liquor charged to a room, with its VAT (2026-12-12, the Bar's T7a; applied live 2026-12-12)

- `booking_charges.vat_rate` (0–100, null = a GST charge) and `invoices.vat_base`, `vat`, `vat_lines` (0, 0, `[]`). The
  `fence_booking_charges` trigger is 0150's body plus one refusal: the API cannot set `vat_rate` (42501 *liquor reaches a room only
  from the till*).
- `_post_order_to_folio` (security definer, `search_path` pinned, no grant to anon, authenticated or PUBLIC) is shared by
  `post_order_to_room` (0221's body without the liquor refusal) and `_post_room_order`. Food rows as before; liquor per rate from
  `bill_vat` — a `restaurant` row and a `tax` row, both with `vat_rate`.
- `folio_totals`: GST rows (`vat_rate` null) when the property collects GST, VAT rows always. `generate_stay_invoice`: liquor lines
  first (`liquor: true`, GST 0, no SAC), the food lines' GST lookup filters `vat_rate is null`, `vat_lines` from the liquor lines,
  total = subtotal − discount + GST + VAT. `gst_summary`: stay, B2B and stay totals leave `vat_base` / `vat` out; the VAT section
  is bills ∪ stay invoices. Ends with `notify pgrst, 'reload schema'`.
- Dry run `dry0225.mjs` **32/32** in one rolled-back transaction (applied inside it in 79–127 ms): the six live bodies equal their
  files; before 0225 a food-only order posts and a liquor order is refused; after, the same food-only order posts the same rows;
  liquor-only ₹350 + VAT ₹35 (folio +₹385); mixed 4 rows; room service posts; the helper and the fence 42501; the invoice VAT
  base ₹1,400 / VAT ₹140, three liquor lines with GST 0, CGST+SGST = the food's, total = the folio; `gst_summary` stay taxable
  excludes the liquor and the VAT section has it; a property without GST still posts the VAT. After ROLLBACK nothing was left.
- **Applied live 2026-12-12** in 413 ms (pg_timezone_names 645 → 147 → 74 ms, then 251 ms at the apply; lock_timeout 3 s); the
  API answered 200 at +0/+2/+5 s. Browser walk on the branch against it **23/23** (hotel demo, VAT 10 %): the bill page says
  *Liquor goes to the room with its VAT*, Post → four folio rows (food ₹720 + GST ₹36, liquor ₹700 + VAT ₹70) and the folio page
  lists them; the stay invoice ₹9,814 = the folio's ₹9,814 (subtotal 9,270 + CGST/SGST 474 + VAT 70), *VAT 10%* on the liquor
  line, the VAT block with the TIN; Returns' VAT card *Bills + stays* 700 / 70; 1440 dark and 412 paper, no sideways scroll.
  Demo deleted by id, 0 left.

## 0226 — the credit note's VAT share (2026-12-12, the Bar's T7b; applied live 2026-12-12)

- `credit_notes.vat_base`, `vat` (numeric, default 0) and `vat_lines` (jsonb, default `[]`); no new table, `credit_notes_read`
  (select only) stays the only policy — the table is written only by `issue_credit_note`.
- `issue_credit_note`: the 0221 live body without the liquor refusal. A bill with liquor shares the refund by ratio: liquor, VAT
  and each VAT rate's base and VAT; the note that refunds what is left takes the remainder (per rate from the earlier notes'
  `vat_lines`). `taxable` = refund − CGST − SGST − liquor − VAT. Returns `vat_base` and `vat` too.
- `gst_summary`: the 0225 live body; `credit_notes` gains `vat_base` / `vat`; the VAT section's rates and totals take the
  period's notes off (a note's doc id is null, so it is not counted) and `vat.credit` {count, base, vat} says what they took.
  The alias is `is_cn`: `cn` is already a variable in that function (the first dry run stopped on *column reference "cn" is
  ambiguous*).
- Dry run `dry0226.mjs` **18/18** in one rolled-back transaction (applied inside it in 46 ms): both live bodies equal their
  files; with the OLD function a food bill's ₹100 note is 95.24 + 2.38 + 2.38 and a liquor bill's refund is refused; after 0226
  the same food note is identical with VAT 0; a mixed bill (₹1,526: food 720 + GST 36, rum 700 + VAT 70) refunded 30 % gives
  liquor ₹210 / VAT ₹21 / taxable ₹216, more than is left is refused, and the rest closes it — two notes = the bill to the paisa
  in every column, taxable = the bill's GST part ₹720; a two-rate bill (10 % and 20 %) refunded in thirds adds up per rate
  (₹31.33 + ₹31.33 + ₹31.34 = ₹94); `gst_summary` nets the notes per rate and counts bills only. After ROLLBACK nothing was left.
- **Applied live 2026-12-12** in 269 ms (pg_timezone_names 580 → 78 → 72 ms, then 74 ms at the apply; lock_timeout 3 s); the
  API answered 200 at +0/+2/+5 s. Browser walk on the branch against it **16/16**: a paid mixed bill ₹1,526 (liquor 700, VAT 70,
  CGST 18, SGST 18) shows *Refund / credit note* (the tax-invoice refusal stays); 30 % through the sheet → ₹457.80 = taxable 216 +
  CGST 5.40 + SGST 5.40 + liquor 210 + VAT 21; *Whole* refunds the rest and the two notes equal the bill in every column; the
  button is gone; Returns' VAT card: *Credit notes 2 −700.00 −70.00*, total 0.00 / 0.00; 1440 dark and 412 paper, no sideways
  scroll. Demo deleted by id, 0 left.

## 0227 — what Supabase's advisors flagged, fixed (2026-12-12; applied live 2026-12-12)

The owner: "check every issue, fix every issue". Generated from the live catalog by `gen0227.mjs` (scratchpad), so the lists are
exactly what the advisors named. No new table, nothing changes who may read or write what.

- **search_path pinned** on `_data_node_id`, `_job_department`, `_job_target`, `_mirror_buckets`, `apply_ledger` (none is
  definer; all read only `public`). Public functions with no pinned `search_path`: **0**.
- **8 policies take `auth.uid()` once per statement** — `(select auth.uid())` in `admin_context.self`, `chat_announcement_reads_read`,
  `chat_messages_read`, `platform_admins.self_read`, `profiles.self_read`, `staff_voice_read`, `staff_voice_authors_own`,
  `user_prefs_read_own` (`alter policy` keeps names, roles, commands). A new policy writes `(select auth.uid())`, never bare.
- **52 foreign-key indexes** (`<table>_<cols>_fk_idx`, `if not exists`): every FK in `public` now has an index under it. A new
  FK gets its index in the same file.
- **20 security-definer trigger functions** (`audit_*`, `consume_recipe`, `queue_kot_print`, `stamp_served_at`, …) revoked from
  public/anon/authenticated. Postgres checks EXECUTE when a trigger is created, not when it fires. The other 54 anon-executable
  definer functions are the guest pages' calls and stay.
- **Left on purpose:** `btree_gist` in `public` (exclusion constraints use it), leaked-password protection (an Auth setting — the
  owner's), the two permissive SELECT policies on `profiles` / `restaurants` (merging them is its own behaviour review), "unused"
  indexes (the 52 new ones are unused by definition today), no primary key on `rate_hits` / `feedback_ip_hits` (append-only counters).
- Dry run `dry0227.mjs` **11/11** in one rolled-back transaction (applied inside it in 79 ms): all four advisor counts to 0;
  as a demo owner an order → bill → cash settle still works (₹756.00), the audit trigger still writes (13 → 14 rows), the owner reads
  their own profile and no admin rows; anon calling `audit_bills()` is *permission denied*; after ROLLBACK the counts are back to
  52/8/20/0. Deleting a demo property took 102 ms before and 106 ms after (small tables — the index matters as they grow).
  Applied live in 224 ms (pg_timezone_names 231/72/71 ms, API 200 at +0/+2/+5 s). Advisors afterwards: unindexed foreign keys and
  auth_rls_initplan gone; function_search_path_mutable gone.

## 0228 — the front desk's writes, once and when they happened (2026-12-12, launch list B6b; applied live 2026-12-12)

The owner chose to build B6b on the live database before staging (decisions.md). Additive: one column, one new function, three
replaced with two more arguments each (defaults, so every existing call still works).

- `bookings.client_id uuid` + unique `bookings_client_idx (restaurant_id, client_id) where client_id is not null`.
- `create_booking(…, p_client_id uuid default null, p_at timestamptz default null)` (the 11-argument one dropped): the same client
  id returns the booking already made; `created_at` and the advance line are `_offline_at(p_at, p_client_id)`.
- `check_in(p_booking_id, p_client_id default null, p_at default null)`: with a client id, a stay already in or out is done (no
  error); `checked_in_at` = the time it was done.
- `check_out(p_booking_id, p_payments, p_client_id default null, p_at default null)`: a replay returns the stay invoice it made
  (`invoices.kind = 'stay'`, latest `issued_at`); payment lines and `checked_out_at` dated when paid; it sets
  `dineflow.as_of` for the transaction so `late_checkout(uuid)` (same signature, now reads it, else `now()`) reckons the fee at
  that moment, and clears it after.
- New `booking_charge_add(p_booking_id, p_kind, p_description, p_amount, p_client_id default null, p_at default null)`:
  definer, pinned `search_path`, checks the caller's role (owner, manager, supervisor, supervisor_2, frontdesk, cashier),
  dedupes on `charges_client_idx`. The folio no longer inserts into `booking_charges` itself.
- Grants: from public and anon revoked; authenticated and service_role.
- Dry run `dry0228.mjs` **25/25** in one rolled-back transaction. It found a real fault first: the invoice replay read
  `i.created_at` — `invoices` has none; it is `issued_at`. Applied live in 210 ms (pg_timezone_names 96/76/75 ms, API 200).

## 0229 — music on the TVs: songs, music loops, a phone remote (2026-12-13, launch list B20; applied live 2026-12-13)

The owner asked for "songs — like karaoke — music loop control options" (decisions.md). Built inside TV signage
([signage.md](signage.md)). Additive: two tables, eight columns, one policy outside `public`, five functions re-made with the
same signatures and grants, seven new; `default_features()` is not re-made (`lib/features.test.ts` reads 0218's).

- The `signage` bucket also takes `audio/mpeg|mp4|aac|ogg|wav|webm`; `signage_media.kind` may be `'audio'` (its
  `duration_ms` kept; no width/height). Caps unchanged (50 MB a file, 250 MB / 300 files a property).
- `signage_music_loops` (`shuffle`, `repeat_mode` all/one/off — `repeat` in JSON, `crossfade` 0–12, unused so far) and
  `signage_music_items` (a song once per loop: `unique (music_id, media_id)`, so the media id names a track everywhere).
  RLS on, select for this property's owner or manager, no writes for the API; an index on every foreign key.
- `signage_screens` + `music_id` (on delete set null), `video_sound`, `volume` 0–100 (70), `playing`, `cmd_seq`, `cmd`
  (the last one-shot press `{seq, op, item, value, at}`), `now_playing` + `now_playing_at` (what the TV last reported).
- **Realtime, the first private Broadcast in the app**: policy `signage_tv_listen` on `realtime.messages` — select for anon
  and authenticated on `broadcast` topics `like 'sgn:%'`; **no insert policy**, so no client can send on a private
  channel. Only the definer functions send, through `_signage_poke` → `realtime.send(payload, event, topic, true)`, inside
  `begin … exception when others then null` (a Realtime fault never fails the write). A TV's topic is
  `_signage_topic(key, id)` = `'sgn:'` + 32 hex of sha256(key:id): a new link gives a new topic. Knowing a topic is knowing
  the TV link; the feed gives it to the link's holder, the board to the owner or manager. `_signage_rt()` (`true`) is the
  switch — re-made to `false`, no line and the TVs poll.
- New: `signage_media_rename`, `signage_music_save` (≤100 songs of this property, each once; ≤20 loops; saved whole),
  `signage_music_remove`, `signage_music_mode` (shuffle / repeat, null keeps), `signage_screen_sound`,
  `signage_remote(screen, op, item, value)` (state | play | pause | volume | next | prev | jump | seek | skip | show; every
  op but `state` counts `cmd_seq` and pokes `remote`; never touches `updated_at`), and `signage_now(key, now)` — **anon**,
  never raises, drops a bad key / report (>600 bytes, unknown state), a TV with no sound, a closed property or the add-on
  off, a report under 300 ms after the last and the same report within a second; a foreign item is kept as null.
- Re-made: `signage_media_add` (audio), `signage_media_remove` (bumps and pokes the music loops holding the file),
  `signage_playlist_save` (refuses a song: "a song goes in a music loop, not a picture loop"), `signage_board` (each TV's
  sound and topic; a top-level `music`), `signage_feed` (`screen.video_sound`, `music`, `remote`, `rt`; the version adds the
  music loop and video sound, **not** presses or reports; `{same:true}` carries `remote` when the TV has sound).
- Dry run `dry0229.mjs` **65/65** in one rolled-back transaction (two misses on the first run were the probe's: the press
  count, and `now()` not moving inside one transaction). Applied live (disk check 72 ms; API answered `signage_now` 204).
  `rt0229.mjs` **5/5** on live: an anon private join to an `sgn:` topic is SUBSCRIBED, a `realtime.send` from SQL arrived in
  481 ms, a private non-`sgn:` join is refused (CHANNEL_ERROR), a client's own send on the private topic and a public send
  of the same name never reach the listener.
## 0230 — Cloud Box: an InstaBox machine as a backup server (2026-12-13, launch list B21; applied live 2026-12-13)

The owner, 2026-12-13, from a video about instabox.sh: "put this server in Master control's server section under its own menu
name, with how to use it". Number 0230 because 0229 is held, uncommitted, by another session (`0229_signage_music.sql`).
Additive: one constraint widened, four columns, six functions re-created from their live bodies (`pg_get_functiondef`,
2026-12-13) with marked `-- 0230` lines, one new function.

- `data_servers.kind` may be `instabox`; `box_machine_id text` (a Cloud Box only, `^[A-Za-z0-9_.-]{1,80}$`), `box_report jsonb`
  and `box_at` — the last state the app's server read from InstaBox, so the page and the Advisor never call InstaBox per render.
- `data_settings.instabox_api_key` — one InstaBox account. Like the off-site secret: `data_settings_set` writes it (blank keeps,
  `clear_instabox_api_key` clears, the log says *replaced*), `data_settings_get` says set + last four, `data_secrets()` returns it
  — **null when the caller is a node** (`_data_node_id()`), new in 0230; the older secrets are returned to a node as before.
- `data_server_add` accepts `instabox`; `data_servers_get` adds the three box fields (order cloud, own, nas, instabox, laptop);
  `data_server_set` takes `box_machine_id` (another kind ignores it; a new id clears the old report).
- New `data_cloudbox_note(p_id, p_report jsonb, p_log boolean default false)`: the master or the service role (the nightly),
  never a node; one object under 8 000 characters; `p_log` writes admin_log `data_cloudbox_wake` (`by` master / nightly).
- Grants unchanged (authenticated + service_role; public and anon revoked) — compared with the live `proacl` first.
- Dry run `dry230.mjs` **45/45** in one rolled-back transaction, 4.6 s: master add / set / note; the key never in
  `data_settings_get` or `admin_log`; blank keeps, clear removes, malformed refused; a node gets no key and cannot note;
  the service role can; anon and a non-master refused on all seven functions; no 0230 column left after. Disk check before it:
  `pg_timezone_names` 543 ms, `select 1` 660 ms. **Applied live** alone (`apply230.mjs`: one transaction, recorded in
  `_dineflow_migrations`) in 360 ms — the first disk check read 1 059/72/76 ms and the script refused; the second 454/72/68 ms
  (`select 1` 29 ms). After: `/api/health?deep=1` 200 ×3, and anon calling `data_cloudbox_note` gets 42501 (the API had reloaded).

## 2026-12-17 — 0232: the demo sweep never blocks Try Demo
`create_demo_sandbox` calls `_sweep_expired_demos()` inside `begin … exception when others` (a warning, not an error), and
the sweep deletes `purchase_items`, `bills`, `bookings` by `restaurant_id` before `auth.users` and `restaurants`, one demo per
block. Why: `purchase_items_ingredient_id_fkey`, `bills_order_id_fkey`, `bookings_guest_id_fkey`, `bookings_room_id_fkey` are
NO ACTION (`confdeltype = 'a'`), so deleting a property through the cascade can fail by order — it did for two expired demos
with purchases and Try Demo failed for everyone for four days. Any code that deletes a whole property must clear those rows
first (Master control's delete-property too). Body otherwise the live one; `create or replace` keeps 0231's grants.

## 2026-12-17 — 0233–0236: the Staff corner (add-on `corner`)
Four files, each dry-run in a rolled-back transaction (0234 18/18, 0235 12/12, 0236 33/33 checks) and applied live alone with the
disk check first (`pg_timezone_names` 581 / 583 / 77 / 241 ms warm; applied in 691 / 243 / 164 / 312 ms; after, 82–104 ms; anon
REST calls answer 42501, so PostgREST reloaded). **0233** settings + rounds (`corner_settings`, `corner_sessions`, the server's score
rules). **0234** `corner_board()` gains `scores` (`_corner_people` never lists owners; a STABLE function runs read-only in PostgREST,
so no temp table). **0235** `corner_music()` over the signage loops. **0236** `corner_matches` (live Carrom): RLS select for the
property, the browser writes nothing; Realtime policy `corner_match_listen` lets only the match's two players read its `crn:` topic;
`_corner_match_close` scores both rounds only when neither player was locked by new work. Details: [corner.md](corner.md).

## 0237 — a refund takes back its share of the loyalty points (2026-12-17; applied live 2026-12-17)

- The refusal for a bill that is not paid now says "void an unpaid bill, or take the balance of a part-paid one first" (with 0238).
- The credit-note number in the cash movement's note and the `bill.refund` audit label was `lpad(n, 4, '0')`, which cuts a
  number of five digits to four (CN-12345 read "CN-1234"). Both now pad only a shorter one — `lpad(n, greatest(4, length(n)),
  '0')`, as the ledger note and the app (`padStart(4)`) do: CN-0007, CN-9999, CN-10000, CN-12345 (task T6; proved in the
  combined dry run, 0241 below). Notes already written are not revisited; the highest credit-note number on live is 1 (2026-12-17).
- `issue_credit_note`: the 0226 live body line for line (`pg_get_functiondef` equal to 0226's file before the run) plus one
  step before the audit row. A bill with a customer and `points_earned` > 0: due = `round(points_earned × refund ÷ total, 2)`,
  capped at what earlier notes left (their `reversal` rows "Refund CN-…" on that bill and customer); the note that closes the
  bill (`whole`) takes exactly what is left. Taken = least(due, the guest's balance, read `for update`), so no balance goes
  below zero; `customers.points` − taken and one `loyalty_ledger` row (−taken, `reversal`, "Refund CN-0001", the bill,
  `created_by` the caller) — only when something is taken, so the balance stays the sum of the ledger. Redeemed points are not
  given back (decisions.md). The result gains `points`; the `bill.refund` audit row's *after* too when any were taken.
- Same signature, owner, `security definer`, `search_path = public`; grants restated as live (public/anon revoked, authenticated
  executes). No new table, column or policy: `customers` and `loyalty_ledger` take no API writes (0150, 0211), so this function is
  their writer here. No `notify pgrst` (the signature is unchanged). Notes issued before 0237 are not revisited: on such a bill a
  later note takes its own share, and the closing one all that is left of the earned points (the earlier note's share included).
- Dry run `dry0237.mjs` **48/48** in one rolled-back transaction on the live database, applied inside it in 78 ms (the disk check's
  first round read `pg_timezone_names` 1 035/78/78 ms and did not pass; the second 95/78/75 ms). A hand-built throwaway property, loyalty at
  5 % (no `create_demo_sandbox`: 12 expired demos would make its sweep heavy). With the OLD function ₹100 back on a ₹1,050 bill
  that earned 50 left the guest's 70 points as they were. After 0237: the note row, the cash movement and the result are the old
  ones plus `points`; ₹100 took 4.76 (70 → 65.24; ledger −4.76 "Refund CN-0001" by the cashier; audit `points 4.76`); the closing
  ₹950 took 45.24 — 50.00 in all, the guest's other bill's 20 kept, the two notes' GST 25/25; thirds 33.33 + 33.33 + 33.34; earned
  100 but held 20 → 0 with a −20 row (not −100); due 25, held 10 → took 10, then the closing note 40 — 50 in all; no customer →
  `points` 0, no row, no `points` in the audit; 30 redeemed stayed spent; a liquor note identical (taxable 216, liquor 210, VAT 21);
  the void path identical (status void, the redeemed 40 back); every refusal kept (waiter, more than is left, unpaid, no reason,
  anon *permission denied*) and none moved a balance; points = sum(ledger) for all six guests (the self-test's
  `points_off_ledger` stays 0). After ROLLBACK the live body is still 0226's and no probe property or login is left.
- **To apply:** once `pg_timezone_names` answers well under a second, and alone — `migrate.mjs --live` runs every pending file
  in the folder, and 0231 (B3b) waits for its code: from a tree where 0237 is the only one pending, or one transaction that runs
  the file and records it in `_dineflow_migrations` (as 0230 was). No code depends on it (`RefundSheet` does not read the
  result), so code and migration ship in either order.

## 0238 — part-paid bills: a payment that leaves a balance (2026-12-17, task T2 — applied live 2026-12-17)

The owner's T2 (decisions.md, Billing and money): a bill can be part-paid and shows its balance
([billing-and-invoices.md](billing-and-invoices.md), same date). Number 0238 because 0231–0237 are held by other branches.
Additive: one column, one new function, seven re-made from their live bodies (`pg_get_functiondef`, 2026-12-17) with the
same signatures and marked `-- 0238` lines — `create or replace` keeps their grants, owner and `search_path`.

- `day_closes.unpaid numeric not null default 0` — the balance still due, at the close, on unpaid bills raised up to that
  day. It sits under `day_closes`' own RLS (`tenant_all`, no direct writes); no new table, so no new policy. A part payment
  is an ordinary `payments` row (no direct writes since 0150; read by the property).
- New `take_part_payment(p_bill_id uuid, p_payments jsonb) returns jsonb` — definer, `search_path = public`; no
  `auth_restaurant_id()` → 42501; chef, store, housekeeping, employee **and waiter** → 42501; the bill `for update`; refuses
  a paid or void bill, an empty list, a line of ₹0 or less; each line inserted `on conflict do nothing` (`payments_client_idx`:
  a resent line is not taken twice); money that covers the balance → "that covers the balance (₹…) — use Mark paid". Revoked
  from public and anon; granted to authenticated and service_role.
- `settle_bill(uuid, jsonb, uuid)` starts its sum from the payments already on the bill. `void_bill(uuid, text)` refuses a
  bill with any payment ("Part paid ₹X — take the balance, then use Refund / credit note"). `close_day(date, text)`: cash /
  UPI / card / other are the payments by `created_at` in the IST day, and it writes `unpaid`; `total_sales`, `orders_count`
  and `refunds` as before. `shift_expected()` adds `unpaid_due` and `part_paid` (it already summed every payment by
  `created_at`, whatever the bill's status). `pay_link_settle(text, payment_method, text)` records `total − payments` (when
  above 0), not the total. `pay_link_gateway(text)` adds `due`. `billing_board(timestamptz)` gives each open order its unpaid
  `bill {id, bill_no, total, paid}`. `issue_credit_note` is not touched (0237 is another branch's).
- **Dry run** `dry0238.mjs` **64/64** in ONE transaction, rolled back, with a throwaway property (logins, tables, a loyalty
  guest, a gateway row with a fake key, a second property; bills written straight in) made inside it. Disk check before it:
  `pg_timezone_names` 504 / 75 / 77 ms; 0238 ran in 91 ms in the transaction.
  - Read-only first: the live bodies differ from the file only at the marked lines (lines taken out: settle 1, void 1,
    close_day 4, shift_expected 0, pay_link_settle 2, pay_link_gateway 1, billing_board 1). Live data: 2 930 payments, none
    on an unpaid or void bill and none on a day other than its bill's paid day — so the new `close_day` gives every closed day
    the figures it had.
  - The old functions first, in the same transaction: ₹500 on a ₹1,050 bill refused ("short by 550.00"); `close_day` sales
    1 785, cash 2 000, UPI 400, card 335; the old pay link recorded the total (420).
  - After 0238: bodies and ACLs as intended (`take_part_payment`: postgres, authenticated, service_role); bills paid in one go
    give the same `close_day` as the old function.
  - ₹300 cash + ₹200 UPI on ₹1,050 → paid 500, balance 550; who took it and when, recorded; the bill unpaid, the table
    occupied, no points. The same lines again take 0. Money covering the balance refused. ₹250 card → 750 / 300.
  - Refused: a waiter (42501), a chef, anon; ₹0; an empty list; another property's bill; void on the part-paid bill
    ("Part paid ₹750.00 — …").
  - `shift_expected`: cash 700, UPI 200, card 250; `unpaid_due` 2 975 against totals of 4 125; `part_paid` 2.
    `billing_board`: paid 750 of 1 050.
  - `settle_bill` short of the balance: "short by 200.00"; ₹300 UPI settles it — the table freed, points once (visit 1, spend
    1 050, 50 points). A part payment on the paid bill refused.
  - Offline-style settle (`p_client_id` + a line's client id): ₹350 UPI on ₹600 with ₹250 taken settles it; the replay
    leaves 2 payments.
  - Pay link: `due` 600 of 900, `pay_link_settle` records 600, a second call answers *already*; with nothing paid, `due` =
    the total (420).
  - `close_day`: 4 bills, sales 2 970; cash 1 250, UPI 1 450, card 670; unpaid 755 (against totals of 1 155).
  - Self-test invariants 0. After ROLLBACK every function is as it was and no `dry0238-` property or login is left.
- **To apply** (the owner's go): the disk check, then 0238 alone with `node scripts/migrate.mjs --live`; 0238 before the code
  or with it (the code without it falls back to the total; *Take part payment* would answer that the function is missing).

## 0239 — Web Push: devices and their waiting lines (2026-12-17, applied live 2026-12-17)
Notifications when the app is closed (shell-and-nav.md, *Web Push*). Two tables, five functions, additive.
- `push_subscriptions` (user, property, `endpoint` unique, `p256dh`, `auth`, `muted text[]`, `last_ok_at`, `fail_count`): RLS own read + own
  delete; **no INSERT/UPDATE for the API roles**; SELECT is column-granted — the keys (`p256dh`, `auth`) are never readable by a
  browser. `created_at` is `clock_timestamp()` so "the newest ten" is never a tie. Anon: nothing.
- `push_inbox` (one line per **device** per event, `unique (sub_id, dedupe)`; kind, title, body, url, tag, `shown_at`): own read only; written
  by the service role alone. Cascades with its device and its person.
- `push_save(endpoint, p256dh, auth, user_agent, muted)` — upsert on the address (a shared phone's next sign-in takes it over), https
  only, key sizes checked, **ten devices a person, the newest stay**; `push_muted`; `push_remove`; `push_take(endpoint)` — that device's
  waiting lines of the last half hour, the newest five, marked shown, `null` when the address is not the caller's. All security
  definer, `search_path` pinned, execute for `authenticated` only. The server (service role) reads devices, writes the inbox,
  stamps counters and deletes a device the push service answered 404/410 for.
- `push_subscriptions` and `push_inbox` join `NEVER_EXPORTED` (lib/backup/format.ts): a backup never carries a device's keys.
- **Dry run** `dry0239.mjs`, 52/52, one rolled-back transaction on the live database (two throwaway properties, three logins): each
  person saves, reads, changes, removes and takes only their own device; another person (same or another property) reads and
  changes nothing; the keys unreadable; direct INSERT / UPDATE refused; anon refused on all four functions and both tables; the cap
  of ten; the service role's writes; once-only hand-over; the cascade; nothing left after (no table, no property, no login).
  Disk check first, every run: `pg_timezone_names` 987/140/164 ms (the script refused on the cold first read, re-timed 76/76/76), and on the final run 472/75/75. **Not applied.**

## 0240 — more writes offline: a badge punch, a table booking, a room move (2026-12-17, applied live 2026-12-17, before its code)
Numbered 0240 because 0231–0239 are held by other branches. The same pattern as 0199 / 0228: a client id made on the device (sent
again = landed once) and the moment it was done; every check the live call makes runs again when it lands; a refusal is held on
the device for a person (shell-and-nav.md). Additive: three `client_id` columns, one table, two new functions, five re-made with
two more arguments (defaults — the old ones are dropped first, so a call by the old names works as before, for a caller who may
make it). Since T7 each of the four asks who is calling — the question its screen asks (**Who may**, below).

- **Attendance.** `attendance_punches.client_id` + unique `attendance_punches_client_idx (restaurant_id, client_id) where client_id
  is not null`. New `_punch_at(p_at, p_client_id)` (revoked from public / anon / authenticated, as `_offline_at`): no client id or no
  time → `now()`; more than **5 minutes ahead** → *this punch is dated ahead of now — check the clock on the device that made it*;
  more than **24 hours old** → *this punch is more than a day old — a manager marks that day by hand* (a punch is pay: a wrong time
  is refused, not turned into now; `_offline_at`'s 3 days is for sales); a clock a few minutes fast is taken as now.
  `_attend(…, p_client_id uuid default null, p_at timestamptz default null)` (service role only, as before): a replay returns the
  punch already made (`again: true`); the method switch is checked as before; the day is the punch's IST day; a punch from before
  the recorded *in* (it waited on a device) moves `in_at` earlier — never an *out* before the *in*. `staff_punch_code(p_code,
  p_client_id, p_at)` and `labour_punch(p_code, p_client_id, p_at)` pass them on (authenticated, service_role). Fingerprint /
  Face ID and selfie still need the line (a one-use challenge, the distance and the photo are checked at that moment).
- **Table bookings.** `reservations.client_id` + `reservations_client_idx`. New **`reservation_add(p_name, p_phone, p_date, p_time,
  p_party, p_note, p_table, p_stay, p_client_id, p_at) returns {id, reservation_no}`** replaces the screen's straight insert:
  *sign in first*; `has_module('reservations')` (the table's own insert rule, `module_wall_insert`) else *Reservations is not open to
  you here*; one at a time per property (advisory lock); the client id dedupes; name, phone, date + time, party 1–500 asked for in
  words; the table must be this property's and free then (no other live booking on it within 90 min that day: *T3 is booked at 19:30
  — pick another table or Auto*); the stay this property's; numbered max + 1 as before; `confirmed`, source `phone`, dated
  `_offline_at`. `reservation_set(p_id, p_status, p_table, p_client_id, p_at)`: `seated_at` is when they sat down; with a client
  id a change already made is done (seated → completed counts; cancelled and no-show stand for each other) and one overtaken is
  refused — *… 's booking was cancelled meanwhile — not seated*, *… was seated meanwhile — the booking is not cancelled*; without one
  the old rule stands. The table checks (0166) unchanged.
- **Room moves.** New table **`booking_moves`** (`restaurant_id`, `booking_id` → bookings on delete cascade, `from_room`, `to_room`,
  `client_id`, `created_by`, `created_at`): unique client index, indexes on property and booking; RLS on, `booking_moves_read` (select,
  this property — `(select auth_restaurant_id())`), anon and authenticated revoked, then select granted to authenticated; written only
  by the function. `booking_move_room(p_booking, p_room, p_client_id, p_at)`: a client id already in `booking_moves` returns that
  move's room and changes nothing (a move sent again is never made twice, even after the stay was moved again); the old checks run
  as they did (*only a booking that has not checked in can change room*, *room N is not free*, *room N is booked for some of those
  nights*); the `bookings_no_double_booking` exclusion is the backstop and its `exclusion_violation` is said in the same words.
- **Who may (T7, 2026-12-17).** Until now `booking_move_room`, `reservation_set`, `labour_punch` and `staff_punch_code` asked
  nothing of the caller: any signed-in login of the property — a chef, a housekeeper — could move a stay, seat or cancel a table
  booking, or punch a badge straight through the API. Each now asks what the screen that offers it asks — `has_module()`, the
  menu's own rule (0058; as `reservation_add` and the 0209 / 0211 walls) — so the people allowed are exactly the people who see
  that action today, ticks included (a cashier ticked into Front desk sees *Move to N* and may; a waiter ticked to Orders only may
  not seat). **Move** → Front desk (*Move to N* is on its arrival card only; by default owner, manager, front desk). **Seat / done /
  did not come / cancel** → Reservations (`reservation_add`'s rule; by default owner, manager, both supervisor ranks, cashier,
  waiter, front desk; Assist offers its no-show only to a holder). **Labour badge** → Scan or Labour. **Staff badge** → Scan
  (Labour's field takes labour badges only). A badge punch stays a shared kiosk: whoever is signed in at Scan or Labour punches
  whichever badge of the property — no rank over the person punched (a chef at Scan punches the manager's badge, as on screen;
  `created_by` keeps the scanner). Every role's ceiling holds Scan, so no job title is refused outright; on the default sets a
  waiter, cashier, front desk, housekeeping or employee login is refused a punch until ticked into Scan (or Labour, for a labour
  badge). Each check is `has_module(…) is not true` — a login with no sections gets null and is refused. A refusal is 42501:
  *Front desk is not open to you here*, *Reservations is not open to you here*, *Scan is not open to you here — a staff badge is
  punched there*, *Scan and Labour are not open to you here — a labour badge is punched at one of them*; a queued punch, seat or
  move that meets one when it lands is held for a person (`lib/offline/sync.ts` "not open to you"; `more.test.ts`). Another
  property's badge, booking or stay is still *not found*; anon still cannot execute. No product rule changed (decisions.md
  untouched). Still asking no role (outside T7): `check_in`, `check_out`, `create_booking`.
- Not here, on purpose: posting a restaurant bill to a room (another branch is changing bill payment), the tax invoice, cancelling a
  booking, and changing a stay's dates (no such action exists).
- **Dry run `dry0240.mjs` 86/86** (scratchpad) in ONE transaction on the live database, rolled back: disk check first
  (`pg_timezone_names` 629 / 77 / 74 ms — the first includes the connection); migration + checks 561 ms on the server, 623 ms from
  sending to ROLLBACK (the most any 0240 lock was held). One overload each, definer, pinned `search_path`, grants as before
  (`reservation_add` = `reservation_set`'s, `_punch_at` = `_offline_at`'s); old callers' answers identical; each write sent twice
  with one client id lands once; device time kept (a punch 3 h ago, its IST day; out 1 h ago → 2.00 h), +2 h and −25 h refused
  writing nothing, +2 min taken as now; a move onto a room booked for those nights / out of order / occupied refused, a checked-in
  stay refused, 0 overlaps; other property's logins and anon refused; `booking_moves` read by its own property only (2 / 0) and not
  writable by hand. After the rollback the live functions are as they were and no throwaway row is left. The `exclusion_violation`
  handler needs two moves at once and was not provoked (the constraint is the backstop).
- **Combined dry run `dry-final.mjs` 279/279** (scratchpad `t7`, 2026-12-17) — 0237, 0238, 0239, 0240 (with T7) and 0241 applied
  in order, exactly as the files are, in ONE transaction on the live database, rolled back. Disk check first: 1 other session
  active, none running > 5 s or waiting on a lock; `pg_timezone_names` 693 / 530 / 281 ms, then 264 / 99 / 72. Everything slow —
  7 throwaway properties with 29 logins, the old functions' answers, the check functions (`pg_temp`) — was made before the first DDL;
  then one pipelined batch: on the server 0237 9 ms, 0238 132, 0239 143, 0240 102, 0241 54, snapshots + every check 1369; first
  DDL → last check 1977 ms; sending → ROLLBACK done **2053 ms — the lock window** (the T6 combined run held 21.6 s). It carries
  T6's `dry-combined` checks and `dry0240`'s (punches now by a chef, seats by a waiter) plus 67 for T7: for each function every
  login that holds the screen succeeds and every other is refused with 42501, the stay, booking and labourer unchanged after; a
  property with Scan and Labour off refuses even its owner; Labour on, Scan off: a labour badge yes, a staff badge no; a login
  with no profile refused; another property's owner *not found*; anon *permission denied* on all five. After the rollback every
  function as it was (body and grants), nothing recorded as applied, 0 throwaway properties or logins. A no-DDL rehearsal of the
  same setup ran first (52/52).
- **Order when it ships: apply 0240 first, then deploy the code.** The live code keeps working on 0240 (the new arguments have
  defaults); the new code sends `p_client_id` and calls `reservation_add`, which do not exist before 0240. Disk check before the apply.
  From the moment 0240 lands the four refuse a login without the screen (T7); the live screens sit behind the same sections, so
  nobody working on a screen notices — only a call from outside one by a login without that section is refused (the unreleased
  phone app lists Scan for everyone: a waiter's badge punch there is refused now, a chef's goes through).

## 0241 — a voided bill's take-back writes what it took (2026-12-17, task T6 — applied live 2026-12-17)

Number 0241 because 0240 is held by another branch. One function re-made; no table, column or policy.
- **What was wrong:** `bill_void_loyalty` (0072, the trigger after a bill turns void) takes back the points the bill earned with
  `greatest(0, points − points_earned)` — the balance stops at 0 — but wrote the full −`points_earned` to `loyalty_ledger`. A
  guest who had spent some of them was left with a ledger that said more was taken than was: balance ≠ sum(ledger).
- **What it is now:** the live body (`pg_get_functiondef`, 2026-12-17 — identical to 0072's file) plus five lines marked
  `-- 0241`: the balance is read `for update` before the take-back and after it, and the ledger row is what it moved
  (−`points_earned` when the guest held them, −what they held otherwise), written only when it moved. The take-back itself (stop
  at 0) and the redeemed-points step before it are unchanged. Owner postgres, `security definer`, `search_path = public`,
  execute for postgres and service_role only (public, anon and authenticated revoked — 0227), all as live; `trg_bill_void_loyalty`
  is not touched.
- **`loyalty_adjust` is not re-made:** its live body is 0077's, which refuses a take below zero ("only N points available")
  instead of stopping at 0, so its ledger row is always what the balance moved (0072's file clamped; that is not what runs).
  The other writers write the same amount to both: `settle_bill` (earn), `generate_bill` (redeem), `dine_award_order_points`
  (0184), `issue_credit_note` (0237).
- **When it fires:** `void_bill` (0087) voids only an unpaid bill and `points_earned` is set when a bill is paid, so through the
  app the earned step finds 0 today — live (2026-12-17) has no void bill with `points_earned` > 0 and no "Bill voided" take-back
  row. It is fixed so that any later path that voids an earning bill keeps the ledger true.
- **Drift on live today** (read-only, 2026-12-17; the self-test's rule, |points − sum(ledger)| > 0.01): **8 of the 10
  customers on live**, all in one demo sandbox made 2026-12-03 (not yet expired). Every one holds more than its ledger says —
  1 452 points in all, the largest 337; seven have no ledger row at all, one has one (gap 40). The real property: 2 customers,
  0 off. On the whole live database: 1 ledger row, no void with earned points, no adjust row, no refund row, no balance below
  zero — so the drift is balances written straight into that demo's `customers` rows (no app code inserts a customer), not this
  trigger. Master control → Testing's *Loyalty points match their ledger* (`points_off_ledger`, all properties) warns with 8 for
  that reason until that demo property is deleted. Historical ledger rows are not rewritten.
- **Combined dry run** `dry-combined.mjs` **110/110** — 0237, 0238, 0239 and 0241 applied in that order, exactly as the files
  are, in ONE transaction on the live database, rolled back ([testing-and-gates.md](testing-and-gates.md)). Disk check
  74 / 72 / 65 ms; the files ran in 52 / 86 / 178 / 36 ms; from the first DDL to the ROLLBACK 21.6 s (0238's `alter table
  day_closes` and 0239's foreign keys hold their locks that long). For 0241: with the old trigger, voids on guests holding 20, 0
  and 10 of the 50 earned left balance 0 against ledger sums of −30, −50 and −10. After 0241: held 100 → −50 as before; held
  20 → 0 and −20 (by the owner who voided); held 0 → no row; held 10 with 30 redeemed on the bill → +30, then −40 — points =
  ledger for all four. `loyalty_adjust` (untouched): 15 → +25 = 40, −41 refused, −40 → 0, ledger 0. Points = sum(ledger) for
  all 13 throwaway guests. After the ROLLBACK every live function is as it was and no throwaway property or login is left.
- **To apply** (the owner's go): the disk check, then alone. 0241 does not depend on 0237–0239 — from a tree where it is the
  only pending file, or one transaction that runs it and records it in `_dineflow_migrations`, or after them in order. No code
  depends on it.

## 0231 — Per-visitor limits on the public writes (2026-12-17, launch list B3b — applied live 2026-12-17, after its code f88194d; `b3b-actions.mjs` 15/15 on live before and after)

The public writes had per-phone, per-place and per-property limits (0098, 0109) but none per sender: anyone with the
public key could call them straight at the API, cycling phone numbers or spreading across every listed property. The
owner's choice (decisions.md, 2026-12-17): **through the app** — the database takes them from the service role only, and
the app's server counts the visitor first.

- `visitor_gate(p_visitor text, p_kind text) returns void` — service role only. `p_visitor` is the app's fingerprint
  (`lib/visitorHash.ts`: HMAC-SHA256 of the address and the IST date, keyed with `RATE_LIMIT_SECRET`, else the
  service-role key); the address itself never reaches the database. One `_hit('ip:<kind>:<fingerprint>', n, 1 hour)`;
  a full window raises the kind's plain message (P0001, shown to the guest by `guestError`); an unknown kind 22023 (hidden);
  no fingerprint or a junk one passes uncounted. Per hour, per visitor, across all of DineFlow — sized for one property's
  guest Wi-Fi, where every guest shares one address: order 200, call 200, unqueue 120, checkin 100, coupon / track /
  review / claim / queue 60, reserve 30, book 10, demo 5. **A hit counts when the gate lets it through, whether the write
  after it succeeds or not** (two calls, two transactions) — unlike the 0098 limits, which count successes only.
- EXECUTE revoked from public, anon and authenticated, granted to service_role, on: `dine_order`, `dine_reserve`,
  `dine_call`, `dine_coupon`, `dine_track`, both `feedback_submit`s, `pay_link_review`, `pay_link_claim`, `public_book`,
  `queue_join`, `queue_leave`, `checkin_submit`, `create_demo_sandbox`. Bodies unchanged; all are `security definer`
  and none reads the caller's role (`create_demo_sandbox` sets its own claims), checked on live before writing.
- Kept with anon on purpose: `report_client_error` (the crash log must work when the app does not), `website_hit` (a tally
  that keeps nothing about the visitor), the reads (`dine_storefront`, `dine_slots`, `queue_status`, `pay_link`,
  `public_availability`, …), and the machine writes with their own token (`box_push`, `box_sync`, `data_node_call`,
  `ingest_online_order`, `delivery_rider_set`, `proof_open`, `signage_feed`, `signage_now`).
- **Apply order: the code first, then 0231.** The code works on the old database (the service role could always run these;
  `lib/visitor.ts` goes on without the count when `visitor_gate` is missing — PGRST202 / 42883 — and logs it). 0231 first
  would turn every guest away until the code arrived, because the live code still called with the public key.
- Dry run `dry0231.mjs` **81/81** in one rolled-back transaction (migration 42–124 ms; disk check 263–807 ms that day):
  anon may run all 14 before; after, anon and authenticated may not and the service role may; `visitor_gate` service role
  only; as anon `dine_track` and `visitor_gate` answer 42501; five demos from one visitor pass and the sixth is refused in
  words; another visitor and another kind are separate; null / empty / junk fingerprints pass uncounted; an unknown kind
  22023; book ten then refused; as the service role `dine_track` runs; six hits recorded; no `visitor_gate` after rollback;
  the ten functions kept with anon still are.

## 0242 — check-in, check-out and a new stay ask who is calling (2026-12-17, after T7)

- **What was wrong:** `check_in`, `check_out` and `create_booking` (0228's bodies) asked only that the booking or room be this
  property's. Any signed-in login of a resort — chef, housekeeper, waiter, store — could check a guest in or out, take the
  check-out payment or make a stay straight through the API. T7 (0240) fenced `booking_move_room`; these three were left.
- **What it is now:** the live bodies, unchanged, plus one line at the top of each: `has_module('frontdesk') is not true` →
  42501 *Front desk is not open to you here* — the menu's own rule (effective_modules), as 0240 gave the room move. Callers:
  Front desk's board, folio and online check-in panel, its offline queue, and the flow test (a front-desk login). The guest's
  booking page uses `public_book`, untouched. The check comes before 0228's replay answers, so a login whose Front desk was
  taken away is told so instead of "done"; the queue holds that refusal for a person (`sync.ts`, "not open to you").
- A property with no section list (`enabled_modules` null — three of the five restaurants on live) passes the check, as its
  menu rule does; a restaurant has no rooms, so `create_booking` stops at *room not found*.
- **Checked:** `dry0242.mjs` 61/61 in one rolled-back transaction (live, disk warm 73 ms, open 13 s; only rows it made and the
  three definitions): each body is the live one but for the check; grants unchanged; on a throwaway resort, owner, manager,
  front desk and a cashier ticked into Front desk go through all three (a whole stay: booked → in → out, invoice made), and a
  front-desk login with its tick off, cashier, waiter, chef, housekeeping, store, supervisor and employee are refused on all
  three with the plain words; a restaurant whose sections leave out Front desk is refused, one with none stops at *room not
  found*; another resort's owner still meets *not found*; 0228's replay still answers done for the desk and is refused for a
  chef; anon cannot execute any of them. `lib/offline/more.test.ts` +3: a queued check-in, check-out or booking refused this
  way is held at once, sent once.

## 0243 — a restaurant order posted to a room, kept offline (2026-12-18)

- **What was wrong:** `post_order_to_room(order, booking)` had no client id or time, so the folio's *Post to room* and the bill
  page's *Post* needed the line: a front desk with no internet could not put the dinner on the room, and the one thing the
  offline queue could not hold was a charge the check-out must include.
- **What it is now:** `post_order_to_room(p_order_id, p_booking_id, p_client_id uuid default null, p_at timestamptz default null)`
  — the two-argument one dropped, the live body kept line for line, its four refusals in the same order (*guest not checked
  in*, *order not found or already settled*, *this order already has a bill — take payment or void it*, *your role cannot
  charge an order to a room* 42501). With a client id: an order already billed to **this** stay answers done (a replay, from
  this device or another) instead of *guest not checked in* / *order not found* — never a second charge; an order billed to
  another stay is still refused. The time goes through `_offline_at` (0228: none, a future one, or one over a day old → now),
  and the folio lines `_post_order_to_folio` made for the order are dated with it. Without a client id it is exactly the old
  call. Grants: authenticated + service_role, not anon.
- The live code calls it by name with two arguments, which the new defaults still answer, so the migration went first and
  the code after.
- **Checked:** `dry0243.mjs` 28/28 in one rolled-back transaction (live, disk warm 74 ms, open 5 s; only rows it made and the
  one definition): one function, four arguments; grants; every line of the live body still there and the refusals in order;
  the two-argument call still posts (order billed, ₹300 food line, items and KOT served, lines dated now); a queued posting
  dated 2 h ago lands with its lines dated then; sent again, and from another device, it answers done with no second charge;
  without a client id the old refusal; a 5-day-old time and a future time replaced by now; an order on another stay still
  refused; an order with its bill out refused; a chef refused 42501; another property's owner refused; a cashier may post;
  after check-out the landed posting answers done, a new one is refused; anon cannot execute; then no `dry43` property left.

## 0245 — role fences on five hotel and stock tables (2026-12-19)
Found by the A-to-Z test (F7) on staging, policies identical to live: a room attendant set every room type's base_rate to 1 and
deleted them all (module wall: Rooms); a front office associate deleted all 392 rate_inventory rows (its roles list had frontdesk);
a cashier deleted labour_payments; a store keeper deleted purchases and their lines. 0245 adds restrictive policies only:
- `rate_inventory` — no direct insert, update or delete (the rate screens use definer RPCs).
- `purchases`, `purchase_items`, `labour_payments` — no direct update or delete; the screens' inserts are unchanged.
- `room_types` — insert and update only for owner, manager, supervisor; no direct delete (no screen deletes one).
No caller-run function writes these; none has FORCE RLS, so definer RPCs, the service role and the property-delete cascade are
untouched. Checked with the test's rolled-back writes per login (before → after): room_attendant room_types u4 d4 → u0 d0;
front_office_associate rate_inventory d392 → 0; fnb_cashier labour_payments d7 → 0; store_keeper purchases d7 → 0; owner and
general manager still update room types. `guests` updates by the front desk are left as they are (their job).
Applied on staging 2026-12-19; on live 2026-12-23 (after deploy dpl_GJs2 of 07c2370; pg_timezone_names 0.51 s; 12 policies present).

## 2026-12-27 — 0249 `one_answer_to_free`

Function bodies only (`orders_floor` + `booked` and `queued`, `dashboard_board` + `free`, `_walkin_free_tables`, `table_pulse`, `table_pulse_for`); no table, policy or
write; grants and security as before. Why and the rule: orders-and-till.md, same date. The screens work without it (Orders then misses only bookings
later today and the queue's tables), so the order is **code first, then 0249**. Applied on staging and on live 2026-12-27 (e5db339).

## 2026-12-27 — 0250–0253, Smart Pantry

Additive: columns on `ingredients`, `purchases`, `purchase_orders`, `purchase_order_items`; new tables `pantry_batches`, `pantry_state` (RLS on, read by the
property, no direct write). Definer functions with a pinned `search_path`, each checking `has_module('inventory')` itself; anon has none;
`supply_view` / `supply_reply` are the service role's. Redefined, same signature: `menu_stock`, `_stock_short`, `leak_report`, `po_suggest`,
`ingredient_prices`, `po_save`, `visitor_gate`. The order is **migrations first, then code**: the old screens do not read the new columns.
What they do: inventory.md, same date.

## 2026-12-27 — 0255 and 0256: one duty across midnight; the work area

- **0255** `staff_attendance` / `labour_attendance` + `resumed_at`, `earlier_hours`; `_attend` rewritten; `_on_duty(uuid)`; three readers patched in
  place by text, and the migration stops if any of them no longer reads as expected. [staff-and-labour.md](staff-and-labour.md)
- **0256** `restaurants.work_lock / work_radius_m / work_punch` (a CHECK keeps a lock from being on with no place); tables `work_presence`,
  `work_away`, `work_devices`, `work_outside` — RLS on, **no policy and no grant**: functions only. `_request_gate` and `session_bundle` are
  the 0204 / 0175 text with one question added. Every change of place, lock or radius goes to the audit trail by a trigger, whichever
  door it came through, and raises an alert while a lock is on. **Apply both before the code**: the screens select `resumed_at`.
- Cost with no lock anywhere: one look at a partial index. Staging, 60 reads each: 15.5 ms off, 15.4 ms on.

## 2026-12-27 — 0257, the waiter and kitchen cards

- New tables `dish_times`, `dish_times_day`: RLS, read by the property, no write grant. `learn_dish_times()` and `guest_usual(phone)` check module and add-on.
- `orders_floor()` = 0249 and `kitchen_board()` = 0216, each with one more key, `next`. **The next change to either starts from 0257.**
- The card's reads live in `floor_next()` / `board_next()`, not in the boards' own text: written inside, they were *planned* on every open even with the switch
  off (+3 ms). They are SECURITY DEFINER so the property is asked for once, not once per table; every read is held to that id. Inside the database, off / on:
  floor 0.24 / 0.57 ms, board 0.29 / 0.82 ms.
- Additive: the old screens ignore `next`, so the migration goes first.

## 2026-12-28 — 0258 owner alert, 0259 Live

- 0258: `alert_limits` (read by the owner and managers; written only by `alert_limits_set`, the owner), `security_alerts.told_at`, the trigger
  `zz_owner_alert` on `audit_events` (only the seven actions it watches), `owner_alerts_claim(rid)` — service role alone.
- 0259: `autopilot` and `day_shape` (no grants: only the functions touch them), `jobs.ref` (unique per property) and source `auto`,
  `_job_who()` re-created (one line), `live_board`, `ready_send`, `live_undo`, `autopilot_set`, `autopilot_tick`. **The next change to `_job_who` starts from 0259.**
- [live.md](live.md)

## 2026-12-31 — 0260 session check, 0261 desk money, 0262 who may read bills and guests

- **0262:** `bills`, `payments`, `credit_notes`, `invoices`, `customers`, `bookings`, `guests`, `booking_charges` had one read rule, "your
  property", so a cleaner's own login could read them all through the API. Each now has a restrictive SELECT policy that asks
  for the section showing it (`_opens(text[])` = `effective_modules` overlaps). Order takers see unpaid and two-day-old bills; room
  care and order taking see the stays of now and their guests. **A new screen that reads one of these tables directly must have its
  section in that table's policy**, or it shows an empty list.
- `profiles` is still read by the whole property (names are on many screens); its phone and email columns are closed since 0264 (below).
- 0260 / 0261: [auth-and-session.md](auth-and-session.md), [dashboard.md](dashboard.md). **The next change to `session_bundle` and `_work_open`
  starts from 0260, to `dashboard_figures` from 0261.** 0260 goes in after its code is live.

## 2027-01-01 — 0263, 0264: a colleague's phone and email come from `staff_contacts()`, not from the table

- `profiles` has one read rule, "your property" (names are on many screens), so any login — a gardener's — read every colleague's
  phone, emails and emergency contact through the API. **0264** takes those six columns (`email`, `phone`, `contact_email`,
  `contact_verified_at`, `emergency_name`, `emergency_phone`) off the table for people; **0263** `staff_contacts()` gives them back:
  your own row whole; the team's phones and emails to the owner, managers and whoever has the Staff screen; riders' phones to Online
  orders and Connections. Nobody reads another person's emergency contact.
- **A query that names a closed column is refused whole (42501), and so is `select *` on profiles.** Use `lib/staffContacts.ts`; its test
  reads the source and fails on a slip. **A new column on `profiles` is closed until it is granted** (the line is in 0264).
- The app calls it with **GET** (`{ get: true }`). 0201's gate takes every POST for a write, so with an ended plan a POST was refused and the
  password screen lost its "code goes to" address.
- `staff_contacts` is on `_work_open`'s list: My profile and the password screen open off duty too. The next change to `_work_open`
  starts from 0263. Order: 0263, then the code, then 0264.

## 2027-01-02 — 0267: team tests (`qa_rounds`, `qa_testers`, `qa_results`, bucket `qa-shots`)
Read by the master only, written by no one directly: the master's `qa_*` functions ask `is_master()`, the tester's (`qa_open`, `qa_save`,
`qa_shot_slot`) are the service role's alone. Additive; nothing else reads them. [admin-and-membership.md](admin-and-membership.md)
