/**
 * 0240 (2026-12-17) — three more writes kept on the device: a badge punch, a table booking (taken, seated, done, did not come,
 * cancelled) and a room move. As outbox.test.ts: the real outbox over the stand-in IndexedDB, only the network call at the
 * bottom replaced. Each job reaches its own database call with the client id it was made with and the moment it was done; the
 * new refusals are held for a person at once; a second change to the same booking or stay waits for the first, and a check-in
 * waits for that stay's room move. Then the screens' helpers: online they send the client id they would have queued, a send
 * with no answer is kept with that same id (sent again = landed once), and offline they keep the write with its time.
 *
 * 0243 adds a restaurant order posted to a room: it waits for that stay's check-in, a check-out waits for it, and a refusal is
 * held for a person — never dropped as "already done", since "already settled" means the order went somewhere else.
 *
 * The tests run in order: the app goes offline part way (a send that gets no answer), as it does on a device.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job, JobKind } from "./db";

const rpc = vi.fn();
vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc: (...a: unknown[]) => rpc(...a), from: () => ({}) }) }));
/* the screens' own server actions — what the helpers send when the line is up */
const punch = vi.fn(), punchStaff = vi.fn(), punchCode = vi.fn(), addWalkIn = vi.fn(), setReservation = vi.fn(), moveRoom = vi.fn(), postOrderToRoom = vi.fn();
vi.mock("@/app/(app)/scan/actions", () => ({ punch: (...a: unknown[]) => punch(...a), punchStaff: (...a: unknown[]) => punchStaff(...a) }));
vi.mock("@/app/(app)/labour/actions", () => ({ punchCode: (...a: unknown[]) => punchCode(...a) }));
vi.mock("@/app/(app)/reservations/actions", () => ({ addWalkIn: (...a: unknown[]) => addWalkIn(...a), setReservation: (...a: unknown[]) => setReservation(...a) }));
vi.mock("@/app/(app)/frontdesk/actions", () => ({ moveRoom: (...a: unknown[]) => moveRoom(...a), postOrderToRoom: (...a: unknown[]) => postOrderToRoom(...a), checkIn: vi.fn(), checkOut: vi.fn(), addCharge: vi.fn(), createBooking: vi.fn() }));

const { flush, discardJob, isOnline } = await import("./sync");
const { allJobs, delJob, putJob } = await import("./db");
const { badgeOf, punchAnywhere, punchWords } = await import("./attend");
const { addReservationAnywhere, setReservationAnywhere } = await import("./reserve");
const { moveRoomAnywhere, postToRoomAnywhere } = await import("./desk");

