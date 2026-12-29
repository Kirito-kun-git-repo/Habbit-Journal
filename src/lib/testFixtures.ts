/**
 * Builders and named habits for unit tests. Each builder fills every field
 * with a plain default, so a test spells out only what it is about.
 */
import type { ISODate } from "@/lib/dates";
import { DEFAULT_SETTINGS, type Habit, type HabitEntry, type Subtask } from "@/lib/data/types";

const STAMP = "2026-12-01T00:00:00.000Z";

export function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit",
    user_id: "user",
    name: "Habit",
    position: 0,
    is_active: true,
    archived_on: null,
    color: "#3B82F6",
    image_path: null,
    description: null,
    ...DEFAULT_SETTINGS,
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

/** Subtasks in the given order; each id is `<habitId>-<name in lower case>`, e.g. "gym-chest". */
export function makeSubtasks(habitId: string, names: string[]): Subtask[] {
  return names.map((name, position) => ({
    id: `${habitId}-${name.toLowerCase()}`,
    habit_id: habitId,
    user_id: "user",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  }));
}

export function makeEntry(habitId: string, date: ISODate, overrides: Partial<HabitEntry> = {}): HabitEntry {
  return {
    id: `${habitId}|${date}`,
    habit_id: habitId,
    user_id: "user",
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    items: [],
    parts: [],
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

/** A date → entry lookup over a handful of entries for one habit. */
export function lookupFrom(entries: HabitEntry[]): (date: ISODate) => HabitEntry | undefined {
  const byDate = new Map(entries.map((entry) => [entry.date, entry]));
  return (date) => byDate.get(date);
}

// The habits from the spec, one per schedule/tracking combination.
export const meditate = makeHabit({ id: "meditate", name: "Meditate" });
export const read = makeHabit({ id: "read", name: "Read", tracking: "amount", target: 20, unit: "pages" });
export const swim = makeHabit({ id: "swim", name: "Swim", schedule: "weekdays", weekdays: [0, 2, 4] });
export const dsa = makeHabit({
  id: "dsa",
  name: "DSA",
  schedule: "weekly",
  tracking: "amount",
  target: 15,
  unit: "questions",
});
export const gym = makeHabit({ id: "gym", name: "Gym", schedule: "weekly", tracking: "workout" });
export const gymSplits = makeSubtasks("gym", ["Chest", "Back", "Legs", "Shoulders"]);
export const stretch = makeHabit({ id: "stretch", name: "Stretch", schedule: "weekly", target: 3 });
