import { describe, expect, it } from "vitest";
import { formatDayShort, formatWeekShort, shiftWeek, weekPage } from "./dates";

describe("formatDayShort", () => {
  it("names the weekday, the month and the day", () => {
    expect(formatDayShort("2026-12-17")).toBe("Thu, Dec 17");
  });

  it("works across the year end", () => {
    expect(formatDayShort("2027-01-03")).toBe("Sun, Jan 3");
  });
});

describe("weekPage", () => {
  it("starts on the Monday of the week holding the date", () => {
    expect(weekPage("2026-12-17")).toEqual({
      start: "2026-12-14",
      days: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"],
    });
  });

  it("keeps a Monday and a Sunday in their own week", () => {
    expect(weekPage("2026-12-14").start).toBe("2026-12-14");
    expect(weekPage("2026-12-20").start).toBe("2026-12-14");
  });

  it("runs across a month end", () => {
    expect(weekPage("2026-12-01").days).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06",
    ]);
  });

  it("runs across 31 Dec into 2027", () => {
    expect(weekPage("2027-01-01")).toEqual({
      start: "2026-12-28",
      days: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"],
    });
  });
});

describe("shiftWeek", () => {
  it("moves whole weeks either way", () => {
    expect(shiftWeek("2026-12-14", 1)).toBe("2026-12-21");
    expect(shiftWeek("2026-12-14", -1)).toBe("2026-12-07");
    expect(shiftWeek("2026-12-14", 3)).toBe("2027-01-04");
  });

  it("crosses the year end both ways", () => {
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
    expect(shiftWeek("2027-01-04", -1)).toBe("2026-12-28");
  });

  it("lands on a Monday even from a mid-week date", () => {
    expect(shiftWeek("2026-12-17", 0)).toBe("2026-12-14");
    expect(shiftWeek("2026-12-17", 1)).toBe("2026-12-21");
  });
});

describe("formatWeekShort", () => {
  it("names the month once for a week inside one month", () => {
    expect(formatWeekShort("2026-12-14")).toBe("Dec 14 – 20");
  });

  it("names both months when the week crosses one", () => {
    expect(formatWeekShort("2026-11-30")).toBe("Nov 30 – Dec 6");
    expect(formatWeekShort("2026-12-28")).toBe("Dec 28 – Jan 3");
  });
});
