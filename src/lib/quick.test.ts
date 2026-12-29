import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  type Habit,
  type HabitEntry,
  type Subtask,
  type WorkoutBlock,
} from "@/lib/data/types";
import { applyQuick, describeQuick, draftFromEntry, emptyDraft, isEmptyDraft } from "./quick";

const STAMP = "2026-12-01T08:00:00.000Z";

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h-read",
    user_id: "u-1",
    name: "Read",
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

function entry(overrides: Partial<HabitEntry> = {}): HabitEntry {
  return {
    id: "e-1",
    habit_id: "h-read",
    user_id: "u-1",
    date: "2026-12-17",
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    items: [], parts: [],
    created_at: STAMP,
    updated_at: STAMP,
    ...overrides,
  };
}

function subtask(id: string, name: string, position: number, habitId = "h-gym"): Subtask {
  return {
    id,
    habit_id: habitId,
    user_id: "u-1",
    name,
    position,
    image_path: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
}

const read = habit();
const gym = habit({ id: "h-gym", name: "Gym", schedule: "weekly", tracking: "workout" });
const splits = [
  subtask("s-chest", "Chest", 0),
  subtask("s-back", "Back", 1),
  subtask("s-legs", "Legs", 2),
  subtask("s-shoulders", "Shoulders", 3),
];
const dsa = habit({
  id: "h-dsa",
  name: "DSA",
  schedule: "weekly",
  tracking: "amount",
  target: 15,
  unit: "questions",
});
const pages = habit({ id: "h-pages", name: "Pages", tracking: "amount", target: 20, unit: "pages" });
const bench: WorkoutBlock = {
  subtask_id: "s-chest",
  exercise_id: "x-bench",
  sets: [{ weight: 60, reps: 10 }],
};

describe("emptyDraft", () => {
  it("starts with nothing ticked, typed or attached", () => {
    expect(emptyDraft("h-read", "2026-12-17")).toEqual({
      habit_id: "h-read",
      date: "2026-12-17",
      completed: false,
      completed_subtasks: [],
      note: null,
      photo_paths: [],
      subtask_photos: {},
      amount: null,
      workout: [],
      items: [], parts: [],
    });
  });
});

describe("draftFromEntry", () => {
  it("keeps the day's content and drops the row metadata", () => {
    const saved = entry({
      completed: true,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
    const draft = draftFromEntry(saved);
    expect(draft).toEqual({
      habit_id: "h-read",
      date: "2026-12-17",
      completed: true,
      completed_subtasks: [],
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
      subtask_photos: {},
      amount: null,
      workout: [],
      items: [], parts: [],
    });
    expect(draft).not.toHaveProperty("id");
    expect(draft).not.toHaveProperty("user_id");
  });

  it("keeps what the day picked from a list", () => {
    const items = [{ item_id: "i-book", count: 2 }];
    expect(draftFromEntry(entry({ amount: 2, items })).items).toEqual(items);
  });

  it("copies the arrays, so editing the draft never touches the stored entry", () => {
    const saved = entry({ habit_id: "h-gym", completed_subtasks: ["s-chest"] });
    const draft = draftFromEntry(saved);
    draft.completed_subtasks.push("s-back");
    expect(saved.completed_subtasks).toEqual(["s-chest"]);
  });
});

describe("isEmptyDraft", () => {
  const blank = emptyDraft("h-gym", "2026-12-14");

  it("is empty with nothing ticked, typed or attached", () => {
    expect(isEmptyDraft(blank, splits)).toBe(true);
    expect(isEmptyDraft({ ...blank, note: "   " }, splits)).toBe(true);
    expect(isEmptyDraft({ ...blank, amount: 0 }, splits)).toBe(true);
  });

  it("ignores ticks left over from a deleted split", () => {
    expect(isEmptyDraft({ ...blank, completed_subtasks: ["s-arms"] }, splits)).toBe(true);
  });

  it("keeps anything that was ticked, typed, logged or photographed", () => {
    expect(isEmptyDraft({ ...blank, completed: true }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, completed_subtasks: ["s-chest"] }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, amount: 4 }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, workout: [bench] }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, note: "Bench felt heavy" }, splits)).toBe(false);
    expect(isEmptyDraft({ ...blank, photo_paths: ["u-1/h-gym/2026-12-14-a.jpg"] }, splits)).toBe(
      false,
    );
  });

  it("counts a photo filed under a deleted split, so a delete never loses a photo", () => {
    expect(
      isEmptyDraft({ ...blank, subtask_photos: { "s-arms": "u-1/h-gym/2026-12-14-b.jpg" } }, splits),
    ).toBe(false);
  });
});