const clear = async () => { for (const j of await allJobs()) await delJob(j.id); };
const only = async () => { const j = await allJobs(); expect(j).toHaveLength(1); return j[0]; };
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const sent = () => rpc.mock.calls.map((c) => c[0]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const T = Date.now() - 60_000, AT = new Date(T).toISOString();
const seed = async (kind: JobKind, args: Record<string, unknown>, at = T, id = crypto.randomUUID()): Promise<Job> => {
  const job: Job = { id, kind, args, at, tries: 0, label: `${kind} job` }; await putJob(job); return job;
};

beforeEach(async () => { await tick(20); await clear(); for (const f of [rpc, punch, punchStaff, punchCode, addWalkIn, setReservation, moveRoom, postOrderToRoom]) f.mockReset(); });

describe("each new write reaches its own call (0240)", () => {
  it("with the client id it was made with and the moment it was done", async () => {
    rpc.mockResolvedValue({ error: null });
    await seed("punch", { code: "L0007", client_id: "c1", at: AT }, T);
    await seed("staff_punch", { code: "ST12", client_id: "c2", at: AT }, T + 1);
    await seed("reservation_add", { name: "Asha", phone: "9876543210", date: "2026-12-18", time: "19:30", party: 4, note: null, table: "t1", stay: null, client_id: "c3", at: AT }, T + 2);
    await seed("reservation_set", { id: "r1", status: "seated", table: "t2", client_id: "c4", at: AT }, T + 3);
    await seed("booking_move", { booking_id: "b1", room_id: "rm2", client_id: "c5", at: AT }, T + 4);
    await flush();
    expect(rpc.mock.calls).toEqual([
      ["labour_punch", { p_code: "L0007", p_client_id: "c1", p_at: AT }],
      ["staff_punch_code", { p_code: "ST12", p_client_id: "c2", p_at: AT }],
      ["reservation_add", { p_name: "Asha", p_phone: "9876543210", p_date: "2026-12-18", p_time: "19:30", p_party: 4, p_note: null, p_table: "t1", p_stay: null, p_client_id: "c3", p_at: AT }],
      ["reservation_set", { p_id: "r1", p_status: "seated", p_table: "t2", p_client_id: "c4", p_at: AT }],
      ["booking_move_room", { p_booking: "b1", p_room: "rm2", p_client_id: "c5", p_at: AT }],
    ]);
    expect(await allJobs()).toHaveLength(0);
  });

  it("a badge punch queued before 0240 (no client id) is sent as it always was", async () => {
    rpc.mockResolvedValue({ error: null });
    await seed("punch", { code: "L0001" });
    await flush();
    expect(rpc.mock.calls).toEqual([["labour_punch", { p_code: "L0001" }]]);
  });
});

describe("a refusal from 0240's checks waits for a person at once (0240)", () => {
  it.each([
    "qr attendance is turned off for this property",
    "this punch is dated ahead of now — check the clock on the device that made it",
    "this punch is more than a day old — a manager marks that day by hand",
    "labour badge not found",
    "staff card not found",
    "Reservations is not open to you here",
    // T7: who may punch, move or seat — refused for this login now, so a person sees it, not six retries
    "Scan is not open to you here — a staff badge is punched there",
    "Scan and Labour are not open to you here — a labour badge is punched at one of them",
    "Front desk is not open to you here",
    "T4 is booked at 19:30 — pick another table or Auto",
    "say how many are coming",
    "give the guest's phone number",
    "Asha's booking was cancelled meanwhile — not seated",
    "Asha was seated meanwhile — the booking is not cancelled",
    "T4 already has #12 open — add to that order",
    "T4 is being cleaned — it can be seated once it is marked clean",
    "room 102 is booked for some of those nights",
    "room 104 is not free",
    "only a booking that has not checked in can change room",
  ])("\"%s\" is held, not retried blindly", async (message) => {
    rpc.mockResolvedValue({ error: { message } });
    await seed("reservation_set", { id: "r9", status: "seated", client_id: "c9", at: AT });
    await flush();
    const j = await only(); expect(j.held).toBe(true); expect(j.tries).toBe(0); expect(j.error).toBe(message);
  });
});

describe("0242: a queued check-in, check-out or booking by a login without Front desk waits for a person", () => {
  it.each([
    ["check_in", { booking_id: "b1", client_id: "i1", at: AT }, "check_in"],
    ["check_out", { booking_id: "b1", payments: [{ method: "cash", amount: 500 }], client_id: "o1", at: AT }, "check_out"],
    ["booking_new", { guest: { full_name: "Asha" }, room_id: "r1", check_in: "2026-12-18", check_out: "2026-12-19", adults: 2, children: 0, rate: 2000, advance: 0, source: "walk_in", notes: null, client_id: "n1", at: AT }, "create_booking"],
  ] as const)("%s refused with \"Front desk is not open to you here\" is held, sent once", async (kind, args, fn) => {
    rpc.mockResolvedValue({ error: { message: "Front desk is not open to you here", code: "42501" } });
    await seed(kind as JobKind, { ...args });
    await flush();
    const j = await only();
    expect(sent()).toEqual([fn]);
    expect(j.held).toBe(true); expect(j.tries).toBe(0); expect(j.error).toBe("Front desk is not open to you here");
  });
});

describe("one thing at a time, in the order it was done (0240)", () => {
  it("a check-in waits while that stay's room move has not gone", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "booking_move_room" ? { error: { message: "network down" } } : { error: null }));
    await seed("booking_move", { booking_id: "b1", room_id: "rm2", client_id: "m1", at: AT }, T);
    await seed("check_in", { booking_id: "b1", client_id: "i1", at: AT }, T + 1000);
    await flush();
    expect(sent()).toEqual(["booking_move_room"]);   // never checked in to the room they were being moved out of
    expect(await allJobs()).toHaveLength(2);
  });

  it("…and while the move is held for a person — but another stay's check-in goes", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "booking_move_room" ? { error: { message: "room 102 is booked for some of those nights" } } : { error: null }));
    const mv = await seed("booking_move", { booking_id: "b1", room_id: "rm2", client_id: "m1", at: AT }, T);
    await seed("check_in", { booking_id: "b1", client_id: "i1", at: AT }, T + 1000);
    await seed("check_in", { booking_id: "b2", client_id: "i2", at: AT }, T + 2000);
    await flush();
    expect(sent()).toEqual(["booking_move_room", "check_in"]);
    expect(rpc.mock.calls[1][1].p_booking_id).toBe("b2");
    const left = await allJobs();
    expect(left.find((j) => j.id === mv.id)!.held).toBe(true);
    const waiting = left.find((j) => j.kind === "check_in")!; expect(waiting.held).toBeFalsy(); expect(waiting.tries).toBe(0);

    // the person throws the refused move away: the check-in goes, into the room first booked
    rpc.mockReset(); rpc.mockResolvedValue({ error: null });
    await discardJob(mv.id); await tick(30);
    await flush();
    expect(await allJobs()).toHaveLength(0);
    expect(sent()).toContain("check_in");
  });

  it("once the move lands the check-in follows in the same pass", async () => {
    rpc.mockResolvedValue({ error: null });
    await seed("booking_move", { booking_id: "b1", room_id: "rm2", client_id: "m1", at: AT }, T);
    await seed("check_in", { booking_id: "b1", client_id: "i1", at: AT }, T + 1000);
    await flush();
    expect(sent()).toEqual(["booking_move_room", "check_in"]);
    expect(await allJobs()).toHaveLength(0);
  });

  it("a second change to the same table booking waits for the first; another booking's does not", async () => {
    rpc.mockImplementation(async (_fn: string, a: { p_id?: string; p_status?: string }) => (a.p_id === "r1" && a.p_status === "seated" ? { error: { message: "network down" } } : { error: null }));
    await seed("reservation_set", { id: "r1", status: "seated", table: "t1", client_id: "s1", at: AT }, T);
    await seed("reservation_set", { id: "r1", status: "completed", client_id: "s2", at: AT }, T + 1000);
    await seed("reservation_set", { id: "r2", status: "cancelled", client_id: "s3", at: AT }, T + 2000);
    await flush();
    expect(rpc.mock.calls.map((c) => [c[1].p_id, c[1].p_status])).toEqual([["r1", "seated"], ["r2", "cancelled"]]);   // never "done" before "seated"
    const left = (await allJobs()).sort((a, b) => a.at - b.at);
    expect(left.map((j) => [(j.args as { status: string }).status, j.tries])).toEqual([["seated", 1], ["completed", 0]]);
  });

  it("a second move of the same stay waits for the first", async () => {
    rpc.mockImplementation(async (_fn: string, a: { p_room?: string }) => (a.p_room === "rm2" ? { error: { message: "network down" } } : { error: null }));
    await seed("booking_move", { booking_id: "b1", room_id: "rm2", client_id: "m1", at: AT }, T);
    await seed("booking_move", { booking_id: "b1", room_id: "rm3", client_id: "m2", at: AT }, T + 1000);
    await flush();
    expect(rpc.mock.calls.map((c) => c[1].p_room)).toEqual(["rm2"]);
  });

  it("two changes made in the same millisecond never wait for each other", async () => {
    rpc.mockResolvedValue({ error: null });
    await seed("reservation_set", { id: "r1", status: "seated", client_id: "s1", at: AT }, T, "00000000-0000-4000-8000-00000000000a");
    await seed("reservation_set", { id: "r1", status: "completed", client_id: "s2", at: AT }, T, "00000000-0000-4000-8000-00000000000b");
    await flush();
    expect(rpc.mock.calls.map((c) => c[1].p_status)).toEqual(["seated", "completed"]);
    expect(await allJobs()).toHaveLength(0);
  });
});

