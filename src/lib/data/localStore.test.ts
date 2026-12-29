import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localStore } from "./localStore";
import { changeItem } from "@/lib/items";
import { StoreError } from "./types";

// The local store reads window.localStorage. An in-memory stand-in keeps the
// test in Node; the keys match localStore.ts.
const DATA_KEY = "habit-journal/v1";
const SESSION_KEY = "habit-journal/session";
const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  memory.set(SESSION_KEY, "user-1");
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
      removeItem: (key: string) => void memory.delete(key),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("localStore exercises", () => {
  it("creates an exercise with a trimmed name and lists it", async () => {
    const bench = await localStore.createExercise("  Bench Press ");
    expect(bench).toMatchObject({ name: "Bench Press", user_id: "user-1" });
    expect(await localStore.listExercises()).toEqual([bench]);
  });

  it("starts every fresh store empty", async () => {
    await localStore.createExercise("Bench Press");
    memory.delete(DATA_KEY);
    expect(await localStore.listExercises()).toEqual([]);
  });

  it("returns the existing exercise when the name clashes", async () => {
    const bench = await localStore.createExercise("Bench Press");
    const again = await localStore.createExercise("  bench press ");
    expect(again.id).toBe(bench.id);
    expect(await localStore.listExercises()).toHaveLength(1);
  });

  it("lists only the signed-in user's exercises, by name", async () => {
    await localStore.createExercise("Squat");
    await localStore.createExercise("Bench Press");
    memory.set(SESSION_KEY, "user-2");
    await localStore.createExercise("Deadlift");
    expect((await localStore.listExercises()).map((e) => e.name)).toEqual(["Deadlift"]);
    memory.set(SESSION_KEY, "user-1");
    expect((await localStore.listExercises()).map((e) => e.name)).toEqual(["Bench Press", "Squat"]);
  });

  it("renames an exercise, including a change of case", async () => {
    const bench = await localStore.createExercise("bench press");
    await localStore.renameExercise(bench.id, " Bench Press ");
    expect((await localStore.listExercises())[0].name).toBe("Bench Press");
  });

  it("refuses a rename into another exercise's name", async () => {
    await localStore.createExercise("Bench Press");
    const squat = await localStore.createExercise("Squat");
    const attempt = localStore.renameExercise(squat.id, "BENCH PRESS");
    await expect(attempt).rejects.toBeInstanceOf(StoreError);
    await expect(attempt).rejects.toThrow("You already have an exercise with that name.");
  });

  it("reports a missing exercise on rename", async () => {
    await expect(localStore.renameExercise("missing", "Row")).rejects.toThrow(
      "That exercise no longer exists.",
    );
  });

  it("reads data saved before exercises existed", async () => {
    memory.set(DATA_KEY, JSON.stringify({ accounts: [], habits: [], entries: [], subtasks: [] }));
    expect(await localStore.listExercises()).toEqual([]);
    const row = await localStore.createExercise("Barbell Row");
    expect(await localStore.listExercises()).toEqual([row]);
  });
});

describe("localStore cached user", () => {
  it("answers like getUser, from this browser alone", async () => {
    const account = { id: "user-1", email: "walk@example.com", password: "walkpass1" };
    memory.set(DATA_KEY, JSON.stringify({ accounts: [account], habits: [], entries: [], subtasks: [] }));
    expect(await localStore.getCachedUser()).toEqual({ id: "user-1", email: "walk@example.com" });
    memory.delete(SESSION_KEY);
    expect(await localStore.getCachedUser()).toBeNull();
  });
});

