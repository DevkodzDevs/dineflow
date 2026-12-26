import { describe, expect, it } from "vitest";
import { INGREDIENT_VOCAB } from "@dineflow/shared";
import { KNOWN, WHICH } from "./words";
import { asSaid, find, inUnit, knownFor, oddOne, pickWhich, readPantry, starter, toUnit, type Have } from "./read";

const have: Have[] = [
  { id: "1", name: "Basmati rice", unit: "kg", pack_qty: 25, cost_per_unit: 95 }, { id: "2", name: "Idli rice", unit: "kg" }, { id: "3", name: "Sunflower oil", unit: "l", pack_qty: 15 },
  { id: "4", name: "Tomato", unit: "kg" }, { id: "5", name: "Turmeric", unit: "g" }, { id: "6", name: "Eggs", unit: "pcs" }, { id: "7", name: "Vengayam", unit: "kg" },
];
const s = (t: string, h: Have[] = []) => readPantry(t, h).map((l) => `${l.name}|${l.qty ?? "-"}|${l.unit}${l.cost !== null ? `|₹${l.cost}` : ""}${l.which.length ? "|?" : ""}${l.fresh ? "|new" : ""}`);

describe("the list", () => {
  it("knows every item the standard recipes use, once, with a Tamil name", () => {
    const names = KNOWN.map((k) => k.name);
    expect(new Set(names).size).toBe(names.length);
    expect(Object.keys(INGREDIENT_VOCAB).filter((n) => !names.includes(n))).toEqual([]);
    expect(KNOWN.filter((k) => !/[\u0B80-\u0BFF]/.test(k.ta)).map((k) => k.name)).toEqual([]);
    expect(KNOWN.every((k) => k.low > 0 && k.full > k.low)).toBe(true);
    expect(Object.values(WHICH).flat().filter((n) => !names.includes(n))).toEqual([]);
  });
});

describe("reading", () => {
  it("one item a line, commas, and all in one breath", () => {
    const want = ["Tomato|10|kg", "Onion|5|kg", "Milk|3|l"];
    expect(s("tomato 10 kg\nonion 5kg\nmilk 3 litre")).toEqual(want);
    expect(s("tomato 10 kg, onion 5 kilo and milk 3 l")).toEqual(want);
    expect(s("tomato 10 kilo onion 5 kilo milk 3 litre")).toEqual(want);
    expect(s("10 kg tomato 5 kg onion 3 litres of milk")).toEqual(want);
    expect(s("1. tomato - 10 kg\n2. onion - 5 kg\n3. milk: 3 l")).toEqual(want);
  });
  it("Tamil, Tanglish and number words", () => {
    expect(s("தக்காளி பத்து கிலோ வெங்காயம் 5 கிலோ")).toEqual(["Tomato|10|kg", "Onion|5|kg"]);
    expect(s("thakkali irupathi anju kilo vandhuchu")).toEqual(["Tomato|25|kg"]);
    expect(s("paal arai litre, uppu rendu kilo")).toEqual(["Milk|0.5|l", "Salt|2000|g"]);
    expect(s("twenty five kg potato")).toEqual(["Potato|25|kg"]);
    expect(s("two hundred lemon")).toEqual(["Lemon|200|pcs"]);
    expect(s("onnarai kilo ginger")).toEqual(["Ginger|1.5|kg"]);
  });
  it("money: a total is shared, a rate is taken as it is", () => {
    expect(s("tomato 10 kg 400 rupees")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg 400")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg ₹400")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg @ 40")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg 40 per kg")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg ₹40/kg")).toEqual(["Tomato|10|kg|₹40"]);
    expect(s("tomato 10 kg 400 rupees onion 5 kg 200 rupees")).toEqual(["Tomato|10|kg|₹40", "Onion|5|kg|₹40"]);
    expect(s("ghee 2 kg rs 1,200")).toEqual(["Ghee|2|kg|₹600"]);
    expect(s("turmeric 1 kg at 300 rupees", have)).toEqual(["Turmeric|1000|g|₹0.3"]);
  });
  it("bags: what one holds is known, said, or asked", () => {
    expect(s("2 bags basmati", have)).toEqual(["Basmati rice|50|kg"]);
    expect(s("basmati 2 moottai", have)).toEqual(["Basmati rice|50|kg"]);
    expect(s("maida 2 bags 50 kg")).toEqual(["Maida|100|kg"]);
    expect(s("maida 2 x 50 kg")).toEqual(["Maida|100|kg"]);
    expect(s("2 bags maida 50 kg")).toEqual(["Maida|100|kg"]);
    const [l] = readPantry("maida 2 bags", []); expect(l.qty).toBeNull(); expect(l.packs).toEqual({ n: 2, word: "bag", each: null });
    expect(s("5 packets of 1 kg salt")).toEqual(["Salt|5000|g"]);
  });
  it("counts, dozens and trays", () => {
    expect(s("eggs 5 trays")).toEqual(["Eggs|150|pcs"]);
    expect(s("banana 2 dozen")).toEqual(["Banana|24|pcs"]);
    expect(s("muttai 100")).toEqual(["Eggs|100|pcs"]);
  });
  it("a name with a number in it keeps it", () => {
    expect(s("chicken 65 masala 500 g")).toEqual(["Chicken 65 masala|500|g"]);
    expect(s("water bottle 24")).toEqual(["Drinking water bottle|24|pcs"]);
  });
  it("the same thing in another language is not added twice", () => {
    expect(find("onion", have).id).toBe("7"); expect(find("pyaz", have).id).toBe("7"); expect(find("வெங்காயம்", have).id).toBe("7");
    expect(find("thakkali", have).id).toBe("4"); expect(find("tomatos", have).id).toBe("4"); expect(find("tometo", have).id).toBe("4");
    expect(s("onion 5 kg, vengayam 3 kg")).toEqual(["Onion|8|kg"]);
  });
  it("one word for several things asks which, unless the pantry keeps one", () => {
    const [r] = readPantry("rice 25 kg", have); expect(r.which.map((w) => w.name)).toEqual(["Basmati rice", "Idli rice"]);
    expect(s("oil 5 litre", have)).toEqual(["Sunflower oil|5|l"]);
    const [n] = readPantry("arisi 25 kilo", []); expect(n.which.length).toBe(4);
    expect(pickWhich(n, n.which[1], [])).toMatchObject({ name: "Basmati rice", qty: 25, which: [] });
  });
  it("a thing nobody knows is a new item in the unit it was said in", () => {
    expect(s("dragon fruit 3 kg")).toEqual(["Dragon fruit|3|kg|new"]);
    expect(s("kitchen towels 12")).toEqual(["Kitchen towels|12|pcs|new"]);
  });
  it("a name alone has no amount; nothing is nothing", () => { expect(s("jeera")).toEqual(["Cumin seeds|-|g"]); expect(s("  \n , ")).toEqual([]); expect(s("12")).toEqual([]); });
  it("reads a hundred lines quickly", () => { const t = KNOWN.slice(0, 100).map((k) => `${k.name} 5 ${k.unit}`).join("\n"); const t0 = performance.now(); expect(readPantry(t, have).length).toBeGreaterThan(95); expect(performance.now() - t0).toBeLessThan(1500); });
});

