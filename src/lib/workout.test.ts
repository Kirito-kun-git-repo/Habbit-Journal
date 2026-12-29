import { describe, expect, it } from "vitest";
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "./data/types";
import {
  bestOf,
  exerciseHistory,
  formatKg,
  formatSets,
  lastSession,
  markPRs,
  previousSession,
  priorBest,
  sessionStats,
  workoutSummary,
} from "./workout";

const GYM = "gym";
const HOME = "home";
const CHEST = "chest";
const BACK = "back";
const BENCH = "bench";
const ROW = "row";
const PUSHUP = "pushup";

const s = (weight: number | null, reps: number): WorkoutSet => ({ weight, reps });

const block = (subtaskId: string | null, exerciseId: string, sets: WorkoutSet[]): WorkoutBlock => ({
  subtask_id: subtaskId,
  exercise_id: exerciseId,
  sets,
});

function entry(habitId: string, date: string, workout: WorkoutBlock[]): HabitEntry {
  return {
    id: `${habitId}-${date}`,
    habit_id: habitId,
    user_id: "user-1",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout,
    items: [], parts: [],
    created_at: "",
    updated_at: "",
  };
}

function split(id: string, name: string, position: number): Subtask {
  return {
    id,
    habit_id: GYM,
    user_id: "user-1",
    name,
    position,
    image_path: null,
    created_at: "",
    updated_at: "",
  };
}

const SPLITS = [split(CHEST, "Chest", 0), split(BACK, "Back", 1)];

// December 2026, deliberately out of date order. Gym trains Chest on Mondays
// and Back on Tuesdays; a second habit, Home, does push-ups with no splits.
const ENTRIES: HabitEntry[] = [
  entry(GYM, "2026-12-14", [
    block(CHEST, BENCH, [s(60, 10), s(65, 8), s(72.5, 5), s(72.5, 4)]),
    block(CHEST, PUSHUP, [s(null, 15), s(null, 22)]),
  ]),
  entry(GYM, "2026-12-07", [
    block(CHEST, BENCH, [s(60, 10), s(65, 8), s(70, 6)]),
    block(CHEST, PUSHUP, [s(null, 15), s(null, 12)]),
  ]),
  entry(GYM, "2026-12-08", [block(BACK, ROW, [s(50, 10), s(55, 8)])]),
  entry(HOME, "2026-12-10", [block(null, PUSHUP, [s(null, 20)])]),
  entry(GYM, "2026-12-15", [block(BACK, ROW, [s(50, 10)])]),
];

describe("exerciseHistory", () => {
  it("lists every session of an exercise oldest first, across habits and splits", () => {
    expect(
      exerciseHistory(ENTRIES, PUSHUP).map((x) => [x.date, x.habitId, x.subtaskId]),
    ).toEqual([
      ["2026-12-07", GYM, CHEST],
      ["2026-12-10", HOME, null],
      ["2026-12-14", GYM, CHEST],
    ]);
  });

  it("is empty for an exercise never logged", () => {
    expect(exerciseHistory(ENTRIES, "squat")).toEqual([]);
  });
});

describe("lastSession", () => {
  it("copies from the latest earlier day of the same split", () => {
    const last = lastSession(ENTRIES, GYM, CHEST, "2026-12-14");
    expect(last?.date).toBe("2026-12-07");
    expect(last?.blocks.map((b) => b.exercise_id)).toEqual([BENCH, PUSHUP]);
  });

  it("skips newer days that trained another split", () => {
    // Tue 15 Dec trained Back, so Chest still copies Mon 14 Dec.
    expect(lastSession(ENTRIES, GYM, CHEST, "2026-12-17")?.date).toBe("2026-12-14");
  });

  it("only looks at days strictly before the date", () => {
    expect(lastSession(ENTRIES, GYM, BACK, "2026-12-15")?.date).toBe("2026-12-08");
    expect(lastSession(ENTRIES, GYM, CHEST, "2026-12-07")).toBeNull();
  });

  it("copies a day whose exercises have no sets: the list is what it copies", () => {
    const withEmpty = [...ENTRIES, entry(GYM, "2026-12-16", [block(CHEST, BENCH, [])])];
    expect(lastSession(withEmpty, GYM, CHEST, "2026-12-17")?.date).toBe("2026-12-16");
  });

  it("never mixes habits", () => {
    expect(lastSession(ENTRIES, HOME, null, "2026-12-17")?.date).toBe("2026-12-10");
    expect(lastSession(ENTRIES, GYM, null, "2026-12-31")).toBeNull();
  });
});

describe("previousSession", () => {
  it("returns the most recent earlier session of the exercise", () => {
    expect(previousSession(ENTRIES, BENCH, "2026-12-14")).toEqual({
      date: "2026-12-07",
      habitId: GYM,
      subtaskId: CHEST,
      sets: [s(60, 10), s(65, 8), s(70, 6)],
    });
  });

  it("finds it in any habit or split", () => {
    const previous = previousSession(ENTRIES, PUSHUP, "2026-12-14");
    expect([previous?.date, previous?.habitId, previous?.subtaskId]).toEqual(["2026-12-10", HOME, null]);
  });

  it("is null before the first session", () => {
    expect(previousSession(ENTRIES, ROW, "2026-12-08")).toBeNull();
  });
});