describe("the badge reader (0240)", () => {
  it("reads a badge's QR — and nothing else, which needs the line to look up", () => {
    expect(badgeOf("df:lab:L0007")).toEqual({ kind: "labour", code: "L0007" });
    expect(badgeOf("  df:staff:ab12 ")).toEqual({ kind: "staff", code: "ab12" });
    expect(badgeOf("8901234567890")).toBeNull();                       // a product's barcode
    expect(badgeOf("df:room:5f3c")).toBeNull();                         // a room's tag
    expect(badgeOf("https://dineflow.cloud/pay/abc123")).toBeNull();    // a bill's QR
    expect(badgeOf("df:lab:")).toBeNull();
  });
  it("says in, out — with the hours only when the server gives them — and done", () => {
    expect(punchWords({ name: "Ravi", event: "in" })).toBe("Ravi · punched IN");
    expect(punchWords({ name: "Ravi", event: "out" })).toBe("Ravi · punched OUT");   // was "OUT · undefined h"
    expect(punchWords({ name: "Ravi", event: "out", hours: 7.25 })).toBe("Ravi · punched OUT · 7.25 h");
    expect(punchWords({ name: "Ravi", event: "done", hours: 8 })).toBe("Ravi · already done today");
  });
});

describe("0243: a restaurant order posted to a room, kept on the device", () => {
  it("reaches post_order_to_room with the order, the stay, the client id and the moment", async () => {
    rpc.mockResolvedValue({ error: null });
    await seed("room_post", { order_id: "o1", booking_id: "b1", client_id: "p1", at: AT });
    await flush();
    expect(rpc.mock.calls).toEqual([["post_order_to_room", { p_order_id: "o1", p_booking_id: "b1", p_client_id: "p1", p_at: AT }]]);
    expect(await allJobs()).toHaveLength(0);
  });

  it.each([
    "guest not checked in",
    "order not found or already settled",   // billed at the counter, or posted to another stay, meanwhile — a person sees it, not dropped
    "this order already has a bill — take payment or void it",
    "your role cannot charge an order to a room",
  ])("\"%s\" is held for a person, sent once", async (message) => {
    rpc.mockResolvedValue({ error: { message } });
    await seed("room_post", { order_id: "o1", booking_id: "b1", client_id: "p1", at: AT });
    await flush();
    const j = await only(); expect(sent()).toEqual(["post_order_to_room"]);
    expect(j.held).toBe(true); expect(j.tries).toBe(0); expect(j.error).toBe(message);
  });

  it("a check-out waits for that stay's posting held on the device — another stay's check-out goes", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "post_order_to_room" ? { error: { message: "guest not checked in" } } : { error: null }));
    await seed("room_post", { order_id: "o1", booking_id: "b1", client_id: "p1", at: AT }, T);
    await seed("check_out", { booking_id: "b1", payments: [], client_id: "o1", at: AT }, T + 1000);
    await seed("check_out", { booking_id: "b2", payments: [], client_id: "o2", at: AT }, T + 2000);
    await flush();
    expect(sent()).toEqual(["post_order_to_room", "check_out"]);
    expect(rpc.mock.calls[1][1].p_booking_id).toBe("b2");   // never an invoice made without the dinner on it
    const left = await allJobs(); expect(left.map((j) => j.kind).sort()).toEqual(["check_out", "room_post"]);
    expect(left.find((j) => j.kind === "check_out")!.held).toBeFalsy();
  });

  it("a posting waits for that stay's check-in made before it, and follows it in the same pass", async () => {
    rpc.mockImplementation(async (fn: string) => (fn === "check_in" ? { error: { message: "canceling statement due to statement timeout" } } : { error: null }));
    await seed("check_in", { booking_id: "b1", client_id: "i1", at: AT }, T);
    await seed("room_post", { order_id: "o1", booking_id: "b1", client_id: "p1", at: AT }, T + 1000);
    await flush();
    expect(sent()).toEqual(["check_in"]);
    expect(await allJobs()).toHaveLength(2);

    rpc.mockReset(); rpc.mockResolvedValue({ error: null });
    for (const j of await allJobs()) await putJob({ ...j, nextTry: undefined });   // the check-in's wait is over
    await flush();
    expect(sent()).toEqual(["check_in", "post_order_to_room"]);
    expect(await allJobs()).toHaveLength(0);
  });
});

