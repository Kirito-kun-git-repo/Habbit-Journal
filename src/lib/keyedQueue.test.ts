import { describe, expect, it } from "vitest";
import { createKeyedQueue } from "./keyedQueue";

/** A task that starts when called and finishes when the test says so. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createKeyedQueue", () => {
  it("starts same-key tasks in call order, even when the first finishes late", async () => {
    const queue = createKeyedQueue();
    const started: string[] = [];
    const first = deferred();
    queue.run("a", () => {
      started.push("first");
      return first.promise;
    });
    queue.run("a", async () => {
      started.push("second");
    });
    await tick();
    expect(started).toEqual(["first"]);
    first.resolve();
    await tick();
    expect(started).toEqual(["first", "second"]);
  });

  it("runs different keys at the same time", async () => {
    const queue = createKeyedQueue();
    const started: string[] = [];
    const gate = deferred();
    queue.run("a", () => {
      started.push("a");
      return gate.promise;
    });
    queue.run("b", async () => {
      started.push("b");
    });
    await tick();
    expect(started).toEqual(["a", "b"]);
    gate.resolve();
  });

  it("does not let a rejected task block the next one", async () => {
    const queue = createKeyedQueue();
    const first = queue.run("a", () => Promise.reject(new Error("boom")));
    const second = queue.run("a", async () => "ok");
    await expect(first.done).rejects.toThrow("boom");
    await expect(second.done).resolves.toBe("ok");
  });

  it("returns each task's own result", async () => {
    const queue = createKeyedQueue();
    const { done } = queue.run("a", async () => 42);
    await expect(done).resolves.toBe(42);
  });

  it("calls only the newest sequence number of a key the latest", () => {
    const queue = createKeyedQueue();
    const one = queue.run("a", async () => {});
    expect(queue.isLatest("a", one.seq)).toBe(true);
    const two = queue.run("a", async () => {});
    const other = queue.run("b", async () => {});
    expect(two.seq).toBeGreaterThan(one.seq);
    expect(queue.isLatest("a", one.seq)).toBe(false);
    expect(queue.isLatest("a", two.seq)).toBe(true);
    expect(queue.isLatest("b", other.seq)).toBe(true);
  });
});
