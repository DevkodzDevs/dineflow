import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whenBack } from "./whenBack";

describe("the error card waits for the server", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("opens the screen once, only after the server answers", async () => {
    const answers: unknown[] = ["server", "line", null]; const down = vi.fn(async () => answers.shift() ?? null), back = vi.fn();
    whenBack(down, back);
    await vi.advanceTimersByTimeAsync(44999); expect(down).toHaveBeenCalledTimes(2); expect(back).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3001); expect(back).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120000); expect(back).toHaveBeenCalledTimes(1); expect(down).toHaveBeenCalledTimes(3);
  });
  it("a question that fails counts as still away", async () => {
    const back = vi.fn(); const stop = whenBack(async () => { throw new Error("x"); }, back);
    await vi.advanceTimersByTimeAsync(60000); expect(back).not.toHaveBeenCalled(); stop();
  });
  it("stops when the card goes", async () => {
    const down = vi.fn(async () => null), back = vi.fn(); whenBack(down, back)();
    await vi.advanceTimersByTimeAsync(60000); expect(down).not.toHaveBeenCalled(); expect(back).not.toHaveBeenCalled();
  });
});