describe("localStore for the sync engine", () => {
  const draft = {
    habit_id: "habit-1",
    date: "2026-12-18",
    completed: true,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    items: [], parts: [],
  };

  it("reads one entry, or null", async () => {
    const habit = await localStore.createHabit("Gym", "#e11d48");
    expect(await localStore.getEntry(habit.id, "2026-12-18")).toBeNull();
    const saved = await localStore.upsertEntry({ ...draft, habit_id: habit.id });
    expect(await localStore.getEntry(habit.id, "2026-12-18")).toEqual(saved);
  });

  it("saves a habit's list setting", async () => {
    const habit = await localStore.createHabit("Read", "#e11d48");
    await localStore.updateHabitSettings(habit.id, {
      schedule: "daily",
      weekdays: [],
      tracking: "amount",
      target: 20,
      unit: "pages",
      has_list: true, has_parts: false,
    });
    expect((await localStore.listHabits())[0].has_list).toBe(true);
  });

  it("creates an exercise under the phone's id", async () => {
    expect((await localStore.createExercise("Bench press", "ex-phone")).id).toBe("ex-phone");
  });

  it("marks a missing habit as a foreign-key error, like Postgres", async () => {
    await expect(localStore.upsertEntry(draft)).rejects.toMatchObject({ code: "23503" });
  });

  it("marks a signed-out call with status 401", async () => {
    memory.delete(SESSION_KEY);
    await expect(localStore.listHabits()).rejects.toMatchObject({ status: 401 });
  });

  it("marks every sync call signed out with status 401, like Supabase", async () => {
    memory.delete(SESSION_KEY);
    const path = "user-1/habit-1/2026-12-18-abc.jpg";
    await expect(localStore.getEntry("habit-1", "2026-12-18")).rejects.toMatchObject({ status: 401 });
    await expect(localStore.deleteEntry("habit-1", "2026-12-18")).rejects.toMatchObject({ status: 401 });
    await expect(localStore.uploadPhotoAt(path, new Blob(["x"]), "image/jpeg")).rejects.toMatchObject({ status: 401 });
    await expect(localStore.removePhoto(path)).rejects.toMatchObject({ status: 401 });
  });
});

describe("localStore sync calls made for another user", () => {
  const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [], parts: [] };

  // user-1 is signed in. The calls come from user-2's outbox.
  it.each([
    ["getEntry", () => localStore.getEntry("habit-gym", "2026-12-18", "user-2")],
    ["upsertEntry", () => localStore.upsertEntry(DRAFT, "user-2")],
    ["deleteEntry", () => localStore.deleteEntry("habit-gym", "2026-12-18", "user-2")],
    ["createExercise", () => localStore.createExercise("Bench press", "ex-phone", "user-2")],
    ["uploadPhotoAt", () => localStore.uploadPhotoAt("user-2/habit-gym/2026-12-18-a.jpg", new Blob(["x"]), "image/jpeg", "user-2")],
    ["removePhoto", () => localStore.removePhoto("user-2/habit-gym/2026-12-18-a.jpg", "user-2")],
  ])("refuses %s as signed out and writes nothing", async (_name, call) => {
    await expect(call()).rejects.toMatchObject({ status: 401 });
    expect(memory.get(DATA_KEY)).toBeUndefined();
  });

  it("runs a call made for the signed-in user", async () => {
    expect(await localStore.getEntry("habit-gym", "2026-12-18", "user-1")).toBeNull();
  });
});

describe("localStore archive", () => {
  it("sets and clears the date, and still lists the habit", async () => {
    const habit = await localStore.createHabit("Gym", "#e11d48");
    expect(habit.archived_on).toBeNull();
    await localStore.setHabitArchived(habit.id, "2026-12-22");
    expect((await localStore.listHabits()).map((h) => h.archived_on)).toEqual(["2026-12-22"]);
    await localStore.setHabitArchived(habit.id, null);
    expect((await localStore.listHabits())[0].archived_on).toBeNull();
  });

  it("refuses a habit that is gone", async () => {
    await expect(localStore.setHabitArchived("nope", "2026-12-22")).rejects.toThrow("That habit no longer exists.");
  });
});

