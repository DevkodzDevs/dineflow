// B15 — the concurrent-load test (docs/launch.md). STAGING ONLY: it refuses the live project and has no switch to allow it.
//
// The question (the owner, 2026-12-02): will DineFlow hold 20–25 Geetham-size restaurants at a peak hour, with no lag or hang?
// Each run makes R throwaway restaurants (create_demo_sandbox), opens D "devices" per restaurant (one realtime socket each,
// listening the way the Orders screen does — filtered to its own restaurant_id, lib/liveScope.ts), and runs a peak hour:
// order → more dishes → kitchen ready → bill → paid, through the same RPCs as the till, as the property's own signed-in owner.
// Every live event makes its device re-read the screen's data at most every 2 s (as useLive's calmRefresher does).
//
// It measures, in numbers: each step's time (p50/p95/max) and errors; realtime delivery (each order reaching every device of
// its restaurant), its delay, and LEAKS (a device hearing another restaurant's row — must be 0); and the devices' re-reads.
// It deletes every restaurant and login it made, by id, in `finally` (and on Ctrl-C).
//
//   node scripts/loadtest.mjs                         25 restaurants × 10 devices, 10 minutes, 4 orders/min per restaurant
//   node scripts/loadtest.mjs --restaurants 3 --devices 2 --minutes 1      a smoke run first
//   options: --restaurants N  --devices N  --minutes N  --rate ordersPerMinutePerRestaurant  --out result.json
//
// Needs: DATABASE_URL (staging; or .dineflow.env at the repo root) for setup and clean-up, and the STAGING project's
// NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (env, or apps/web/.env.local). Never run two heavy runs at once.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const postgres = createRequire(join(ROOT, "packages/db/package.json"))("postgres");
const { createClient } = createRequire(join(ROOT, "apps/web/package.json"))("@supabase/supabase-js");

