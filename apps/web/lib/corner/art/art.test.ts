import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { PAL, WORLDS, worldVars } from "./palette";
import { FOODS, GLAZES, PICTURES_V, SCENES, foodUrl, glazeUrl, hasOwnPlate, pictureUrl, sceneUrl, sceneVars, stockFood } from "./pictures";

/** The corner's pictures and colours: every picture the code names is a file, no file is left over, and every pair of colours can be read. */
const DIR = resolve(__dirname, "../../../public/corner");

describe("the pictures", () => {
  const named = [...SCENES, ...GLAZES.map((n) => `d${n}`), ...FOODS.map((f) => `f-${f}`)];

  it("names exactly the files that are there", () => {
    expect(readdirSync(DIR).sort()).toEqual(named.map((n) => `${n}.webp`).sort());
  });
  it("keeps them light: none over 90 KB, 1.3 MB in all", () => {
    const sizes = named.map((n) => statSync(join(DIR, `${n}.webp`)).size);
    expect(Math.max(...sizes)).toBeLessThan(90 * 1024);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(1.3 * 1024 * 1024);
  });
  it("asks for each with its version (they are served as immutable)", () => {
    for (const u of [pictureUrl("x"), sceneUrl("tray"), foodUrl("dosa"), glazeUrl(8)]) expect(u).toMatch(new RegExp(`^/corner/[\\w-]+\\.webp\\?v=${PICTURES_V}$`));
    for (const v of Object.values(sceneVars())) expect(existsSync(join(DIR, /\/corner\/([\w-]+\.webp)/.exec(v)![1]))).toBe(true);
  });
  it("gives a dish above the last glaze the last glaze", () => {
    expect(glazeUrl(8192)).toBe(glazeUrl(4096));
    expect(glazeUrl(2)).not.toBe(glazeUrl(4));
  });
});

describe("a dish with no photo of its own", () => {
  it("wears a photograph of the same dish, whatever the menu's spelling", () => {
    expect(stockFood("Masala dosa", true)).toBe("dosa");
    expect(stockFood("Idly - 2 nos", true)).toBe("podi");
    expect(stockFood("Chicken Briyani", false)).toBe("biryani");
    expect(stockFood("Kerala Porotta", true)).toBe("parotta");
    expect(stockFood("Paneer butter masala", true)).toBe("paneer");
    expect(stockFood("Chicken 65", false)).toBe("pepper");
    expect(stockFood("Gulab Jamun", true)).toBe("sweet");
    expect(hasOwnPlate("dosa")).toBe(true);
    expect(hasOwnPlate("paneer")).toBe(false);
  });
  it("never shows meat for a vegetarian dish, nor a vegetarian one for a dish with meat", () => {
    expect(stockFood("Veg biryani", true)).toBeNull();
    expect(stockFood("Mushroom biryani", true)).toBeNull();
    expect(stockFood("Onion pakoda", true)).toBeNull();
    expect(stockFood("Egg dosa", false)).toBeNull();
    expect(stockFood("Chicken samosa", false)).toBeNull();
  });
  it("is covered when we have no photograph of that kind of dish", () => {
    for (const n of ["Mutton chukka", "Prawn thokku", "Rasam shot", "Filter coffee", "", "கோழி பிரியாணி"]) expect(stockFood(n, false), n).toBeNull();
  });
});

/* ───────── contrast ───────── */

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const { ui, kitchen_rush: kr, menu_master: mm, lobby } = PAL;

describe("the colours", () => {
  const pairs: [string, string, string][] = [
    ["words on a sheet", ui.white, ui.sheet], ["quiet words on a sheet", ui.soft, ui.sheet], ["labels on a sheet", ui.muted, ui.sheet],
    ["words on a card", ui.soft, lobby.card], ["the best on a card", ui.muted, lobby.card],
    ["a button, light end", ui.btnInk, ui.btn[0]], ["a button, dark end", ui.btnInk, ui.btn[1]],
    ["a warning", ui.lowInk, ui.sheet],
    ["a ticket", ui.ink, kr.paper[0]], ["a ticket's number", ui.inkSoft, kr.paper[0]], ["a plate that is done", ui.inkDone, kr.paper[1]],
    ["Served", kr.stampGood, kr.paper[1]], ["Too late", kr.stampBad, kr.paper[1]],
    ["a price", ui.ink, mm.card[1]],
    ["the right price", mm.onMark, mm.right[0]], ["the right price, dark end", mm.onMark, mm.right[1]], ["the wrong price", mm.onMark, mm.wrong[0]], ["the wrong price, dark end", mm.onMark, mm.wrong[1]],
  ];
  for (const [what, a, b] of pairs) {
    // the two prices and the stamps are large bold text (3:1); everything else holds 4.5:1
    const need = /price, |the (right|wrong) price|Served|Too late/.test(what) ? 3 : 4.5;
    it(`${what} can be read (${need}:1)`, () => expect(ratio(a, b)).toBeGreaterThanOrEqual(need));
  }
  it("gives every world its custom properties, and no world takes a shared name", () => {
    const shared = new Set([...Object.keys(PAL.ui), ...Object.keys(PAL.plate).map((k) => `plate${k}`)]);
    for (const w of WORLDS) {
      for (const k of Object.keys(PAL[w])) expect(shared.has(k), `${w}.${k}`).toBe(false);
      const vars = worldVars(w);
      expect(vars["--g-btn-ink"]).toBe(ui.btnInk);
      expect(vars["--g-btn-1"]).toBe(ui.btn[0]);
      for (const [k, v] of Object.entries(vars)) { expect(k).toMatch(/^--g-[a-z0-9-]+$/); expect(v).toMatch(/^(#[0-9a-f]{6}|rgba\([\d.,]+\))$/); }
    }
  });
});
