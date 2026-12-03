import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/supabase/lazy", () => ({ getClient: async () => ({ rpc: async () => ({ data: null }) }) }));
// the suite runs in node: a page in front, and a device's storage
const store = new Map<string, string>();
vi.stubGlobal("document", { visibilityState: "visible" });
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
import { BUZZ } from "./buzz";
import { KINDS, STATIONS, loadPrefs } from "./notify";
import { bumpChat, isChatOpen, isTopThree, preview, setChatUnread, setOpenChat } from "./chat";

describe("Chat (0213)", () => {
  it("only the top three levels announce — the database's role_rank ≥ 60", () => {
    expect(["owner", "manager", "supervisor"].every(isTopThree)).toBe(true);
    expect(["supervisor_2", "employee", "waiter", "chef", "cashier", "store", "frontdesk", "housekeeping", "", null].some(isTopThree)).toBe(false);
  });
  it("a preview is one line, cut with an ellipsis", () => {
    expect(preview("Table 4\n  wants   chutney")).toBe("Table 4 wants chutney");
    expect(preview("x".repeat(200), 10)).toBe(`${"x".repeat(9)}…`);
  });
  it("the count: a live message adds one, the screen sets it exactly, never below 0", () => {
    setChatUnread({ dm: 0, announce: 0 });
    bumpChat("dm"); bumpChat("dm"); bumpChat("announce");
    let seen = { dm: -1, announce: -1 };
    setChatUnread((s) => { seen = s; return s; });
    expect(seen).toEqual({ dm: 2, announce: 1 });
    setChatUnread({ dm: -3, announce: 0 });
    setChatUnread((s) => { seen = s; return s; });
    expect(seen).toEqual({ dm: 0, announce: 0 });
  });
  it("a conversation in front of the reader does not ring", () => {
    setOpenChat("p1");
    expect(isChatOpen("p1")).toBe(true);
    expect(isChatOpen("p2")).toBe(false);
    setOpenChat(null);
    expect(isChatOpen("p1")).toBe(false);
  });
  it("the bell knows both kinds, every station hears announcements, only the kitchen screen skips messages", () => {
    expect(KINDS.filter((k) => k.kind === "chat" || k.kind === "announce").map((k) => k.href)).toEqual(["/chat", "/chat"]);
    for (const s of STATIONS) {
      expect(s.kinds.announce, s.id).toBe(true);
      expect(s.kinds.chat, s.id).toBe(s.id !== "kitchen");
    }
    // a device that saved its choices before 0213 hears both too (the kitchen screen: announcements only)
    localStorage.setItem("df-notify", JSON.stringify({ on: true, station: "till", tone: "chime", volume: 80, system: false, kinds: { ready: true } }));
    const p = loadPrefs("restaurant", "waiter", null);
    expect([p.kinds.chat, p.kinds.announce]).toEqual([true, true]);
    localStorage.removeItem("df-notify");
  });
  it("a message buzzes twice, an announcement three long times", () => {
    expect(BUZZ.message.filter((_, i) => i % 2 === 0)).toHaveLength(2);
    expect(BUZZ.announce.filter((_, i) => i % 2 === 0)).toHaveLength(3);
    expect(Math.min(...BUZZ.announce.filter((_, i) => i % 2 === 0))).toBeGreaterThan(Math.max(...BUZZ.message));
  });
});
