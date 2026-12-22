import { describe, expect, it } from "vitest";
import { habitColor } from "./colors";
import type { HabitEntry } from "./data/types";
import { addDays, monthDays, type ISODate } from "./dates";
import { dayTotal, monthPercent, streaks } from "./schedule";
import { dsa, gym, gymSplits, lookupFrom, makeEntry, meditate, read, swim } from "./testFixtures";

const DECEMBER = monthDays(2026, 11);
const JANUARY = monthDays(2027, 0);

/** The shape the grid holds: habitId → date → entry. */
function entryMapOf(entries: HabitEntry[]): Record<string, Record<ISODate, HabitEntry>> {
  const map: Record<string, Record<ISODate, HabitEntry>> = {};
  for (const entry of entries) (map[entry.habit_id] ??= {})[entry.date] = entry;
  return map;
}

const datesOf = (entries: HabitEntry[]) => entries.map((entry) => entry.date);

/** Completed tick entries for one habit on the given dates. */
const done = (habitId: string, ...dates: ISODate[]) =>
  dates.map((date) => makeEntry(habitId, date, { completed: true }));

/** Chest Mon, Back Tue, Legs Thu, Shoulders Sat of the week starting `monday`. */
function fullGymWeek(monday: ISODate): HabitEntry[] {
  return [
    makeEntry("gym", monday, { completed_subtasks: ["gym-chest"] }),
    makeEntry("gym", addDays(monday, 1), { completed_subtasks: ["gym-back"] }),
    makeEntry("gym", addDays(monday, 3), { completed_subtasks: ["gym-legs"] }),
    makeEntry("gym", addDays(monday, 5), { completed_subtasks: ["gym-shoulders"] }),
  ];
}

describe("dayTotal", () => {
  const habits = [meditate, read, swim, dsa];
  const map = entryMapOf([
    makeEntry("meditate", "2026-12-16", { completed: true }),
    makeEntry("read", "2026-12-16", { amount: 10 }),
    makeEntry("dsa", "2026-12-16", { amount: 5 }),
    makeEntry("meditate", "2026-12-17", { completed: true }),
    makeEntry("swim", "2026-12-17", { completed: true }), // Thursday: an off-day swim
  ]);

  it("divides Wed 16 Dec among the three habits due (Meditate, Read, Swim)", () => {
    const total = dayTotal(habits, "2026-12-16", map, {});
    expect(total.due).toBe(3);
    expect(total.done).toBe(1);
    expect(total.fraction).toBeCloseTo(0.5, 5);
    expect(total.segments).toEqual([
      { habitId: "meditate", color: habitColor(meditate.color), share: 1 / 3 },
      { habitId: "read", color: habitColor(read.color), share: 0.5 * (1 / 3) },
    ]);
  });

  it("leaves the off-day swim and every weekly habit out of Thu 17 Dec", () => {
    const total = dayTotal(habits, "2026-12-17", map, {});
    expect(total.due).toBe(2);
    expect(total.done).toBe(1);
    expect(total.fraction).toBeCloseTo(0.5, 5);
    expect(total.segments.map((segment) => segment.habitId)).toEqual(["meditate"]);
  });

  it("draws nothing on a day with no habit due", () => {
    expect(dayTotal([dsa, gym], "2026-12-16", map, { gym: gymSplits })).toEqual({
      fraction: 0,
      done: 0,
      due: 0,
      segments: [],
    });
  });
});

