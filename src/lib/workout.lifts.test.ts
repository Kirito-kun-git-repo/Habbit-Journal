import { describe, expect, it } from "vitest";
import type { Exercise, Habit, HabitEntry, Subtask, WorkoutBlock } from "./data/types";
import { formatShortDate } from "./dates";
import {
  exerciseUsage,
  formatBest,
  formatSessionDate,
  liftGroups,
  liftPoints,
  personalBests,
  splitName,
} from "./workout";

const STAMP = "2026-12-01T08:00:00.000Z";

const gym: Habit = {
  id: "gym",
  user_id: "u1",
  name: "Gym",
  position: 0,
  is_active: true,
  archived_on: null,
  color: "#F43F5E",
  image_path: null,
  description: null,
  schedule: "weekly",
  weekdays: [],
  tracking: "workout",
  target: null,
  unit: null,
  has_list: false, has_parts: false,
  created_at: STAMP,
  updated_at: STAMP,
};
const home: Habit = { ...gym, id: "home", name: "Home workout", position: 1, schedule: "daily" };
const HABITS = [gym, home];

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: "gym",
    user_id: "u1",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
}
const SPLITS = [
  split("chest", "Chest", 0),
  split("back", "Back", 1),
  split("legs", "Legs", 2),
  split("shoulders", "Shoulders", 3),
];

function exercise(id: string, name: string): Exercise {
  return { id, user_id: "u1", name, created_at: STAMP, updated_at: STAMP };
}
const EXERCISES = [
  exercise("bench", "Bench Press"),
  exercise("pullup", "Pull-up"),
  exercise("squat", "Back Squat"),
  exercise("dips", "Dips"),
  // Created but never logged: no history, so it stays out of every list.
  exercise("ohp", "Overhead Press"),
];

/** Sets as [weight, reps] pairs; a null weight is a bodyweight set. */
function block(
  subtaskId: string | null,
  exerciseId: string,
  sets: [number | null, number][],
): WorkoutBlock {
  return {
    subtask_id: subtaskId,
    exercise_id: exerciseId,
    sets: sets.map(([weight, reps]) => ({ weight, reps })),
  };
}

function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEntry {
  return {
    id: `${habitId}|${date}`,
    habit_id: habitId,
    user_id: "u1",
    date,
    completed: true,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    items: [], parts: [],
    created_at: STAMP,
    updated_at: STAMP,
  };
}

// Gym from Mon 30 Nov to Wed 16 Dec 2026.
const ENTRIES = [
  entry("gym", "2026-11-30", [
    block("chest", "bench", [[60, 10], [62.5, 8], [65, 6]]),
    block("chest", "dips", [[null, 12], [null, 10]]),
  ]),
  entry("gym", "2026-12-02", [
    block("back", "pullup", [[null, 8], [null, 7]]),
    block("legs", "squat", [[80, 5], [80, 5]]),
  ]),
  entry("gym", "2026-12-07", [block("chest", "bench", [[62.5, 10], [65, 8], [67.5, 6]])]),
  entry("gym", "2026-12-09", [block("legs", "squat", [[80, 6], [75, 8]])]),
  entry("gym", "2026-12-14", [
    block("chest", "bench", [[65, 10], [70, 6]]),
    block("chest", "dips", [[null, 15], [null, 12]]),
  ]),
  entry("gym", "2026-12-16", [block("back", "pullup", [[5, 6], [null, 8]])]),
];

describe("liftPoints", () => {
  it("gives one point per session, oldest first, with the top weight and the volume", () => {
    // 60×10 + 62.5×8 + 65×6 = 600 + 500 + 390 = 1,490 kg
    expect(liftPoints(ENTRIES, "bench", null)).toEqual([
      { date: "2026-11-30", top: 65, volume: 1490, bodyweight: false },
      { date: "2026-12-07", top: 67.5, volume: 1550, bodyweight: false },
      { date: "2026-12-14", top: 70, volume: 1070, bodyweight: false },
    ]);
  });

  it("keeps sessions on or after `since`", () => {
    expect(liftPoints(ENTRIES, "bench", "2026-12-07").map((p) => p.date)).toEqual([
      "2026-12-07",
      "2026-12-14",
    ]);
  });

  it("uses top reps and total reps for a bodyweight exercise", () => {
    expect(liftPoints(ENTRIES, "dips", null)).toEqual([
      { date: "2026-11-30", top: 12, volume: 22, bodyweight: true },
      { date: "2026-12-14", top: 15, volume: 27, bodyweight: true },
    ]);
  });

  it("treats a session with any weighted set as weighted", () => {
    // 16 Dec: 5×6 + BW×8 → top 5 kg, volume 5×6 + 0×8 = 30 kg.
    expect(liftPoints(ENTRIES, "pullup", null)).toEqual([
      { date: "2026-12-02", top: 8, volume: 15, bodyweight: true },
      { date: "2026-12-16", top: 5, volume: 30, bodyweight: false },
    ]);
  });

  it("merges two blocks of one exercise on the same day into one point", () => {
    const sameDay = [
      entry("gym", "2026-12-09", [block("chest", "bench", [[60, 5]])]),
      entry("home", "2026-12-09", [block(null, "bench", [[40, 10]])]),
    ];
    expect(liftPoints(sameDay, "bench", null)).toEqual([
      { date: "2026-12-09", top: 60, volume: 700, bodyweight: false },
    ]);
  });

  it("returns nothing for an exercise with no sessions", () => {
    expect(liftPoints(ENTRIES, "ohp", null)).toEqual([]);
  });
});

