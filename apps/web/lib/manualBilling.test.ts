import { describe, expect, it } from "vitest";
import { newOrderSchema, dishOrderSchema } from "@dineflow/shared";
import { manualAllowed, rowValue, rowProblem } from "./manualBilling";

const row = (name: string, qty: string, price: string) => ({ key: "k", name, qty, price });
const DISH = "8f1c7f3e-2b4a-4c6d-9e8f-0a1b2c3d4e5f";

describe("manual billing (0198)", () => {
  it("is offered only with the owner's switch on, to the owner, a manager or a cashier", () => {
    expect(manualAllowed({ manual_billing: true }, "owner")).toBe(true);
    expect(manualAllowed({ manual_billing: true }, "manager")).toBe(true);
    expect(manualAllowed({ manual_billing: true }, "cashier")).toBe(true);
    expect(manualAllowed({ manual_billing: true }, "waiter")).toBe(false);
    expect(manualAllowed({ manual_billing: true }, "chef")).toBe(false);
    expect(manualAllowed({ manual_billing: false }, "owner")).toBe(false);
    expect(manualAllowed({}, "owner")).toBe(false);
    expect(manualAllowed(null, "owner")).toBe(false);
  });

  it("values a row to the paisa, tidying the name", () => {
    expect(rowValue(row("  Special   dosa ", "2", "90.456"))).toEqual({ name: "Special dosa", qty: 2, price: 90.46, amount: 180.92 });
    expect(rowValue(row("Tea", "3", "12"))).toEqual({ name: "Tea", qty: 3, price: 12, amount: 36 });
  });

  it("a half-typed row is not a line yet", () => {
    expect(rowValue(row("Tea", "1", ""))).toBeNull();
    expect(rowValue(row("", "1", "15"))).toBeNull();
    expect(rowValue(row("Tea", "0", "15"))).toBeNull();
    expect(rowValue(row("Tea", "1000", "15"))).toBeNull();
    expect(rowValue(row("Tea", "1", "0"))).toBeNull();
    expect(rowValue(row("Gold", "1", "100001"))).toBeNull();
  });

  it("says what is wrong in the database's words, and nothing for a blank row", () => {
    expect(rowProblem(row("", "1", ""))).toBeNull();
    expect(rowProblem(row("", "1", "20"))).toBe("Give the item a name");
    expect(rowProblem(row("Tea", "1", ""))).toBe("Give Tea a price above ₹0");
    expect(rowProblem(row("Tea", "0", "10"))).toBe("A quantity is between 1 and 999");
    expect(rowProblem(row("Gold", "1", "200000"))).toBe("A typed price is at most ₹1,00,000 a unit");
    expect(rowProblem(row("x".repeat(81), "1", "10"))).toBe("An item name is at most 80 letters");
    expect(rowProblem(row("Tea", "2", "15"))).toBeNull();
  });

  it("the till's order takes a typed line beside a dish", () => {
    const r = newOrderSchema.safeParse({ type: "takeaway", items: [{ manual: true, name: "Special dosa", price: 90, qty: 2 }, { menu_item_id: DISH, qty: 1 }] });
    expect(r.success).toBe(true);
    expect(r.success && r.data.items[0]).toEqual({ manual: true, name: "Special dosa", price: 90, qty: 2 });
  });

  it("a typed line must have a name and a price", () => {
    expect(newOrderSchema.safeParse({ type: "takeaway", items: [{ manual: true, name: " ", price: 90, qty: 1 }] }).success).toBe(false);
    expect(newOrderSchema.safeParse({ type: "takeaway", items: [{ manual: true, name: "Tea", price: 0, qty: 1 }] }).success).toBe(false);
    expect(newOrderSchema.safeParse({ type: "takeaway", items: [{ manual: true, name: "Tea", price: 200000, qty: 1 }] }).success).toBe(false);
  });

  it("the kiosk's order takes dishes only — a typed line never gets through", () => {
    expect(dishOrderSchema.safeParse({ type: "takeaway", items: [{ manual: true, name: "Free food", price: 1, qty: 1 }] }).success).toBe(false);
    // a dish line that also says "manual" is just a dish: the extra keys are dropped
    const r = dishOrderSchema.safeParse({ type: "takeaway", items: [{ menu_item_id: DISH, qty: 1, manual: true, name: "x", price: 1 }] });
    expect(r.success && r.data.items[0]).toEqual({ menu_item_id: DISH, qty: 1 });
  });
});
