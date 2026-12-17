import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative } from "node:path";

/**
 * The Staff corner's look rules (T2). Source-scanning tests in the style of lib/back.test.ts:
 *  1. a colour literal (hex, rgb(), hsl()) lives only under lib/corner/art/ — the one exception to "colours are tokens";
 *  2. the files in the Corner page's chunk import only art/palette and art/svg, never the art itself.
 */

const root = resolve(__dirname, "../..");
const CORNER_APP = join(root, "app/(app)/corner");
const CORNER_LIB = join(root, "lib/corner");
const ART = join(CORNER_LIB, "art");

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p: string) => relative(root, p).replace(/\\/g, "/");
const read = (p: string) => readFileSync(p, "utf8");

/** Files that may still carry a colour literal. `kit.ts` holds `themeColors`' fallbacks until T8 deletes them. */
const EXEMPT = new Set(["lib/corner/kit.ts"]);

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

describe("the corner's colours (look, T2)", () => {
  const sources = [...walk(CORNER_APP), ...walk(CORNER_LIB)]
    .filter((p) => /\.(tsx?|css)$/.test(p) && !/\.test\.tsx?$/.test(p))
    .filter((p) => !p.startsWith(ART + "\\") && !p.startsWith(ART + "/"))
    .filter((p) => !EXEMPT.has(rel(p)));

  it("scans the game files (guards against a path that matches nothing)", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.map(rel)).toContain("app/(app)/corner/games/Carrom.tsx");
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

describe("the art stays out of the page chunk (look, T2)", () => {
  /** Files the Corner page imports statically: what they pull in loads with /corner. `WorldBackdrop.tsx` and `hud.tsx` arrive with T3. */
  const PAGE_CHUNK = ["CornerGames.tsx", "page.tsx", "play/GameFrame.tsx", "play/LockOverlay.tsx", "play/hud.tsx", "play/registry.tsx", "play/WorldBackdrop.tsx", "play/Art.tsx"];
  const present = PAGE_CHUNK.map((f) => join(CORNER_APP, f)).filter(existsSync);

  /** Every static import specifier (`from "x"` and `import "x"`); a dynamic `import("x")` is a different chunk and is not one. */
  const imports = (src: string) => [...src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^"'`;]*?\bfrom\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g)].map((m) => m[1] ?? m[2]);

  it("lists the files that exist now", () => {
    expect(present.map((p) => rel(p).replace("app/(app)/corner/", ""))).toEqual(expect.arrayContaining(["CornerGames.tsx", "page.tsx", "play/GameFrame.tsx", "play/registry.tsx", "play/Art.tsx"]));
  });
  it("imports only art/palette and art/svg from the art folder", () => {
    for (const p of present) {
      for (const spec of imports(read(p))) {
        if (!/corner\/art(\/|$)/.test(spec)) continue;
        expect(spec, `${rel(p)} imports ${spec}`).toMatch(/corner\/art\/(palette|svg)$/);
      }
    }
  });
  it("imports no art module by a relative path either", () => {
    for (const p of present) {
      for (const spec of imports(read(p))) {
        expect(spec, `${rel(p)} imports ${spec}`).not.toMatch(/^\.{1,2}\/(.*\/)?art\/(people|food|stadium|kitchen|stage|carrom|lobby|sprite)$/);
      }
    }
  });
  it("keeps the art modules free of React and the DOM at import", () => {
    for (const p of walk(ART).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f))) {
      const src = read(p);
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(imports(src).filter((s) => !s.startsWith("./")), rel(p)).toEqual([]);
      if (!/sprite\.ts$/.test(p)) expect(code, rel(p)).not.toMatch(/\bdocument\.|\bwindow\./);
    }
  });
});