describe("localStore exercises", () => {
  it("deletes one that no day uses, and keeps one with logged sets", async () => {
    const habit = await localStore.createHabit("Gym", "#e11d48");
    const bench = await localStore.createExercise("Bench press");
    const spare = await localStore.createExercise("Ex 01");
    await localStore.upsertEntry({
      habit_id: habit.id, date: "2026-12-22", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {},
      amount: null, workout: [{ subtask_id: null, exercise_id: bench.id, sets: [{ weight: 60, reps: 5 }] }], items: [], parts: [],
    });
    await expect(localStore.deleteExercise(bench.id)).rejects.toThrow("An entry uses this exercise, so it stays.");
    await localStore.deleteExercise(spare.id);
    expect((await localStore.listExercises()).map((e) => e.name)).toEqual(["Bench press"]);
  });
});

describe("localStore lists", () => {
  it("adds a name once per habit, and lists it", async () => {
    const reading = await localStore.createHabit("Book reading", "#e11d48");
    const topics = await localStore.createHabit("System design", "#0ea5e9");
    const dune = await localStore.createItem(reading.id, "  Dune ", "item-phone");
    expect(dune).toMatchObject({ id: "item-phone", name: "Dune", finished_on: null });
    expect((await localStore.createItem(reading.id, "dune")).id).toBe("item-phone");
    expect((await localStore.createItem(topics.id, "Dune")).id).not.toBe("item-phone");
    expect(await localStore.listItems()).toHaveLength(2);
  });

  it("finds its own row by id on a retry, also after a rename", async () => {
    const reading = await localStore.createHabit("Book reading", "#e11d48");
    await localStore.createItem(reading.id, "Dune", "item-phone");
    await localStore.renameItem("item-phone", "Dune Messiah");
    await localStore.createItem(reading.id, "Dune", "item-other");
    expect(await localStore.createItem(reading.id, "Dune", "item-phone")).toMatchObject({ id: "item-phone", name: "Dune Messiah" });
    expect(await localStore.listItems()).toHaveLength(2);
  });

  it("renames, finishes, reopens and deletes", async () => {
    const reading = await localStore.createHabit("Book reading", "#e11d48");
    const dune = await localStore.createItem(reading.id, "Dune");
    await localStore.createItem(reading.id, "Emma");
    await expect(localStore.renameItem(dune.id, " emma ")).rejects.toThrow("That name is already in the list.");
    await localStore.renameItem(dune.id, "Dune Messiah");
    await localStore.setItemFinished(dune.id, "2026-12-22");
    expect((await localStore.listItems()).find((i) => i.id === dune.id)).toMatchObject({ name: "Dune Messiah", finished_on: "2026-12-22" });
    await localStore.setItemFinished(dune.id, null);
    await localStore.setItemImage(dune.id, "u/items/dune");
    expect((await localStore.listItems()).find((i) => i.id === dune.id)?.image_path).toBe("u/items/dune");
    expect((await localStore.listItems()).find((i) => i.id === dune.id)?.finished_on).toBeNull();
    await localStore.deleteItem(dune.id);
    expect((await localStore.listItems()).map((i) => i.name)).toEqual(["Emma"]);
  });

  it("refuses a name for a habit that is gone, and a deleted habit takes its list along", async () => {
    await expect(localStore.createItem("nope", "Dune")).rejects.toMatchObject({ code: "23503" });
    const reading = await localStore.createHabit("Book reading", "#e11d48");
    await localStore.createItem(reading.id, "Dune");
    await localStore.deleteHabit(reading.id);
    expect(await localStore.listItems()).toEqual([]);
  });
});

describe("localStore day lowered below its items", () => {
  it("never raises the amount on the next step down", async () => {
    const habit = await localStore.createHabit("Book reading", "#e11d48");
    const draft = { habit_id: habit.id, date: "2026-12-22", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, workout: [], items: [{ item_id: "atomic", count: 5 }], parts: [] };
    await localStore.upsertEntry({ ...draft, amount: 5 });
    await localStore.upsertEntry({ ...draft, amount: 2 });
    const day = await localStore.getEntry(habit.id, "2026-12-22");
    expect(day).toMatchObject({ amount: 2, items: [{ item_id: "atomic", count: 2 }], parts: [] });
    expect(changeItem(day!, "atomic", -1).amount).toBe(1);
  });
});