describe("bestOf and priorBest", () => {
  it("keeps the heaviest weight and the most bodyweight reps apart", () => {
    expect(bestOf([s(60, 10), s(65, 8), s(70, 6), s(null, 12)])).toEqual({
      weight: 70,
      bodyweightReps: 12,
    });
    expect(bestOf([])).toEqual({ weight: null, bodyweightReps: null });
  });

  it("reads only dates before the given one", () => {
    expect(priorBest(ENTRIES, BENCH, "2026-12-14")).toEqual({ weight: 70, bodyweightReps: null });
    expect(priorBest(ENTRIES, BENCH, "2026-12-15")).toEqual({ weight: 72.5, bodyweightReps: null });
    expect(priorBest(ENTRIES, PUSHUP, "2026-12-14")).toEqual({ weight: null, bodyweightReps: 20 });
  });

  it("is null when there is no earlier date", () => {
    expect(priorBest(ENTRIES, BENCH, "2026-12-07")).toBeNull();
  });
});

describe("markPRs", () => {
  it("marks a set above the best so far, and not a tie (spec table)", () => {
    expect(markPRs([s(65, 8), s(72.5, 5), s(72.5, 4)], { weight: 70, bodyweightReps: null })).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("raises the bar with every set in the session", () => {
    expect(markPRs([s(72.5, 5), s(75, 3), s(72.5, 6)], { weight: 70, bodyweightReps: null })).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("marks nothing in a first session", () => {
    expect(markPRs([s(60, 10), s(null, 15)], null)).toEqual([false, false]);
  });

  it("compares bodyweight sets by reps", () => {
    expect(
      markPRs([s(null, 15), s(null, 21), s(null, 21), s(null, 22)], { weight: null, bodyweightReps: 20 }),
    ).toEqual([false, true, false, true]);
  });

  it("does not call a first weighted set a record when only bodyweight came before", () => {
    expect(markPRs([s(10, 8)], { weight: null, bodyweightReps: 20 })).toEqual([false]);
  });
});

describe("sessionStats", () => {
  it("adds volume as weight × reps (spec example: 1,540 kg)", () => {
    expect(sessionStats([s(60, 10), s(65, 8), s(70, 6)])).toEqual({
      topWeight: 70,
      volume: 1540,
      topReps: 10,
      totalReps: 24,
    });
  });

  it("reads a bodyweight session by its reps", () => {
    expect(sessionStats([s(null, 15), s(null, 12)])).toEqual({
      topWeight: null,
      volume: 0,
      topReps: 15,
      totalReps: 27,
    });
  });
});

describe("formatKg and formatSets", () => {
  it("prints kg with a thousands comma and at most one decimal", () => {
    expect(formatKg(1540)).toBe("1,540");
    expect(formatKg(62.5)).toBe("62.5");
    expect(formatKg(0)).toBe("0");
  });

  it("prints sets as weight×reps, BW for bodyweight", () => {
    expect(formatSets([s(60, 10), s(62.5, 8), s(null, 12)])).toBe("60×10 · 62.5×8 · BW×12");
  });
});

describe("workoutSummary", () => {
  it("writes one line per split with volume and records", () => {
    // Bench: 600 + 520 + 362.5 + 290 = 1,772.5 kg; 72.5 beats the 70 from Dec 7.
    // Push-ups: 22 beats the 20 from Dec 10.
    expect(workoutSummary(ENTRIES[0], SPLITS, ENTRIES)).toEqual([
      "Chest · 2 exercises · 1,772.5 kg · ★ 2 PRs",
    ]);
  });

  it("shows no records in a first session", () => {
    expect(workoutSummary(ENTRIES[1], SPLITS, ENTRIES)).toEqual(["Chest · 2 exercises · 1,540 kg"]);
  });

  it("follows the habit's split order and hides deleted splits", () => {
    const mixed = entry(GYM, "2026-12-17", [
      block(BACK, ROW, [s(55, 8)]),
      block(CHEST, BENCH, [s(60, 5)]),
      block("deleted-split", BENCH, [s(40, 10)]),
    ]);
    // Row 55 ties the best from Dec 8, so it is not a record.
    expect(workoutSummary(mixed, SPLITS, [...ENTRIES, mixed])).toEqual([
      "Chest · 1 exercise · 300 kg",
      "Back · 1 exercise · 440 kg",
    ]);
  });

  it("calls a habit without splits Workout and drops a zero volume", () => {
    expect(workoutSummary(ENTRIES[3], [], ENTRIES)).toEqual(["Workout · 1 exercise · ★ 1 PR"]);
  });

  it("names exercises with no sets, and never counts them as done", () => {
    const planned = entry(GYM, "2026-12-17", [block(CHEST, BENCH, []), block(CHEST, PUSHUP, [])]);
    expect(workoutSummary(planned, SPLITS, ENTRIES)).toEqual(["Chest · 2 exercises · no sets logged"]);
    const mixed = entry(GYM, "2026-12-17", [block(CHEST, BENCH, [s(60, 5)]), block(CHEST, PUSHUP, [])]);
    expect(workoutSummary(mixed, SPLITS, ENTRIES)).toEqual(["Chest · 1 exercise · 300 kg · 1 with no sets"]);
  });

  it("is empty for an entry with no workout", () => {
    expect(workoutSummary(entry(GYM, "2026-12-16", []), SPLITS, ENTRIES)).toEqual([]);
  });
});