describe("personalBests", () => {
  it("lists logged exercises by name, each with its best and the first date it was reached", () => {
    expect(personalBests(ENTRIES, EXERCISES)).toEqual([
      // 80 kg again on 9 Dec is a tie, so the date stays 2 Dec.
      { exerciseId: "squat", weight: 80, bodyweightReps: null, date: "2026-12-02" },
      { exerciseId: "bench", weight: 70, bodyweightReps: null, date: "2026-12-14" },
      { exerciseId: "dips", weight: null, bodyweightReps: 15, date: "2026-12-14" },
      { exerciseId: "pullup", weight: 5, bodyweightReps: 8, date: "2026-12-16" },
    ]);
  });

  it("leaves out exercise ids that are not in the exercise list", () => {
    const onlyBench = [exercise("bench", "Bench Press")];
    expect(personalBests(ENTRIES, onlyBench).map((best) => best.exerciseId)).toEqual(["bench"]);
  });
});

describe("splitName", () => {
  const byHabit = { gym: SPLITS };

  it("names a live split after the subtask", () => {
    expect(splitName(HABITS, byHabit, "gym", "chest")).toBe("Chest");
  });

  it("falls back to the habit name with no split or a deleted one", () => {
    expect(splitName(HABITS, byHabit, "home", null)).toBe("Home workout");
    expect(splitName(HABITS, byHabit, "gym", "arms")).toBe("Gym");
  });

  it("reads Other for a habit that no longer exists", () => {
    expect(splitName(HABITS, byHabit, "old", null)).toBe("Other");
  });
});

describe("liftGroups", () => {
  const summary = (groups: ReturnType<typeof liftGroups>) =>
    groups.map((group) => [group.label, group.items.map((item) => item.exercise.name)]);

  it("groups exercises under the split they were last logged in, in split order", () => {
    expect(summary(liftGroups(ENTRIES, EXERCISES, HABITS, { gym: SPLITS }))).toEqual([
      ["Chest", ["Bench Press", "Dips"]],
      ["Back", ["Pull-up"]],
      ["Legs", ["Back Squat"]],
    ]);
  });

  it("carries each exercise's best and last session", () => {
    const [chest] = liftGroups(ENTRIES, EXERCISES, HABITS, { gym: SPLITS });
    expect(chest.key).toBe("gym|chest");
    expect(chest.items[0].best).toEqual({
      exerciseId: "bench",
      weight: 70,
      bodyweightReps: null,
      date: "2026-12-14",
    });
    expect(chest.items[0].last.date).toBe("2026-12-14");
    expect(chest.items[0].last.subtaskId).toBe("chest");
  });

  it("moves a deleted split's exercises to a habit group after the live splits", () => {
    const withoutLegs = SPLITS.filter((s) => s.id !== "legs");
    const groups = liftGroups(ENTRIES, EXERCISES, HABITS, { gym: withoutLegs });
    expect(groups.map((group) => [group.key, group.label])).toEqual([
      ["gym|chest", "Chest"],
      ["gym|back", "Back"],
      ["gym|", "Gym"],
    ]);
  });

  it("follows an exercise to the split of its latest session", () => {
    const moved = [
      ...ENTRIES,
      entry("gym", "2026-12-17", [block("shoulders", "bench", [[50, 10]])]),
    ];
    expect(summary(liftGroups(moved, EXERCISES, HABITS, { gym: SPLITS }))).toEqual([
      ["Chest", ["Dips"]],
      ["Back", ["Pull-up"]],
      ["Legs", ["Back Squat"]],
      ["Shoulders", ["Bench Press"]],
    ]);
  });
});

describe("formatBest", () => {
  it("prints a weight in kg", () => {
    expect(formatBest({ weight: 102.5, bodyweightReps: null })).toBe("102.5 kg");
    expect(formatBest({ weight: 60, bodyweightReps: null })).toBe("60 kg");
  });

  it("prints a bodyweight best in reps", () => {
    expect(formatBest({ weight: null, bodyweightReps: 15 })).toBe("15 reps");
  });
});

describe("formatSessionDate", () => {
  // Compared with formatShortDate itself, so the test holds in any locale.
  it("leaves the year off a date in this year", () => {
    expect(formatSessionDate("2026-12-14", "2026-12-17")).toBe(formatShortDate("2026-12-14"));
  });

  it("adds the year to a date in another year", () => {
    expect(formatSessionDate("2025-12-14", "2026-12-17")).toBe(
      `${formatShortDate("2025-12-14")}, 2025`,
    );
  });
});

describe("exerciseUsage", () => {
  const day = (date: string, ids: string[]) =>
    ({ date, workout: ids.map((exercise_id) => ({ subtask_id: null, exercise_id, sets: [{ weight: 60, reps: 5 }] })) }) as unknown as HabitEntry;

  it("counts the days that name an exercise, with the latest", () => {
    const usage = exerciseUsage([day("2026-12-20", ["bench"]), day("2026-12-18", ["bench", "row"])]);
    expect(usage.get("bench")).toEqual({ days: 2, last: "2026-12-20" });
    expect(usage.get("row")).toEqual({ days: 1, last: "2026-12-18" });
    expect(usage.get("squat")).toBeUndefined();
  });

  it("counts a day once when two splits log the same exercise", () => {
    expect(exerciseUsage([day("2026-12-20", ["bench", "bench"])]).get("bench")).toEqual({ days: 1, last: "2026-12-20" });
  });
});
