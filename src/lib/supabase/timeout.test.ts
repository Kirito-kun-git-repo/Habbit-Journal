import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DATA_TIMEOUT_MS, UPLOAD_TIMEOUT_MS, timeoutFor, withTimeout } from "./timeout";

/** A fetch that never answers, and fails only when its signal aborts. */
const hanging = vi.fn(
  (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }),
);

/**
 * Headers at once, then a body that never ends, as when the link drops
 * mid-answer. An abort errors the body, as it does in a real fetch.
 */
const stalling = async (_input: RequestInfo | URL, init?: RequestInit) =>
  new Response(
    new ReadableStream({
      start(body) {
        init?.signal?.addEventListener("abort", () => body.error(init.signal?.reason));
      },
    }),
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("timeoutFor", () => {
  it("gives data requests 10 s and photo uploads 60 s", () => {
    expect(timeoutFor("https://db.test/rest/v1/habit_entries?select=*")).toBe(DATA_TIMEOUT_MS);
    expect(timeoutFor("https://db.test/storage/v1/object/habit-photos/u/h/a.jpg", { method: "POST" })).toBe(UPLOAD_TIMEOUT_MS);
    expect(timeoutFor(new URL("https://db.test/storage/v1/object/habit-photos/u/h/a.jpg"))).toBe(DATA_TIMEOUT_MS);
  });

  it("gives signed URLs and photo deletes the 10 s data limit", () => {
    expect(timeoutFor("https://db.test/storage/v1/object/sign/habit-photos/u/h/a.jpg", { method: "POST" })).toBe(DATA_TIMEOUT_MS);
    expect(timeoutFor("https://db.test/storage/v1/object/habit-photos", { method: "DELETE" })).toBe(DATA_TIMEOUT_MS);
    expect(timeoutFor("https://db.test/storage/v1/object/habit-photos/u/h/a.jpg", { method: "PUT" })).toBe(UPLOAD_TIMEOUT_MS);
  });
});

describe("withTimeout", () => {
  it("gives up on a data request after 10 s with a TimeoutError", async () => {
    const request = withTimeout(hanging)("https://db.test/rest/v1/habits");
    const outcome = expect(request).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS);
    await outcome;
  });

  it("lets an upload run past 10 s", async () => {
    const request = withTimeout(hanging)("https://db.test/storage/v1/object/habit-photos/a.jpg", { method: "POST" });
    let settled = false;
    request.catch(() => (settled = true));
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS + 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS);
    expect(settled).toBe(true);
  });

  it("gives up on a body that stalls after the headers, at the same 10 s", async () => {
    const response = await withTimeout(stalling)("https://db.test/rest/v1/habits");
    let failure: unknown;
    void response.text().catch((error: unknown) => (failure = error));
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS - 1);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(failure).toMatchObject({ name: "TimeoutError" });
  });

  it("still stops when the caller aborts", async () => {
    const caller = new AbortController();
    const request = withTimeout(hanging)("https://db.test/rest/v1/habits", { signal: caller.signal });
    const outcome = expect(request).rejects.toMatchObject({ name: "AbortError" });
    caller.abort();
    await outcome;
  });

  it("passes an answer through, and its deadline does nothing once the body is read", async () => {
    const answer = new Response("ok");
    const response = await withTimeout(async () => answer)("https://db.test/rest/v1/habits");
    expect(response).toBe(answer);
    expect(await response.text()).toBe("ok");
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its deadline when the request fails", async () => {
    const request = withTimeout(async () => {
      throw new TypeError("Failed to fetch");
    })("https://db.test/rest/v1/habits");
    await expect(request).rejects.toThrow("Failed to fetch");
    expect(vi.getTimerCount()).toBe(0);
  });
});
