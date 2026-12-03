import { describe, expect, it } from "vitest";
import { fmtDate, fmtTime } from "./format";

/* Times are India's whatever clock the machine keeps (2026-12-01): Vercel renders in UTC, the till's browser is in IST, and
   the two must print the same text or React throws the server's away (#418 on the kitchen, the order and the bill). */
describe("times are shown in India time on any machine", () => {
  it("midnight UTC is 05:30 am, and 18:45 UTC is 12:15 am the next day", () => {
    expect(fmtTime("2026-12-01T00:00:00Z").toLowerCase()).toBe("05:30 am");
    expect(fmtTime("2026-12-01T18:45:00Z").toLowerCase()).toBe("12:15 am");
  });
  it("the date turns over at India's midnight, not UTC's", () => {
    expect(fmtDate("2026-12-01T18:31:00Z")).toBe("02 Dec");   // 00:01 IST on the 2nd
    expect(fmtDate("2026-12-01T18:29:00Z")).toBe("01 Dec");   // 23:59 IST on the 1st
  });
});

/* A ticket's age on its first draw must come from the server's clock (2026-12-03): the kitchen page passes `at`, and a slow
   page that crossed a minute (or the hurry line) between the server's draw and the browser's no longer differs (#418). */
describe("an age measured against a given clock", () => {
  it("is the same on the server and in the browser when both use the server's time", async () => {
    const { minsSince, fmtAge } = await import("./format");
    const sent = "2026-12-03T10:00:00Z", server = Date.parse("2026-12-03T10:09:40Z");
    expect(minsSince(sent, server)).toBe(10);
    expect(fmtAge(sent, server)).toEqual({ value: "10", label: "min" });
    expect(minsSince(sent, server + 20_000)).toBe(10);   // 20 s later on the device: still the same minute, by the same rule
    expect(minsSince("2026-12-03T10:10:00Z", server)).toBe(0);   // never negative for a clock a little behind
  });
});
