import { describe, it, expect } from "vitest";
import { paidSoFar, balanceDue, isPartPaid, payAgainst, partPayAllowed } from "@dineflow/shared";

/* 2026-12-17 (0238): a bill can be part-paid. These sums are the database's (take_part_payment / settle_bill /
   pay_link_settle); dry0238 proves the server side against the same numbers. */
describe("part-paid bills", () => {
  it("paid so far adds the payments, whatever shape the amounts come in", () => {
    expect(paidSoFar([])).toBe(0);
    expect(paidSoFar(null)).toBe(0);
    expect(paidSoFar([{ amount: 500 }, { amount: "200.50" }])).toBe(700.5);
    expect(paidSoFar([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3);   // no float dust
  });

  it("the balance is the total less the payments, never below zero", () => {
    expect(balanceDue(1200, [])).toBe(1200);
    expect(balanceDue("1200.00", [{ amount: 500 }])).toBe(700);
    expect(balanceDue(1200, [{ amount: 500 }, { amount: 700 }])).toBe(0);
    expect(balanceDue(1200, [{ amount: 1300 }])).toBe(0);
    expect(balanceDue(675, [{ amount: 225.25 }])).toBe(449.75);
  });

  it("part paid: money on the bill and some still due", () => {
    expect(isPartPaid(1200, [])).toBe(false);
    expect(isPartPaid(1200, [{ amount: 500 }])).toBe(true);
    expect(isPartPaid(1200, [{ amount: 1200 }])).toBe(false);
    expect(isPartPaid(1200, [{ amount: 1199.99 }])).toBe(false);   // within settle_bill's paisa — that is covered
    expect(isPartPaid(1200, [{ amount: 1199.98 }])).toBe(true);
  });

  it("cash over the balance is change, taken off the cash rows only", () => {
    // ₹500 paid earlier, balance ₹700; the guest hands over ₹1000 in cash
    const r = payAgainst([{ method: "cash", amount: 1000 }], balanceDue(1200, [{ amount: 500 }]));
    expect(r).toEqual({ send: [{ method: "cash", amount: 700 }], received: 1000, change: 300, short: 0 });
  });

  it("a split on the balance: card as typed, cash gives the change", () => {
    const r = payAgainst([{ method: "card", amount: 400 }, { method: "cash", amount: 500 }], 700);
    expect(r.send).toEqual([{ method: "card", amount: 400 }, { method: "cash", amount: 300 }]);
    expect(r.change).toBe(200);
    expect(r.short).toBe(0);
  });

  it("change comes off the last cash row first, and a row that falls to nothing is dropped", () => {
    const r = payAgainst([{ method: "cash", amount: 200 }, { method: "upi", amount: 300 }, { method: "cash", amount: 100 }], 450);
    expect(r.send).toEqual([{ method: "cash", amount: 150 }, { method: "upi", amount: 300 }]);
    expect(r.change).toBe(150);
  });

  it("UPI typed over the balance is not change: it is sent as typed (the old rule)", () => {
    const r = payAgainst([{ method: "upi", amount: 800 }], 700);
    expect(r).toEqual({ send: [{ method: "upi", amount: 800 }], received: 800, change: 0, short: 0 });
  });

  it("short of the balance: what a part payment sends, untouched", () => {
    const r = payAgainst([{ method: "cash", amount: 300 }, { method: "upi", amount: 100 }], 700);
    expect(r).toEqual({ send: [{ method: "cash", amount: 300 }, { method: "upi", amount: 100 }], received: 400, change: 0, short: 300 });
    // a paisa under is not short — settle_bill takes it (paid + 0.01 < total)
    expect(payAgainst([{ method: "upi", amount: 699.99 }], 700).short).toBe(0);
  });

  it("with nothing paid before, the balance is the whole bill — exactly the old Mark paid", () => {
    const r = payAgainst([{ method: "cash", amount: 2000 }], balanceDue(1675, []));
    expect(r.send).toEqual([{ method: "cash", amount: 1675 }]);
    expect(r.change).toBe(325);
  });

  it("who may take a part payment: take_part_payment's own refusal list", () => {
    for (const role of ["owner", "manager", "cashier", "supervisor", "supervisor_2", "frontdesk"]) expect(partPayAllowed(role)).toBe(true);
    for (const role of ["waiter", "chef", "store", "housekeeping", "employee", "", null, undefined]) expect(partPayAllowed(role)).toBe(false);
  });
});
