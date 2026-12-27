import { describe, expect, it } from "vitest";
import { tableParam, tableFromParam } from "./tableLink";

const A = "a5d5cf4f-d5f6-4507-932b-7fb912e9383f", B = "0b7e2c1a-1111-4222-8333-944455556666", C = "c0ffee00-1111-4222-8333-944455556666";
const floor = [{ id: A, name: "T3" }, { id: B, name: "Window 2" }, { id: C, name: "T4" }];

describe("the till's address names the table, not its id", () => {
  it("writes the name", () => {
    expect(tableParam(A, floor)).toBe("T3");
    expect(tableParam(B, floor)).toBe("Window+2");
  });
  it("writes the id when it cannot be sure", () => {
    expect(tableParam(A, [...floor, { id: "x", name: " t3 " }])).toBe(A);   // two tables called T3
    expect(tableParam("gone", floor)).toBe("gone");                         // not in this list
    expect(tableParam(A, [{ id: A, name: "  " }])).toBe(A);                 // no name
  });
  it("reads the name back to the same table", () => {
    for (const t of floor) expect(tableFromParam(decodeURIComponent(tableParam(t.id, floor).replace(/\+/g, " ")), floor)).toBe(t.id);
    expect(tableFromParam("t3", floor)).toBe(A);
    expect(tableFromParam(new URLSearchParams("table=Window+2").get("table"), floor)).toBe(B);
  });
  it("still reads an old link by id", () => {
    expect(tableFromParam(A, floor)).toBe(A);
  });
  it("opens no table for anything else", () => {
    expect(tableFromParam(null, floor)).toBeNull();
    expect(tableFromParam("", floor)).toBeNull();
    expect(tableFromParam("T9", floor)).toBeNull();
    expect(tableFromParam("T3", [...floor, { id: "x", name: "T3" }])).toBeNull();   // shared name: the address would carry the id
  });
});