describe("monthPercent", () => {
  it("averages a daily habit over the days so far (2 of 4 → 50)", () => {
    const entries = done("meditate", "2026-12-01", "2026-12-02");
    expect(monthPercent(meditate, DECEMBER, lookupFrom(entries), [], "2026-12-04")).toBe(50);
  });

  it("gives a daily amount fractional credit (20 + 10 of 20 pages → 75)", () => {
    const entries = [
      makeEntry("read", "2026-12-01", { amount: 20 }),
      makeEntry("read", "2026-12-02", { amount: 10 }),
    ];
    expect(monthPercent(read, DECEMBER, lookupFrom(entries), [], "2026-12-02")).toBe(75);
  });

  it("averages a weekday habit over its scheduled days only (4 of 5 → 80)", () => {
    // Up to Fri 11 Dec, Swim was due Wed 2, Fri 4, Mon 7, Wed 9, Fri 11.
    const entries = done("swim", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-10");
    expect(monthPercent(swim, DECEMBER, lookupFrom(entries), [], "2026-12-11")).toBe(80);
  });

  it("averages a weekly habit over its weeks, leaving out an unfinished current week", () => {
    const entries = [
      makeEntry("dsa", "2026-12-01", { amount: 8 }), // week of Nov 30: 15 → 1.0
      makeEntry("dsa", "2026-12-03", { amount: 7 }),
      makeEntry("dsa", "2026-12-08", { amount: 5 }), // week of Dec 7: 9 → 0.6
      makeEntry("dsa", "2026-12-10", { amount: 4 }),
      makeEntry("dsa", "2026-12-14", { amount: 4 }), // week of Dec 14: 9 so far
      makeEntry("dsa", "2026-12-16", { amount: 5 }),
    ];
    expect(monthPercent(dsa, DECEMBER, lookupFrom(entries), [], "2026-12-17")).toBe(80);

    // Finishing this week brings it in: (1 + 0.6 + 1) / 3 → 87.
    const finished = [...entries, makeEntry("dsa", "2026-12-17", { amount: 6 })];
    expect(monthPercent(dsa, DECEMBER, lookupFrom(finished), [], "2026-12-17")).toBe(87);
  });

  it("counts a week that crosses into January in both months", () => {
    const entries = [makeEntry("dsa", "2026-12-29", { amount: 8 }), makeEntry("dsa", "2027-01-02", { amount: 7 })];
    // December: five ended weeks, only the last one complete → 20.
    expect(monthPercent(dsa, DECEMBER, lookupFrom(entries), [], "2027-01-05")).toBe(20);
    // January: the week of Dec 28 complete; the week of Jan 4 is unfinished and left out → 100.
    expect(monthPercent(dsa, JANUARY, lookupFrom(entries), [], "2027-01-05")).toBe(100);
  });

  it("returns 0 when nothing in the month can be counted yet", () => {
    expect(monthPercent(meditate, DECEMBER, lookupFrom([]), [], "2026-11-30")).toBe(0);
    expect(monthPercent(dsa, DECEMBER, lookupFrom([]), [], "2026-11-29")).toBe(0);
  });
});

describe("streaks", () => {
  it("counts daily runs, with an unlogged today not breaking the run", () => {
    const entries = done(
      "meditate",
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
      "2026-12-14", "2026-12-15", "2026-12-16",
    );
    expect(streaks(meditate, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 3,
      best: 5,
      unit: "day",
    });
  });

  it("needs a daily amount to reach its target to count", () => {
    const entries = [makeEntry("read", "2026-12-15", { amount: 20 }), makeEntry("read", "2026-12-16", { amount: 12 })];
    expect(streaks(read, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 0,
      best: 1,
      unit: "day",
    });
  });

  it("walks a Mon/Wed/Fri habit over scheduled days only", () => {
    const entries = done("swim", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11", "2026-12-14", "2026-12-16");
    // Thu 17 is not a swim day, so the walk starts from Wed 16.
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 6,
      best: 6,
      unit: "day",
    });
  });

  it("skips a scheduled today that isn't done yet, and counts it once it is", () => {
    const twoDays = done("swim", "2026-12-14", "2026-12-16");
    expect(streaks(swim, lookupFrom(twoDays), datesOf(twoDays), [], "2026-12-18").current).toBe(2);
    const threeDays = done("swim", "2026-12-14", "2026-12-16", "2026-12-18");
    expect(streaks(swim, lookupFrom(threeDays), datesOf(threeDays), [], "2026-12-18").current).toBe(3);
  });

  it("breaks on a missed scheduled day", () => {
    const entries = done("swim", "2026-12-11", "2026-12-14");
    // Wed 16 was due and not done.
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 0,
      best: 2,
      unit: "day",
    });
  });

  it("neither counts nor breaks on an off-day log", () => {
    const entries = done("swim", "2026-12-14", "2026-12-15", "2026-12-16"); // Tue 15 is off
    expect(streaks(swim, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 2,
      best: 2,
      unit: "day",
    });
  });

  it("counts complete weeks, and an unfinished current week doesn't break the run", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      ...fullGymWeek("2026-12-07"),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 2,
      best: 2,
      unit: "week",
    });
  });

  it("adds the current week once it is complete", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      ...fullGymWeek("2026-12-07"),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-15", { completed_subtasks: ["gym-back"] }),
      makeEntry("gym", "2026-12-16", { completed_subtasks: ["gym-legs"] }),
      makeEntry("gym", "2026-12-17", { completed_subtasks: ["gym-shoulders"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 3,
      best: 3,
      unit: "week",
    });
  });

  it("breaks on an incomplete week that has ended", () => {
    const entries = [
      ...fullGymWeek("2026-11-30"),
      makeEntry("gym", "2026-12-07", { completed_subtasks: ["gym-chest"] }),
      makeEntry("gym", "2026-12-14", { completed_subtasks: ["gym-chest"] }),
    ];
    expect(streaks(gym, lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-17")).toEqual({
      current: 0,
      best: 1,
      unit: "week",
    });
  });

  it("scores weekly amounts by their total", () => {
    const entries = [
      makeEntry("dsa", "2026-12-08", { amount: 10 }),
      makeEntry("dsa", "2026-12-11", { amount: 5 }),
      makeEntry("dsa", "2026-12-15", { amount: 9 }),
    ];
    expect(streaks(dsa, lookupFrom(entries), datesOf(entries), [], "2026-12-17")).toEqual({
      current: 1,
      best: 1,
      unit: "week",
    });
  });

  it("returns zeros with no entries", () => {
    expect(streaks(gym, lookupFrom([]), [], gymSplits, "2026-12-17")).toEqual({ current: 0, best: 0, unit: "week" });
    expect(streaks(swim, lookupFrom([]), [], [], "2026-12-17")).toEqual({ current: 0, best: 0, unit: "day" });
  });
});

