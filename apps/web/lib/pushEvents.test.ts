import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); } }));
import { hears, hrefOf, pushClip, ttlFor, later } from "./pushEvents";

const prop = (property_type: string, enabled_modules: string[] | null = null) => ({ property_type, enabled_modules });
const person = (role: string, extra: Record<string, unknown> = {}) => ({ id: role, role, department: null, position: null, allowed_modules: null, is_active: true, ...extra });

describe("push — who hears what (the bell's own rules, on the server) (2026-12-17)", () => {
  it("the owner and managers hear a security alert; nobody else, whatever their sections", () => {
    expect(hears("security", person("owner"), prop("restaurant"))).toBe(true);
    expect(hears("security", person("manager"), prop("restaurant"))).toBe(true);
    for (const r of ["supervisor", "cashier", "waiter", "chef", "frontdesk"]) expect(hears("security", person(r), prop("restaurant"))).toBe(false);
  });
  it("a person who is switched off hears nothing", () => {
    expect(hears("online", person("owner", { is_active: false }), prop("restaurant"))).toBe(false);
  });
  it("online orders go to whoever holds Online orders; a cook without that section hears none", () => {
    expect(hears("online", person("owner"), prop("restaurant"))).toBe(true);
    expect(hears("online", person("chef"), prop("restaurant"))).toBe(false);
  });
  it("room bookings go to the front desk side of a hotel, and nobody in a restaurant (no Front desk there)", () => {
    expect(hears("booking", person("owner"), prop("resort"))).toBe(true);
    expect(hears("booking", person("frontdesk"), prop("resort"))).toBe(true);
    expect(hears("booking", person("owner"), prop("restaurant"))).toBe(false);
  });
  it("a section the owner switched off for the property is not offered, even to the owner", () => {
    expect(hears("online", person("owner"), prop("restaurant", ["dashboard", "orders"]))).toBe(false);
  });
  it("a section taken away from one person is not pushed to them", () => {
    expect(hears("reservation", person("owner"), prop("restaurant"))).toBe(true);
    expect(hears("reservation", person("cashier", { allowed_modules: ["orders", "billing"] }), prop("restaurant"))).toBe(false);
  });
});

describe("push — what a line says", () => {
  it("each kind opens the bell's own screen", () => {
    expect(hrefOf("online")).toBe("/online-orders");
    expect(hrefOf("reservation")).toBe("/reservations");
    expect(hrefOf("booking")).toBe("/frontdesk");
    expect(hrefOf("security")).toBe("/security");
    expect(hrefOf("call")).toBe("/orders");
  });
  it("text is trimmed to one tidy line and cut with an ellipsis", () => {
    expect(pushClip("  a\n\n b\t c ", 20)).toBe("a b c");
    const cut = pushClip("x".repeat(300), 140);
    expect(cut).toHaveLength(140);
    expect(cut.endsWith("…")).toBe(true);
  });
  it("a security alert stays worth sending for six hours, a chat line for one, a test for five minutes", () => {
    expect(ttlFor("security")).toBe(6 * 3600);
    expect(ttlFor("chat")).toBe(3600);
    expect(ttlFor("test")).toBe(300);
  });
  it("a push run outside a request still runs and a failure inside it never escapes", async () => {
    let ran = false;
    later(async () => { ran = true; throw new Error("boom"); });
    await new Promise((r) => setTimeout(r, 10));
    expect(ran).toBe(true);
  });
});
