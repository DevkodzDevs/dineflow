import { describe, expect, it } from "vitest";
import { arriving, holds, roomsNow, stillDue, tableMark } from "./floor";

const at = (hm: string) => Date.parse(`2026-12-27T${hm}:00+05:30`);

describe("one answer to: is this table free?", () => {
  it("a party seated with nothing ordered is in use, never free (T2, 2026-12-27)", () => {
    expect(tableMark("occupied", false, false)).toBe("seated");
    expect(tableMark("occupied", false, true)).toBe("seated");
  });
  it("only an unmarked, clean, unbooked table is free", () => {
    expect(tableMark("free", false, false)).toBe("free");
    expect(tableMark("free", true, false)).toBe("clean");
    expect(tableMark("free", false, true)).toBe("reserved");
    expect(tableMark("reserved", false, false)).toBe("reserved");
  });
  it("a table still to be cleaned says so before it says reserved: it takes no order yet", () => {
    expect(tableMark("reserved", true, true)).toBe("clean");
  });
});

describe("what holds a table", () => {
  it("counts a booking until half an hour after its time, in India's clock", () => {
    expect(stillDue("19:30:00", at("14:00"))).toBe(true);
    expect(stillDue("19:30:00", at("20:00"))).toBe(true);
    expect(stillDue("19:30:00", at("20:01"))).toBe(false);
  });
  it("names the next booking, skips a seated one and one without a table", () => {
    const h = holds([
      { table_id: "a", at_time: "21:00:00", guest_name: "Late" }, { table_id: "a", at_time: "19:30:00", guest_name: "First" },
      { table_id: "b", at_time: "20:00:00", guest_name: "Sat", status: "seated" }, { table_id: null, at_time: "20:00:00", guest_name: "None" },
    ], [], at("18:00"));
    expect(h.get("a")).toEqual({ table_id: "a", at_time: "19:30:00", guest_name: "First" });
    expect(h.size).toBe(1);
  });
  it("counts every table a waiting party holds, after a booking", () => {
    const h = holds([{ table_id: "a", at_time: "20:00:00", guest_name: "Booked" }], [{ table_id: "a", table_ids: ["b", "c"], name: "Queue" }, { table_id: null, name: "No table" }], at("18:00"));
    expect(h.get("a")?.guest_name).toBe("Booked");
    expect(h.get("b")).toEqual({ table_id: "b", at_time: null, guest_name: "Queue" });
    expect([...h.keys()].sort()).toEqual(["a", "b", "c"]);
  });
  it("answers nothing for nothing", () => { expect(holds(null, undefined).size).toBe(0); });
});

describe("a room booked for tonight is not free", () => {
  const b = { room_id: "r1", status: "reserved", check_in: "2026-12-27", check_out: "2026-12-29" };
  it("holds from the arrival day until the check-out day, and only for a guest still to arrive", () => {
    expect([...arriving([b], "2026-12-27")]).toEqual(["r1"]);
    expect(arriving([b], "2026-12-26").size).toBe(0);
    expect(arriving([b], "2026-12-29").size).toBe(0);
    expect(arriving([{ ...b, status: "checked_in" }, { ...b, is_block: true }, { ...b, room_id: null }], "2026-12-27").size).toBe(0);
  });
  it("changes only an available room", () => {
    const rooms = [{ id: "r1", status: "available" }, { id: "r2", status: "available" }, { id: "r3", status: "cleaning" }];
    expect(roomsNow(rooms, new Set(["r1", "r3"])).map((r) => r.status)).toEqual(["reserved", "available", "cleaning"]);
  });
});
