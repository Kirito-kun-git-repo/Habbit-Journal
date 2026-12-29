import { describe, expect, it } from "vitest";
import {
  EDGE_PX,
  PHONE_DAYS,
  phoneStart,
  REST_EDGE_PX,
  nearEdge,
  scrollLeftFor,
  stepTarget,
  visibleDayIndex,
} from "./dayStrip";

// A 390 px phone: a 100 px habit column, then seven days in the other 290 px.
const PHONE_COL = 290 / PHONE_DAYS; // 41.43 px
// 101 days loaded, as the Grid opens: 60 back, today, 40 forward.
const DAYS = 101;

describe("visibleDayIndex", () => {
  it("names the column at the left edge of the day area", () => {
    expect(visibleDayIndex(0, PHONE_COL, DAYS)).toBe(0);
    expect(visibleDayIndex(60 * PHONE_COL, PHONE_COL, DAYS)).toBe(60);
  });

  it("rounds a part-scrolled column to the nearer day", () => {
    expect(visibleDayIndex(60.4 * PHONE_COL, PHONE_COL, DAYS)).toBe(60);
    expect(visibleDayIndex(60.6 * PHONE_COL, PHONE_COL, DAYS)).toBe(61);
  });

  it("reads a snap that lands a fraction of a pixel short as the same day", () => {
    expect(visibleDayIndex(60 * PHONE_COL - 0.4, PHONE_COL, DAYS)).toBe(60);
  });

  it("stays inside the strip when the browser overscrolls", () => {
    expect(visibleDayIndex(-30, PHONE_COL, DAYS)).toBe(0);
    expect(visibleDayIndex(200 * PHONE_COL, PHONE_COL, DAYS)).toBe(100);
  });
});

describe("scrollLeftFor", () => {
  const phone = { columnWidth: PHONE_COL, dayCount: DAYS, clientWidth: 390, habitColumnWidth: 100 };
  // The desktop: 38 px compact columns, a 208 px habit column, a 1280 px window.
  const desktop = { columnWidth: 38, dayCount: DAYS, clientWidth: 1280, habitColumnWidth: 208 };

  it("puts the day against the habit column for start", () => {
    expect(scrollLeftFor({ ...phone, index: 60, align: "start" })).toBeCloseTo(60 * PHONE_COL, 6);
  });

  it("centres the day in the day area, which starts after the habit column", () => {
    // 60 × 38 + 19 − (1280 − 208) / 2 = 2280 + 19 − 536
    expect(scrollLeftFor({ ...desktop, index: 60, align: "center" })).toBe(1763);
  });

  it("never asks for a negative scrollLeft", () => {
    expect(scrollLeftFor({ ...desktop, index: 2, align: "center" })).toBe(0);
  });

  it("clamps a day outside the strip to its first or last day", () => {
    expect(scrollLeftFor({ ...phone, index: -5, align: "start" })).toBe(0);
    expect(scrollLeftFor({ ...phone, index: 150, align: "start" })).toBeCloseTo(100 * PHONE_COL, 6);
  });
});

describe("nearEdge", () => {
  // The opening strip on a 390 px phone: about 4284 px wide, so it scrolls up to about 3894 px.
  const strip = { scrollWidth: 100 + DAYS * PHONE_COL, clientWidth: 390 };
  const end = strip.scrollWidth - strip.clientWidth;

  it("asks for earlier days within EDGE_PX of the start", () => {
    expect(nearEdge({ ...strip, scrollLeft: 0 })).toBe("start");
    expect(nearEdge({ ...strip, scrollLeft: EDGE_PX - 1 })).toBe("start");
  });

  it("asks for later days within EDGE_PX of the end", () => {
    expect(nearEdge({ ...strip, scrollLeft: end - EDGE_PX + 1 })).toBe("end");
    expect(nearEdge({ ...strip, scrollLeft: end })).toBe("end");
  });

  it("asks for nothing in between", () => {
    expect(nearEdge({ ...strip, scrollLeft: EDGE_PX })).toBeNull();
    expect(nearEdge({ ...strip, scrollLeft: end - EDGE_PX })).toBeNull();
  });

  it("takes a wider margin when asked, as a strip that grows only at rest does", () => {
    expect(nearEdge({ ...strip, scrollLeft: EDGE_PX + 100 }, REST_EDGE_PX)).toBe("start");
    expect(nearEdge({ ...strip, scrollLeft: REST_EDGE_PX }, REST_EDGE_PX)).toBeNull();
  });

  it("keeps the wider margin under one 60-day load even on a 320 px phone", () => {
    // (320 − 100) / 7 = 31.4 px a day, so 60 days are 1886 px: one load always clears the margin.
    expect(REST_EDGE_PX).toBeLessThan((60 * (320 - 100)) / PHONE_DAYS);
  });

  it("asks for earlier days first when both edges are near", () => {
    expect(nearEdge({ scrollWidth: 1000, clientWidth: 390, scrollLeft: 300 })).toBe("start");
  });
});

describe("stepTarget", () => {
  it("moves seven days from the day at the left edge, wherever the strip rests", () => {
    expect(PHONE_DAYS).toBe(7);
    expect(stepTarget("2026-12-16", 1)).toBe("2026-12-23");
    expect(stepTarget("2026-12-16", -1)).toBe("2026-12-09");
  });

  it("crosses a month end and a year end", () => {
    expect(stepTarget("2026-11-28", 1)).toBe("2026-12-05");
    expect(stepTarget("2026-12-28", 1)).toBe("2027-01-04");
    expect(stepTarget("2027-01-02", -1)).toBe("2026-12-26");
  });
});

describe("phoneStart and stepTarget with fewer days", () => {
  it("opens the whole week on its Monday", () => {
    expect(phoneStart("2026-12-30", "2026-12-28", 7)).toBe("2026-12-28");
  });

  it("ends fewer days on today", () => {
    expect(phoneStart("2026-12-30", "2026-12-28", 3)).toBe("2026-12-28");
    expect(phoneStart("2026-12-28", "2026-12-28", 3)).toBe("2026-12-26");
    expect(phoneStart("2026-12-30", "2026-12-28", 5)).toBe("2026-12-26");
  });

  it("steps one screen of days", () => {
    expect(stepTarget("2026-12-28", -1, 3)).toBe("2026-12-25");
    expect(stepTarget("2026-12-28", 1, 5)).toBe("2027-01-02");
    expect(stepTarget("2026-12-28", 1)).toBe("2027-01-04");
  });
});
