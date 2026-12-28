import { describe, expect, it } from "vitest";
import type { Exercise, HabitItem } from "@/lib/data/types";
import { opensPeek, peekPictures, peekSummary, peekWorkout } from "./peek";
import { makeEntry, makeHabit, makeSubtasks } from "./testFixtures";

const DAY = "2026-12-28";
const leetcode = makeHabit({ id: "leet", name: "LeetCode" });
const gym = makeHabit({ id: "gym", name: "Gym", tracking: "workout", schedule: "weekly" });
const splits = makeSubtasks("gym", ["Bench", "Squat"]);
const reading = makeHabit({ id: "reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });

const exercise = (id: string, name: string): Exercise => ({ id, user_id: "user", name, created_at: "x", updated_at: "x" });
const lifts = [exercise("incline", "Incline Bench Press"), exercise("flys", "Chest Flys")];
const book: HabitItem = {
  id: "morisaki",
  habit_id: "reading",
  user_id: "user",
  name: "Days at Morisaki Bookshop",
  finished_on: null,
  image_path: "user/items/cover.jpg",
  created_at: "x",
  updated_at: "x",
};

describe("opensPeek", () => {
  it("lets a plain tick habit tick in place while its day has nothing to look at", () => {
    expect(opensPeek(leetcode, undefined, 0)).toBe(false);
    expect(opensPeek(leetcode, makeEntry("leet", DAY, { completed: true }), 0)).toBe(false);
    expect(opensPeek(leetcode, makeEntry("leet", DAY, { completed: true, note: "   " }), 0)).toBe(false);
  });

  it("opens a plain tick habit whose day has a photo or a note", () => {
    expect(opensPeek(leetcode, makeEntry("leet", DAY, { photo_paths: ["a.png"] }), 0)).toBe(true);
    expect(opensPeek(leetcode, makeEntry("leet", DAY, { subtask_photos: { gone: "b.png" } }), 0)).toBe(true);
    expect(opensPeek(leetcode, makeEntry("leet", DAY, { note: "STL containers" }), 0)).toBe(true);
  });

  it("always opens a habit with splits, an amount or a workout", () => {
    expect(opensPeek(leetcode, undefined, 2)).toBe(true);
    expect(opensPeek(reading, undefined, 0)).toBe(true);
    expect(opensPeek(gym, undefined, 0)).toBe(true);
  });
});

describe("peekPictures", () => {
  it("lists the day's photos, split photos last", () => {
    const entry = makeEntry("gym", DAY, { photo_paths: ["a.jpg"], subtask_photos: { "gym-bench": "b.jpg" } });
    expect(peekPictures(entry, "cover.jpg")).toEqual(["a.jpg", "b.jpg"]);
  });

  it("falls back to the cover only when the day has no photo", () => {
    expect(peekPictures(makeEntry("reading", DAY), "cover.jpg")).toEqual(["cover.jpg"]);
    expect(peekPictures(makeEntry("reading", DAY))).toEqual([]);
    expect(peekPictures(undefined)).toEqual([]);
  });
});

describe("peekWorkout", () => {
  const entry = makeEntry("gym", DAY, {
    completed_subtasks: ["gym-bench"],
    workout: [
      { subtask_id: "gym-bench", exercise_id: "incline", sets: [{ weight: 20, reps: 10 }, { weight: 30, reps: 8 }] },
      { subtask_id: "gym-bench", exercise_id: "flys", sets: [] },
      { subtask_id: "deleted-split", exercise_id: "incline", sets: [{ weight: 5, reps: 5 }] },
    ],
  });

  it("groups by split in the habit's order and leaves out a deleted split", () => {
    expect(peekWorkout(entry, splits, lifts)).toEqual([
      {
        label: "Bench",
        exercises: [
          { name: "Incline Bench Press", sets: [{ weight: 20, reps: 10 }, { weight: 30, reps: 8 }] },
          { name: "Chest Flys", sets: [] },
        ],
      },
    ]);
  });

  it("has no label for a habit with no splits, and names an exercise it does not know", () => {
    const plain = makeEntry("gym", DAY, { workout: [{ subtask_id: null, exercise_id: "gone", sets: [{ weight: null, reps: 12 }] }] });
    expect(peekWorkout(plain, [], lifts)).toEqual([
      { label: null, exercises: [{ name: "Unknown exercise", sets: [{ weight: null, reps: 12 }] }] },
    ]);
  });

  it("is empty with no entry or no workout", () => {
    expect(peekWorkout(undefined, splits, lifts)).toEqual([]);
    expect(peekWorkout(makeEntry("gym", DAY), splits, lifts)).toEqual([]);
  });
});

describe("peekSummary", () => {
  it("names the split and counts exercises and sets", () => {
    const entry = makeEntry("gym", DAY, {
      completed_subtasks: ["gym-bench"],
      workout: [
        { subtask_id: "gym-bench", exercise_id: "incline", sets: [{ weight: 20, reps: 10 }, { weight: 30, reps: 8 }] },
        { subtask_id: "gym-bench", exercise_id: "flys", sets: [{ weight: 20, reps: 18 }] },
      ],
    });
    expect(peekSummary(gym, entry, splits, [], lifts)).toBe("Bench · 2 exercises · 3 sets");
  });

  it("gives the amount and what it was made of", () => {
    const entry = makeEntry("reading", DAY, { amount: 1, items: [{ item_id: "morisaki", count: 1 }] });
    expect(peekSummary(reading, entry, [], [book])).toBe("1 chapters · Days at Morisaki Bookshop");
  });

  it("says Done and mentions a note", () => {
    const entry = makeEntry("leet", DAY, { completed: true, note: "STL containers" });
    expect(peekSummary(leetcode, entry, [])).toBe("Done · note");
  });

  it("covers a day with nothing done", () => {
    expect(peekSummary(leetcode, undefined, [])).toBe("Nothing logged");
    expect(peekSummary(leetcode, makeEntry("leet", DAY, { photo_paths: ["a.png"] }), [])).toBe("Not done");
  });
});
