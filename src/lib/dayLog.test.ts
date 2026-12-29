import { describe, expect, it } from "vitest";
import type { HabitEntry } from "./data/types";
import { blockUnit, dayLog, journalStats, logFractions, logStreak, smoothPath } from "./dayLog";
import { gym, gymSplits, makeEntry, meditate, read, stretch, swim } from "./testFixtures";

const DAY = "2026-12-28"; // a Monday
const mapOf = (entries: HabitEntry[]) => {
  const map: Record<string, Record<string, HabitEntry>> = {};
  for (const entry of entries) (map[entry.habit_id] ??= {})[entry.date] = entry;
  return map;
};
const subtasks = { gym: gymSplits };

describe("dayLog", () => {
  it("gives a weekly habit a whole block on a day it was logged", () => {
    const map = mapOf([
      makeEntry("gym", DAY, { completed_subtasks: ["gym-chest"] }),
      makeEntry("stretch", DAY, { completed: true }),
    ]);
    const log = dayLog([meditate, gym, stretch], DAY, map, subtasks);
    expect(log.of).toBe(3);
    expect(log.blocks.map((b) => [b.habitId, b.fraction])).toEqual([["gym", 1], ["stretch", 1]]);
  });

  it("fills a daily habit's block by how much of the day got done", () => {
    const map = mapOf([makeEntry("read", DAY, { amount: 5 }), makeEntry("meditate", DAY, { completed: true })]);
    const log = dayLog([meditate, read], DAY, map, {});
    expect(log.blocks.map((b) => [b.habitId, b.fraction])).toEqual([["meditate", 1], ["read", 0.25]]);
  });

  it("leaves out a habit with an entry that logs nothing", () => {
    const map = mapOf([makeEntry("meditate", DAY, { note: "tired" }), makeEntry("gym", DAY, {})]);
    expect(dayLog([meditate, gym], DAY, map, subtasks).blocks).toEqual([]);
  });

  it("counts a weekday habit that was logged on an off day", () => {
    const tuesday = "2026-12-29";
    const map = mapOf([makeEntry("swim", tuesday, { completed: true })]);
    expect(dayLog([swim], tuesday, map, {}).blocks).toHaveLength(1);
  });

  it("does not count a habit from its archive date on", () => {
    const log = dayLog([meditate, { ...read, archived_on: DAY }], DAY, {}, {});
    expect(log.of).toBe(1);
  });
});

describe("logFractions", () => {
  it("skips days after today and days with no habits", () => {
    const logs = {
      "2026-12-27": { of: 0, blocks: [] },
      "2026-12-28": { of: 4, blocks: [{ habitId: "a", color: "#000", fraction: 1 }] },
      "2026-12-29": { of: 4, blocks: [] },
    };
    expect(logFractions(["2026-12-27", "2026-12-28", "2026-12-29"], logs, "2026-12-28")).toEqual([0.25]);
  });
});

describe("blockUnit", () => {
  it("caps a block at 16 px when there is room", () => {
    expect(blockUnit(100, 5)).toEqual({ unit: 16, gap: 3 });
  });

  it("makes blocks thinner so that many habits still fit", () => {
    expect(blockUnit(100, 20)).toEqual({ unit: 5, gap: 1 });
  });

  it("never goes under 3 px", () => {
    expect(blockUnit(100, 80).unit).toBe(3);
  });
});

describe("smoothPath", () => {
  it("joins the points with level curves", () => {
    expect(smoothPath([[0.5, 10], [1.5, 30]])).toBe("M0.5,10 C1,10 1,30 1.5,30");
    expect(smoothPath([])).toBe("");
  });
});

describe("journalStats", () => {
  it("counts active habits, days with a log, and logs of the last 7 days", () => {
    const entries = [
      makeEntry("meditate", "2026-12-28", { completed: true }),
      makeEntry("read", "2026-12-28", { amount: 5 }),
      makeEntry("meditate", "2026-12-22", { completed: true }),
      makeEntry("meditate", "2026-12-21", { completed: true }),
      makeEntry("meditate", "2026-12-20", { note: "nothing done" }),
    ];
    const habits = [meditate, read, { ...swim, archived_on: "2026-12-01" }];
    expect(journalStats(habits, entries, {}, "2026-12-28")).toEqual({
      habits: 2,
      daysLogged: 3,
      lastWeek: 3,
      today: 2,
      streak: 1,
    });
  });

  it("counts a streak up to today, and keeps yesterday's run while today is empty", () => {
    const run = new Set(["2026-12-26", "2026-12-27", "2026-12-28"]);
    expect(logStreak(run, "2026-12-28")).toBe(3);
    expect(logStreak(run, "2026-12-29")).toBe(3);
    expect(logStreak(run, "2026-12-30")).toBe(0);
    expect(logStreak(new Set(), "2026-12-28")).toBe(0);
  });
});
