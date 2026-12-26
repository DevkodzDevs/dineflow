import { describe, it, expect } from "vitest";
import { crewOf, isCleaner, doesWork, kindsFor, NARROW } from "./notify";

/* 2026-12-27 — the owner: "only the ones who clean tables, nobody unwanted" and "nothing that already works may break".
   The database's copy is _clean_fits (0254); these are the same cases. */
const resort = [
  { role: "owner", position: null, department: null },
  { role: "waiter", position: "busser", department: "service" },
  { role: "housekeeping", position: "public_area_attendant", department: "housekeeping" },
  { role: "housekeeping", position: "room_attendant", department: "housekeeping" },
  { role: "housekeeping", position: "laundry_attendant", department: "housekeeping" },
  { role: "supervisor_2", position: "laundry_supervisor", department: "housekeeping" },
  { role: "supervisor_2", position: "floor_supervisor", department: "housekeeping" },
];
const hotel = resort.filter((p) => !["busser", "public_area_attendant"].includes(p.position ?? ""));

describe("who cleans a table (0254)", () => {
  it("a property with a Busser or a Public Area Attendant: only they, and Housekeeping without a position", () => {
    const crew = crewOf(resort);
    expect(crew).toEqual({ table: true, room: true });
    const fits = resort.filter((p) => isCleaner(p.role, p.department, p.position, crew)).map((p) => p.position);
    expect(fits).toEqual(["busser", "public_area_attendant"]);
    expect(isCleaner("housekeeping", "housekeeping", null, crew)).toBe(true);
    expect(isCleaner("employee", null, "cleaner", crew)).toBe(true);
  });
  it("a property with no table cleaner keeps the rule before: Housekeeping and a Busser", () => {
    const crew = crewOf(hotel);
    expect(crew.table).toBe(false);
    for (const p of hotel.filter((x) => x.role !== "owner")) expect(isCleaner(p.role, p.department, p.position, crew)).toBe(true);
    expect(isCleaner("chef", "kitchen", "line_cook", crew)).toBe(false);
  });
  it("never a boss, whatever the property", () => {
    for (const crew of [crewOf(resort), crewOf(hotel)]) for (const r of ["owner", "manager", "supervisor"]) expect(isCleaner(r, "housekeeping", "busser", crew)).toBe(false);
  });
});

describe("who cleans a room (0254)", () => {
  it("not the laundry where anyone else in Housekeeping cleans", () => {
    const crew = crewOf(resort);
    expect(doesWork("room", null, "housekeeping", "housekeeping", "room_attendant", crew)).toBe(true);
    expect(doesWork("room", null, "housekeeping", "housekeeping", "laundry_attendant", crew)).toBe(false);
    expect(doesWork("room", null, "supervisor_2", "housekeeping", "laundry_supervisor", crew)).toBe(false);
  });
  it("the laundry still does where it is all of Housekeeping", () => {
    const laundryOnly = [{ role: "housekeeping", position: "laundry_attendant", department: "housekeeping" }];
    const crew = crewOf(laundryOnly);
    expect(crew.room).toBe(false);
    expect(doesWork("room", null, "housekeeping", "housekeeping", "laundry_attendant", crew)).toBe(true);
  });
  it("a job keeps its department's rule", () => {
    expect(doesWork("job", "engineering", "employee", "engineering", "electrician", NARROW)).toBe(true);
    expect(doesWork("job", "engineering", "housekeeping", "housekeeping", "room_attendant", NARROW)).toBe(false);
  });
});

describe("who hears a table to clean", () => {
  it("a Room Attendant hears it only where nobody cleans tables", () => {
    expect(kindsFor(["housekeeping"], "housekeeping", "housekeeping", "room_attendant", { table: true, room: true })).not.toContain("clean");
    expect(kindsFor(["housekeeping"], "housekeeping", "housekeeping", "room_attendant", { table: false, room: true })).toContain("clean");
    expect(kindsFor(["orders"], "waiter", "service", "busser")).toContain("clean");
    expect(kindsFor(["orders"], "owner", null, null)).toContain("clean");
  });
});
