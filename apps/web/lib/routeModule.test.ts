import { describe, expect, it } from "vitest";
import { landingFor } from "@dineflow/shared";
import { gateFor, moduleOf, opensFor } from "./routeModule";

describe("routeModule", () => {
  it("names the module a path needs", () => {
    expect(moduleOf("/online-orders")).toBe("online-orders");
    expect(moduleOf("/frontdesk/48dd88cf")).toBe("frontdesk");
    expect(moduleOf("/tables")).toBe("orders");
    expect(moduleOf("/reports?tab=sales")).toBe("reports");
    expect(moduleOf("/membership")).toBeUndefined();
  });
  it("a demo restaurant's nine modules do not open Online orders, Room status or Staff", () => {
    const demo = ["dashboard", "orders", "menu", "billing", "kitchen", "reports", "inventory", "reservations", "pulse"];
    expect(opensFor(demo, "/online-orders")).toBe(false);
    expect(opensFor(demo, "/housekeeping")).toBe(false);
    expect(opensFor(demo, "/staff")).toBe(false);
    expect(opensFor(demo, "/kitchen")).toBe(true);
    expect(opensFor(demo, "/me")).toBe(true);   // not a module: open to all
  });
});

describe("gateFor", () => {
  const g = { mods: ["dashboard", "orders", "menu", "billing", "kitchen", "reports"], home: "dashboard", reports: true, connections: false, features: ["tables"] };
  it("lets an open section through", () => {
    expect(gateFor("/orders/new", g)).toBeNull();
    expect(gateFor("/me", g)).toBeNull();
  });
  it("sends a locked module home with a note, and a locked control room home without one", () => {
    expect(gateFor("/online-orders", g)).toBe("/dashboard?locked=online-orders");
    expect(gateFor("/housekeeping?x=1", g)).toBe("/dashboard?locked=housekeeping");
    expect(gateFor("/dashboard", { ...g, mods: ["orders"], home: "orders" })).toBe("/orders");
  });
  it("keeps the owner-only screens to those given them", () => {
    expect(gateFor("/connections", g)).toBe("/dashboard?locked=connections");
    expect(gateFor("/reports", { ...g, reports: false })).toBe("/dashboard?locked=reports");
    expect(gateFor("/reports", g)).toBeNull();
  });
  it("closes Customers to those who do not hold it (2026-12-19, A-to-Z test F1: 168 of 245 staff logins opened it by its address)", () => {
    expect(moduleOf("/customers")).toBe("customers");
    expect(gateFor("/customers", { ...g, mods: ["orders"], home: "home" })).toBe("/home?locked=customers");
    expect(gateFor("/customers", { ...g, mods: [...g.mods, "customers"] })).toBeNull();
  });
  it("never sends a person home to the page it is refusing (A-to-Z test F6: /reports → /reports?locked=reports for ever)", () => {
    expect(gateFor("/reports", { ...g, home: "reports", reports: false })).toBe("/home?locked=reports");
    expect(gateFor("/dashboard", { ...g, mods: ["orders"], home: "dashboard" })).toBe("/home");
  });
  it("a Financial Controller without the Reports grant lands on their next section, not on Reports", () => {
    const held = ["reports", "tax", "invoices", "billing", "proof", "inventory", "labour", "customers", "channels"];
    expect(landingFor("manager", held, "finance_controller")).toBe("reports");
    expect(landingFor("manager", held.filter((m) => m !== "reports"), "finance_controller")).toBe("billing");
  });
  it("closes a switched-off add-on, Cleaning falling back to Work", () => {
    expect(gateFor("/cleaning", g)).toBe("/work");
    expect(gateFor("/cleaning", { ...g, features: null })).toBeNull();   // no list: everything on
  });
});
