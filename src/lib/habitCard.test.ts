import { describe, expect, it } from "vitest";
import type { HabitEntry } from "@/lib/data/types";
import { habitStats } from "./habitCard";
import { makeEntry, makeHabit, makeSubtasks } from "./testFixtures";

const TODAY = "2026-12-29"; // a Tuesday
const on = (habitId: string, dates: string[], change: Partial<HabitEntry> = { completed: true }) =>
  Object.fromEntries(dates.map((date) => [date, makeEntry(habitId, date, change)]));

describe("habitStats", () => {
  it("has no percentage and no streak before the first entry", () => {
    const stats = habitStats(makeHabit({ created_at: "2026-12-22T10:00:00.000Z" }), undefined, [], TODAY);
    expect(stats).toMatchObject({ since: "2026-12-22", percent: null, streak: 0, best: 0, total: 0, unit: "day" });
  });

  it("scores a daily habit by the days since its first entry, and does not count an open today as a miss", () => {
    const habit = makeHabit({ id: "read", created_at: "2026-12-20T10:00:00.000Z" });
    // 22..28 is 7 days, 5 done. Today (29) is open.
    const stats = habitStats(habit, on("read", ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-26", "2026-12-28"]), [], TODAY);
    expect(stats.percent).toBe(71);
    expect(stats.total).toBe(5);
    expect(stats.streak).toBe(1);
    expect(stats.best).toBe(3);
  });

  it("counts today once it is done", () => {
    const habit = makeHabit({ id: "read" });
    const stats = habitStats(habit, on("read", ["2026-12-27", "2026-12-28", "2026-12-29"]), [], TODAY);
    expect(stats).toMatchObject({ percent: 100, streak: 3, best: 3 });
  });

  it("scores a weekly habit by its weeks, and leaves an open week out when there is an older one", () => {
    const habit = makeHabit({ id: "gym", schedule: "weekly", tracking: "workout", created_at: "2026-12-17T10:00:00.000Z" });
    const splits = makeSubtasks("gym", ["Bench", "Squat", "Back", "Shoulders"]);
    const entries = {
      ...on("gym", ["2026-12-22"], { completed_subtasks: ["gym-bench"] }),
      ...on("gym", ["2026-12-23"], { completed_subtasks: ["gym-squat"] }),
      ...on("gym", ["2026-12-25"], { completed_subtasks: ["gym-back"] }),
      ...on("gym", ["2026-12-26"], { completed_subtasks: ["gym-shoulders"] }),
      ...on("gym", ["2026-12-28"], { completed_subtasks: ["gym-bench"] }),
    };
    const stats = habitStats(habit, entries, splits, TODAY);
    expect(stats).toMatchObject({ unit: "week", percent: 100, streak: 1, best: 1, total: 5, since: "2026-12-17" });
  });

  it("scores the only week of a weekly habit as it stands", () => {
    const habit = makeHabit({ id: "guitar", schedule: "weekly", target: 4 });
    const stats = habitStats(habit, on("guitar", ["2026-12-28"]), [], TODAY);
    expect(stats).toMatchObject({ percent: 25, streak: 0 });
  });

  it("starts at an entry older than the habit's own row", () => {
    const habit = makeHabit({ id: "read", created_at: "2026-12-25T10:00:00.000Z" });
    expect(habitStats(habit, on("read", ["2026-12-21"]), [], TODAY).since).toBe("2026-12-21");
  });

  it("lists three weeks from a Monday, with days after today and before the start left out", () => {
    const habit = makeHabit({ id: "read", created_at: "2026-12-22T10:00:00.000Z" });
    const { days } = habitStats(habit, on("read", ["2026-12-22", "2026-12-29"]), [], TODAY);
    expect(days).toHaveLength(21);
    expect(days[0]).toEqual({ date: "2026-12-14", state: "out", today: false });
    expect(days.find((day) => day.date === "2026-12-22")?.state).toBe("done");
    expect(days.find((day) => day.date === "2026-12-23")?.state).toBe("none");
    expect(days.find((day) => day.date === "2026-12-29")).toEqual({ date: "2026-12-29", state: "done", today: true });
    expect(days[20]).toEqual({ date: "2027-01-03", state: "out", today: false });
  });
});
