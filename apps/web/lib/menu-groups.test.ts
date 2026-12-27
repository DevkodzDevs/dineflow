import { describe, it, expect } from "vitest";
import { modulesFor } from "@dineflow/shared";
import { rowsFor, freshFor, myDayFor, menuGroups } from "@/components/shell/sections";

/** What a person's menu reads as: each heading with its rows' keys. */
const menu = (role: Parameters<typeof freshFor>[0], type: "restaurant" | "hotel" | "resort", dept: string | null = null) => {
  const mods = modulesFor(type, role, null, null);
  const rows = [...rowsFor(mods, role, ["connections", "reports"]), ...freshFor(role, dept)];
  const day = myDayFor(role);
  return menuGroups(rows, day ? [day] : []).map((g) => [g.title, g.items.map((i) => i.key)] as const);
};

describe("the menu's headings (2026-10-21)", () => {
  it("an owner of a restaurant: every row under its heading, no hotel group, Settings left for the last group", () => {
    const m = menu("owner", "restaurant");
    expect(m.map(([t]) => t)).toEqual([null, "Guests & tables", "Orders & kitchen", "Menu & stock", "Team & work", "Money", "Reports & insights", "Business & growth", "Devices"]);
    // 0141: Display lock, the owner's and managers' own heading
    expect(m.find(([t]) => t === "Devices")?.[1]).toEqual(["lock"]);
    expect(menu("waiter", "restaurant").map(([t]) => t)).not.toContain("Devices");
    const flat = m.flatMap(([, k]) => k);
    expect(flat).not.toContain("settings");
    expect(flat).not.toContain("frontdesk");
    expect(m.find(([t]) => t === "Orders & kitchen")?.[1]).toEqual(["orders", "online-orders", "kitchen", "order-board", "bar", "billing"]);   // 0222: Bar sits after the Order board (no list of add-ons: nothing is off)
    // 0233: the Staff corner closes Team & work (every job sees the row; the add-on switches it)
    expect(m.find(([t]) => t === "Team & work")?.[1].at(-1)).toBe("corner");
  });
  it("0233: the Staff corner is in Team & work for a waiter and a chef too, after the work rows, and never in More", () => {
    for (const role of ["waiter", "chef", "cashier", "housekeeping", "frontdesk"] as const) {
      const m = menu(role, "restaurant");
      const team = m.find(([t]) => t === "Team & work")?.[1] ?? [];
      expect(team[team.length - 1], role).toBe("corner");
      expect(m.map(([t]) => t), role).not.toContain("More");
    }
  });
  it("a resort owner gets Rooms & stays second, and no row is lost to a More group", () => {
    const m = menu("owner", "resort");
    expect(m[1][0]).toBe("Rooms & stays");
    expect(m.map(([t]) => t)).not.toContain("More");
  });
  it("every row a person may open appears exactly once", () => {
    for (const role of ["owner", "manager", "waiter", "chef", "cashier", "housekeeping", "frontdesk"] as const) {
      for (const type of ["restaurant", "hotel", "resort"] as const) {
        const mods = modulesFor(type, role, null, null);
        const want = [...rowsFor(mods, role, ["connections", "reports"]).filter((i) => i.key !== "settings"), ...freshFor(role, null)].map((i) => i.key);
        const got = menu(role, type).flatMap(([, k]) => k).filter((k) => k !== "home");
        expect(got.slice().sort()).toEqual(want.slice().sort());
      }
    }
  });
  it("2026-12-27: Table QR and Room QR sit in the first rows, for the owner and a manager only, and only where there are tables or rooms", () => {
    const top = (role: "owner" | "manager" | "supervisor" | "waiter" | "frontdesk", type: "restaurant" | "resort") => menu(role, type).flatMap(([t, k], i) => (i === 0 && t === null ? k : [])).filter((k) => k.endsWith("-qr"));
    for (const role of ["owner", "manager"] as const) { expect(top(role, "resort")).toEqual(["table-qr", "room-qr"]); expect(top(role, "restaurant")).toEqual(["table-qr"]); }
    for (const role of ["supervisor", "waiter", "frontdesk"] as const) expect(menu(role, "resort").flatMap(([, k]) => k).filter((k) => k === "table-qr" || k === "room-qr")).toEqual([]);
  });
  it("Tables comes first under Guests & tables for anyone who holds Orders", () => {
    for (const role of ["owner", "waiter"] as const) expect(menu(role, "restaurant").find(([t]) => t === "Guests & tables")?.[1][0]).toBe("tables");
  });
  it("staff find My day first; a waiter's menu has no empty heading", () => {
    const m = menu("waiter", "restaurant");
    expect(m[0][1][0]).toBe("home");
    expect(m.every(([, k]) => k.length > 0)).toBe(true);
  });
});
