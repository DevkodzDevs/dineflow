import { describe, expect, it } from "vitest";
import { folioTax, isGstRow } from "./folioTax";

const R = { gstin: "33ABCDE1234F1Z5", gst_scheme: "regular", gst_rate: 5, room_gst_rate: 5, room_gst_rate_high: 18, room_gst_threshold: 7500, facility_gst_rate: 18 };

describe("folioTax", () => {
  it("prints one row per rate, as the stay invoice does (live folio 2026-12-17: room 208 + laundry + order #2)", () => {
    // folio_totals: room 2 × 4000 at 5% = 400, laundry 300 at 18% = 54 → gst 454; order #2's GST is its own tax row (20)
    const charges = [
      { kind: "discount", amount: -1000 },
      { kind: "extra", amount: 300 },
      { kind: "restaurant", amount: 400 },
      { kind: "tax", amount: 20 },
    ];
    const t = folioTax({ taxable: 8000, gst: 454 }, charges, 4000, R);
    expect(t.lines).toEqual([
      { rate: 5, base: 8400, cgst: 210, sgst: 210 },
      { rate: 18, base: 300, cgst: 27, sgst: 27 },
    ]);
    expect([t.cgst, t.sgst]).toEqual([237, 237]);   // INV-00001 printed CGST 237.00 / SGST 237.00
  });

  it("a room alone is one row at its slab", () => {
    const t = folioTax({ taxable: 16000, gst: 2880 }, [], 8000, R);
    expect(t.lines).toEqual([{ rate: 18, base: 16000, cgst: 1440, sgst: 1440 }]);
  });

  it("no GSTIN, no GST: no rows, and an old tax row is not counted", () => {
    const t = folioTax({ taxable: 8000, gst: 0 }, [{ kind: "restaurant", amount: 400 }, { kind: "tax", amount: 20 }], 4000, { ...R, gstin: null });
    expect(t).toEqual({ cgst: 0, sgst: 0, lines: undefined });
  });

  it("extras at the room's rate share its row", () => {
    const t = folioTax({ taxable: 8000, gst: 415 }, [{ kind: "facility", amount: 300 }], 4000, { ...R, facility_gst_rate: 5 });
    expect(t.lines).toEqual([{ rate: 5, base: 8300, cgst: 207.5, sgst: 207.5 }]);
  });

  it("only GST tax rows leave the item list — the liquor's VAT rows stay", () => {
    expect(isGstRow({ kind: "tax", amount: 20 })).toBe(true);
    expect(isGstRow({ kind: "tax", amount: 30, vat_rate: 15 })).toBe(false);
    expect(isGstRow({ kind: "restaurant", amount: 400 })).toBe(false);
  });
});
