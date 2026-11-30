import { describe, expect, it, vi } from "vitest";
import { guestMessage, guestError } from "./guestError";

describe("guestError (launch list B3, 2026-11-30)", () => {
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("passes our own messages through: plain raise (P0001), the gates (42501), P0002", () => {
    const log = quiet();
    expect(guestMessage({ code: "P0001", message: "This table is closed" }, "t")).toBe("This table is closed");
    expect(guestMessage({ code: "42501", message: "This property's membership has ended." }, "t")).toBe("This property's membership has ended.");
    expect(guestMessage({ code: "P0002", message: "No such order" }, "t")).toBe("No such order");
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("hides the machinery: constraint and column names, PostgREST codes, unknown codes", () => {
    const log = quiet();
    const generic = "Something went wrong — please try again, or ask the staff.";
    expect(guestMessage({ code: "23505", message: 'duplicate key value violates unique constraint "dine_orders_pkey"' }, "t")).toBe(generic);
    expect(guestMessage({ code: "42703", message: 'column "secret_col" does not exist' }, "t")).toBe(generic);
    expect(guestMessage({ code: "PGRST002", message: "Could not query the database for the schema cache" }, "t")).toBe(generic);
    expect(guestMessage({ code: "P0001", message: "" }, "t")).toBe(generic);   // ours but empty: nothing to show
    expect(log).toHaveBeenCalledTimes(4);
    expect(String(log.mock.calls[0][2])).toContain("dine_orders_pkey");       // the real reason reaches the log
    log.mockRestore();
  });

  it("says what it can: a timeout, a lost connection", () => {
    const log = quiet();
    expect(guestMessage({ code: "57014", message: "canceling statement due to statement timeout" }, "t")).toBe("That took too long — please try again.");
    expect(guestMessage({ message: "TypeError: fetch failed" }, "t")).toMatch(/Could not reach DineFlow/);
    expect(guestMessage(null, "t")).toMatch(/Something went wrong/);
    log.mockRestore();
  });

  it("guestError is the { error } the public actions return", () => {
    expect(guestError({ code: "P0001", message: "Closed" }, "t")).toEqual({ error: "Closed" });
  });
});
