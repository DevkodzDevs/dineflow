import { describe, expect, it } from "vitest";
import { understand } from "./understand";
import { quick } from "./quick";
import { answerIn } from "@/lib/pantry/ear";
import { readPantry } from "@/lib/pantry/read";

const ask = (s: string, path = "/dashboard") => { const c = understand(s, path); return c.k === "pantry" ? `${c.what}${c.item ? `:${c.item}` : ""}` : c.k === "go" ? c.path : c.k === "press" ? `press:${c.what}` : c.k; };

describe("Madz and the pantry", () => {
  it("writes down what came, with the words as they were said", () => {
    for (const s of ["rice 25 kg came", "rice 25 kg came today, cost 1200 rupees", "Hey Madz, onion 10 kg came", "2 bags basmati arrived", "அரிசி 25 கிலோ வந்துச்சு", "rendu moottai arisi vandhuchu", "tomato 5 kg vaanginom"]) expect(ask(s), s).toBe("came");
    const c = understand("Hey Madz, sugar 2.5 kg came"); expect(c).toMatchObject({ k: "pantry", what: "came", text: "sugar 2.5 kg came" });
    expect(readPantry((c as { text: string }).text, [])[0]).toMatchObject({ name: "Sugar", qty: 2500, unit: "g" });
  });
  it("fills the list for what is there", () => { for (const s of ["add rice 25 kg", "stock la onion 10 kg podu", "வெங்காயம் 10 கிலோ சேர்த்துக்கோ"]) expect(ask(s), s).toBe("add"); });
  it("opens the right thing", () => {
    for (const s of ["all came", "ellam vandhuchu", "எல்லாம் வந்துடுச்சு"]) expect(ask(s), s).toBe("arrived");
    for (const s of ["tomorrow's order", "tomorrow order", "நாளைக்கு ஆர்டர்"]) expect(ask(s), s).toBe("order");
    for (const s of ["stock check", "stock check pannu", "ஸ்டாக் செக் பண்ணு"]) expect(ask(s), s).toBe("check");
    for (const s of ["what should I buy", "enna vaanganum", "என்ன வாங்கணும்"]) expect(ask(s), s).toBe("buy");
  });
  it("answers how much and why", () => {
    expect(ask("how much rice is left")).toBe("stock:rice"); expect(ask("arisi evlo irukku")).toBe("stock:arisi"); expect(ask("அரிசி எவ்வளவு இருக்கு")).toBe("stock:அரிசி");
    expect(ask("why is oil low")).toBe("why:oil"); expect(ask("oil yen kammi")).toBe("why:oil");
  });
  it("leaves every other ask where it was", () => {
    const was: [string, string, string?][] = [["open pantry", "/inventory"], ["stock", "/inventory"], ["tomorrow", "/tomorrow"], ["take an order at table 4", "press:order"], ["2 chicken biryani", "press:dish", "/orders/new"], ["add 1 kg mutton biryani", "press:dish", "/orders/new"],
      ["is bill 23 paid", "bill"], ["room 102 clean ah", "room"], ["T2 ready", "press:ready"], ["send to kitchen", "press:send"], ["order 650 served", "press:serve"], ["how much sales today", "unknown"], ["guest came to room 102", "room"], ["yes", "help"], ["check in", "/frontdesk"], ["what is happening", "summary"], ["how much money today", "unknown"], ["any pending orders", "summary"], ["how much chicken sold today", "unknown"]];
    for (const [s, w, p] of was) expect(ask(s, p), s).toBe(w);
  });
  it("only for people with the Pantry, and never sends or saves", () => {
    const c = understand("tomorrow's order");
    expect(quick(c, "en", ["/orders"])).toMatchObject({ tone: "err" });
    const ok = quick(c, "en", ["/inventory"])!; expect(ok).toMatchObject({ go: "/inventory", pantry: { what: "order" } }); expect(ok.act).toBeUndefined();
  });
  it("hears the answer to a night question", () => {
    for (const s of ["ஆமா", "yes", "aama", "correct", "சரி"]) expect(answerIn(s), s).toEqual({ yes: true });
    expect(answerIn("10 தான்")).toEqual({ n: 10 }); expect(answerIn("no 7.5 kg")).toEqual({ n: 7.5 }); expect(answerIn("காலி")).toEqual({ n: 0 }); expect(answerIn("தெரியல")).toEqual({ skip: true });
    for (const s of ["not 12 it is 10", "open billing", "table 4 bill"]) expect(answerIn(s), s).toBeNull();
  });
});
