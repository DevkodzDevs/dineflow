import { describe, expect, it } from "vitest";
import { meantForMadz, parse } from "./commands";
import { madzKind } from "./link";
import { quick, openable } from "./quick";
import { bones, closest, dishesIn, latin, overheard, understand } from "./understand";

const go = (path: string) => ({ k: "go", path });
describe("Madz understands plain sentences, however they are said (2026-12-25)", () => {
  it("every screen of the menu, and 'X menu' is X", () => {
    for (const [said, path] of [["go to Pulse menu", "/pulse"], ["Pulse menu open pannu", "/pulse"], ["pulse", "/pulse"], ["go to pulse menu please", "/pulse"], ["open online orders", "/online-orders"], ["show customers", "/customers"],
      ["payroll page kaattu", "/payroll"], ["open the order board", "/kitchen/board"], ["night audit open pannu", "/frontdesk/night-audit"], ["open settings", "/settings"], ["orders page", "/orders"], ["open menu", "/menu"], ["show me today's menu", "/menu"],
      ["billing ku po", "/billing"], ["chat open pannu", "/chat"], ["expenses", "/expenses"], ["கஸ்டமர் காட்டு", "/customers"]] as const) expect(understand(said), said).toMatchObject(go(path));
  });
  it("misheard and mispronounced words", () => {
    for (const [said, path] of [["go to palse menu", "/pulse"], ["go to pools menu", "/pulse"], ["open puls", "/pulse"], ["பல்ஸ் மெனு ஓபன் பண்ணு", "/pulse"], ["open the kichen", "/kitchen"], ["open bilding", "/billing"], ["resarvation open pannu", "/reservations"],
      ["open costumers", "/customers"], ["ofen pantri", "/inventory"], ["பில்லிங் ஓபன் பண்ணு", "/billing"], ["ரிப்போர்ட்ஸ் காட்டு", "/reports"], ["dash board open", "/dashboard"]] as const) expect(understand(said), said).toMatchObject(go(path));
    expect(understand("sent to kichen")).toMatchObject({ k: "press", what: "send" });
    expect(understand("teble 2 reddy")).toMatchObject({ k: "press", what: "ready", table: "2" });
    expect(understand("is rum 102 klean")).toEqual({ k: "room", no: "102" });
    expect(understand("is pill 23 paid")).toEqual({ k: "bill", no: 23 });
  });
  it("a wish to see a screen, in any short sentence", () => {
    for (const [said, path] of [["I want to look at the pulse", "/pulse"], ["enaku billing page venum", "/billing"], ["எனக்கு ரிப்போர்ட் வேணும்", "/reports"], ["can you bring up reservations", "/reservations"]] as const) expect(understand(said), said).toMatchObject(go(path));
  });
  it("takes an order, a parcel", () => {
    for (const said of ["take order for table 4", "table 4 la order edu", "table 4 order podu", "new order table 4", "T4 order edukkanum", "டேபிள் 4 ஆர்டர் எடு", "table 4 order"]) expect(understand(said), said).toEqual({ k: "press", what: "order", table: "4" });
    for (const said of ["take a new order", "pudhu order podu", "new order", "ஆர்டர் எடு"]) expect(understand(said), said).toEqual({ k: "press", what: "order" });
    for (const said of ["parcel order podu", "new parcel", "பார்சல் போடு"]) expect(understand(said), said).toEqual({ k: "press", what: "parcel" });
    expect(understand("table 4 order ready")).toMatchObject({ what: "ready", table: "4" });
    expect(understand("order 650 served")).toMatchObject({ what: "serve", order: 650 });
    expect(understand("send this order to kitchen")).toMatchObject({ what: "send" });
    expect(understand("any pending orders?")).toEqual({ k: "summary" });
  });
  it("dishes on the till, only there", () => {
    expect(understand("two chicken biryani and one coffee", "/orders/new")).toEqual({ k: "press", what: "dish", items: [{ name: "chicken biryani", qty: 2 }, { name: "coffee", qty: 1 }] });
    expect(understand("add masala dosa", "/orders/new")).toEqual({ k: "press", what: "dish", items: [{ name: "masala dosa", qty: 1 }] });
    expect(understand("rendu idli podu", "/orders/new")).toMatchObject({ what: "dish", items: [{ name: "idli", qty: 2 }] });
    expect(understand("two chicken biryani", "/dashboard").k).toBe("unknown");
    expect(understand("which dish sold the most", "/orders/new").k).toBe("unknown");
    expect(dishesIn("2 dosa 3 vada")).toEqual([{ name: "dosa", qty: 2 }, { name: "vada", qty: 3 }]);
  });
  it("a button by its name, back, scroll", () => {
    expect(understand("press Print")).toEqual({ k: "press", what: "tap", label: "print" });
    expect(understand("add guest button click pannu")).toEqual({ k: "press", what: "tap", label: "add guest" });
    expect(understand("press send to kitchen")).toMatchObject({ what: "send" });
    expect(understand("go back")).toEqual({ k: "press", what: "back" });
    expect(understand("scroll down")).toEqual({ k: "press", what: "down" });
  });
  it("a real question still goes to Assist", () => {
    for (const said of ["which dish sold the most last week and why", "how can I increase my sales", "compare yesterday and today", "what is the best selling item in the menu this month", "write a message for my staff meeting tomorrow evening about hygiene"]) expect(understand(said).k, said).toBe("unknown");
  });
  it("the strict rules did not loosen: overheard talk and what is typed into Assist", () => {
    for (const t of ["palse", "table order", "go back", "press it", "scroll down", "two chicken biryani", "tomorrow I will be late", "the bar is closed", "good security here"]) expect(meantForMadz(t), t).toBe(false);
    expect(madzKind("payroll this month")).toBe(null);
    expect(madzKind("add a dish to the till")).toBe(null);
    expect(parse("tax for last month").k).toBe("unknown");
  });
  it("overheard while roaming: misheard orders are taken, talk between people is not", () => {
    for (const t of ["order 672 is redy", "parcel order edu", "expences kaatu", "table 4 la order edu", "sent to kichen", "go to palse menu"]) expect(overheard(t, "/kitchen"), t).toBe(true);
    for (const t of ["I will be redy by five", "palse", "table order", "press it", "scroll down", "two chicken biryani", "tomorrow I will be late", "the bar is closed", "good security here", "did the parcel come", "what is the order today"]) expect(overheard(t, "/orders/new"), t).toBe(false);
  });
  it("sounds: Tamil and English spellings of one word meet", () => {
    expect(latin("கிச்சன்")).toBe("kissan"); expect(bones("kitchen")).toBe(bones("கிச்சன்")); expect(bones("pulse")).toBe(bones("பல்ஸ்")); expect(bones("order")).toBe(bones("ஆர்டர்"));
    const menu = ["Chicken Biryani", "Mutton Biryani", "Masala Dosa", "Filter Coffee", "Paneer Butter Masala"], same = (x: string) => x;
    expect(closest("chiken biriyani", menu, same)).toBe("Chicken Biryani"); expect(closest("மசாலா தோசை", menu, same)).toBe("Masala Dosa"); expect(closest("coffee", menu, same)).toBe("Filter Coffee"); expect(closest("pizza", menu, same)).toBe(null);
  });
  it("answers at once what needs no lookup, and only for screens in the person's menu", () => {
    expect(quick({ k: "go", path: "/pulse", name: "Pulse" }, "en", ["/pulse"])).toMatchObject({ go: "/pulse", tone: "ok" });
    expect(quick({ k: "go", path: "/payroll", name: "Payroll" }, "en", ["/pulse"])).toMatchObject({ tone: "err" });
    expect(openable("/housekeeping", ["/cleaning"])).toBe("/cleaning"); expect(openable("/settings", ["/me"])).toBe("/me");
    expect(quick({ k: "press", what: "order", table: "4" }, "en", ["/kitchen"])).toMatchObject({ tone: "err" });
    expect(quick({ k: "bill", no: 23 }, "en", ["/billing"])).toBe(null);
  });
});
