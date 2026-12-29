import { describe, expect, it } from "vitest";
import {
  exerciseKey,
  normalizeEntry,
  normalizeHabit,
  normalizeItems,
  normalizeSet,
  normalizeWorkout,
} from "./normalize";

const STAMP = "2026-12-01T00:00:00.000Z";

/** A habit row as stored before migration 0006: none of the five settings. */
const oldHabit = {
  id: "read",
  user_id: "user",
  name: "Read",
  position: 0,
  is_active: true,
  color: "#3B82F6",
  image_path: null,
  created_at: STAMP,
  updated_at: STAMP,
};

/** An entry row from before amounts and workouts, still on the single photo_path. */
const oldEntry = {
  id: "entry",
  habit_id: "read",
  user_id: "user",
  date: "2026-12-14",
  completed: true,
  completed_subtasks: [],
  note: null,
  subtask_photos: {},
  photo_path: "user/read/2026-12-14-a.jpg",
  created_at: STAMP,
  updated_at: STAMP,
};

type HabitRow = Parameters<typeof normalizeHabit>[0];
type EntryRow = Parameters<typeof normalizeEntry>[0];

describe("normalizeHabit", () => {
  it("makes a habit stored before schedules a daily tick habit", () => {
    expect(normalizeHabit(oldHabit)).toEqual({
      ...oldHabit,
      schedule: "daily",
      weekdays: [],
      tracking: "check",
      target: null,
      unit: null,
      has_list: false, has_parts: false,
      description: null,
      archived_on: null,
    });
  });

  it("keeps a description trimmed, and makes an empty one null", () => {
    expect(normalizeHabit({ ...oldHabit, description: "  Read before bed.  " }).description).toBe("Read before bed.");
    expect(normalizeHabit({ ...oldHabit, description: "   " }).description).toBeNull();
    expect(normalizeHabit({ ...oldHabit, description: 7 }).description).toBeNull();
    expect(normalizeHabit({ ...oldHabit, description: "x".repeat(600) }).description).toHaveLength(500);
  });

  it("keeps valid settings as they are (DSA: 15 questions a week)", () => {
    const dsa = {
      ...oldHabit,
      name: "DSA",
      schedule: "weekly" as const,
      weekdays: [],
      tracking: "amount" as const,
      target: 15,
      unit: "questions",
      has_list: false, has_parts: false,
      description: "Fifteen a week until the interviews.",
      archived_on: null,
    };
    expect(normalizeHabit(dsa)).toEqual(dsa);
  });

  it("cleans junk: unknown schedule and tracking, messy days, string target, padded unit", () => {
    const row = {
      ...oldHabit,
      schedule: "monthly",
      tracking: "timer",
      weekdays: [4, 0, 4, 9, -1, 2.5, "2", null],
      target: "15",
      unit: "  questions  ",
    } as unknown as HabitRow;
    expect(normalizeHabit(row)).toMatchObject({
      schedule: "daily",
      tracking: "check",
      weekdays: [0, 2, 4],
      target: 15,
      unit: "questions",
    });
  });

  it("drops a target of zero or below and a blank unit", () => {
    expect(normalizeHabit({ ...oldHabit, target: 0 }).target).toBeNull();
    expect(normalizeHabit({ ...oldHabit, target: -3 }).target).toBeNull();
    expect(normalizeHabit({ ...oldHabit, unit: "   " }).unit).toBeNull();
  });

  it("keeps an archive date, and drops one it can't read", () => {
    expect(normalizeHabit({ ...oldHabit, archived_on: "2026-12-22" }).archived_on).toBe("2026-12-22");
    expect(normalizeHabit({ ...oldHabit, archived_on: "yesterday" }).archived_on).toBeNull();
    expect(normalizeHabit(oldHabit).archived_on).toBeNull();
  });
});

describe("normalizeEntry", () => {
  it("gives an old entry no amount, no workout, and its photo in the gallery", () => {
    const entry = normalizeEntry(oldEntry as unknown as EntryRow);
    expect(entry.amount).toBeNull();
    expect(entry.workout).toEqual([]);
    expect(entry.photo_paths).toEqual(["user/read/2026-12-14-a.jpg"]);
    expect("photo_path" in entry).toBe(false);
  });

  it("reads a numeric amount, and drops a negative or non-numeric one", () => {
    const row = (amount: unknown) =>
      ({ ...oldEntry, photo_paths: [], amount }) as unknown as EntryRow;
    expect(normalizeEntry(row(4)).amount).toBe(4);
    expect(normalizeEntry(row("12.5")).amount).toBe(12.5);
    expect(normalizeEntry(row(0)).amount).toBe(0);
    expect(normalizeEntry(row(-1)).amount).toBeNull();
    expect(normalizeEntry(row("abc")).amount).toBeNull();
  });

  it("trims the items to the amount, from the last item first", () => {
    const items = [{ item_id: "a", count: 5 }, { item_id: "b", count: 3 }];
    const trimmed = (amount: unknown) =>
      normalizeEntry({ ...oldEntry, photo_paths: [], amount, items } as unknown as EntryRow).items;
    expect(trimmed(6)).toEqual([{ item_id: "a", count: 5 }, { item_id: "b", count: 1 }]);
    expect(trimmed(4)).toEqual([{ item_id: "a", count: 4 }]);
    expect(trimmed(null)).toEqual([]);
    // An amount above the sum stays: the rest is the part with no name.
    expect(trimmed(10)).toEqual(items);
    expect(normalizeEntry({ ...oldEntry, photo_paths: [], amount: 10, items } as unknown as EntryRow).amount).toBe(10);
  });

  it("trims decimal counts to 2 places", () => {
    const row = {
      ...oldEntry,
      photo_paths: [],
      amount: 0.3,
      items: [{ item_id: "a", count: 0.1 }, { item_id: "b", count: 0.7 }],
    } as unknown as EntryRow;
    expect(normalizeEntry(row).items).toEqual([{ item_id: "a", count: 0.1 }, { item_id: "b", count: 0.2 }]);
  });

  it("cleans the workout it carries", () => {
    const row = {
      ...oldEntry,
      photo_paths: [],
      workout: [{ subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 0 }] }],
    } as unknown as EntryRow;
    expect(normalizeEntry(row).workout).toEqual([
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }] },
    ]);
  });
});

