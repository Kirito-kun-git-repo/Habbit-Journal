import { describe, expect, it } from "vitest";
import { createMutex } from "./mutex";

describe("createMutex", () => {
  it("runs tasks one after another, in call order", async () => {
    const mutex = createMutex();
    const log: string[] = [];
    const slow = mutex.run(async () => {
      log.push("a start");
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push("a end");
    });
    const fast = mutex.run(async () => void log.push("b"));
    await Promise.all([slow, fast]);
    expect(log).toEqual(["a start", "a end", "b"]);
  });

  it("returns each task's value, and a failure does not block the next task", async () => {
    const mutex = createMutex();
    await expect(mutex.run(async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await mutex.run(async () => 42)).toBe(42);
  });
});
