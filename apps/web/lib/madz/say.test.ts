import { describe, expect, it } from "vitest";
import { calledOut, joined, pieces, shownAt, spoken, tamilCount } from "./say";

describe("Madz says its answers the way people here talk (2026-12-24)", () => {
  it("calls out a room, bill, order or table number", () => {
    expect(["7", "23", "102", "650", "300", "211", "1240", "2000", "007"].map(calledOut))
      .toEqual(["seven", "twenty three", "one zero two", "six fifty", "three hundred", "two eleven", "twelve forty", "two thousand", "zero zero seven"]);
  });
  it("counts in spoken Tamil", () => {
    expect([3, 12, 23, 40, 100, 102, 240, 1000, 1240, 3500, 23000, 100000, 125000].map(tamilCount)).toEqual([
      "மூணு", "பன்னெண்டு", "இருபத்தி மூணு", "நாப்பது", "நூறு", "நூத்தி ரெண்டு", "இருநூத்தி நாப்பது", "ஆயிரம்", "ஆயிரத்தி இருநூத்தி நாப்பது",
      "மூவாயிரத்தி ஐநூறு", "இருபத்தி மூணாயிரம்", "ஒரு லட்சம்", "ஒரு லட்சத்தி இருபத்தி அஞ்சாயிரம்"]);
  });
  it("joins an English word and its Tamil ending into one word", () => {
    expect(joined("கிச்சன்", "க்கு")).toBe("கிச்சனுக்கு"); expect(joined("சர்வர்", "ஐ")).toBe("சர்வரை"); expect(joined("ரெடி", "ஆ")).toBe("ரெடியா"); expect(joined("ரெடி", "னு")).toBe("ரெடின்னு");
  });
  it("Mix: names in English, counts and money in Tamil", () => {
    expect(spoken("ஆமாங்க! Bill 23 paid ஆயிடுச்சு. ₹1,240, 12 நிமிஷம் முன்னாடி.", "mix")).toBe("ஆமாங்க! Bill twenty three paid ஆயிடுச்சு. ஆயிரத்தி இருநூத்தி நாப்பது ரூபாய், பன்னெண்டு நிமிஷம் முன்னாடி.");
    expect(spoken("Room 102 சுத்தமா இருக்கு, free தான்!", "mix")).toBe("Room one zero two சுத்தமா இருக்கு, free தான்!");
    expect(spoken("T7 ready-னு மாத்திடுறேன். Kitchen-க்கு அனுப்பிட்டேன்!", "mix")).toBe("T seven ரெடின்னு மாத்திடுறேன். கிச்சனுக்கு அனுப்பிட்டேன்!");
    expect(spoken("T2-ல order #650 ஓடிட்டு இருக்கு: 3 items", "mix")).toBe("T two-ல order six fifty ஓடிட்டு இருக்கு: மூணு items");
  });
  it("the phone's own Tamil voice never meets an English letter we know", () => {
    const s = spoken("சரி சரி! T7 ready-னு மாத்திடுறேன். Bill 23 paid ஆயிடுச்சு, room 102 free தான்!", "mix", true);
    expect(s).toBe("சரி சரி! டி செவன் ரெடின்னு மாத்திடுறேன். பில் ட்வென்ட்டி த்ரீ பெய்ட் ஆயிடுச்சு, ரூம் ஒன் ஜீரோ டூ ஃப்ரீ தான்!");
    expect(s).not.toMatch(/[A-Za-z0-9]/);
  });
  it("Tamil: every number in Tamil", () => {
    expect(spoken("அறை 102 காலியா இருக்கு. பில் #23, ₹99.50", "ta")).toBe("அறை நூத்தி ரெண்டு காலியா இருக்கு. பில் இருபத்தி மூணு, தொண்ணூத்தி ஒம்போது ரூபாய் அம்பது பைசா");
  });
  it("English: money in rupees, no symbols, short words said in full", () => {
    expect(spoken("Yes! Bill #23 is paid — ₹1,240.00, 12 min ago.", "en")).toBe("Yes! Bill 23 is paid 1240 rupees, 12 minutes ago.");
    expect(spoken("Room 102 is free from 19 Dec.", "en")).toBe("Room one zero two is free from 19 December.");
    expect(spoken("“T2” is ready", "en")).toBe("T two is ready");
  });
  it("one piece for each shown word, and the words pop in as they are said", () => {
    const t = "Bill 23 paid ஆயிடுச்சு", said = pieces(t, "mix");
    expect(said).toHaveLength(4);
    expect(shownAt(t, said, 0)).toBe(0); expect(shownAt(t, said, 1)).toBe(1);
    const all = said.join(" ").length + 1, after = (said[0].length + 1 + said[1].length + 1) / all;   // "Bill twenty three" said
    expect(shownAt(t, said, after)).toBeCloseTo("Bill 23 ".length / (t.length + 1), 5);
  });
});
