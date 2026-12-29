import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Habit, type HabitEntry, type HabitItem } from "@/lib/data/types";
import { showsCard, toJournalEntry } from "./JournalView";

const STAMP = "2026-12-01T08:00:00.000Z";
const reading: Habit = {
  id: "h-book",
  user_id: "u-1",
  name: "Book reading",
  position: 0,
  is_active: true,
  archived_on: null,
  color: "#3B82F6",
  image_path: null,
  description: null,
  ...DEFAULT_SETTINGS,
  tracking: "amount",
  target: 2,
  unit: "chapters",
  has_list: true,
  created_at: STAMP,
  updated_at: STAMP,
};
const names: HabitItem[] = [
  { id: "a", habit_id: "h-book", user_id: "u-1", name: "Atomic Habits", finished_on: null, image_path: null, created_at: STAMP, updated_at: STAMP },
];

function day(amount: number, completed: boolean): HabitEntry {
  return {
    id: "e-1",
    habit_id: "h-book",
    user_id: "u-1",
    date: "2026-12-17",
    completed,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount,
    workout: [],
    items: [{ item_id: "a", count: amount }], parts: [],
    created_at: STAMP,
    updated_at: STAMP,
  };
}

describe("a day with books or topics in the journal", () => {
  it("gets a card below its target, with a line per item", () => {
    const item = toJournalEntry(day(1, false), reading, names);
    expect(item.itemLines).toEqual(["Atomic Habits · 1 chapters"]);
    expect(showsCard(item)).toBe(true);
  });

  it("gets no card when it is completed and has no note", () => {
    const item = toJournalEntry(day(2, true), reading, names);
    expect(item.itemLines).toEqual(["Atomic Habits · 2 chapters"]);
    expect(showsCard(item)).toBe(false);
  });

  it("gets a card when it is completed and its book has a cover", () => {
    const item = toJournalEntry(day(2, true), reading, [{ ...names[0], image_path: "u/items/atomic.jpg" }]);
    expect(item.itemCovers).toEqual(["u/items/atomic.jpg"]);
    expect(showsCard(item)).toBe(true);
  });
});
