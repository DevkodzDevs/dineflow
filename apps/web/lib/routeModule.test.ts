import { describe, expect, it } from "vitest";
import { moduleOf, opensFor } from "./routeModule";

describe("routeModule", () => {
  it("names the module a path needs", () => {
    expect(moduleOf("/online-orders")).toBe("online-orders");
    expect(moduleOf("/frontdesk/48dd88cf")).toBe("frontdesk");
    expect(moduleOf("/tables")).toBe("orders");
    expect(moduleOf("/reports?tab=sales")).toBe("reports");
    expect(moduleOf("/membership")).toBeUndefined();
  });
  it("a demo restaurant's nine modules do not open Online orders, Room status or Staff", () => {
    const demo = ["dashboard", "orders", "menu", "billing", "kitchen", "reports", "inventory", "reservations", "pulse"];
    expect(opensFor(demo, "/online-orders")).toBe(false);
    expect(opensFor(demo, "/housekeeping")).toBe(false);
    expect(opensFor(demo, "/staff")).toBe(false);
    expect(opensFor(demo, "/kitchen")).toBe(true);
    expect(opensFor(demo, "/me")).toBe(true);   // not a module: open to all
  });
});
