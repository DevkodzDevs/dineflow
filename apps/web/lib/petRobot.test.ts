import { describe, expect, it } from "vitest";
import { FEATURES, DEFAULT_FEATURES, featuresFor, featureForPath } from "@dineflow/shared";
import { HEROES, OUTFITS, PET_DEFAULT, dressForPath, noteSignIn, parsePet, reactionFor, signInAllowed } from "./petRobot";

/** The pet robot (2026-12-23): an owner add-on, off by default, then a switch on each device. */
describe("the pet robot", () => {
  it("is an Extras add-on, off by default for every kind of property, with no screen of its own", () => {
    const f = FEATURES.find((x) => x.key === "pet-robot");
    expect(f?.kind).toBe("feature");
    expect(f?.on).toBe(false);
    expect(f?.group).toBe("Extras");
    expect(f?.types).toBeUndefined();
    expect(DEFAULT_FEATURES).not.toContain("pet-robot");
    expect(featureForPath("/dashboard")).not.toBe("pet-robot");
    for (const t of ["restaurant", "hotel", "resort"] as const) {
      expect(featuresFor(t, null, null)).not.toContain("pet-robot");
      expect(featuresFor(t, ["pet-robot"], null)).toContain("pet-robot");
    }
  });
  it("is off on a device until that device switches it on; a broken or unknown choice falls back", () => {
    expect(PET_DEFAULT).toEqual({ on: false, dress: "auto", size: "small", pace: "normal", weather: true, sky: "real" });
    expect(parsePet(null)).toEqual(PET_DEFAULT);
    expect(parsePet("{not json")).toEqual(PET_DEFAULT);
    expect(parsePet('"on"')).toEqual(PET_DEFAULT);
    expect(parsePet(JSON.stringify({ on: true, dress: "velli", size: "medium", pace: "lively" }))).toEqual({ on: true, dress: "velli", size: "medium", pace: "lively", weather: true, sky: "real" });
    expect(parsePet(JSON.stringify({ on: true, weather: false })).weather).toBe(false);
    expect(parsePet('{"sky":"season"}').sky).toBe("season"); expect(parsePet('{"sky":"lava"}').sky).toBe("real");
    expect(parsePet(JSON.stringify({ on: "yes", dress: "pirate", size: "huge", pace: "fast" }))).toEqual(PET_DEFAULT);
  });
  it("has five work dresses and four hero suits, each with a picture name", () => {
    expect(OUTFITS.filter((o) => !o.hero).map((o) => o.key)).toEqual(["chef", "waiter", "manager", "formal", "staff"]);
    expect(HEROES).toEqual(["kavasam", "puyal", "vaanam", "velli"]);
  });
  it("on Auto, dresses for the screen; a screen with no job keeps whoever was on duty", () => {
    expect(dressForPath("/kitchen")).toBe("chef");
    expect(dressForPath("/orders/new")).toBe("waiter");
    expect(dressForPath("/billing")).toBe("waiter");
    expect(dressForPath("/frontdesk")).toBe("formal");
    expect(dressForPath("/rooms")).toBe("formal");
    expect(dressForPath("/staff")).toBe("staff");
    expect(dressForPath("/inventory")).toBe("staff");
    expect(dressForPath("/dashboard")).toBe("manager");
    expect(dressForPath("/reports/sales")).toBe("manager");
    expect(dressForPath("/kitchenette")).toBeNull();
    expect(dressForPath("/help")).toBeNull();
  });

  it("answers the app's toasts: an error surprises it, a paid bill cheers, a kitchen ticket points, anything else saved", () => {
    expect(reactionFor("Could not save", "err")).toBe("oops");
    expect(reactionFor("Bill paid", "ok")).toBe("paid");
    expect(reactionFor("Table 4 · sent to kitchen")).toBe("send");
    expect(reactionFor("Payment settings saved")).toBe("saved");   // a word with "pay" in it is not a paid bill
    expect(reactionFor("Saved", "ok")).toBe("saved");
    expect(reactionFor("New version available", "info")).toBeNull();
  });

  it("the sign-in page shows it only where the app noted the add-on, and a property without it takes the note away", () => {
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    try {
      expect(signInAllowed()).toBe(false);
      noteSignIn(true); expect(signInAllowed()).toBe(true);
      noteSignIn(false); expect(signInAllowed()).toBe(false);
    } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
    expect(signInAllowed()).toBe(false);   // no storage at all (private mode, a server render): not shown
  });
});
