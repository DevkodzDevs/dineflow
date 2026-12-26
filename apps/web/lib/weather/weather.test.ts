import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { DEFAULT_FEATURES, FEATURES, featuresFor } from "@dineflow/shared";
import { fmtHour, placeOf, readForecast, roundPlace } from "./forecast";
import { seasonAt, seasonSky } from "./season";
import { REST, due, isSky, parseShown, skyFrom, wordsFor } from "./sky";

const day = (symbol: string, temp = 28, wind = 2, hour = 13) => skyFrom({ symbol, temp, wind, hour });

describe("the weather the robot feels", () => {
  it("is an Extras add-on, off by default", () => {
    const f = FEATURES.find((x) => x.key === "pet-weather");
    expect(f?.group).toBe("Extras"); expect(f?.on).toBe(false);
    expect(DEFAULT_FEATURES).not.toContain("pet-weather");
    expect(featuresFor("resort", ["pet-robot", "pet-weather"], null)).toEqual(["pet-robot", "pet-weather"]);
  });
  it("turns the forecast's symbol into one sky: what falls first, then wind, cold, night and heat", () => {
    expect(day("lightrainshowers_day")).toBe("rain"); expect(day("heavyrain")).toBe("rain");
    expect(day("rainandthunder", 28, 12)).toBe("storm"); expect(day("lightssnowshowersandthunder_day", 1)).toBe("storm");
    expect(day("lightsnow", -2)).toBe("snow"); expect(day("sleetshowers_night", 1, 9)).toBe("snow");
    expect(day("clearsky_day", 34, 9)).toBe("wind"); expect(day("fog", 24)).toBe("mist"); expect(day("cloudy", 14)).toBe("mist");
    expect(day("clearsky_day", 34)).toBe("sun"); expect(day("clearsky_day", 27)).toBe("off"); expect(day("cloudy", 33)).toBe("off");
    expect(day("fair_night", 25, 2, 21)).toBe("night"); expect(day("clearsky", 25, 2, 22)).toBe("night"); expect(day("partlycloudy_day", 32, 2, 21)).toBe("sun");
  });
  it("by season: suits the month and the hour in India, varies, and is the same on every device", () => {
    const at = (m: number, d: number, h: number) => Date.UTC(2027, m, d, h) - 330 * 60_000, seen = (m: number, h: number) => [...new Set(Array.from({ length: 28 }, (_, d) => seasonSky(at(m, d + 1, h))))].sort();
    expect([0, 1, 2, 4, 5, 8, 9, 11].map((m) => seasonAt(at(m, 1, 0)))).toEqual(["winter", "winter", "summer", "summer", "southwest", "southwest", "northeast", "northeast"]);
    expect(seen(0, 7)).toEqual(["mist", "wind"]); expect(seen(3, 13)).toEqual(["storm", "sun", "wind"]); expect(seen(10, 13)).toEqual(["rain", "storm", "sun", "wind"]); expect(seen(6, 13)).toContain("rain");
    for (let m = 0; m < 12; m++) for (let h = 0; h < 24; h++) for (const k of seen(m, h)) { expect(k).not.toBe("snow"); if (h >= 18 || h < 6) expect(k).not.toBe("sun"); else expect(k).not.toBe("night"); }
    expect(seasonSky(at(10, 5, 12))).toBe(seasonSky(at(10, 5, 13) + 59 * 60_000));
  });
  it("says it in words", () => { expect(wordsFor("lightrainshowers_day")).toBe("Light rain"); expect(wordsFor("partlycloudy_night")).toBe("Partly cloudy"); expect(wordsFor("something")).toBe("Ordinary weather"); });
  it("shows a new sky at once and the same one only after its rest; an ordinary sky never", () => {
    const t = 1_000_000_000;
    expect(due(null, "rain", t)).toBe(true); expect(due({ sky: "rain", at: t }, "rain", t + 60_000)).toBe(false); expect(due({ sky: "rain", at: t }, "rain", t + REST)).toBe(true);
    expect(due({ sky: "rain", at: t }, "storm", t + 1000)).toBe(true); expect(due(null, "off", t)).toBe(false); expect(due({ sky: "rain", at: t }, "rain", t - 5)).toBe(true);
    expect(parseShown('{"sky":"rain","at":5}')).toEqual({ sky: "rain", at: 5 }); expect(parseShown('{"sky":"lava","at":5}')).toBeNull(); expect(parseShown("{")).toBeNull(); expect(isSky("off")).toBe(true);
  });
  it("sends the place to about a kilometre, and nothing for a property without one", () => {
    expect(roundPlace("8.178012", 77.434567)).toBe("8.18,77.43");
    expect(placeOf({ attend_lat: 9.9, attend_lng: 78.1, lat: 8, lng: 77 })).toEqual([9.9, 78.1]); expect(placeOf({ attend_lat: null, attend_lng: null, lat: 8, lng: 77 })).toEqual([8, 77]);
    expect(roundPlace(...placeOf({}))).toBeNull();
    for (const [a, b] of [[null, 77], [undefined, undefined], ["", ""], [0, 0], [91, 10], ["x", 3]]) expect(roundPlace(a, b)).toBeNull();
  });
  it("reads the forecast and throws nothing at a broken one", () => {
    expect(readForecast(null)).toBeNull(); expect(readForecast({ properties: { timeseries: [{}] } })).toBeNull();
    expect(fmtHour(Date.parse("2026-12-25T18:35:00Z"))).toBe(0);
  });
});