describe("applyQuick", () => {
  it("ticks a plain habit that has no entry yet", () => {
    expect(applyQuick(read, "2026-12-17", undefined, [], { kind: "toggle" })).toEqual({
      ...emptyDraft("h-read", "2026-12-17"),
      completed: true,
    });
  });

  it("deletes a bare tick when it is unticked", () => {
    const ticked = entry({ completed: true });
    expect(applyQuick(read, "2026-12-17", ticked, [], { kind: "toggle" })).toBeNull();
  });

  it("keeps the note and photos when a tick is undone", () => {
    const written = entry({
      completed: true,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
    expect(applyQuick(read, "2026-12-17", written, [], { kind: "toggle" })).toMatchObject({
      completed: false,
      note: "Chapter 4",
      photo_paths: ["u-1/h-read/2026-12-17-a.jpg"],
    });
  });

  it("never edits the stored entry in place", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
    });
    applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-back" });
    expect(monday.completed_subtasks).toEqual(["s-chest"]);
  });

  it("marks a weekly workout day done when one split is ticked", () => {
    expect(
      applyQuick(gym, "2026-12-14", undefined, splits, { kind: "subtask", id: "s-chest" }),
    ).toMatchObject({ completed: true, completed_subtasks: ["s-chest"] });
  });

  it("deletes the day when its only split is unticked", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toBeNull();
  });

  it("drops an unticked split's logged sets and keeps the other splits'", () => {
    const back: WorkoutBlock = { subtask_id: "s-back", exercise_id: "x-row", sets: [{ weight: 50, reps: 10 }] };
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest", "s-back"],
      workout: [bench, back],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toMatchObject({ completed: true, completed_subtasks: ["s-back"], workout: [back] });
    // The saved entry is not touched; Undo restores it from the snapshot.
    expect(monday.workout).toEqual([bench, back]);
  });

  it("deletes the day when the unticked split's sets were all that was left", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
      workout: [bench],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toBeNull();
  });

  it("leaves logged sets alone when another split is ticked", () => {
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest"],
      workout: [bench],
    });
    expect(
      applyQuick(gym, "2026-12-14", monday, splits, { kind: "subtask", id: "s-legs" }),
    ).toMatchObject({ completed_subtasks: ["s-chest", "s-legs"], workout: [bench] });
  });

  it("keeps logged sets when a split of a habit no longer tracked as Workout is unticked", () => {
    const tick = habit({ id: "h-gym", name: "Gym", schedule: "weekly", tracking: "check" });
    const monday = entry({
      habit_id: "h-gym",
      date: "2026-12-14",
      completed: true,
      completed_subtasks: ["s-chest", "s-back"],
      workout: [bench],
    });
    expect(
      applyQuick(tick, "2026-12-14", monday, splits, { kind: "subtask", id: "s-chest" }),
    ).toMatchObject({ completed_subtasks: ["s-back"], workout: [bench] });
  });

  it("drops the sets of a workout habit without splits when it is unticked", () => {
    const solo = habit({ id: "h-solo", name: "Home", tracking: "workout" });
    const pushups: WorkoutBlock = { subtask_id: null, exercise_id: "x-pushup", sets: [{ weight: null, reps: 15 }] };
    const day = entry({
      habit_id: "h-solo",
      date: "2026-12-14",
      completed: true,
      note: "Felt good",
      workout: [pushups],
    });
    expect(applyQuick(solo, "2026-12-14", day, [], { kind: "toggle" })).toMatchObject({
      completed: false,
      note: "Felt good",
      workout: [],
      items: [], parts: [],
    });
    // Ticking it again never touches the blocks.
    const again = entry({ habit_id: "h-solo", date: "2026-12-14", completed: false, workout: [pushups] });
    expect(applyQuick(solo, "2026-12-14", again, [], { kind: "toggle" })).toMatchObject({
      completed: true,
      workout: [pushups],
    });
  });

  it("needs every subtask before a daily habit counts as done", () => {
    const stretch = habit({ id: "h-stretch", name: "Stretch" });
    const parts = [
      subtask("p-warm", "Warm up", 0, "h-stretch"),
      subtask("p-hips", "Hips", 1, "h-stretch"),
      subtask("p-back", "Back", 2, "h-stretch"),
    ];
    const two = entry({ habit_id: "h-stretch", completed_subtasks: ["p-warm", "p-hips"] });
    expect(
      applyQuick(stretch, "2026-12-17", undefined, parts, { kind: "subtask", id: "p-warm" }),
    ).toMatchObject({ completed: false, completed_subtasks: ["p-warm"] });
    expect(
      applyQuick(stretch, "2026-12-17", two, parts, { kind: "subtask", id: "p-back" }),
    ).toMatchObject({ completed: true, completed_subtasks: ["p-warm", "p-hips", "p-back"] });
  });

  it("stores an amount and scores it against the weekly or the daily target", () => {
    expect(applyQuick(dsa, "2026-12-14", undefined, [], { kind: "amount", value: 4 })).toMatchObject(
      { amount: 4, completed: true },
    );
    expect(
      applyQuick(pages, "2026-12-17", undefined, [], { kind: "amount", value: 12 }),
    ).toMatchObject({ amount: 12, completed: false });
    expect(
      applyQuick(pages, "2026-12-17", undefined, [], { kind: "amount", value: 20 }),
    ).toMatchObject({ amount: 20, completed: true });
  });

  it("deletes the day when the amount goes back to 0 and nothing else is there", () => {
    const monday = entry({ habit_id: "h-dsa", date: "2026-12-14", completed: true, amount: 4 });
    expect(applyQuick(dsa, "2026-12-14", monday, [], { kind: "amount", value: 0 })).toBeNull();
  });

  it("clears the amount but keeps a note", () => {
    const monday = entry({
      habit_id: "h-dsa",
      date: "2026-12-14",
      completed: true,
      amount: 4,
      note: "Two graph problems",
    });
    expect(applyQuick(dsa, "2026-12-14", monday, [], { kind: "amount", value: 0 })).toMatchObject({
      amount: null,
      completed: false,
      note: "Two graph problems",
    });
  });
});