describe("the rest", () => {
  it("units", () => { expect(toUnit(500, "g", "kg")).toBe(0.5); expect(toUnit(2, "kg", "pcs")).toBeNull(); });
  it("asks about a number that looks wrong", () => {
    expect(oddOne({ qty: 250, cost: null, unit: "kg" }, { qty: 25, n: 4 })).toMatch(/usually buy 25/);
    expect(oddOne({ qty: 30, cost: 40, unit: "kg" }, { qty: 25, cost: 38, n: 4 })).toBeNull();
    expect(oddOne({ qty: 10, cost: 400, unit: "kg" }, { qty: 10, cost: 40, n: 4 })).toMatch(/Last time it was ₹40/);
    expect(oddOne({ qty: 2500, cost: null, unit: "kg" })).toMatch(/a lot/);
  });
  it("starts an item with a level, and knows what keeps how long", () => { const k = knownFor("paal"); expect(starter({ known: k, unit: "l", category: "dairy", fresh: false })).toEqual({ low: 5, full: 20, track: "exact", shelf: 2 }); });
});

describe("units a person can read", () => {
  it("says 2500 g as 2.5 kg, and keeps the amount when another unit is picked", () => {
    expect(asSaid(2500, "g")).toBe(" = 2.5 kg"); expect(asSaid(900, "g")).toBe(""); expect(asSaid(25, "kg")).toBe("");
    expect(inUnit({ qty: 2500, cost: 0.045, unit: "g" }, "kg")).toEqual({ unit: "kg", qty: 2.5, cost: 45 });
    expect(inUnit({ qty: 5, cost: 10, unit: "kg" }, "pcs")).toEqual({ unit: "pcs" });
  });
});

describe("a name with a measure in it", () => {
  const mine: Have[] = [{ id: "b", name: "Amul butter 500 g", unit: "pcs" }, { id: "p", name: "Milk packet (1 L)", unit: "pcs" }, { id: "r", name: "Basmati rice", unit: "kg" }];
  it("stays one name", () => {
    expect(readPantry("amul butter 500 g 7 pcs 700 rupees", mine)).toMatchObject([{ id: "b", qty: 7, cost: 100 }]);
    expect(readPantry("Milk packet (1 L) 20 pcs, basmati rice 5 kg", mine)).toMatchObject([{ id: "p", qty: 20 }, { id: "r", qty: 5 }]);
    expect(readPantry("basmati rice 500 g", mine)).toMatchObject([{ id: "r", qty: 0.5 }]);
  });
});
