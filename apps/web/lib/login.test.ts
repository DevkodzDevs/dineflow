import { describe, expect, it } from "vitest";
import { loginCandidates, toLoginAddress } from "@dineflow/shared";

describe("sign-in ids on @dineflow.cloud (0130)", () => {
  it("a bare id gets the new house domain", () => {
    expect(toLoginAddress("Mano Hotel")).toBe("mano-hotel@dineflow.cloud");
  });
  it("a bare id is tried on the new domain, then the old one", () => {
    expect(loginCandidates("dine-res-mano-00001")).toEqual(["dine-res-mano-00001@dineflow.cloud", "dine-res-mano-00001@dineflow.local"]);
  });
  it("a full address is tried as typed, once", () => {
    expect(loginCandidates("owner@gmail.com")).toEqual(["owner@gmail.com"]);
    expect(loginCandidates("tan-resort@dineflow.local")).toEqual(["tan-resort@dineflow.local"]);
  });
  it("the master login is on @dineflow.in: what was typed is always tried first (2026-12-26)", () => {
    expect(loginCandidates("master@dineflow.in")[0]).toBe("master@dineflow.in");
  });
  it("our name on another ending is the house id mistyped (2026-12-25, manoh@dineflow.in)", () => {
    expect(loginCandidates("Manoh@DineFlow.in")).toEqual(["manoh@dineflow.in", "manoh@dineflow.cloud", "manoh@dineflow.local"]);
    expect(loginCandidates("manoh@dineflow.com")).toEqual(["manoh@dineflow.com", "manoh@dineflow.cloud", "manoh@dineflow.local"]);
    expect(loginCandidates("manoh@dineflow.co.in")).toEqual(["manoh@dineflow.co.in", "manoh@dineflow.cloud", "manoh@dineflow.local"]);
    expect(loginCandidates("manoh@dineflow.cloud")).toEqual(["manoh@dineflow.cloud"]);
    expect(loginCandidates("manoh@mydineflow.in")).toEqual(["manoh@mydineflow.in"]);     // somebody else's domain stays as typed
  });
  it("nothing typed is nothing to try", () => {
    expect(loginCandidates("  ")).toEqual([]);
  });
});
