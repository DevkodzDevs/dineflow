import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ rows: [] as unknown[], owners: [] as unknown[], woken: 0, deliver: vi.fn(), send: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ serviceRoleConfigured: () => true, adminClient: () => ({ rpc: async () => ({ data: h.rows }), from: () => { const q = { select: () => q, eq: () => q, then: (r: (v: unknown) => void) => r({ data: h.owners }) }; return q; } }) }));
vi.mock("@/lib/pushEvents", () => ({ later: (f: () => unknown) => f(), pushClip: (s: string, n: number) => s.slice(0, n), recipients: async () => ["own", "mgr"], deliver: h.deliver }));
vi.mock("@/lib/email", () => ({ emailConfigured: () => true, sendNotice: h.send }));
import { tellOwner, noticeOf, underline, MAILS_A_DAY, type Told } from "./ownerAlert";

const row = (id: number, o: Partial<Told> = {}): Told => ({ id, restaurant_id: "r", kind: "own_void", severity: "high", title: `Bill ${id} cancelled · ₹1,850`, detail: { by: "Ravi", reason: "wrong table" }, at: "2026-12-28T16:10:00Z", property: "Blue Leaf", mails: 1, ...o });
const owner = { id: "own", contact_email: "o@example.com", contact_verified_at: "2026-01-01" };
beforeEach(() => { h.rows = [row(1)]; h.owners = [owner]; h.deliver.mockReset(); h.deliver.mockResolvedValue({ devices: 0, woken: 0 }); h.send.mockClear(); });

describe("the owner alert", () => {
  it("says who, why and when, in Indian time", () => { expect(underline(row(1))).toBe("By Ravi · wrong table · 9:40 pm"); expect(noticeOf([row(1)]).subject).toBe("Bill 1 cancelled · ₹1,850 — Blue Leaf"); expect(noticeOf([row(1), row(2)]).subject).toBe("2 things to look at — Blue Leaf"); });
  it("a phone that rang needs no email", async () => { h.deliver.mockResolvedValue({ devices: 1, woken: 1 }); await tellOwner("r"); expect(h.deliver).toHaveBeenCalledTimes(2); expect(h.send).not.toHaveBeenCalled(); });
  it("no phone: one email for all of it, to the confirmed address", async () => { h.rows = [row(1), row(2)]; expect(await tellOwner("r")).toEqual({ claimed: 2, woken: 0, mailed: 1 }); expect(h.send).toHaveBeenCalledTimes(1); });
  it("an address nobody confirmed gets no money figures", async () => { h.owners = [{ ...owner, contact_verified_at: null }]; expect((await tellOwner("r")).mailed).toBe(0); });
  it("stops emailing past the day's limit", async () => { h.rows = [row(1, { mails: MAILS_A_DAY + 1 })]; expect((await tellOwner("r")).mailed).toBe(0); });
  it("nothing to say: nothing is read or sent", async () => { h.rows = []; expect(await tellOwner("r")).toEqual({ claimed: 0, woken: 0, mailed: 0 }); expect(h.deliver).not.toHaveBeenCalled(); });
});
