import { describe, expect, it } from "vitest";
import { readBoard, type Answer } from "./board";

const seq = <T,>(answers: Answer<T>[]) => { let i = 0; const calls = () => i; return { call: () => Promise.resolve(answers[Math.min(i++, answers.length - 1)]), calls }; };

describe("readBoard", () => {
  it("passes a good answer straight through, one call", async () => {
    const s = seq([{ data: { tables: [1, 2] }, error: null }]);
    expect(await readBoard("dashboard_board", s.call, 0)).toEqual({ tables: [1, 2] });
    expect(s.calls()).toBe(1);
  });

  it("retries once after a failure and returns the second answer", async () => {
    const s = seq([{ data: null, error: { message: "canceling statement due to statement timeout" } }, { data: { tables: [1] }, error: null }]);
    expect(await readBoard("dashboard_board", s.call, 0)).toEqual({ tables: [1] });
    expect(s.calls()).toBe(2);
  });

  it("throws when the retry fails too — never an empty board", async () => {
    const s = seq<object>([{ data: null, error: { message: "timeout" } }, { data: null, error: { message: "timeout" } }]);
    await expect(readBoard("dashboard_board", s.call, 0)).rejects.toThrow("dashboard_board could not be read: timeout");
    expect(s.calls()).toBe(2);
  });

  it("leaves no-error-no-data to the page", async () => {
    const s = seq([{ data: null, error: null }]);
    expect(await readBoard("kitchen_board", s.call, 0)).toBeNull();
  });
});