describe("a habit with a list", () => {
  const named = [
    makeEntry("read", "2026-12-15", { amount: 20, items: [{ item_id: "a", count: 20 }] }),
    makeEntry("read", "2026-12-16", { amount: 10, items: [{ item_id: "a", count: 4 }, { item_id: "b", count: 6 }] }),
    makeEntry("dsa", "2026-12-14", { amount: 7, items: [{ item_id: "x", count: 7 }] }),
    makeEntry("dsa", "2026-12-16", { amount: 8, items: [{ item_id: "x", count: 8 }] }),
  ];
  const plain = named.map((entry) => ({ ...entry, items: [] }));

  it("scores a day like the same amount without names, daily and weekly", () => {
    const listed = [read, dsa].map((habit) => ({ ...habit, has_list: true }));
    for (const date of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
      expect(dayTotal(listed, date, entryMapOf(named), {})).toEqual(dayTotal([read, dsa], date, entryMapOf(plain), {}));
    }
  });

  it("gives the same month % and streaks", () => {
    for (const habit of [read, dsa]) {
      const listed = { ...habit, has_list: true };
      const mine = named.filter((entry) => entry.habit_id === habit.id);
      const same = plain.filter((entry) => entry.habit_id === habit.id);
      expect(monthPercent(listed, DECEMBER, lookupFrom(mine), [], "2026-12-20")).toBe(
        monthPercent(habit, DECEMBER, lookupFrom(same), [], "2026-12-20"),
      );
      expect(streaks(listed, lookupFrom(mine), datesOf(mine), [], "2026-12-20")).toEqual(
        streaks(habit, lookupFrom(same), datesOf(same), [], "2026-12-20"),
      );
    }
  });
});
