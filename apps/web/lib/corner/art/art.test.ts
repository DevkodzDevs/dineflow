import { describe, it, expect } from "vitest";
import type { Piece } from "./svg";
import { svgDataUrl } from "./svg";
import { ART as PEOPLE, MOODS, BAT_PIVOT, BATTER_BAT_PIVOT, BAT_REST_DEG } from "./people";
import { ART as FOOD, DISHES, plateFor } from "./food";
import { ART as LOBBY } from "./lobby";
import { PAL, WORLDS, worldVars } from "./palette";
import { coverRect, spriteSize, MAX_SPRITE_SIDE } from "./sprite";

/** Every finished piece in every art module. Later tasks add their module here. */
const ALL: Record<string, Piece> = { ...PEOPLE, ...FOOD, ...LOBBY };

/* ───────── contrast ───────── */

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe("art rules (look, T2) — every piece is a self-contained document", () => {
  it("has the pieces the plan asks for", () => {
    expect(Object.keys(PEOPLE)).toEqual([
      "ravi_idle", "ravi_cheer", "ravi_oops", "ravi_bust_idle", "ravi_bust_cheer", "ravi_bust_oops",
      "selvi_idle", "selvi_cheer", "selvi_oops", "selvi_bust_idle", "selvi_bust_cheer", "selvi_bust_oops",
      "batter", "bat", "bowler", "fielder",
    ]);
    expect(Object.keys(FOOD)).toEqual(["plate", ...DISHES]);
    expect(Object.keys(LOBBY)).toEqual(["popper", "glow", "ball", "super_over_scene", "kitchen_scene", "quiz_scene", "carrom_scene"]);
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
        expect(p.w).toBeGreaterThan(0); expect(p.h).toBeGreaterThan(0);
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
      it("is well-formed (tags balance)", () => {
        const stack: string[] = [];
        for (const m of p.svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
          const [, close, name, , self] = m;
          if (self) continue;
          if (close) expect(stack.pop(), `</${name}>`).toBe(name);
          else stack.push(name);
        }
        expect(stack).toEqual([]);
      });
      it("makes a data URL that decodes to the same string, kept once", () => {
        const u = svgDataUrl(p.svg);
        expect(u.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
        expect(decodeURIComponent(u.slice(u.indexOf(",") + 1))).toBe(p.svg);
        expect(svgDataUrl(p.svg)).toBe(u);
      });
    });
  }

  it("never lets two pieces of a family share a viewBox by accident: a bust is a crop of the same drawing", () => {
    for (const who of ["ravi", "selvi"] as const) for (const mood of MOODS) {
      const full = PEOPLE[`${who}_${mood}` as keyof typeof PEOPLE], bust = PEOPLE[`${who}_bust_${mood}` as keyof typeof PEOPLE];
      const body = (s: string) => s.slice(s.indexOf(">") + 1);
      expect(body(bust.svg)).toBe(body(full.svg));
      expect(bust.h).toBeLessThan(full.h);
      expect(bust.svg).not.toBe(full.svg);
    }
  });
  it("changes only mouth and brows between moods", () => {
    for (const who of ["ravi", "selvi"] as const) {
      const lines = (m: string) => PEOPLE[`${who}_${m}` as keyof typeof PEOPLE].svg.split("\n");
      const idle = lines("idle");
      for (const m of ["cheer", "oops"]) {
        const other = lines(m);
        const diff = other.filter((l) => !idle.includes(l)).concat(idle.filter((l) => !other.includes(l)));
        // every changed line is a brow line or a mouth line: dark-brown strokes / the mouth's reds
        expect(diff.length, `${who} ${m}`).toBeGreaterThan(0);
        for (const l of diff) expect(l, l).toMatch(/stroke="#1d1411"|#5a2414|#7a1f2b|#e8667a|#ff7a8a/);
      }
    }
  });
  it("documents the bat's pivot and keeps it inside its pieces", () => {
    const b = ALL.bat, bt = ALL.batter;
    expect(BAT_REST_DEG).toBe(-28);
    expect(BATTER_BAT_PIVOT).toEqual({ x: 196, y: 100 });
    const [x, y] = /viewBox="(-?[\d.]+) (-?[\d.]+)/.exec(b.svg)!.slice(1).map(Number);
    // the pivot of the mock's group, (196, 100), sits at (24, 244) of the bat's box
    expect(BAT_PIVOT).toEqual({ x: 196 - x, y: 100 - y });
    expect(BAT_PIVOT.x).toBeLessThan(b.w); expect(BAT_PIVOT.y).toBeLessThan(b.h);
    expect(BATTER_BAT_PIVOT.x).toBeLessThan(bt.w); expect(BATTER_BAT_PIVOT.y).toBeLessThan(bt.h);
    // the bat is no longer inside the batter
    expect(bt.svg).not.toContain("rotate(");
    expect(bt.svg).not.toContain('height="164"');
  });
  it("draws the batter's 7 as a path, with no name on the shirt", () => {
    expect(ALL.batter.svg).toContain('fill="#ffd23f" stroke="#1e3a8a"');
    expect(ALL.batter.svg).not.toMatch(/RAVI|>7</);
  });
});

describe("plateFor (look, T2)", () => {
  it("answers with one of the seven dishes", () => {
    for (const n of ["Biryani", "x", "", "Anything at all", "சாதம்"]) expect(DISHES).toContain(plateFor(n, null));
  });
  it("reads the keywords in the name", () => {
    expect(plateFor("Chicken Biryani", "Main course")).toBe("biryani");
    expect(plateFor("Veg Fried Rice", "")).toBe("biryani");
    expect(plateFor("Curd Rice")).toBe("biryani");
    expect(plateFor("Masala Dosa")).toBe("dosa");
    expect(plateFor("Idli Sambar")).toBe("dosa");
    expect(plateFor("Medu Vada", "Tiffin")).toBe("dosa");
    expect(plateFor("Gulab Jamun", "Dessert")).toBe("jamun");
    expect(plateFor("Ice Cream")).toBe("jamun");
    expect(plateFor("Fresh Lime Soda", "Drinks")).toBe("soda");
    expect(plateFor("Filter Coffee")).toBe("soda");
    expect(plateFor("Mango Lassi")).toBe("soda");
    expect(plateFor("Kerala Parotta")).toBe("parotta");
    expect(plateFor("Butter Naan", "Breads")).toBe("parotta");
    expect(plateFor("Paneer Butter Masala", "Main course")).toBe("paneer");
    expect(plateFor("Dal Tadka")).toBe("paneer");
    expect(plateFor("Chicken 65", "Starters")).toBe("c65");
    expect(plateFor("Gobi Manchurian")).toBe("c65");
    expect(plateFor("Tandoori Chicken")).toBe("c65");
  });
  it("ignores case, punctuation and a plural", () => {
    expect(plateFor("  IDLIS & vada!! ")).toBe("dosa");
    expect(plateFor("MEALS")).toBe("biryani");
    expect(plateFor("lime-soda")).toBe("soda");
  });
  it("lets the name decide before the category does, then falls back to the category", () => {
    expect(plateFor("Chicken Biryani", "Starters")).toBe("biryani");
    expect(plateFor("House special", "Desserts")).toBe("jamun");
    expect(plateFor("Chef's choice", "Beverages")).toBe("soda");
    expect(plateFor("Whatever", "Main course")).toBe("paneer");
  });
  it("is stable: no keyword gives the same dish every time, whatever else was asked in between", () => {
    const first = plateFor("Zzyzx Surprise", "Odd");
    for (let i = 0; i < 5; i++) { plateFor("Other Thing"); expect(plateFor("Zzyzx Surprise", "Odd")).toBe(first); }
    expect(plateFor("  zzyzx surprise ", "Different category")).toBe(first);   // the hash reads the name only, trimmed and lower-cased
  });
  it("spreads unknown names over all seven dishes", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(plateFor(`Qx${i}z`));
    expect(seen.size).toBe(DISHES.length);
  });
});

