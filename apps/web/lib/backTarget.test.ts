import { describe, expect, it } from "vitest";
import { planBack, type BackFacts } from "./backTarget";

const base: BackFacts = { origin: "https://dineflow.cloud", path: "/book/mano", referrer: "", historyLength: 1, fallback: null };

describe("planBack", () => {
  it("steps back when the browser says the entry behind is this site's", () => {
    expect(planBack({ ...base, behind: "https://dineflow.cloud/site/mano", fallback: "/site/mano" })).toEqual({ kind: "history" });
  });
  it("does not step back onto another site, even with a long history", () => {
    expect(planBack({ ...base, historyLength: 6, behind: "https://www.google.com/", fallback: "/site/mano" })).toEqual({ kind: "go", href: "/site/mano" });
    expect(planBack({ ...base, historyLength: 6, behind: "https://www.google.com/", fallback: null })).toEqual({ kind: "none" });
  });
  it("does not step back onto this very page (a reload)", () => {
    expect(planBack({ ...base, behind: "https://dineflow.cloud/book/mano", fallback: "/site/mano" })).toEqual({ kind: "go", href: "/site/mano" });
  });
  it("with nothing behind, opens the fallback or nothing", () => {
    expect(planBack({ ...base, behind: null, fallback: "/site/mano" })).toEqual({ kind: "go", href: "/site/mano" });
    expect(planBack({ ...base, behind: null, fallback: null })).toEqual({ kind: "none" });
  });
  it("without the Navigation API, trusts a same-site referrer plus a history", () => {
    expect(planBack({ ...base, referrer: "https://dineflow.cloud/site/mano", historyLength: 3, fallback: null })).toEqual({ kind: "history" });
    expect(planBack({ ...base, referrer: "https://dineflow.cloud/site/mano", historyLength: 1, fallback: null })).toEqual({ kind: "none" });
    expect(planBack({ ...base, referrer: "https://t.co/x", historyLength: 3, fallback: "/site/mano" })).toEqual({ kind: "go", href: "/site/mano" });
    expect(planBack({ ...base, referrer: "", historyLength: 3, fallback: "/site/mano" })).toEqual({ kind: "go", href: "/site/mano" });
  });
  it("uses the app's trail before the fallback, but never an off-site or this page", () => {
    const get: BackFacts = { origin: "https://dineflow.cloud", path: "/get", referrer: "", historyLength: 4, fallback: "/dashboard" };
    expect(planBack({ ...get, behind: null, trailLast: "/settings" })).toEqual({ kind: "go", href: "/settings" });
    expect(planBack({ ...get, behind: null, trailLast: "https://evil.example/" })).toEqual({ kind: "go", href: "/dashboard" });
    expect(planBack({ ...get, behind: null, trailLast: "//evil.example/" })).toEqual({ kind: "go", href: "/dashboard" });
    expect(planBack({ ...get, behind: null, trailLast: "/get" })).toEqual({ kind: "go", href: "/dashboard" });
  });
  it("a signed-out visitor with nothing behind goes to the front page", () => {
    expect(planBack({ origin: "https://dineflow.cloud", path: "/get", referrer: "", historyLength: 1, behind: null, fallback: "/" })).toEqual({ kind: "go", href: "/" });
  });
});
