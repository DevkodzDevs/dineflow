import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VISITOR_KINDS, visitorHash } from "./visitorHash";

describe("visitorHash (launch list B3b, 0231)", () => {
  it("is a 64-hex fingerprint that does not contain the address", () => {
    const h = visitorHash("203.0.113.7", "k", "2026-12-17");
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toContain("203");
  });
  it("is the same for one address on one day, and changes with the day, the address and the key", () => {
    const a = visitorHash("203.0.113.7", "k", "2026-12-17");
    expect(visitorHash(" 203.0.113.7 ", "k", "2026-12-17")).toBe(a);
    expect(visitorHash("203.0.113.7", "k", "2026-12-18")).not.toBe(a);
    expect(visitorHash("203.0.113.8", "k", "2026-12-17")).not.toBe(a);
    expect(visitorHash("203.0.113.7", "other", "2026-12-17")).not.toBe(a);
  });
  it("gives null with no address or no key, so the other limits still hold", () => {
    expect(visitorHash("", "k")).toBeNull();
    expect(visitorHash("  ", "k")).toBeNull();
    expect(visitorHash("203.0.113.7", "")).toBeNull();
  });
  it("knows exactly the kinds visitor_gate knows", () => {
    const sql = readFileSync(join(__dirname, "../../../supabase/migrations/0231_public_writes_by_visitor.sql"), "utf8");
    const kinds = [...sql.matchAll(/^\s*\('([a-z]+)',\s+\d+, interval/gm)].map((m) => m[1]).sort();
    expect(kinds).toEqual([...VISITOR_KINDS].sort());
  });
});
