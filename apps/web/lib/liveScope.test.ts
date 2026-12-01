import { describe, expect, it } from "vitest";
import { liveFilter } from "./liveScope";

const rid = "3f2b8c1e-9a4d-4e7f-b6c2-1d0e5a7f9b33";

describe("a realtime listener's filter", () => {
  it("asks only for this property's rows", () => {
    expect(liveFilter("orders", rid)).toEqual({ filter: `restaurant_id=eq.${rid}` });
    expect(liveFilter("kots", rid)).toEqual({ filter: `restaurant_id=eq.${rid}` });
  });
  it("leaves Master control's security alerts unfiltered", () => {
    expect(liveFilter("security_alerts", rid)).toEqual({});
  });
  it("leaves the binding as it was with no id, or one that is not a uuid", () => {
    expect(liveFilter("orders", null)).toEqual({});
    expect(liveFilter("orders", undefined)).toEqual({});
    expect(liveFilter("orders", "")).toEqual({});
    expect(liveFilter("orders", "x,restaurant_id=neq.y")).toEqual({});
  });
});
