import { describe, expect, it } from "vitest";
import { formatDayShort } from "./dates";

describe("formatDayShort", () => {
  it("names the weekday, the month and the day", () => {
    expect(formatDayShort("2026-12-17")).toBe("Thu, Dec 17");
  });

  it("works across the year end", () => {
    expect(formatDayShort("2027-01-03")).toBe("Sun, Jan 3");
  });
});
