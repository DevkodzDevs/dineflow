import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const ran: string[] = [];
vi.mock("./run", () => ({ run: async (c: { k: string }) => { ran.push(c.k); return { say: "yes", en: "yes", tone: "ok" }; } }));
vi.mock("./ai", () => ({ aiPick: async () => { ran.push("ai"); return { k: "help" }; } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/auth", () => ({ featureOn: () => true }));
vi.mock("@/lib/assist/data", () => ({ modulesOf: () => [] }));
vi.mock("./may", () => ({ mayOpen: () => ["/orders"] }));
import { answerAhead } from "./answer";

describe("the answer that comes back with the words heard (2026-12-25)", () => {
  const who = (id: string) => ({ profile: { id, role: "owner" }, restaurant: { id: "r" }, features: {} }) as never;
  it("only for what reads: nothing is written and the model is not asked before the page wants it", async () => {
    expect(await answerAhead(who("a"), "is bill 23 paid", "en", "/orders")).toMatchObject({ say: "yes", cmd: "bill", lang: "en" });
    expect(await answerAhead(who("a"), "join table 4 and 5", "en", "/orders")).toBeNull();
    expect(await answerAhead(who("a"), "create 5 tables on the terrace", "en", "/orders")).toBeNull();
    expect(await answerAhead(who("a"), "write a poem about dosa", "en", "/orders")).toBeNull();
    expect(await answerAhead(who("a"), "", "en", "/orders")).toBeNull();
    expect(ran).toEqual(["bill"]);
  });
  it("counts towards the same 40 asks in 10 minutes", async () => {
    let got = 0; for (let i = 0; i < 45; i++) if (await answerAhead(who("b"), "is bill 23 paid", "auto", "")) got++;
    expect(got).toBe(40);
  });
});
