import { describe, expect, it } from "vitest";
import { madzKind, TO_ASSIST } from "./link";

describe("madzKind — which asks typed into Assist go to Madz", () => {
  it("questions about the house: Madz answers in the chat", () => {
    for (const t of ["what's happening", "is bill 23 paid?", "is room 102 clean?", "is table 2 free", "அறை 102 சுத்தமா", "ippo enna nadakuthu"]) expect(madzKind(t), t).toBe("say");
  });
  it("asks that change the screen or write: the robot does them (once)", () => {
    for (const t of ["open the kitchen", "send to kitchen", "T2 order is ready", "join table 4 and 5", "create 4 tables on the first floor", "சமையலறைக்கு அனுப்பு"]) expect(madzKind(t), t).toBe("do");
  });
  it("everything else stays with Assist's model — help and hellos too", () => {
    for (const t of ["Which dish should I push tonight?", "write a short poem about dosa", "Make a PDF of this month's sales", "hello", "Check the whole app for problems — what's wrong, what caused it, and how to fix it."]) expect(madzKind(t), t).toBeNull();
  });
  it("the hand-over line is there in all three languages, the Tamil one without English", () => {
    expect(TO_ASSIST.en).toMatch(/Assist/);
    expect(TO_ASSIST.ta.replace(/Assist/g, "")).not.toMatch(/[a-z]/i);
  });
});
