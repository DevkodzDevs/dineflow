import { describe, expect, it } from "vitest";
import { upiShares, upiUri, validVpa } from "./upi";

describe("UPI payment links", () => {
  it("accepts a real UPI ID and refuses what is not one", () => {
    expect(validVpa("manooo@okhdfc")).toBe(true);
    expect(validVpa("9876543210@ybl")).toBe(true);
    expect(validVpa("hotel.name-1@paytm")).toBe(true);
    expect(validVpa("")).toBe(false);
    expect(validVpa(null)).toBe(false);
    expect(validVpa("no-at-sign")).toBe(false);
    expect(validVpa("a@1bank")).toBe(false);
  });
  it("builds the link the Pay page builds: %20 not +, two decimals, INR", () => {
    expect(upiUri({ vpa: "tan@okicici", payee: "Tan Resort", amount: 1817, note: "BILL-1393 Tan Resort" }))
      .toBe("upi://pay?pa=tan%40okicici&pn=Tan%20Resort&am=1817.00&cu=INR&tn=BILL-1393%20Tan%20Resort");
  });
  it("gives nothing to scan without a UPI ID or an amount", () => {
    expect(upiUri({ vpa: null, payee: "X", amount: 100 })).toBeNull();
    expect(upiUri({ vpa: "xy@ybl", payee: "X", amount: 0 })).toBeNull();
  });
  it("keeps the note to the 50 characters apps show", () => {
    const u = upiUri({ vpa: "xy@ybl", payee: "X", amount: 1, note: "n".repeat(80) })!;
    expect(decodeURIComponent(u.split("tn=")[1]).length).toBe(50);
  });
});

describe("a bill split between UPI payers", () => {
  const upi = (amount: number) => ({ method: "upi", amount });
  it("gives each payer their own amount: ₹360 between two is 180 and 180, not 360", () => {
    expect(upiShares([upi(180), upi(180)])).toEqual([{ row: 0, n: 1, of: 2, amount: 180 }, { row: 1, n: 2, of: 2, amount: 180 }]);
  });
  it("keeps uneven shares as typed, and the odd paise with whoever has them", () => {
    expect(upiShares([upi(33.33), upi(33.33), upi(33.34)]).map((s) => s.amount)).toEqual([33.33, 33.33, 33.34]);
    expect(upiShares([upi(100), upi(260)]).map((s) => s.amount)).toEqual([100, 260]);
  });
  it("leaves cash and card out, and counts only the UPI payers", () => {
    expect(upiShares([upi(120), { method: "cash", amount: 120 }, upi(120)])).toEqual([{ row: 0, n: 1, of: 2, amount: 120 }, { row: 2, n: 2, of: 2, amount: 120 }]);
  });
  it("is the ordinary single code with one payer, or with a row still blank", () => {
    expect(upiShares([upi(360)])).toEqual([]);
    expect(upiShares([upi(180), { method: "cash", amount: 180 }])).toEqual([]);
    expect(upiShares([upi(180), upi(0)])).toEqual([]);
  });
});
