import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { WORLDS, worldVars } from "./art/palette";

/**
 * The Staff corner's look rules (T2). Source-scanning tests in the style of lib/back.test.ts:
 *  1. a colour literal (hex, rgb(), hsl()) lives only under lib/corner/art/ — the one exception to "colours are tokens";
 *  2. every `var(--g-*)` and every CSS-module class a game uses exists (a missing one is silent in the browser);
 *  3. nothing slow: no CSS filter, no backdrop-filter, no blend mode in the games' style sheets.
 */

const root = resolve(__dirname, "../..");
const CORNER_APP = join(root, "app/(app)/corner");
const CORNER_LIB = join(root, "lib/corner");
const ART = join(CORNER_LIB, "art");

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p: string) => relative(root, p).replace(/\\/g, "/");
const read = (p: string) => readFileSync(p, "utf8");

/** Files that may still carry a colour literal: `kit.ts` holds `themeColors`' fallbacks. */
const EXEMPT = new Set(["lib/corner/kit.ts"]);

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

describe("the corner's colours (look, T2)", () => {
  const sources = [...walk(CORNER_APP), ...walk(CORNER_LIB)]
    .filter((p) => /\.(tsx?|css)$/.test(p) && !/\.test\.tsx?$/.test(p))
    .filter((p) => !p.startsWith(ART + "\\") && !p.startsWith(ART + "/"))
    .filter((p) => !EXEMPT.has(rel(p)));

  it("scans the game files (guards against a path that matches nothing)", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.map(rel)).toContain("app/(app)/corner/games/MenuMaster.tsx");
    expect(sources.map(rel)).toContain("app/(app)/corner/play/GameFrame.tsx");
  });
  it("has no colour literal outside lib/corner/art/", () => {
    const bad = sources.filter((p) => COLOUR.test(read(p))).map(rel);
    expect(bad).toEqual([]);
  });
  it("keeps the exemption honest: kit.ts is the only exempt file", () => {
    expect([...EXEMPT]).toEqual(["lib/corner/kit.ts"]);
    expect(existsSync(join(root, "lib/corner/kit.ts"))).toBe(true);
  });
});

describe("the games' style sheets", () => {
  const css = walk(CORNER_APP).filter((p) => p.endsWith(".module.css"));
  const tsx = walk(CORNER_APP).filter((p) => p.endsWith(".tsx"));
  const bare = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "");

  it("finds them", () => { expect(css.length).toBeGreaterThanOrEqual(6); });

  it("uses only colours the palette gives (or the scope root sets)", () => {
    const given = new Set([...WORLDS.flatMap((w) => Object.keys(worldVars(w))), "--g-font", "--g-body", "--g-ease"]);
    const bad: string[] = [];
    for (const p of [...css, ...tsx]) for (const m of bare(p).matchAll(/var\((--g-[a-z0-9-]+)(,?)/g)) if (!given.has(m[1])) bad.push(`${rel(p)}: ${m[1]}`);
    expect(bad).toEqual([]);
  });
  it("has every class a component asks for", () => {
    const bad: string[] = [];
    for (const p of tsx) {
      const src = read(p);
      for (const [, name, from] of src.matchAll(/import (\w+) from "(\.[^"]+\.module\.css)"/g)) {
        const sheet = bare(join(p, "..", from));
        for (const m of src.matchAll(new RegExp(`(?<![\\w.])${name}\\.([a-zA-Z_]\\w*)`, "g"))) if (!new RegExp(`\\.${m[1]}(?![\\w-])`).test(sheet)) bad.push(`${rel(p)}: ${name}.${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("paints nothing slow", () => {
    for (const p of css) expect(bare(p), rel(p)).not.toMatch(/backdrop-filter|(^|[\s;{])filter\s*:|mix-blend-mode|background-blend-mode/);
  });
  it("keeps the art modules free of React and the DOM at import", () => {
    for (const p of walk(ART).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f))) {
      expect(read(p), rel(p)).not.toMatch(/^import /m);
      expect(bare(p).replace(/\/\/.*$/gm, ""), rel(p)).not.toMatch(/\bdocument\.|\bwindow\./);
    }
  });
});