describe("palette (look, T2)", () => {
  it("makes --g-* variables for every world and keeps the shared ones", () => {
    for (const w of WORLDS) {
      const v = worldVars(w);
      expect(Object.keys(v).length).toBeGreaterThan(10);
      for (const [k, val] of Object.entries(v)) { expect(k).toMatch(/^--g-[a-z0-9-]+$/); expect(typeof val).toBe("string"); expect(val.length).toBeGreaterThan(3); }
      expect(v["--g-ink"]).toBe(PAL.ui.ink);
      expect(v["--g-gold-1"]).toBe(PAL.ui.gold[0]);
      expect(v["--g-gold-2"]).toBe(PAL.ui.gold[1]);
    }
    expect(worldVars("menu_master")["--g-answer-violet-ink"]).toBe("#ffffff");
    expect(worldVars("super_over")["--g-sky-1"]).toBe("#0b1d4d");
    expect(worldVars("carrom")["--g-pocket-2"]).toBe("#2a160a");
  });
  it("never reuses a shared name: no world key collides with the UI's (the kebab-cased variable would)", () => {
    const shared = new Set(Object.keys(PAL.ui));
    for (const w of WORLDS) for (const k of Object.keys(PAL[w])) expect(shared.has(k), `${w}.${k}`).toBe(false);
  });
  it("gives each world only hex or rgba strings", () => {
    for (const w of WORLDS) for (const val of Object.values(worldVars(w))) expect(val).toMatch(/^(#[0-9a-f]{6}|rgba\([\d., ]+\))$/i);
  });

  const pairs: [string, string, string, number][] = [
    ["ink on the chip", PAL.ui.ink, PAL.ui.chip, 7],
    ["gold ink on gold chip (top)", PAL.ui.goldInk, PAL.ui.gold[0], 7],
    ["gold ink on gold chip (bottom)", PAL.ui.goldInk, PAL.ui.gold[1], 4.5],
    ["pill text on the pill", PAL.ui.pillInk, PAL.ui.pill, 4.5],
    ["bug text on the score bug", PAL.super_over.bugInk, PAL.super_over.bug, 4.5],
    ["white on a four", PAL.ui.white, PAL.super_over.four, 4.5],
    ["white on a six", PAL.ui.white, PAL.super_over.six, 4.5],
    ["white on a wicket", PAL.ui.white, PAL.super_over.wicket, 4.5],
    ["ink on a single", PAL.super_over.bug, PAL.ui.white, 7],
    ["card ink on the paper card", PAL.menu_master.cardInk, PAL.ui.white, 7],
    ["lobby ink on the white timer", PAL.lobby.panelInk, PAL.ui.white, 7],
    ["kitchen ink on the plate", PAL.kitchen_rush.dishInk, PAL.kitchen_rush.plate[1], 7],
    ["kitchen ink on the ticket paper", PAL.kitchen_rush.dishInk, PAL.kitchen_rush.paper, 7],
    ["carrom ink on the player card", PAL.carrom.cardInk, PAL.carrom.card, 7],
    ["turn pill text", PAL.carrom.turnInk, PAL.carrom.turn, 4.5],
  ];
  for (const [name, fg, bg, min] of pairs) {
    it(`holds ${min}:1 — ${name}`, () => { expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min); });
  }
  for (const a of ["answerPink", "answerBlue", "answerYellow", "answerViolet"] as const) {
    it(`holds 4.5:1 on both stops of ${a}`, () => {
      const c = PAL.menu_master[a];
      expect(ratio(c.ink, c.top)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.ink, c.bottom)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("keeps green for 'right': no answer is green", () => {
    for (const a of ["answerPink", "answerBlue", "answerYellow", "answerViolet"] as const) {
      const c = PAL.menu_master[a];
      for (const hex of [c.top, c.bottom]) { const n = parseInt(hex.slice(1), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255; expect(g > r && g > b, `${a} ${hex}`).toBe(false); }
    }
  });
});

describe("sprites (look, T2) — the pure parts", () => {
  it("sizes a sprite at device pixels and caps the side", () => {
    expect(spriteSize(100, 200, 2)).toEqual({ w: 200, h: 400, scale: 2 });
    const big = spriteSize(1500, 700, 2);
    expect(Math.max(big.w, big.h)).toBeLessThanOrEqual(MAX_SPRITE_SIDE);
    expect(big.w / big.h).toBeCloseTo(1500 / 700, 1);
    expect(spriteSize(0, 0, 0)).toEqual({ w: 1, h: 1, scale: 1 });
  });
  it("cover-fits: crops the long side, never stretches", () => {
    const r = coverRect(200, 100, 100, 100);            // a wide source in a square box
    expect(r.sh).toBe(100); expect(r.sw).toBe(100);
    expect(r.sx).toBe(50); expect(r.sy).toBe(0);
    const left = coverRect(200, 100, 100, 100, 0, 0);
    expect(left.sx).toBe(0);
    const right = coverRect(200, 100, 100, 100, 1, 1);
    expect(right.sx).toBe(100);
    const tall = coverRect(100, 200, 100, 100);
    expect(tall.sw).toBe(100); expect(tall.sh).toBe(100); expect(tall.sy).toBe(50);
    expect(coverRect(100, 100, 50, 50)).toEqual({ sx: 0, sy: 0, sw: 100, sh: 100 });
  });
  it("imports in node with no DOM", async () => {
    const m = await import("./sprite");
    expect(typeof m.loadSprite).toBe("function");
    await expect(m.loadSprite("<svg/>", 10, 10, 1)).rejects.toThrow();
  });
});
