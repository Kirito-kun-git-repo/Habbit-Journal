import { describe, expect, it } from "vitest";
import type { EntryDraft } from "@/lib/data/types";
import { conflictMessage, describeOp, habitDeletedMessage, waitingMessage } from "./describe";
import { entryKey, type EntryPutOp, type StoredOp } from "./ops";

const name = (id: string) => (id === "habit-gym" ? "Gym" : "A habit");
const base = { userId: "u", createdAt: "x", status: "queued" as const, seq: 1 };

function put(change: Partial<EntryDraft>): StoredOp & EntryPutOp {
  const draft: EntryDraft = {
    habit_id: "habit-gym",
    date: "2026-12-18",
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    items: [],
    parts: [],
    ...change,
  };
  return { ...base, type: "entry.put", key: entryKey("habit-gym", "2026-12-18"), draft, editedAt: "x", baseStamp: null };
}

describe("describeOp", () => {
  it("names a new list item", () => {
    expect(describeOp({ ...base, type: "item.create", id: "i", habitId: "habit-gym", name: "Dune" }, name)).toBe("New list item · Dune");
  });

  it("names the habit, the day and what changed", () => {
    expect(describeOp(put({ completed: true }), name)).toBe("Gym · Dec 18 — tick");
    expect(describeOp(put({ amount: 4 }), name)).toBe("Gym · Dec 18 — 4");
    expect(describeOp(put({ note: "Felt strong" }), name)).toBe("Gym · Dec 18 — note");
    expect(describeOp(put({ workout: [{ subtask_id: null, exercise_id: "e", sets: [] }] }), name)).toBe("Gym · Dec 18 — workout");
  });

  it("names a cleared day, a new exercise and photos", () => {
    expect(describeOp({ ...base, type: "entry.delete", key: "habit-gym|2026-12-18", habitId: "habit-gym", date: "2026-12-18", editedAt: "x", baseStamp: null }, name)).toBe("Gym · Dec 18 — cleared");
    expect(describeOp({ ...base, type: "exercise.create", id: "e", name: "Bench press" }, name)).toBe("New exercise · Bench press");
    expect(describeOp({ ...base, type: "photo.upload", path: "u/habit-gym/2026-12-18-a.jpg", contentType: "image/jpeg" }, name)).toBe("Photo · Gym · Dec 18");
    expect(describeOp({ ...base, type: "photo.remove", path: "u/habit-gym/2026-12-18-a.jpg" }, name)).toBe("Remove photo · Gym · Dec 18");
  });
});

describe("toast texts", () => {
  it("say which day another device won, or lost to a deleted habit", () => {
    expect(conflictMessage(put({}), name)).toBe("Gym · Dec 18: kept a newer change from another device.");
    expect(habitDeletedMessage(put({}), name)).toBe("Gym was deleted on another device. Its Dec 18 change was dropped.");
  });

  it("say where a move went, and where it went back to", () => {
    const moved = put({}) as Extract<Parameters<typeof describeOp>[0], { type: "entry.put" }>;
    moved.moved = { from: "2026-12-19", at: "x" };
    expect(describeOp(moved, name)).toBe("Gym · Dec 18 — moved from Dec 19");
    expect(conflictMessage(moved, name)).toBe("Gym · Dec 18 already has an entry from another device. Yours went back to Dec 19.");
  });

  it("count the waiting changes for the sign-out dialog", () => {
    expect(waitingMessage(1)).toBe("1 change hasn't synced yet.");
    expect(waitingMessage(3)).toBe("3 changes haven't synced yet.");
  });
});