describe("the screens' helpers: one client id, sent or kept (0240)", () => {
  it("online, a posting to a room sends the client id it would have queued (0243)", async () => {
    postOrderToRoom.mockResolvedValue({ ok: true });
    expect(await postToRoomAnywhere("o1", "b1", "Asha · order #12 to room 204")).toEqual({ ok: true });
    expect(postOrderToRoom).toHaveBeenCalledWith("o1", "b1", expect.stringMatching(UUID));
    expect(await allJobs()).toHaveLength(0);
  });

  it("online, a badge punch sends the client id it would have queued — by Scan's action, or Labour's own", async () => {
    punch.mockResolvedValue({ ok: true, name: "Ravi", event: "in" }); punchCode.mockResolvedValue({ ok: true, name: "Ravi", event: "out" }); punchStaff.mockResolvedValue({ ok: true, name: "Meena", event: "in" });
    expect(await punchAnywhere({ kind: "labour", code: "L0007" })).toMatchObject({ ok: true, event: "in" });
    expect(punch).toHaveBeenCalledWith("L0007", expect.stringMatching(UUID));
    await punchAnywhere({ kind: "labour", code: "L0007" }, "Ravi", "labour");
    expect(punchCode).toHaveBeenCalledWith("L0007", expect.stringMatching(UUID));
    await punchAnywhere({ kind: "staff", code: "ST12" });
    expect(punchStaff).toHaveBeenCalledWith("ST12", expect.stringMatching(UUID));
    expect(await allJobs()).toHaveLength(0);
  });

  it("a send that gets no answer is kept with that same client id — so it lands once", async () => {
    punchStaff.mockRejectedValue(new TypeError("Failed to fetch"));
    const before = Date.now();
    expect(await punchAnywhere({ kind: "staff", code: "ST12" }, "Meena")).toEqual({ ok: true, queued: true });
    const j = await only();
    expect(j).toMatchObject({ kind: "staff_punch", label: "Meena · punch", args: { code: "ST12", client_id: punchStaff.mock.calls[0][1] } });
    expect(Date.parse(j.args.at as string)).toBeGreaterThanOrEqual(before - 5);
    expect(isOnline()).toBe(false);   // the rest of this file runs with no line
  });

  it("offline: a table booking is kept as typed (trimmed), with the moment and the table's name to show", async () => {
    const r = await addReservationAnywhere({ name: " Asha ", phone: "9876543210", date: "2026-12-18", time: "19:30", party: 4, note: " window ", table: "t1" }, { tableName: "T4" });
    expect(r).toEqual({ ok: true, queued: true });
    expect(addWalkIn).not.toHaveBeenCalled();
    const j = await only();
    expect(j).toMatchObject({ kind: "reservation_add", label: "Table booking · Asha · 19:30", show: { tableName: "T4" },
      args: { name: "Asha", phone: "9876543210", date: "2026-12-18", time: "19:30", party: 4, note: "window", table: "t1", stay: null } });
    expect(j.args.client_id).toMatch(UUID); expect(Date.parse(j.args.at as string)).toBeLessThanOrEqual(Date.now());
  });

  it("offline: seated, cancelled and a room move are kept, each with its own client id", async () => {
    await setReservationAnywhere({ id: "r1", guest_name: "Asha" }, "seated", "t4");
    await setReservationAnywhere({ id: "r2", guest_name: "Kumar" }, "cancelled");
    await moveRoomAnywhere("b1", "rm2", "Arjun", "102");
    expect(setReservation).not.toHaveBeenCalled(); expect(moveRoom).not.toHaveBeenCalled();
    const jobs = await allJobs(); const by = (label: string) => jobs.find((j) => j.label === label)!;   // made in the same millisecond: found by label
    expect(jobs.map((j) => j.label).sort()).toEqual(["Arjun · move to room 102", "Asha · seated", "Kumar · cancelled"]);
    expect(by("Asha · seated")).toMatchObject({ kind: "reservation_set", args: { id: "r1", status: "seated", table: "t4" } });
    expect(by("Kumar · cancelled")).toMatchObject({ kind: "reservation_set", args: { id: "r2", status: "cancelled", table: null } });
    expect(by("Arjun · move to room 102")).toMatchObject({ kind: "booking_move", args: { booking_id: "b1", room_id: "rm2" }, show: { room: "102" } });
    expect(new Set(jobs.map((j) => j.args.client_id)).size).toBe(3);
  });

  it("offline: a posting to a room is kept with its order, stay, client id and moment (0243)", async () => {
    expect(await postToRoomAnywhere("o1", "b1", "Asha · order #12 to room 204")).toEqual({ ok: true, queued: true });
    expect(postOrderToRoom).not.toHaveBeenCalled();
    const j = await only();
    expect(j).toMatchObject({ kind: "room_post", label: "Asha · order #12 to room 204", args: { order_id: "o1", booking_id: "b1" } });
    expect(j.args.client_id).toMatch(UUID); expect(Date.parse(j.args.at as string)).toBeLessThanOrEqual(Date.now());
  });
});
