import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { staffContacts, withContacts, type Contact } from "./staffContacts";

const c = (id: string, phone: string): Contact => ({ id, email: null, phone, contact_email: null, contact_verified_at: null, emergency_name: null, emergency_phone: null });

describe("staff contacts (0263, 0264)", () => {
  it("puts a known phone on its own person and null on the rest", () => {
    const out = withContacts([{ id: "a", full_name: "A" }, { id: "b", full_name: "B" }], new Map([["a", c("a", "1")]]), ["phone"]);
    expect(out).toEqual([{ id: "a", full_name: "A", phone: "1" }, { id: "b", full_name: "B", phone: null }]);   // and no other column
    expect(withContacts(null, new Map(), ["phone"])).toEqual([]);
  });

  it("asks with GET: a property whose plan has ended may only read", async () => {
    const asked: unknown[][] = [];
    await staffContacts({ rpc: (...a: unknown[]) => { asked.push(a); return Promise.resolve({ data: [], error: null }); } } as never);
    expect(asked).toEqual([["staff_contacts", undefined, { get: true }]]);
  });

  it("no screen asks the profiles table for a closed column: the database refuses the whole query", () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f) && !/\.test\./.test(f)) files.push(p); } };
    ["app", "lib", "components"].forEach(walk);
    const bad = files.filter((f) => !f.endsWith("ownerAlert.ts")) // the server's own key, not a person's
      .filter((f) => [...readFileSync(f, "utf8").matchAll(/from\("profiles"\)\s*\.select\(([^)]*)\)/g)].some((m) => /\b(email|phone|contact_email|contact_verified_at|emergency_name|emergency_phone)\b|\*/.test(m[1])));
    expect(bad).toEqual([]);
  }, 20000);
});
