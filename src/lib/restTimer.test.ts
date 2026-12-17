import { describe, expect, it } from "vitest";
import {
  DONE_MS,
  REST_CHOICES,
  extend,
  formatClock,
  isDone,
  remaining,
  restPhase,
} from "./restTimer";

// Thu 17 Dec 2026, 18:30 IST. Any fixed reading works: the maths only adds and subtracts.
const NOW = 1_797_512_400_000;

describe("remaining", () => {
  it("is 0 with no timer", () => {
    expect(remaining(null, NOW)).toBe(0);
  });

  it("reads 90 at the start of a 90 s rest", () => {
    expect(remaining(NOW + 90_000, NOW)).toBe(90);
  });

  it("rounds up, so 71.2 s left reads 72", () => {
    expect(remaining(NOW + 71_200, NOW)).toBe(72);
  });

  it("never goes below 0", () => {
    expect(remaining(NOW - 4_000, NOW)).toBe(0);
  });
});

describe("isDone", () => {
  it("is false with no timer", () => {
    expect(isDone(null, NOW)).toBe(false);
  });

  it("is false 1 ms before the end", () => {
    expect(isDone(NOW + 1, NOW)).toBe(false);
  });

  it("is true at the end and after it", () => {
    expect(isDone(NOW, NOW)).toBe(true);
    expect(isDone(NOW - 1, NOW)).toBe(true);
  });
});

describe("formatClock", () => {
  it.each([
    [72, "1:12"],
    [5, "0:05"],
    [0, "0:00"],
    [90, "1:30"],
    [180, "3:00"],
    [600, "10:00"],
  ])("%i s reads %s", (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  });
});

describe("extend", () => {
  it("adds 30 s to a running rest", () => {
    expect(extend(NOW + 40_000, NOW)).toBe(NOW + 70_000);
  });

  it("starts 30 s from now when no rest runs", () => {
    expect(extend(null, NOW)).toBe(NOW + 30_000);
  });

  it("starts 30 s from now once the rest is over", () => {
    expect(extend(NOW - 2_000, NOW)).toBe(NOW + 30_000);
  });

  it("takes another step size", () => {
    expect(extend(NOW + 10_000, NOW, 60)).toBe(NOW + 70_000);
  });
});

describe("restPhase", () => {
  it("is idle with no timer", () => {
    expect(restPhase(null, NOW)).toBe("idle");
  });

  it("runs until the end", () => {
    expect(restPhase(NOW + 1, NOW)).toBe("running");
  });

  it("is done from the end for 5 s", () => {
    expect(restPhase(NOW, NOW)).toBe("done");
    expect(restPhase(NOW - (DONE_MS - 1), NOW)).toBe("done");
  });

  it("expires 5 s after the end", () => {
    expect(restPhase(NOW - DONE_MS, NOW)).toBe("expired");
  });
});

describe("REST_CHOICES", () => {
  it("offers 60, 90, 120 and 180 s", () => {
    expect(REST_CHOICES).toEqual([60, 90, 120, 180]);
  });
});