describe("normalizeSet", () => {
  it("keeps a valid weighted set and a bodyweight set", () => {
    expect(normalizeSet({ weight: 60, reps: 10 })).toEqual({ weight: 60, reps: 10 });
    expect(normalizeSet({ weight: null, reps: 12 })).toEqual({ weight: null, reps: 12 });
    expect(normalizeSet({ reps: 12 })).toEqual({ weight: null, reps: 12 });
  });

  it("reads the strings a form hands over", () => {
    expect(normalizeSet({ weight: "62.5", reps: "8" })).toEqual({ weight: 62.5, reps: 8 });
    expect(normalizeSet({ weight: "", reps: "12" })).toEqual({ weight: null, reps: 12 });
  });

  it("accepts the edges of the limits", () => {
    expect(normalizeSet({ weight: 0, reps: 1 })).toEqual({ weight: 0, reps: 1 });
    expect(normalizeSet({ weight: 1000, reps: 999 })).toEqual({ weight: 1000, reps: 999 });
  });

  it("rejects reps outside 1–999 or not whole, and weight outside 0–1000", () => {
    expect(normalizeSet({ weight: 60, reps: 0 })).toBeNull();
    expect(normalizeSet({ weight: 60, reps: 2.5 })).toBeNull();
    expect(normalizeSet({ weight: 60, reps: 1000 })).toBeNull();
    expect(normalizeSet({ weight: 1001, reps: 5 })).toBeNull();
    expect(normalizeSet({ weight: -5, reps: 5 })).toBeNull();
    expect(normalizeSet({ weight: "heavy", reps: 5 })).toBeNull();
    expect(normalizeSet(null)).toBeNull();
    expect(normalizeSet("60x10")).toBeNull();
  });
});

describe("normalizeWorkout", () => {
  it("drops bad sets and blocks with no exercise, and keeps an exercise with no sets", () => {
    const raw = [
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }, { weight: 2000, reps: 5 }] },
      { subtask_id: "gym-chest", exercise_id: "fly", sets: [{ weight: 10, reps: 0 }] },
      { subtask_id: "gym-back", sets: [{ weight: 50, reps: 8 }] },
      { exercise_id: "pullup", sets: [{ weight: null, reps: 8 }] },
      { subtask_id: "gym-back", exercise_id: "row", sets: [] },
      { subtask_id: "gym-back", exercise_id: "curl" },
      "not a block",
    ];
    expect(normalizeWorkout(raw)).toEqual([
      { subtask_id: "gym-chest", exercise_id: "bench", sets: [{ weight: 60, reps: 10 }] },
      { subtask_id: "gym-chest", exercise_id: "fly", sets: [] },
      { subtask_id: null, exercise_id: "pullup", sets: [{ weight: null, reps: 8 }] },
      { subtask_id: "gym-back", exercise_id: "row", sets: [] },
    ]);
  });

  it("reads anything that isn't an array as no workout", () => {
    expect(normalizeWorkout(undefined)).toEqual([]);
    expect(normalizeWorkout({})).toEqual([]);
  });
});

describe("exerciseKey", () => {
  it("ignores case and outer spaces", () => {
    expect(exerciseKey("  Bench Press ")).toBe(exerciseKey("bench press"));
    expect(exerciseKey("  Bench Press ")).toBe("bench press");
  });
});

describe("lists", () => {
  it("reads a habit's list setting, and nothing but true turns it on", () => {
    expect(normalizeHabit({ ...oldHabit, has_list: true, has_parts: false }).has_list).toBe(true);
    expect(normalizeHabit(oldHabit).has_list).toBe(false);
  });

  it("drops bad items and adds up an item named twice", () => {
    expect(
      normalizeItems([
        { item_id: "a", count: 1.1 },
        { item_id: "b", count: "2" },
        { item_id: "a", count: 2.2 },
        { item_id: "c", count: 0 },
        { item_id: "", count: 1 },
        { count: 1 },
        null,
      ]),
    ).toEqual([
      { item_id: "a", count: 3.3 },
      { item_id: "b", count: 2 },
    ]);
    expect(normalizeItems(undefined)).toEqual([]);
    expect(normalizeItems({ item_id: "a", count: 1 })).toEqual([]);
  });

  it("drops an item whose total rounds to 0", () => {
    expect(normalizeItems([{ item_id: "a", count: 0.004 }])).toEqual([]);
  });
});
