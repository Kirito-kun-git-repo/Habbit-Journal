import { describe, expect, it } from "vitest";
import type { Habit, HabitEntry } from "./data/types";
import { addDays, dateRange, monthDays, type ISODate } from "./dates";
import {
  archiveDate,
  dayTotal,
  dueFractions,
  gridWeeks,
  isActiveOn,
  isDue,
  isOffDay,
  monthPercent,
  streaks,
  weekProgress,
} from "./schedule";
import { dsa, gym, gymSplits, lookupFrom, makeEntry, meditate, read, swim } from "./testFixtures";

const DECEMBER = monthDays(2026, 11);
const archived = (habit: Habit, archived_on: ISODate): Habit => ({ ...habit, archived_on });
const done = (habitId: string, ...dates: ISODate[]) =>
  dates.map((date) => makeEntry(habitId, date, { completed: true }));
const datesOf = (entries: HabitEntry[]) => entries.map((entry) => entry.date);

/** Chest Mon, Back Tue, Legs Thu, Shoulders Sat. */
const fullGymWeek = (monday: ISODate) =>
  [["chest", 0], ["back", 1], ["legs", 3], ["shoulders", 5]].map(([split, day]) =>
    makeEntry("gym", addDays(monday, Number(day)), { completed_subtasks: [`gym-${split}`] }),
  );

describe("isActiveOn", () => {
  it("ends on the archive date, and never without one", () => {
    const habit = archived(meditate, "2026-12-22");
    expect(isActiveOn(habit, "2026-12-21")).toBe(true);
    expect(isActiveOn(habit, "2026-12-22")).toBe(false);
    expect(isActiveOn(meditate, "2030-01-01")).toBe(true);
  });

  it("reads a copy saved before archives existed as active", () => {
    const old: Partial<Habit> = { ...meditate };
    delete old.archived_on;
    expect(isActiveOn(old as Habit, "2026-12-22")).toBe(true);
  });
});

describe("archiveDate", () => {
  it("is today, or tomorrow when today already has a log", () => {
    expect(archiveDate("2026-12-31", false)).toBe("2026-12-31");
    expect(archiveDate("2026-12-31", true)).toBe("2027-01-01");
  });
});

describe("an archived habit's days", () => {
  it("are neither due nor off from the archive date on", () => {
    const habit = archived(swim, "2026-12-16"); // Mon · Wed · Fri
    expect(isDue(habit, "2026-12-14")).toBe(true);
    expect(isDue(habit, "2026-12-16")).toBe(false);
    expect(isOffDay(habit, "2026-12-15")).toBe(true);
    expect(isOffDay(habit, "2026-12-17")).toBe(false);
  });

  it("leave the day total (2 habits due on Mon 21, 1 on Tue 22)", () => {
    const habits = [meditate, archived(read, "2026-12-22")];
    expect(dayTotal(habits, "2026-12-21", {}, {}).due).toBe(2);
    expect(dayTotal(habits, "2026-12-22", {}, {}).due).toBe(1);
  });
});

describe("dueFractions", () => {
  const days = dateRange("2026-12-01", "2026-12-10");
  const totalsFor = (habit: Habit, ...dates: ISODate[]) => {
    const entryMap = { meditate: Object.fromEntries(done("meditate", ...dates).map((e) => [e.date, e])) };
    return Object.fromEntries(days.map((date) => [date, dayTotal([habit], date, entryMap, {})]));
  };

  it("gives only the active days of an archived habit (Dec 1–7, all 1)", () => {
    const totals = totalsFor(archived(meditate, "2026-12-08"), ...dateRange("2026-12-01", "2026-12-07"));
    expect(dueFractions(days, totals, "2026-12-10")).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("keeps a missed due day as 0, and leaves out a future day", () => {
    const totals = totalsFor(meditate, "2026-12-01", "2026-12-03", "2026-12-04");
    expect(dueFractions(days, totals, "2026-12-03")).toEqual([1, 0, 1]);
  });
});

describe("an archived habit's weeks", () => {
  it("leave out what was logged from the archive date on", () => {
    const lookup = lookupFrom([
      makeEntry("dsa", "2026-12-21", { amount: 5 }),
      makeEntry("dsa", "2026-12-24", { amount: 10 }),
    ]);
    expect(weekProgress(archived(dsa, "2026-12-23"), "2026-12-21", lookup, []).done).toBe(5);
  });

  it("carry no pill once their Sunday is inactive", () => {
    const strip = dateRange("2026-12-07", "2026-12-27");
    const { pills } = gridWeeks([archived(dsa, "2026-12-17")], strip, {}, {}, "2026-12-22");
    expect(Object.keys(pills.dsa)).toEqual(["2026-12-13"]);
  });
});

describe("monthPercent of an archived habit", () => {
  it("counts a daily habit's active days only (2 of 2 → 100)", () => {
    const lookup = lookupFrom(done("meditate", "2026-12-01", "2026-12-02"));
    expect(monthPercent(archived(meditate, "2026-12-03"), DECEMBER, lookup, [], "2026-12-22")).toBe(100);
  });

  it("leaves out an unfinished short week, and counts a finished one", () => {
    const habit = archived(dsa, "2026-12-23"); // Wednesday
    const before = [
      makeEntry("dsa", "2026-12-07", { amount: 15 }),
      makeEntry("dsa", "2026-12-14", { amount: 15 }),
    ];
    // Weeks of Nov 30 (0), Dec 7 (1), Dec 14 (1): 2 of 3 → 67.
    const short = [...before, makeEntry("dsa", "2026-12-21", { amount: 5 })];
    expect(monthPercent(habit, DECEMBER, lookupFrom(short), [], "2026-12-31")).toBe(67);
    // The short week reached 15, so it joins: 3 of 4 → 75.
    const finished = [...before, makeEntry("dsa", "2026-12-21", { amount: 15 })];
    expect(monthPercent(habit, DECEMBER, lookupFrom(finished), [], "2026-12-31")).toBe(75);
  });

  it("is null when nothing can be scored, not 0", () => {
    expect(monthPercent(archived(dsa, "2026-12-02"), DECEMBER, lookupFrom([]), [], "2026-12-22")).toBeNull();
  });
});

describe("streaks of an archived habit", () => {
  it("keep the best run of active days and have no current one", () => {
    const entries = done("meditate", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05");
    expect(streaks(archived(meditate, "2026-12-04"), lookupFrom(entries), datesOf(entries), [], "2026-12-22")).toEqual({
      current: null,
      best: 3,
      unit: "day",
    });
  });

  it("walk a weekday habit and stop at the archive date", () => {
    const entries = done("swim", "2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11");
    expect(streaks(archived(swim, "2026-12-10"), lookupFrom(entries), datesOf(entries), [], "2026-12-22")).toEqual({
      current: null,
      best: 4,
      unit: "day",
    });
  });

  it("do not finish a week with splits logged after the archive", () => {
    const entries = [...fullGymWeek("2026-12-14"), ...fullGymWeek("2026-12-21")];
    expect(streaks(archived(gym, "2026-12-23"), lookupFrom(entries), datesOf(entries), gymSplits, "2026-12-31")).toEqual({
      current: null,
      best: 1,
      unit: "week",
    });
  });
});
