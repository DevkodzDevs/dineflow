import { describe, expect, it } from "vitest";
import { ART, CROWN, FACES, FACE_VALUES, faceOf, faceVars, iconOf } from "./doubleUp";

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe("Double Up art: the plate ramp", () => {
  it("has a face for every value from 2 to 4096, in order", () => {
    expect(FACE_VALUES).toEqual([2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096]);
  });
  for (const v of FACE_VALUES) {
    it(`${v}: the number holds 4.5:1 on both stops of its face, and the rim is darker than the face`, () => {
      const f = FACES[v];
      expect(ratio(f.ink, f.a), "ink on top").toBeGreaterThanOrEqual(4.5);
      expect(ratio(f.ink, f.b), "ink on bottom").toBeGreaterThanOrEqual(4.5);
      expect(lum(f.rim)).toBeLessThan(lum(f.b));
      for (const c of Object.values(f)) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    });
  }
  it("gives neighbouring values different faces", () => {
    for (let i = 1; i < FACE_VALUES.length; i++) expect(FACES[FACE_VALUES[i]].b).not.toBe(FACES[FACE_VALUES[i - 1]].b);
  });
  it("a value past the table wears the last face, and the custom properties are the face", () => {
    expect(faceOf(8192)).toBe(FACES[4096]);
    expect(faceVars(2)).toEqual({ "--du-a": FACES[2].a, "--du-b": FACES[2].b, "--du-rim": FACES[2].rim, "--du-ink": FACES[2].ink });
  });
});

describe("Double Up art: pictures", () => {
  it("shows a picture from 64 up and none below", () => {
    for (const v of [2, 4, 8, 16, 32]) expect(iconOf(v)).toBeNull();
    for (const v of [64, 128, 256, 512, 1024, 2048, 4096, 8192]) expect(iconOf(v)).not.toBeNull();
    expect(iconOf(64)!.prefix).toBe("dosa");
    expect(iconOf(2048)).toBe(CROWN);
  });
  it("the crown is a self-contained document that follows the art rules", () => {
    const p = ART.crown;
    expect(p.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" ')).toBe(true);
    expect(p.svg).toContain(`width="${p.w}" height="${p.h}"`);
    for (const tag of ["text", "filter", "image", "foreignObject", "style", "script", "use"]) expect(new RegExp(`<${tag}[\\s>/]`, "i").test(p.svg), tag).toBe(false);
    const ids = [...p.svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    for (const id of ids) expect(id.startsWith(`${p.prefix}-`), id).toBe(true);
    for (const m of p.svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(m[1]);
  });
});
