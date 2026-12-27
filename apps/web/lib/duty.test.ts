import { describe, expect, it } from "vitest";
import { dayBefore, dutyRow, isOnDuty } from "./duty";

const at = (s: string) => `${s}+05:30`, now = Date.parse(at("2026-12-27T01:00:00")), T = "2026-12-27", Y = "2026-12-26";
describe("whose duty is open", () => {
  it("the day before, over a month's end", () => { expect(dayBefore("2027-01-01")).toBe("2026-12-31"); });
  it("a night duty after midnight", () => expect(isOnDuty({ work_date: Y, in_at: at("2026-12-26T18:00:00"), out_at: null }, T, now)).toBe(true));
  it("a forgotten punch out is not a duty", () => expect(isOnDuty({ work_date: Y, in_at: at("2026-12-26T09:00:00"), out_at: null }, T, now)).toBe(false));
  it("a second duty counts from when it began", () => expect(isOnDuty({ work_date: Y, in_at: at("2026-12-26T09:00:00"), resumed_at: at("2026-12-26T18:00:00"), out_at: null }, T, now)).toBe(true));
  it("today's open row, then the night's, then today's closed one", () => {
    const night = { work_date: Y, in_at: at("2026-12-26T18:00:00"), out_at: null }, done = { work_date: T, in_at: at("2026-12-27T00:10:00"), out_at: at("2026-12-27T00:20:00") }, open = { ...done, out_at: null };
    expect(dutyRow([night, open], T, now)).toBe(open); expect(dutyRow([night, done], T, now)).toBe(night); expect(dutyRow([done], T, now)).toBe(done);
    expect(dutyRow([{ ...night, out_at: at("2026-12-26T23:00:00") }], T, now)).toBeUndefined();
  });
});