describe("describeQuick", () => {
  it("says what a plain tick did", () => {
    expect(describeQuick(read, undefined, [], { kind: "toggle" })).toBe("Read done");
    expect(describeQuick(read, entry({ completed: true }), [], { kind: "toggle" })).toBe(
      "Read unticked",
    );
  });

  it("names the split that changed", () => {
    expect(describeQuick(gym, undefined, splits, { kind: "subtask", id: "s-legs" })).toBe(
      "Gym · Legs done",
    );
    const monday = entry({ habit_id: "h-gym", date: "2026-12-14", completed_subtasks: ["s-chest"] });
    expect(describeQuick(gym, monday, splits, { kind: "subtask", id: "s-chest" })).toBe(
      "Gym · Chest unticked",
    );
  });

  it("prints the amount with its unit", () => {
    expect(describeQuick(dsa, undefined, [], { kind: "amount", value: 5 })).toBe(
      "DSA · 5 questions",
    );
    expect(
      describeQuick(dsa, entry({ habit_id: "h-dsa", amount: 5 }), [], { kind: "amount", value: 0 }),
    ).toBe("DSA · cleared");
    const water = habit({ id: "h-water", name: "Water", tracking: "amount", target: 3 });
    expect(describeQuick(water, undefined, [], { kind: "amount", value: 2.5 })).toBe("Water · 2.5");
  });
});

