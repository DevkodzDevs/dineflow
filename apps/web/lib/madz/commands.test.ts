import { describe, expect, it } from "vitest";
import { digits, isPref, langOf, nextNames, parse, replyLang, tableKey, meantForMadz } from "./commands";

describe("Madz understands everyday asks without a model (2026-12-23)", () => {
  it("joins two tables, however they are named", () => {
    expect(parse("Join table 4 and 5")).toEqual({ k: "join_tables", a: "4", b: "5" });
    expect(parse("merge T4 with T5")).toEqual({ k: "join_tables", a: "4", b: "5" });
    expect(parse("table 4 um table 5 um serthu vidu")).toEqual({ k: "join_tables", a: "4", b: "5" });
    expect(parse("டேபிள் 4 டேபிள் 5 ஜாயின் பண்ணு")).toEqual({ k: "join_tables", a: "4", b: "5" });
    expect(parse("join table four and five")).toEqual({ k: "join_tables", a: "4", b: "5" });
  });
  it("makes tables on a floor", () => {
    expect(parse("Create 4 tables on the first floor")).toEqual({ k: "create_tables", count: 4, zone: "First floor", seats: null });
    expect(parse("add three tables in terrace, 6 seats each")).toEqual({ k: "create_tables", count: 3, zone: "Terrace", seats: 6 });
    expect(parse("first floor la naalu table podu")).toEqual({ k: "create_tables", count: 4, zone: "First floor", seats: null });
    expect(parse("முதல் மாடியில் 5 டேபிள் க்ரியேட் பண்ணு")).toEqual({ k: "create_tables", count: 5, zone: "First floor", seats: null });
    expect(parse("create 2 tables in family section")).toMatchObject({ k: "create_tables", count: 2, zone: "Family Section" });
    expect(parse("add a table")).toEqual({ k: "create_tables", count: 1, zone: "Main", seats: null });
  });
  it("checks a bill, a room and a table", () => {
    expect(parse("Is bill 23 paid?")).toEqual({ k: "bill", no: 23 });
    expect(parse("bill number 1045 pay aayiducha")).toEqual({ k: "bill", no: 1045 });
    expect(parse("பில் 23 பே ஆச்சா")).toEqual({ k: "bill", no: 23 });
    expect(parse("Is room 102 clean?")).toEqual({ k: "room", no: "102" });
    expect(parse("ரூம் 204 க்ளீனா இருக்கா")).toEqual({ k: "room", no: "204" });
    expect(parse("what about table 7")).toEqual({ k: "table", name: "7" });
  });
  it("opens screens and reads the house", () => {
    expect(parse("open the kitchen")).toEqual({ k: "go", path: "/kitchen", name: "Kitchen" });
    expect(parse("go to billing")).toEqual({ k: "go", path: "/billing", name: "Billing" });
    expect(parse("rooms")).toEqual({ k: "go", path: "/rooms", name: "Rooms" });
    expect(parse("open tables")).toEqual({ k: "go", path: "/tables", name: "Tables" });
    expect(parse("கிச்சன் காட்டு")).toEqual({ k: "go", path: "/kitchen", name: "Kitchen" });
    expect(parse("What's happening now?")).toEqual({ k: "summary" });
    expect(parse("ippo enna nadakuthu")).toEqual({ k: "summary" });
    expect(parse("இப்போ என்ன நடக்குது")).toEqual({ k: "summary" });
    expect(parse("hello Madz")).toEqual({ k: "help" });
  });
  it("leaves the rest to the model", () => {
    expect(parse("which dish sold the most last week and why")).toEqual({ k: "unknown" });
    expect(parse("")).toEqual({ k: "unknown" });
    expect(parse("join table 4")).not.toMatchObject({ k: "join_tables" });   // one table is not a join
  });
  it("names new tables in the property's own style, never twice", () => {
    expect(nextNames(["T1", "T2", "T3"], 2)).toEqual(["T4", "T5"]);
    expect(nextNames(["1", "2", "10"], 2)).toEqual(["11", "12"]);
    expect(nextNames(["Table 1", "Table 2"], 1)).toEqual(["Table 3"]);
    expect(nextNames([], 3)).toEqual(["T1", "T2", "T3"]);
    expect(nextNames(["T1", "Patio A"], 1)).toEqual(["T2"]);
  });
  it("compares table names loosely and reads number words", () => {
    expect(tableKey("Table 4")).toBe("4"); expect(tableKey("t-4")).toBe("4"); expect(tableKey("T12A")).toBe("12A");
    expect(digits("naalu table")).toBe("4 table"); expect(digits("ரெண்டு")).toBe("2");
  });
  it("presses the till and kitchen buttons when asked (2026-12-23)", () => {
    expect(parse("send this order to kitchen")).toMatchObject({ k: "press", what: "send" });
    expect(parse("கிச்சனுக்கு அனுப்பு")).toMatchObject({ k: "press", what: "send" });
    expect(parse("kitchen-ku anuppu")).toMatchObject({ k: "press", what: "send" });
    expect(parse("T2 order is ready")).toMatchObject({ k: "press", what: "ready", table: "2" });
    expect(parse("order 650 served")).toMatchObject({ k: "press", what: "serve", order: 650 });
    expect(parse("start cooking table 7")).toMatchObject({ k: "press", what: "start", table: "7" });
    expect(parse("open the kitchen")).toEqual({ k: "go", path: "/kitchen", name: "Kitchen" });   // still just opens it
    expect(parse("Is room 102 ready?")).toMatchObject({ k: "room" });                              // a room is not a ticket
  });
  it("answers in the language it was asked in", () => {
    expect(langOf("is room 102 clean")).toBe("en");
    expect(langOf("ரூம் 102 க்ளீனா")).toBe("ta");
    expect(langOf("bill 23 pay aayiducha")).toBe("ta");
    expect(langOf("table 4 um table 5 um serthu vidu")).toBe("ta");
  });
  it("answers in the language the person picked, or on Auto the one they asked in (2026-12-24)", () => {
    expect(replyLang("auto", "is room 102 clean")).toBe("en");
    expect(replyLang("auto", "ரூம் 102 க்ளீனா")).toBe("mix");
    expect(replyLang("auto", "bill 23 pay aayiducha")).toBe("mix");
    expect(replyLang("ta", "is room 102 clean")).toBe("ta");
    expect(replyLang("en", "ரூம் 102 க்ளீனா")).toBe("en");
    expect(replyLang("mix", "is room 102 clean")).toBe("mix");
    expect(isPref("auto")).toBe(true); expect(isPref("hi")).toBe(false); expect(isPref(undefined)).toBe(false);
  });
  it("understands the pure Tamil asks its own help suggests", () => {
    expect(parse("அறை 102 சுத்தமா")).toEqual({ k: "room", no: "102" });
    expect(parse("பில் 23 செலுத்தியாச்சா")).toEqual({ k: "bill", no: 23 });
    expect(parse("மேசை 4, 5 இணை")).toEqual({ k: "join_tables", a: "4", b: "5" });
    expect(parse("சமையலறைக்கு அனுப்பு")).toMatchObject({ k: "press", what: "send" });
    expect(parse("சமையலறையைத் திற")).toEqual({ k: "go", path: "/kitchen", name: "Kitchen" });
  });

  it("overheard talk moves nothing; an ask with a table, an order, a screen or its name does (2026-12-24)", () => {
    for (const t of ["pass me the salt please", "I am ready", "start the car", "okay ready", "send him home", "saapadu ready", "help me with this box", "food is good", "please start now", "serve him some water"])
      expect(meantForMadz(t), t).toBe(false);
    for (const t of ["table two food ready", "order 650 served", "send this order to kitchen", "open billing", "is room 102 clean", "is bill 23 paid", "join table 4 and 5", "what is happening", "madz, ready", "Madz help"])
      expect(meantForMadz(t), t).toBe(true);
    expect(parse("pass me the salt please").k).toBe("unknown");
  });
});

