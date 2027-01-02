import { describe, expect, it } from "vitest";
import type { EntryDraft, HabitEntry } from "@/lib/data/types";
import {
  applyPending,
  decideEntryOp,
  entryFromDraft,
  entryKey,
  mergeEntryOp,
  orphanedPhotos,
  photoKey,
  rebaseAfterWrite,
  rewriteExerciseId,
  rewriteItemId,
  sameContent,
  stampMs,
  type EntryDeleteOp,
  type EntryOp,
  type EntryPutOp,
  type StoredOp,
  type View,
} from "./ops";

const USER = "user-1";
const GYM = "habit-gym";
const READ = "habit-read";
const DAY = "2026-12-18";
const KEY = entryKey(GYM, DAY);

function draft(change: Partial<EntryDraft> = {}): EntryDraft {
  return {
    habit_id: GYM,
    date: DAY,
    completed: true,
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
}

/** A server row for Gym on Dec 18, last written at `updatedAt`. */
function row(updatedAt: string, change: Partial<EntryDraft> = {}): HabitEntry {
  return {
    id: "row-1",
    user_id: USER,
    created_at: "2026-12-18T08:00:00.000Z",
    updated_at: updatedAt,
    ...draft(change),
  };
}

function put(seq: number, change: Partial<EntryPutOp> = {}): StoredOp {
  const op: EntryPutOp = {
    type: "entry.put",
    key: KEY,
    draft: draft(),
    editedAt: "2026-12-18T09:00:00.000Z",
    baseStamp: null,
    userId: USER,
    createdAt: "2026-12-18T09:00:00.000Z",
    status: "queued",
    ...change,
  };
  return { ...op, seq };
}

function del(seq: number, change: Partial<EntryDeleteOp> = {}): StoredOp {
  const op: EntryDeleteOp = {
    type: "entry.delete",
    key: KEY,
    habitId: GYM,
    date: DAY,
    editedAt: "2026-12-18T09:05:00.000Z",
    baseStamp: null,
    userId: USER,
    createdAt: "2026-12-18T09:05:00.000Z",
    status: "queued",
    ...change,
  };
  return { ...op, seq };
}

/** The op without its seq: what a caller hands to mergeEntryOp. */
function fresh(op: StoredOp): EntryOp {
  const rest: Partial<StoredOp> = { ...op };
  delete rest.seq;
  return rest as EntryOp;
}

describe("photoKey", () => {
  it("reads the habit and day from an entry photo's path", () => {
    expect(photoKey("user-1/habit-gym/2026-12-18-0b1c2d3e.jpg")).toBe("habit-gym|2026-12-18");
  });

  it("reads demo-mode paths, which have no extension", () => {
    expect(photoKey("user-1/habit-gym/2026-12-18-0b1c2d3e")).toBe("habit-gym|2026-12-18");
  });

  it("gives null for habit and subtask icons", () => {
    expect(photoKey("user-1/habits/2026-12-18-looks-like-a-date.png")).toBeNull();
    expect(photoKey("user-1/subtasks/0b1c2d3e-4f5a.png")).toBeNull();
    expect(photoKey("user-1/habit-gym/0b1c2d3e-4f5a.jpg")).toBeNull();
  });
});

describe("entryFromDraft", () => {
  it("keeps the replaced row's id and creation time", () => {
    const entry = entryFromDraft(draft({ amount: 4 }), row("2026-12-18T08:00:00.000Z"), USER, "2026-12-18T09:00:00.000Z");
    expect(entry).toMatchObject({ id: "row-1", created_at: "2026-12-18T08:00:00.000Z", updated_at: "2026-12-18T09:00:00.000Z", amount: 4 });
  });

  it("names a new entry after its key until the server gives it an id", () => {
    const entry = entryFromDraft(draft(), undefined, USER, "2026-12-18T09:00:00.000Z");
    expect(entry).toMatchObject({ id: `pending-${KEY}`, user_id: USER, created_at: "2026-12-18T09:00:00.000Z" });
  });
});

describe("applyPending", () => {
  const snapshot: View = {
    habits: [],
    subtasks: [],
    exercises: [{ id: "ex-squat", user_id: USER, name: "Squat", created_at: "x", updated_at: "x" }],
    items: [],
    entries: [row("2026-12-18T08:00:00.000Z", { amount: 1 })],
  };

  it("shows a queued put over the server row", () => {
    const view = applyPending(snapshot, [put(41, { draft: draft({ amount: 9 }) })]);
    expect(view.entries).toHaveLength(1);
    expect(view.entries[0]).toMatchObject({ id: "row-1", amount: 9 });
  });

  it("hides a row a queued delete removes", () => {
    expect(applyPending(snapshot, [del(41)]).entries).toEqual([]);
  });

  it("applies ops in queue order, whatever order the array has", () => {
    const view = applyPending(snapshot, [put(42, { draft: draft({ amount: 2 }) }), del(41)]);
    expect(view.entries[0]).toMatchObject({ amount: 2 });
  });

  it("adds a queued exercise once, sorted by name", () => {
    const create: StoredOp = { seq: 43, type: "exercise.create", id: "ex-bench", name: "Bench press", userId: USER, createdAt: "2026-12-18T09:00:00.000Z", status: "queued" };
    const view = applyPending(snapshot, [create, { ...create, seq: 44 }]);
    expect(view.exercises.map((e) => e.name)).toEqual(["Bench press", "Squat"]);
  });

  it("shows a failed op too: it stays the user's change until they discard it", () => {
    expect(applyPending(snapshot, [put(41, { status: "failed", draft: draft({ amount: 7 }) })]).entries[0]).toMatchObject({ amount: 7 });
  });

  it("ignores photo ops", () => {
    const upload: StoredOp = { seq: 45, type: "photo.upload", path: "user-1/habit-gym/2026-12-18-a.jpg", contentType: "image/jpeg", userId: USER, createdAt: "x", status: "queued" };
    expect(applyPending(snapshot, [upload])).toEqual(snapshot);
  });
});

describe("mergeEntryOp", () => {
  it("adds the op when nothing for its key waits", () => {
    const next = fresh(put(0));
    expect(mergeEntryOp([], next, null)).toEqual({ remove: [], add: [next] });
  });

  it("replaces a queued op for the same key, and keeps that op's base", () => {
    const next = fresh(put(0, { baseStamp: "S9", editedAt: "2026-12-18T09:10:00.000Z", draft: draft({ amount: 3 }) }));
    expect(mergeEntryOp([put(41, { baseStamp: "S0" })], next, null)).toEqual({
      remove: [41],
      add: [{ ...next, baseStamp: "S0" }],
    });
  });

  it("never merges into the op in flight", () => {
    const next = fresh(put(0, { editedAt: "2026-12-18T09:10:00.000Z" }));
    expect(mergeEntryOp([put(41)], next, 41)).toEqual({ remove: [], add: [next] });
  });

  it("cancels a put and a delete of a row the server never had", () => {
    expect(mergeEntryOp([put(41, { baseStamp: null })], fresh(del(0)), null)).toEqual({ remove: [41], add: [] });
  });

  it("keeps the delete when a put for the key is in flight", () => {
    const next = fresh(del(0));
    expect(mergeEntryOp([put(41), put(42)], next, 41)).toEqual({ remove: [42], add: [{ ...next, baseStamp: null }] });
  });

  it("turns a put then a delete of a server row into one delete from the same base", () => {
    const next = fresh(del(0));
    expect(mergeEntryOp([put(41, { baseStamp: "S0" })], next, null)).toEqual({ remove: [41], add: [{ ...next, baseStamp: "S0" }] });
  });

  it("leaves failed ops and other keys alone", () => {
    const next = fresh(put(0));
    const other = put(40, { key: entryKey(READ, DAY), draft: draft({ habit_id: READ }) });
    expect(mergeEntryOp([other, put(41, { status: "failed" })], next, null)).toEqual({ remove: [], add: [next] });
  });
});

describe("rebaseAfterWrite", () => {
  it("gives later queued ops for the key the stamp the server returned", () => {
    const queue = [put(41), put(42), put(43, { key: entryKey(READ, DAY) }), put(44, { status: "failed" })];
    expect(rebaseAfterWrite(queue, KEY, "2026-12-18T11:00:01.000Z", 41)).toEqual([
      { ...put(42), baseStamp: "2026-12-18T11:00:01.000Z" },
    ]);
  });
});

describe("rewriteExerciseId", () => {
  it("points queued workouts at the server's exercise", () => {
    const block = { subtask_id: null, exercise_id: "ex-phone", sets: [{ weight: 60, reps: 5 }] };
    const other = { subtask_id: null, exercise_id: "ex-squat", sets: [] };
    const queue = [put(41, { draft: draft({ workout: [block, other] }) }), put(42)];
    expect(rewriteExerciseId(queue, "ex-phone", "ex-server")).toEqual([
      { ...queue[0], draft: draft({ workout: [{ ...block, exercise_id: "ex-server" }, other] }) },
    ]);
  });
});

describe("sameContent", () => {
  it("ignores the order of subtask photo keys", () => {
    const server = row("S1", { subtask_photos: { a: "p1", b: "p2" } });
    expect(sameContent(server, draft({ subtask_photos: { b: "p2", a: "p1" } }))).toBe(true);
  });

  it("sees a different amount", () => {
    expect(sameContent(row("S1", { amount: 4 }), draft({ amount: 5 }))).toBe(false);
  });
});

describe("stampMs", () => {
  it("reads Postgres stamps with microseconds", () => {
    expect(stampMs("2026-12-18T10:00:05.123456+00:00")).toBe(Date.parse("2026-12-18T10:00:05.123Z"));
  });
});

describe("decideEntryOp", () => {
  it("sends when the server row is the one the edit started from", () => {
    expect(decideEntryOp(fresh(put(0, { baseStamp: null })), null)).toBe("send");
    expect(decideEntryOp(fresh(put(0, { baseStamp: "2026-12-18T08:00:00.000Z" })), row("2026-12-18T08:00:00.000Z", { amount: 1 }))).toBe("send");
  });

  it("keeps a server row another device wrote after the edit", () => {
    // Offline at 09:00 you tick Gym; the laptop writes at 10:00:05.
    const op = fresh(put(0, { editedAt: "2026-12-18T09:00:00.000Z", draft: draft({ amount: 1 }) }));
    expect(decideEntryOp(op, row("2026-12-18T10:00:05.000Z", { amount: 3 }))).toBe("keepServer");
  });

  it("sends an edit made after the other device's write", () => {
    const op = fresh(put(0, { editedAt: "2026-12-18T09:00:00.000Z", draft: draft({ amount: 1 }) }));
    expect(decideEntryOp(op, row("2026-12-18T08:30:00.000Z", { amount: 3 }))).toBe("send");
  });

  it("treats a put the server already holds as sent: its answer was lost", () => {
    const op = fresh(put(0, { editedAt: "2026-12-18T09:00:00.000Z", draft: draft({ amount: 2 }) }));
    expect(decideEntryOp(op, row("2026-12-18T11:00:01.000Z", { amount: 2 }))).toBe("already");
  });

  it("treats a delete of a missing row as sent", () => {
    expect(decideEntryOp(fresh(del(0, { baseStamp: "2026-12-18T08:00:00.000Z" })), null)).toBe("already");
  });

  it("sends a put for a row another device deleted: no time exists to compare", () => {
    expect(decideEntryOp(fresh(put(0, { baseStamp: "2026-12-18T08:00:00.000Z" })), null)).toBe("send");
  });

  it("needs the rebase: your own second tap is older than your first tap's stamp", () => {
    const server = row("2026-12-18T11:00:01.000Z", { amount: 1 });
    const second = put(0, { editedAt: "2026-12-18T11:00:00.500Z", draft: draft({ amount: 2 }) });
    expect(decideEntryOp(fresh(second), server)).toBe("keepServer");
    expect(decideEntryOp({ ...fresh(second), baseStamp: "2026-12-18T11:00:01.000Z" }, server)).toBe("send");
  });
});

describe("orphanedPhotos", () => {
  it("names the photos only the dropped edit used", () => {
    const edit = draft({ photo_paths: ["A", "B"], subtask_photos: { s1: "C" } });
    expect(orphanedPhotos(edit, row("S2", { photo_paths: ["B"] }), row("S1", { subtask_photos: { s1: "C" } }))).toEqual(["A"]);
  });
});

describe("sameContent with items", () => {
  it("sees another book with the same amount as a change", () => {
    const server = row("2026-12-18T10:00:00.000Z", { amount: 1, items: [{ item_id: "a", count: 1 }] });
    expect(sameContent(server, draft({ amount: 1, items: [{ item_id: "a", count: 1 }] }))).toBe(true);
    expect(sameContent(server, draft({ amount: 1, items: [{ item_id: "b", count: 1 }] }))).toBe(false);
  });
});

describe("list items in the queue", () => {
  it("shows a name typed offline before it syncs", () => {
    const op: StoredOp = { seq: 1, type: "item.create", id: "i-1", habitId: READ, name: "Dune", userId: USER, createdAt: "2026-12-18T09:00:00.000Z", status: "queued" };
    const view: View = { habits: [], subtasks: [], exercises: [], items: [], entries: [] };
    expect(applyPending(view, [op]).items).toMatchObject([{ id: "i-1", habit_id: READ, name: "Dune", finished_on: null }]);
  });

  it("points queued entries at the server's id, and adds the counts of one item named twice", () => {
    const both = put(2, { draft: draft({ amount: 3, items: [{ item_id: "server", count: 1 }, { item_id: "phone", count: 2 }] }) });
    const other = put(3, { draft: draft({ amount: 1, items: [{ item_id: "x", count: 1 }] }) });
    const changed = rewriteItemId([both, other], "phone", "server");
    expect(changed).toMatchObject([{ seq: 2, draft: { amount: 3, items: [{ item_id: "server", count: 3 }] } }]);
  });

  it("leaves an op from an older build alone", () => {
    const old = put(1);
    if (old.type === "entry.put") delete (old.draft as Partial<EntryDraft>).items;
    expect(rewriteItemId([old], "phone", "server")).toEqual([]);
  });
});