describe("a habit with a list", () => {
  const reading = habit({ id: "h-book", name: "Book reading", tracking: "amount", target: 1, unit: "chapters", has_list: true });
  const topics = habit({ id: "h-sd", name: "System design", schedule: "weekly", tracking: "amount", target: 3, unit: "topics", has_list: true });
  const names = [
    { id: "a", habit_id: "h-book", user_id: "u-1", name: "Atomic Habits", finished_on: null, image_path: null, created_at: STAMP, updated_at: STAMP },
  ];
  const plus = (id: string | null) => ({ kind: "item", id, delta: 1 }) as const;
  const minus = (id: string | null) => ({ kind: "item", id, delta: -1 }) as const;

  it("logs one, and the day is complete at its target", () => {
    const draft = applyQuick(reading, "2026-12-22", undefined, [], plus("a"));
    expect(draft).toMatchObject({ amount: 1, items: [{ item_id: "a", count: 1 }], parts: [], completed: true });
  });

  it("adds up when each tap builds on the last result", () => {
    let day: HabitEntry | undefined;
    for (let tap = 0; tap < 3; tap += 1) {
      day = entry({ ...applyQuick(reading, "2026-12-22", day, [], plus("a")) });
    }
    expect(day).toMatchObject({ amount: 3, items: [{ item_id: "a", count: 3 }], parts: [], completed: true });
  });

  it("completes a weekly day at any amount", () => {
    expect(applyQuick(topics, "2026-12-22", undefined, [], plus("t"))).toMatchObject({ amount: 1, completed: true });
  });

  it("removes the row once the last item goes, and keeps one that has a note", () => {
    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }], parts: [], completed: true });
    expect(applyQuick(reading, logged.date, logged, [], minus("a"))).toBeNull();
    expect(applyQuick(reading, logged.date, { ...logged, note: "Ch. 3" }, [], minus("a"))).toMatchObject({ amount: null, items: [], parts: [], completed: false });
  });

  it("lowers the part with no name on its own", () => {
    const logged = entry({ habit_id: "h-book", amount: 3, items: [{ item_id: "a", count: 1 }], parts: [] });
    expect(applyQuick(reading, logged.date, logged, [], minus(null))).toMatchObject({ amount: 2, items: [{ item_id: "a", count: 1 }], parts: [] });
  });

  it("drops the names when a plain amount goes to 0", () => {
    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }], parts: [] });
    expect(applyQuick({ ...reading, has_list: false }, logged.date, logged, [], { kind: "amount", value: 0 })).toBeNull();
  });

  it("says what a tap did", () => {
    const logged = entry({ habit_id: "h-book", amount: 1, items: [{ item_id: "a", count: 1 }], parts: [] });
    expect(describeQuick(reading, undefined, [], plus("a"), names)).toBe("Book reading · Atomic Habits · 1 chapters");
    expect(describeQuick(reading, logged, [], plus("a"), names)).toBe("Book reading · Atomic Habits · 2 chapters");
    expect(describeQuick(reading, logged, [], minus("a"), names)).toBe("Book reading · Atomic Habits · cleared");
  });

  it("says what a tap did to the part with no name", () => {
    const logged = entry({ habit_id: "h-book", amount: 3, items: [{ item_id: "a", count: 1 }], parts: [] });
    expect(describeQuick(reading, logged, [], minus(null), names)).toBe("Book reading · No name · 1 chapters");
    expect(describeQuick(reading, { ...logged, amount: 2 }, [], minus(null), names)).toBe("Book reading · No name · cleared");
  });
});
