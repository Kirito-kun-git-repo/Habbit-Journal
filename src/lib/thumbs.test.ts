import { describe, expect, it } from "vitest";
import { fitWithin, isThumbPath, limiter, thumbPath } from "./thumbs";

describe("thumbPath", () => {
  it("puts the thumbnail beside the photo", () => {
    expect(thumbPath("u1/h1/2026-12-29-a.jpg")).toBe("u1/h1/2026-12-29-a.jpg.thumb.jpg");
    expect(isThumbPath(thumbPath("u1/habits/x"))).toBe(true);
    expect(isThumbPath("u1/h1/2026-12-29-a.jpg")).toBe(false);
  });
});

describe("fitWithin", () => {
  it("scales the longest edge down and keeps the shape", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 480)).toEqual({ width: 360, height: 480 });
  });

  it("is null for a picture that already fits, or has no size", () => {
    expect(fitWithin(480, 300, 480)).toBeNull();
    expect(fitWithin(0, 0, 480)).toBeNull();
  });

  it("never rounds an edge down to nothing", () => {
    expect(fitWithin(10000, 2, 480)).toEqual({ width: 480, height: 1 });
  });
});

describe("limiter", () => {
  it("runs no more than the limit at a time, and runs them all", async () => {
    const limit = limiter(2);
    let running = 0;
    let most = 0;
    const job = (n: number) => async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return n;
    };
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => limit(job(n))));
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });

  it("keeps going after a job fails", async () => {
    const limit = limiter(1);
    await expect(limit(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    await expect(limit(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });
});
