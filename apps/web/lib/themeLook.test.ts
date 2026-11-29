import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, isThemeChoice, lookFor, readThemeChoice, readThemeCookie, readThemeMark, settleTheme, THEME_CHOICES } from "./themeLook";

describe("what the page wears for each theme choice", () => {
  it("royal classic is the paper theme with its palette on top, whatever the device says", () => {
    expect(lookFor("royal", false)).toEqual({ theme: "paper", palette: "royal" });
    expect(lookFor("royal", true)).toEqual({ theme: "paper", palette: "royal" });
  });
  it("ember is the dark theme with its palette on top, whatever the device says", () => {
    expect(lookFor("ember", false)).toEqual({ theme: "dark", palette: "ember" });
    expect(lookFor("ember", true)).toEqual({ theme: "dark", palette: "ember" });
  });
  it("dark and paper wear their own name and no palette; follow-device is dark or paper only", () => {
    expect(lookFor("dark", true)).toEqual({ theme: "dark", palette: null });
    expect(lookFor("paper", false)).toEqual({ theme: "paper", palette: null });
    expect(lookFor("system", true)).toEqual({ theme: "paper", palette: null });
    expect(lookFor("system", false)).toEqual({ theme: "dark", palette: null });
  });
  it("there are four themes and follow-device, in the picker's order", () => {
    expect(THEME_CHOICES).toEqual(["dark", "paper", "royal", "ember", "system"]);
  });
  it("reads every choice from the cookie; no choice (or a broken one) means dark — the default (2026-11-29)", () => {
    expect(DEFAULT_THEME).toBe("dark");
    for (const c of THEME_CHOICES) expect(readThemeCookie(`a=1; df-theme=${c}; b=2`)).toBe(c);
    expect(readThemeCookie("df-theme=neon")).toBe("dark");
    expect(readThemeCookie("df-theme=embers")).toBe("dark");
    expect(readThemeCookie("")).toBe("dark");
    // never chosen is told apart from chosen dark
    expect(readThemeChoice("")).toBeNull();
    expect(readThemeChoice("df-theme=dark")).toBe("dark");
  });
  it("the mark cookie is its own name — df-theme-saved never reads as df-theme, nor the other way", () => {
    expect(readThemeMark("df-theme=royal")).toBeNull();
    expect(readThemeChoice("df-theme-saved=royal")).toBeNull();
    expect(readThemeMark("df-theme=paper; df-theme-saved=royal")).toBe("royal");
    expect(readThemeChoice("df-theme-saved=royal; df-theme=paper")).toBe("paper");
  });
  it("the retired colourful themes (0117, 0118) are no longer choices — a cookie still carrying one opens dark", () => {
    expect(readThemeCookie("df-theme=colour")).toBe("dark");
    expect(readThemeCookie("df-theme=bright")).toBe("dark");
    expect(isThemeChoice("colour")).toBe(false);
    expect(isThemeChoice("bright")).toBe(false);
    expect(isThemeChoice("royal")).toBe(true);
    expect(isThemeChoice(null)).toBe(false);
  });
});

describe("a chosen theme stays until it is changed (settleTheme, 2026-11-29)", () => {
  it("a device that never chose: the person's saved theme, else dark", () => {
    expect(settleTheme(null, null, null)).toEqual({ wear: "dark", save: false });
    expect(settleTheme(null, null, "ember")).toEqual({ wear: "ember", save: false });
  });
  it("device and login agree: nothing to do", () => {
    expect(settleTheme("royal", "royal", "royal")).toEqual({ wear: "royal", save: false });
    expect(settleTheme("royal", null, "royal")).toEqual({ wear: "royal", save: false });
  });
  it("nothing saved on the login yet: this device's choice is kept and saved", () => {
    expect(settleTheme("paper", null, null)).toEqual({ wear: "paper", save: true });
  });
  it("chosen here and the save failed or has not landed: kept, and saved again — never put back to the old one", () => {
    // picked ember, last saved dark, the login still says dark (the bug: the next page wore dark again)
    expect(settleTheme("ember", "dark", "dark")).toEqual({ wear: "ember", save: true });
  });
  it("chosen on another device since: this device, still on what it last saved, follows", () => {
    expect(settleTheme("dark", "dark", "royal")).toEqual({ wear: "royal", save: false });
  });
  it("a device that has no mark (before this rule, or after sign-out) takes the login's theme", () => {
    expect(settleTheme("paper", null, "ember")).toEqual({ wear: "ember", save: false });
  });
});
