import { describe, expect, it } from "vitest";
import { bestStreak, longestRun } from "./stats";

describe("bestStreak", () => {
  it("finds the longest run of consecutive days, across a gap", () => {
    const days = new Set(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05", "2026-12-06"]);
    expect(bestStreak(days)).toBe(3);
  });

  it("is 0 with no days", () => {
    expect(bestStreak(new Set())).toBe(0);
  });
});

describe("longestRun", () => {
  it("follows whatever `next` says comes after a date", () => {
    const everyOther = (date: string) => String(Number(date) + 2);
    expect(longestRun(["1", "3", "5", "10", "12"], everyOther)).toBe(3);
  });
});