const LIVE_REF = "saffvrkseoakalgxnbgg";   // the production project (scripts/migrate.mjs)
const readEnv = (file) => { try { for (const line of readFileSync(file, "utf8").split(/\r?\n/)) { if (!line.includes("=") || line.startsWith("#")) continue; const i = line.indexOf("="); const k = line.slice(0, i).trim(); if (!(k in process.env)) process.env[k] = line.slice(i + 1).trim().replace(/^["']|["']$/g, ""); } } catch { /* absent */ } };
readEnv(join(ROOT, ".dineflow.env")); readEnv(join(ROOT, "apps/web/.env.local"));

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const R = Number(arg("restaurants", 25)), D = Number(arg("devices", 10)), MINUTES = Number(arg("minutes", 10)), RATE = Number(arg("rate", 4));
const OUT = arg("out", null);

const dbUrl = process.env.DATABASE_URL, apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!dbUrl || !apiUrl || !anon) { console.error("✖ Needs DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (staging)."); process.exit(1); }
const dbRef = (dbUrl.match(/postgres\.([a-z0-9]{20})[:@]/) || dbUrl.match(/db\.([a-z0-9]{20})\.supabase\.co/) || [])[1] ?? null;
const apiRef = (apiUrl.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/) || [])[1] ?? null;
if (dbRef === LIVE_REF || apiRef === LIVE_REF || dbUrl.includes(LIVE_REF) || apiUrl.includes(LIVE_REF)) {
  console.error("✖ This is the LIVE database. The load test runs on staging only (CLAUDE.md rule 2) — there is no override."); process.exit(1);
}
if (dbRef && apiRef && dbRef !== apiRef) { console.error(`✖ DATABASE_URL (${dbRef}) and the API (${apiRef}) are different projects.`); process.exit(1); }
console.log(`Target: Supabase project ${apiRef ?? apiUrl} · ${R} restaurants × ${D} devices · ${MINUTES} min · ${RATE} orders/min each`);

// ---- numbers ---------------------------------------------------------------------------------------------------------
const times = {}, errors = {}, firstErr = {};
const took = (op, ms) => (times[op] ??= []).push(ms);
const fail = (op, msg) => { errors[op] = (errors[op] ?? 0) + 1; firstErr[op] ??= String(msg).slice(0, 160); };
async function timed(op, fn) {
  const t = performance.now();
  try { const r = await fn(); if (r?.error) { fail(op, r.error.message ?? r.error); return null; } took(op, performance.now() - t); return r?.data ?? r ?? true; }
  catch (e) { fail(op, e.message ?? e); return null; }
}
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; };
const rt = { expected: 0, delivered: 0, leaks: 0, delays: [], joinFailed: 0 };
const sent = new Map();   // order id → when its place_order was sent (for the delivery delay)

// ---- setup -----------------------------------------------------------------------------------------------------------
const sql = postgres(dbUrl, { max: 3, prepare: false });
const made = [];          // restaurant ids this run created — the only rows clean-up touches
const clients = [];       // every supabase client (for removeAllChannels)
let stopping = false;

async function cleanup() {
  for (const c of clients) { try { await c.removeAllChannels(); } catch { /* gone */ } }
  if (!made.length) return;
  try {
    await sql`delete from auth.users where id in (select id from public.profiles where restaurant_id = any(${made}::uuid[]))`;
    const gone = await sql`delete from public.restaurants where id = any(${made}::uuid[]) returning id`;
    console.log(`put back: ${gone.length} of ${made.length} test restaurants and their logins deleted, by id`);
  } catch (e) { console.error(`✖ clean-up failed — delete these restaurant ids by hand: ${made.join(", ")}\n  ${e.message}`); }
}
process.on("SIGINT", async () => { if (stopping) return; stopping = true; console.log("\nstopping — cleaning up"); await cleanup(); await sql.end(); process.exit(130); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

async function makeRestaurant() {
  const [{ r }] = await sql`select public.create_demo_sandbox('restaurant') as r`;
  made.push(r.id);
  // staging only: the whole menu, and step past the 10-demos-an-hour guard so 25 can be made in one go
  await sql`update public.restaurants set enabled_modules = null, created_at = now() - interval '2 hours' where id = ${r.id}`;
  const dishes = (await sql`select id from public.menu_items where restaurant_id = ${r.id} and is_available`).map((x) => x.id);
  const tables = (await sql`select id from public.dining_tables where restaurant_id = ${r.id}`).map((x) => x.id);
  const auth = createClient(apiUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.signInWithPassword({ email: r.login_email, password: r.password });
  if (error) throw new Error(`sign-in for a test restaurant failed: ${error.message}`);
  const token = data.session.access_token;
  const as = () => { const c = createClient(apiUrl, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } }); c.realtime.setAuth(token); clients.push(c); return c; };
  return { id: r.id, dishes, tables, freeTables: [...tables], till: as(), as };
}

// a device: the Orders screen — its tables, filtered to this restaurant, and a calm re-read on each event
function openDevice(rest, n) {
  const c = rest.as();
  let last = 0, queued = false;
  const reread = async () => {
    queued = false; last = Date.now();
    await timed("screen re-read", () => Promise.all([
      c.from("orders").select("id, order_no, status, table_id, order_items(qty, name_snapshot, status)").eq("status", "open").limit(60),
      c.from("dining_tables").select("id, name, status"),
      c.from("kots").select("id, status, created_at").in("status", ["pending", "preparing"]).limit(60),
    ]).then((rs) => rs.find((x) => x.error) ?? { data: true }));
  };
  const bump = (payload) => {
    const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
    if (row?.restaurant_id && row.restaurant_id !== rest.id) rt.leaks++;
    if (payload.table === "orders" && payload.eventType === "INSERT" && row?.restaurant_id === rest.id) {
      rt.delivered++; const t = sent.get(row.id); if (t) rt.delays.push(Date.now() - t);
    }
    if (queued) return; queued = true;
    setTimeout(reread, Math.max(400, 2000 - (Date.now() - last)));
  };
  const ch = c.channel(`load-${rest.id}-${n}`);
  for (const table of ["orders", "order_items", "kots", "bills", "dining_tables"]) ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${rest.id}` }, bump);
  return new Promise((done) => {
    const t = setTimeout(() => { rt.joinFailed++; done(); }, 20000);
    ch.subscribe((status) => { if (status === "SUBSCRIBED") { clearTimeout(t); done(); } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(t); rt.joinFailed++; done(); } });
  });
}

// one table's visit, compressed: order, more dishes, kitchen ready, bill, paid
async function visit(rest) {
  const c = rest.till;
  const table = rest.freeTables.shift() ?? null;
  const items = Array.from({ length: 2 + Math.floor(Math.random() * 3) }, () => ({ menu_item_id: pick(rest.dishes), qty: 1 + Math.floor(Math.random() * 2) }));
  const t0 = Date.now();
  const oid = await timed("place order", async () => {
    const r = await c.rpc("place_order", { p_type: table ? "dine_in" : "takeaway", p_table_id: table, p_items: items, p_customer: {}, p_note: null });
    if (!r.error) { sent.set(r.data, t0); rt.expected += D; }
    return r;
  });
  try {
    if (!oid) return;
    await sleep(15000);
    await timed("add dishes", () => c.rpc("order_add_items", { p_order_id: oid, p_items: [{ menu_item_id: pick(rest.dishes), qty: 1 }], p_note: null }));
    await sleep(15000);
    const kots = await timed("read tickets", () => c.from("kots").select("id").eq("order_id", oid));
    for (const k of kots ?? []) await timed("kitchen ready", () => c.from("order_items").update({ status: "ready" }).eq("kot_id", k.id).neq("status", "cancelled"));
    await sleep(15000);
    const bid = await timed("generate bill", () => c.rpc("generate_bill", { p_order_id: oid }));
    if (!bid) return;
    const bill = await timed("read bill", () => c.from("bills").select("total").eq("id", bid).single());
    if (bill) await timed("settle bill", () => c.rpc("settle_bill", { p_bill_id: bid, p_payments: [{ method: "cash", amount: Number(bill.total) }] }));
  } finally { if (table) rest.freeTables.push(table); }
}

// ---- run -------------------------------------------------------------------------------------------------------------
let rests = [];
try {
  console.log(`setting up ${R} restaurants…`);
  for (let i = 0; i < R; i++) { rests.push(await makeRestaurant()); process.stdout.write("."); }
  console.log(`\nopening ${R * D} devices…`);
  for (const rest of rests) await Promise.all(Array.from({ length: D }, (_, n) => openDevice(rest, n)));
  console.log(`devices joined: ${R * D - rt.joinFailed} of ${R * D}`);

  console.log(`peak hour for ${MINUTES} min…`);
  const until = Date.now() + MINUTES * 60_000, visits = [];
  await Promise.all(rests.map(async (rest) => {
    await sleep(Math.random() * 5000);
    while (Date.now() < until && !stopping) { visits.push(visit(rest)); await sleep((60_000 / RATE) * (0.5 + Math.random())); }
  }));
  await Promise.all(visits);
  await sleep(5000);   // the last events' delivery
} catch (e) {
  console.error(`✖ ${e.message}`);
} finally {
  // ---- report --------------------------------------------------------------------------------------------------------
  const ops = [...new Set([...Object.keys(times), ...Object.keys(errors)])];
  const row = (op) => { const a = times[op] ?? []; return { op, n: a.length, p50: Math.round(pct(a, 50) ?? 0), p95: Math.round(pct(a, 95) ?? 0), max: Math.round(a.length ? Math.max(...a) : 0), errors: errors[op] ?? 0, firstError: firstErr[op] ?? null }; };
  const result = {
    at: new Date().toISOString(), project: apiRef, restaurants: R, devices: D, minutes: MINUTES, rate: RATE,
    steps: ops.map(row),
    realtime: { devicesJoined: R * D - rt.joinFailed, of: R * D, expected: rt.expected, delivered: rt.delivered,
      deliveredPct: rt.expected ? Math.round(1000 * rt.delivered / rt.expected) / 10 : null,
      delayP50: Math.round(pct(rt.delays, 50) ?? 0), delayP95: Math.round(pct(rt.delays, 95) ?? 0), leaks: rt.leaks },
  };
  console.log("\nstep                 n      p50 ms  p95 ms  max ms  errors");
  for (const s of result.steps) console.log(`${s.op.padEnd(20)} ${String(s.n).padStart(6)} ${String(s.p50).padStart(8)} ${String(s.p95).padStart(7)} ${String(s.max).padStart(7)} ${String(s.errors).padStart(7)}${s.firstError ? `  (${s.firstError})` : ""}`);
  const r = result.realtime;
  console.log(`\nrealtime: devices ${r.devicesJoined}/${r.of} · orders delivered ${r.delivered}/${r.expected} (${r.deliveredPct}%) · delay p50 ${r.delayP50} ms, p95 ${r.delayP95} ms · leaks ${r.leaks} (must be 0)`);
  if (OUT) { writeFileSync(OUT, JSON.stringify(result, null, 2)); console.log(`written: ${OUT}`); }
  if (!stopping) { await cleanup(); await sql.end(); }
}
