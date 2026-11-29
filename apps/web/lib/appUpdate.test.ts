import { describe, expect, it } from "vitest";
import { appUpdate, changeLines, compareVersions, notesSince, shellOf, shellTag, siteUpdate, type VersionInfo } from "./appUpdate";

const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) DineFlow/1.2.0 Chrome/130.0.0.0 Electron/33.2.0 Safari/537.36";
const info = (over: Partial<VersionInfo["apps"]> = {}): VersionInfo => ({
  build: "dpl_new", builtAt: "2026-11-27T10:00:00.000Z", updates: [],
  apps: { android: { version: "1.0.2", url: "https://x/DineFlow-1.0.2.apk", file: "DineFlow-1.0.2.apk", notes: "New icon" },
    windows: { version: "1.2.0", url: "https://pub.r2.dev/DineFlow-Setup-1.2.0.exe", file: "DineFlow-Setup-1.2.0.exe", notes: null }, msstore: null, ...over },
});

describe("compareVersions", () => {
  it("compares number by number, not as text", () => {
    expect(compareVersions("1.10.0", "1.9.3")).toBe(1);
    expect(compareVersions("1.1.0", "1.1")).toBe(0);
    expect(compareVersions("1.0.1", "1.0.2")).toBe(-1);
    expect(compareVersions("junk", "0.0")).toBe(0);
  });
});

describe("shellOf", () => {
  it("reads the Windows app's version from its user agent", () => {
    expect(shellOf(`${WIN} DineFlowDesktop/1.1.1`, null)).toEqual({ kind: "windows", version: "1.1.1" });
  });
  it("treats a Windows app with no version token as 1.1.0", () => {
    expect(shellOf(WIN, null)).toEqual({ kind: "windows", version: "1.1.0" });
  });
  it("reads the Android app's tag, and an untagged one as 1.0.1", () => {
    expect(shellOf("Mozilla/5.0 (Linux; Android 14)", "android-1.0.2")).toEqual({ kind: "android", version: "1.0.2" });
    expect(shellOf("Mozilla/5.0 (Linux; Android 14)", "android")).toEqual({ kind: "android", version: "1.0.1" });
  });
  it("is null in a browser", () => {
    expect(shellOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)", null)).toBeNull();
  });
});

describe("shellTag", () => {
  it("finds the tag in the fragment the Android app opens", () => {
    expect(shellTag("#app=android-1.0.2")).toBe("android-1.0.2");
    expect(shellTag("#x=1&app=android")).toBe("android");
    expect(shellTag("#top")).toBeNull();
    expect(shellTag("#app=ios-1.0")).toBeNull();
  });
});

describe("siteUpdate", () => {
  it("is true only when both builds are known and differ", () => {
    expect(siteUpdate("dpl_old", { build: "dpl_new" })).toBe(true);
    expect(siteUpdate("dpl_new", { build: "dpl_new" })).toBe(false);
    expect(siteUpdate("", { build: "dpl_new" })).toBe(false);
    expect(siteUpdate("dpl_old", { build: "" })).toBe(false);
    expect(siteUpdate("dpl_old", null)).toBe(false);
  });
});

describe("appUpdate", () => {
  it("offers the newer file for this app", () => {
    expect(appUpdate({ kind: "windows", version: "1.1.0" }, info())).toMatchObject({ kind: "windows", version: "1.2.0", file: "DineFlow-Setup-1.2.0.exe" });
    expect(appUpdate({ kind: "android", version: "1.0.1" }, info())).toMatchObject({ kind: "android", version: "1.0.2", notes: "New icon" });
  });
  it("says nothing when the app is current or newer, or there is no file", () => {
    expect(appUpdate({ kind: "windows", version: "1.2.0" }, info())).toBeNull();
    expect(appUpdate({ kind: "windows", version: "1.3.0" }, info())).toBeNull();
    expect(appUpdate({ kind: "android", version: "1.0.1" }, info({ android: null }))).toBeNull();
    expect(appUpdate(null, info())).toBeNull();
  });
  it("leaves Windows to the Microsoft Store when DineFlow is on it", () => {
    expect(appUpdate({ kind: "windows", version: "1.0.0" }, info({ msstore: { url: "https://apps.microsoft.com/detail/9n", file: "9N" } }))).toBeNull();
  });
});

describe("notesSince", () => {
  const u = [
    { id: "a", title: "Old", notes: "", at: "2026-11-01T00:00:00Z" },
    { id: "b", title: "New", notes: "", at: "2026-11-27T09:00:00Z" },
    { id: "c", title: "Newest", notes: "", at: "2026-11-27T11:00:00Z" },
  ];
  it("keeps only the notes after this screen's build, newest first", () => {
    expect(notesSince(u, "2026-11-20T00:00:00Z").map((x) => x.id)).toEqual(["c", "b"]);
  });
  it("without a build time, the latest three", () => {
    expect(notesSince(u, "").map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});

describe("changeLines", () => {
  it("one change per line, bullets and blanks dropped", () => {
    expect(changeLines("- Faster bills\n\n• New report \r\n* Fixed iPad")).toEqual(["Faster bills", "New report", "Fixed iPad"]);
    expect(changeLines(null)).toEqual([]);
  });
});