describe("asking the forecast service", () => {
  const t0 = Date.parse("2026-12-25T07:30:00Z");   // 13:00 in India
  const body = { properties: { timeseries: [{ time: "2026-12-25T07:00:00Z", data: { instant: { details: { air_temperature: 26.4, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: "rain" } } } }] } };
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers({ now: t0 }); vi.stubEnv("WEATHER_CONTACT", "https://example.test"); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const answer = (status: number, headers: Record<string, string> = {}) => new Response(status === 304 ? null : JSON.stringify(body), { status, headers });

  it("asks nothing without a contact or a place", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f); const { weatherAt } = await import("./met");
    expect(await weatherAt(null, null)).toEqual({ off: "place" });
    vi.stubEnv("WEATHER_CONTACT", ""); expect(await weatherAt(8.1, 77.4)).toEqual({ off: "source" }); expect(f).not.toHaveBeenCalled();
  });
  it("keeps the answer until it expires, for two people at once too, then asks only whether it changed", async () => {
    const f = vi.fn(async (_u: string, _o: { headers: Record<string, string> }) => answer(200, { expires: new Date(t0 + 30 * 60_000).toUTCString(), "last-modified": "Fri, 25 Dec 2026 07:00:00 GMT" })); vi.stubGlobal("fetch", f);
    const { weatherAt } = await import("./met");
    const [a, b] = await Promise.all([weatherAt(8.178012, 77.43), weatherAt(8.1789, 77.4312)]);
    expect(a).toEqual({ sky: "rain", temp: 26, words: "Rain" }); expect(b).toEqual(a); expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toContain("lat=8.18&lon=77.43"); expect(f.mock.calls[0][1].headers["User-Agent"]).toBe("DineFlow/1.0 https://example.test");
    await weatherAt(8.18, 77.43); expect(f).toHaveBeenCalledTimes(1);
    vi.setSystemTime(t0 + 31 * 60_000); f.mockImplementation(async () => answer(304)); expect(await weatherAt(8.18, 77.43)).toEqual(a);
    expect(f.mock.calls[1][1].headers["If-Modified-Since"]).toBe("Fri, 25 Dec 2026 07:00:00 GMT");
  });
  it("shows nothing when the service is down, and does not hammer it", async () => {
    const f = vi.fn(async () => { throw new Error("down"); }); vi.stubGlobal("fetch", f); const { weatherAt } = await import("./met");
    expect(await weatherAt(9, 77)).toEqual({ off: "later" }); expect(await weatherAt(9, 77)).toEqual({ off: "later" }); expect(f).toHaveBeenCalledTimes(1);
  });
});
