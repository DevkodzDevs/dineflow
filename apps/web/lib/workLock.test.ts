import { describe, expect, it } from "vitest";
import { far, isLockedLevel, isShortMapLink, isWorkLocked, judge, metres, openWhenLocked, placeFromText } from "./workLock";

const P = { lat: 12.9716, lng: 77.5946, radius: 500 };
const north = (m: number) => [P.lat + m / 111195, P.lng] as const;

describe("the work area", () => {
  it("measures metres", () => { expect(metres(P.lat, P.lng, ...north(500))).toBeGreaterThan(497); expect(metres(P.lat, P.lng, ...north(500))).toBeLessThan(503); expect(metres(P.lat, P.lng, P.lat, P.lng)).toBe(0); });
  it("inside, outside, and the phone's own doubt", () => {
    expect(judge(P, ...north(300), 20)).toBe("in");
    expect(judge(P, ...north(600), 120)).toBe("in");          // the doubt reaches the edge
    expect(judge(P, ...north(700), 20)).toBe("out");
    expect(judge(P, ...north(900), 300)).toBe("out");
    expect(judge(P, ...north(700), 400)).toBe("unsure");      // more than 150 m of doubt is not given
    expect(judge(P, ...north(100), 3000)).toBe("unsure");     // a computer guessing by its internet address
    expect(judge(P, ...north(20000), 3000)).toBe("out");
  });
  it("a claimed wild accuracy never counts as inside", () => expect(judge(P, ...north(5000), 1e9)).toBe("unsure"));
  it("which pages stay open", () => {
    for (const p of ["/home", "/home?locked=x", "/me", "/attendance", "/chat/1"]) expect(openWhenLocked(p)).toBe(true);
    for (const p of ["/orders", "/billing", "/dashboard", "/", "/homestead", "/staff"]) expect(openWhenLocked(p)).toBe(false);
    expect(isLockedLevel("view")).toBe(false); expect(isLockedLevel("check")).toBe(true); expect(isLockedLevel(undefined)).toBe(false);
  });
  it("knows the database's refusal", () => { expect(isWorkLocked("Work is locked: punch in first.")).toBe(true); expect(isWorkLocked("table is locked")).toBe(false); });
  it("says a distance", () => { expect(far(300)).toBe("300 m"); expect(far(1234)).toBe("1.2 km"); expect(far(23400)).toBe("23 km"); });
});

describe("a place out of what is pasted", () => {
  it.each([
    ["12.971600, 77.594600", 12.9716, 77.5946],
    ["https://www.google.com/maps/place/Hotel/@12.9,77.5,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d12.9716!4d77.5946", 12.9716, 77.5946],
    ["https://www.google.com/maps/@12.9716,77.5946,17z", 12.9716, 77.5946],
    ["https://maps.google.com/?q=12.9716,77.5946", 12.9716, 77.5946],
    ["https://www.google.com/maps/search/12.9716,+77.5946?entry=tts", 12.9716, 77.5946],
    ["https://www.google.com/maps/search/?api=1&query=12.9716%2C77.5946", 12.9716, 77.5946],
  ])("%s", (t, lat, lng) => expect(placeFromText(t)).toEqual({ lat, lng }));
  it("nothing in it", () => { for (const t of ["", "Bengaluru", "https://maps.app.goo.gl/abc", "99.5, 77.1", "0.0, 0.0"]) expect(placeFromText(t)).toBeNull(); });
  it("follows only Google's short links", () => {
    expect(isShortMapLink("https://maps.app.goo.gl/abc")).toBe(true); expect(isShortMapLink("https://goo.gl/maps/abc")).toBe(true);
    for (const t of ["http://maps.app.goo.gl/x", "https://maps.app.goo.gl.evil.com/x", "https://goo.gl/x", "http://169.254.169.254/", "abc"]) expect(isShortMapLink(t)).toBe(false);
  });
});