describe("what the owner's iPad heard and Madz handed to Assist (2026-12-25)", () => {
  it("a room said digit by digit, or a number on its own", () => {
    expect(digits("one zero two")).toBe("102");
    expect(digits("one hundred and two")).toBe("102");
    expect(digits("two hundred")).toBe("200");
    expect(parse("Is room one zero two clean?")).toEqual({ k: "room", no: "102" });
    expect(parse("102")).toEqual({ k: "number", no: "102" });
    expect(parse("one zero two")).toEqual({ k: "number", no: "102" });
    expect(parse("102 enna aachu")).toEqual({ k: "number", no: "102" });
    expect(parse("check 205")).toEqual({ k: "number", no: "205" });
    expect(parse("join table 4 and 5")).toEqual({ k: "join_tables", a: "4", b: "5" });   // two numbers stay two
  });
  it("its own name, however the ears wrote it", () => {
    expect(parse("Maths")).toEqual({ k: "help" });
    expect(parse("Madz")).toEqual({ k: "help" });
    expect(parse("மேட்ஸ்")).toEqual({ k: "help" });
    expect(parse("hey Madz, open the menu")).toEqual({ k: "go", path: "/menu", name: "Menu" });
    expect(parse("Maths is room 102 clean")).toEqual({ k: "room", no: "102" });
    expect(meantForMadz("Maths, open orders")).toBe(true);
  });
  it("is there any order, how many bills — a question about the house", () => {
    expect(parse("Order எதாவது இருக்கா check பண்ணு")).toEqual({ k: "summary" });
    expect(parse("any pending orders?")).toEqual({ k: "summary" });
    expect(parse("how many bills unpaid")).toEqual({ k: "summary" });
    expect(parse("order ethavathu irukka")).toEqual({ k: "summary" });
    expect(parse("check in")).toEqual({ k: "go", path: "/frontdesk", name: "Front desk" });   // not a question about orders
  });
  it("a screen with see / show in Tanglish or Tamil", () => {
    expect(parse("menu")).toEqual({ k: "go", path: "/menu", name: "Menu" });
    expect(parse("menu card ah konjam kaami")).toEqual({ k: "go", path: "/menu", name: "Menu" });
    expect(parse("இன்னைக்கு menu பாக்கணும் கொஞ்சம்")).toEqual({ k: "go", path: "/menu", name: "Menu" });
  });
  it("a word in between, or a thank you, is not a question for Assist", () => {
    expect(parse("அப்புறம்")).toEqual({ k: "help" });
    expect(parse("okay")).toEqual({ k: "help" });
    expect(parse("thank you")).toEqual({ k: "thanks" });
    expect(parse("நன்றி")).toEqual({ k: "thanks" });
    expect(meantForMadz("thank you")).toBe(false);
    expect(meantForMadz("102")).toBe(false);          // people nearby saying a number is not an ask
  });
});

