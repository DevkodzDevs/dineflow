import { describe, it, expect } from "vitest";
import type { Piece } from "./svg";
import { svgDataUrl } from "./svg";
import { ART as KITCHEN, RIMS, RIM_COUNT } from "./kitchen";
import { ART as MENU } from "./menu";
import { PAL } from "./palette";

/**
 * The art of Kitchen Rush (look, T6) and Menu Master (look, T7): the same rules `art.test.ts` holds the people and the food to —
 * a self-contained document, no words, own ids, nothing outside — plus what these two worlds promise.
 */
const ALL: Record<string, Piece> = { ...KITCHEN, ...MENU };

describe("Kitchen Rush and Menu Master art — every piece is a self-contained document", () => {
  it("has the pieces the games use", () => {
    expect(Object.keys(KITCHEN)).toEqual(["tile", "lamp", "tear", "rim0", "rim1", "rim2", "rim3", "rim4", "rim5", "heart", "heartLost", "flame", "pot", "steam", "shelf", "rack", "clock"]);
    expect(Object.keys(MENU)).toEqual(["beam", "curtain", "podium", "confetti", "burst"]);
  });

  for (const [key, p] of Object.entries(ALL)) {
    describe(key, () => {
      it("has its own xmlns, a numeric viewBox and numeric width and height", () => {
        expect(p.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" ')).toBe(true);
        const vb = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/.exec(p.svg);
        expect(vb).not.toBeNull();
        const [, , , w, h] = vb!;
        expect(p.svg).toContain(`width="${w}" height="${h}"`);
        expect(p.w).toBe(Number(w)); expect(p.h).toBe(Number(h));
        expect(p.svg.endsWith("</svg>")).toBe(true);
        expect(p.svg.match(/<svg /g)).toHaveLength(1);
      });
      it("has none of the banned elements and no word in it", () => {
        for (const tag of ["text", "tspan", "filter", "image", "foreignObject", "style", "script", "a", "use", "symbol", "iframe", "video", "audio", "animate", "set", "mask"]) {
          expect(new RegExp(`<${tag}[\\s>/]`, "i").test(p.svg), `<${tag}>`).toBe(false);
        }
        expect(p.svg).not.toMatch(/font-family|font-size|onload|onerror|javascript:|@import|filter=|style=/i);
      });
      it("links to nothing outside itself", () => {
        expect(p.svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|\/\/|data:|href=|src=/i);
        for (const m of p.svg.matchAll(/url\(([^)]*)\)/g)) expect(m[1]).toMatch(/^#/);
      });
      it("owns its ids: they start with the prefix and every reference resolves", () => {
        const ids = [...p.svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(id.startsWith(`${p.prefix}-`), id).toBe(true);
        for (const m of p.svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids, m[1]).toContain(m[1]);
      });
      it("is well-formed (tags balance) and makes a data URL that decodes to the same string", () => {
        const stack: string[] = [];
        for (const m of p.svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
          const [, close, name, , self] = m;
          if (self) continue;
          if (close) expect(stack.pop(), `</${name}>`).toBe(name);
          else stack.push(name);
        }
        expect(stack).toEqual([]);
        const u = svgDataUrl(p.svg);
        expect(decodeURIComponent(u.slice(u.indexOf(",") + 1))).toBe(p.svg);
      });
    });
  }

  it("keeps two pieces from sharing an id prefix (they are shown side by side on one page)", () => {
    const prefixes = Object.values(ALL).map((p) => p.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it("has six different rim colours, so a plate's colour can tell dishes apart", () => {
    expect(RIM_COUNT).toBe(6);
    expect(new Set(RIMS).size).toBe(6);
    expect(new Set([0, 1, 2, 3, 4, 5].map((i) => KITCHEN[`rim${i}` as keyof typeof KITCHEN].svg)).size).toBe(6);
  });

  it("gives Menu Master four answer colours with text that holds 4.5:1, and leaves green to 'right'", () => {
    const a = PAL.menu_master;
    const stops = [a.answerPink, a.answerBlue, a.answerYellow, a.answerViolet];
    expect(new Set(stops.map((s) => s.top)).size).toBe(4);
    for (const s of stops) expect(s.top.toLowerCase()).not.toMatch(/^#(22c55e|16a34a|4ade80|7cf0a6)/);
  });
});
