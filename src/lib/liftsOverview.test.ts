import { describe, expect, it } from "vitest";
import { formatDelta, liftTrend, setLabel, weekChange, weekVolumes } from "./liftsOverview";
import { makeEntry } from "./testFixtures";

const lift = (date: string, exercise: string, sets: [number | null, number][]) =>
  makeEntry("gym", date, {
    workout: [{ subtask_id: null, exercise_id: exercise, sets: sets.map(([weight, reps]) => ({ weight, reps })) }],
  });

// 2026-12-29 is a Tuesday; its week starts on Monday the 28th.
const TODAY = "2026-12-29";

describe("weekVolumes", () => {
  it("sums weighted sets by week, the week of today last", () => {
    const weeks = weekVolumes(
      [lift("2026-12-28", "row", [[50, 10]]), lift("2026-12-29", "bench", [[40, 5], [null, 12]]), lift("2026-12-22", "row", [[40, 10]])],
      TODAY,
      3,
    );
    expect(weeks.map((w) => w.week)).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(weeks.map((w) => w.volume)).toEqual([0, 400, 700]);
    expect(weeks.map((w) => w.sessions)).toEqual([0, 1, 2]);
  });

  it("leaves out an entry with no sets and a week before the range", () => {
    const weeks = weekVolumes([makeEntry("gym", "2026-12-28"), lift("2026-11-02", "row", [[50, 10]])], TODAY, 2);
    expect(weeks.every((w) => w.sessions === 0)).toBe(true);
  });
});

describe("weekChange", () => {
  it("compares this week with the week before", () => {
    expect(weekChange([{ week: "a", volume: 400, sessions: 1 }, { week: "b", volume: 500, sessions: 1 }])).toBe(25);
  });

  it("is null when the week before has no volume", () => {
    expect(weekChange([{ week: "a", volume: 0, sessions: 0 }, { week: "b", volume: 500, sessions: 1 }])).toBeNull();
  });
});

describe("liftTrend", () => {
  it("reads the top set of each session and how far it moved", () => {
    const entries = [lift("2026-12-01", "row", [[50, 8], [52.5, 6]]), lift("2026-12-20", "row", [[57.5, 6]])];
    const trend = liftTrend(entries, "row", null);
    expect(trend).toEqual({ tops: [52.5, 57.5], delta: 5, unit: "kg" });
    expect(formatDelta(trend)).toBe("+5 kg");
  });

  it("drops bodyweight sessions once the exercise has weight", () => {
    const entries = [lift("2026-12-01", "dip", [[null, 12]]), lift("2026-12-20", "dip", [[10, 8]])];
    expect(liftTrend(entries, "dip", null).tops).toEqual([10]);
  });

  it("counts reps for a bodyweight exercise", () => {
    const entries = [lift("2026-12-01", "pull", [[null, 8]]), lift("2026-12-20", "pull", [[null, 6]])];
    const trend = liftTrend(entries, "pull", null);
    expect(formatDelta(trend)).toBe("−2 reps");
  });

  it("has no change to report for one session", () => {
    expect(formatDelta(liftTrend([lift("2026-12-01", "row", [[50, 8]])], "row", null))).toBeNull();
  });
});

describe("setLabel", () => {
  it("writes weight and reps, or BW", () => {
    expect(setLabel({ weight: 57.5, reps: 6 })).toBe("57.5×6");
    expect(setLabel({ weight: null, reps: 12 })).toBe("BW×12");
  });
});
