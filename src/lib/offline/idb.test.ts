import { IDBFactory, IDBIndex, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreError, type Habit, type HabitEntry } from "@/lib/data/types";
import { createOfflineDb, emptySnapshot, type OfflineDb } from "./idb";
import type { Op } from "./ops";

let factory: IDBFactory;
let db: OfflineDb;

beforeEach(() => {
  // A fresh in-memory IndexedDB per test.
  factory = new IDBFactory();
  db = createOfflineDb(() => factory);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// With the fields that a read fills in, so a copy reads back as it was written.
const habit = (id: string) => ({ id, name: id, has_list: false, has_parts: false }) as Habit;

function tick(userId: string, key: string): Op {
  return {
    type: "entry.put",
    key,
    draft: { habit_id: key, date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [], parts: [] },
    editedAt: "2026-12-18T09:00:00.000Z",
    baseStamp: null,
    userId,
    createdAt: "2026-12-18T09:00:00.000Z",
    status: "queued",
  };
}

describe("snapshots", () => {
  it("has none until the first write, then reads back what was written", async () => {
    expect(await db.getSnapshot("ana")).toBeNull();
    const written = await db.updateSnapshot("ana", (s) => ({ ...s, habits: [habit("gym")] }));
    expect(written).toEqual({ ...emptySnapshot("ana"), habits: [habit("gym")] });
    expect(await db.getSnapshot("ana")).toEqual(written);
  });

  it("loses neither of two writes made at the same time", async () => {
    await Promise.all([
      db.updateSnapshot("ana", (s) => ({ ...s, habits: [...s.habits, habit("gym")] })),
      db.updateSnapshot("ana", (s) => ({ ...s, habits: [...s.habits, habit("read")] })),
    ]);
    expect((await db.getSnapshot("ana"))?.habits.map((h) => h.id).sort()).toEqual(["gym", "read"]);
  });

  it("keeps each user's copy apart, and deletes only the one asked for", async () => {
    await db.updateSnapshot("ana", (s) => ({ ...s, habits: [habit("gym")] }));
    await db.updateSnapshot("ben", (s) => ({ ...s, habits: [habit("swim")] }));
    await db.deleteSnapshot("ana");
    expect(await db.getSnapshot("ana")).toBeNull();
    expect((await db.getSnapshot("ben"))?.habits).toEqual([habit("swim")]);
  });

  // As a build from before lists and cards saved it: no `has_list` or `has_parts` on the habit, no `items` or `parts` on the entry.
  const saveOldCopy = () =>
    db.updateSnapshot("ana", (s) => ({ ...s, habits: [{ id: "gym" } as Habit], entries: [{ id: "e-1" } as HabitEntry] }));
  const filled = {
    habits: [{ id: "gym", has_list: false, has_parts: false }],
    entries: [{ id: "e-1", items: [], parts: [] }],
  };

  it("reads an old copy with the list and card fields filled in", async () => {
    await saveOldCopy();
    expect(await db.getSnapshot("ana")).toMatchObject(filled);
  });

  it("hands a change the old copy with the list and card fields filled in", async () => {
    await saveOldCopy();
    let seen: unknown;
    const next = await db.updateSnapshot("ana", (s) => (seen = s) as typeof s);
    expect(seen).toMatchObject(filled);
    expect(next).toMatchObject(filled);
  });
});

describe("outbox", () => {
  it("numbers added ops in order and lists one user's ops in queue order", async () => {
    const [first, second] = await db.changeOps({ add: [tick("ana", "a"), tick("ana", "b")] });
    await db.changeOps({ add: [tick("ben", "c")] });
    expect(second).toBeGreaterThan(first);
    expect((await db.listOps("ana")).map((op) => op.seq)).toEqual([first, second]);
    expect(await db.listOps("ben")).toHaveLength(1);
  });

  it("removes, replaces and adds in one call", async () => {
    const [a, b] = await db.changeOps({ add: [tick("ana", "a"), tick("ana", "b")] });
    const [stored] = (await db.listOps("ana")).filter((op) => op.seq === b);
    const [c] = await db.changeOps({ remove: [a], put: [{ ...stored, status: "failed", error: "nope" }], add: [tick("ana", "c")] });
    const ops = await db.listOps("ana");
    expect(ops.map((op) => [op.seq, op.status])).toEqual([[b, "failed"], [c, "queued"]]);
  });

  it("keeps the queue when the page closes and opens again", async () => {
    await db.changeOps({ add: [tick("ana", "a")] });
    const reopened = createOfflineDb(() => factory);
    expect(await reopened.listOps("ana")).toHaveLength(1);
  });
});

describe("photos", () => {
  it("stores the bytes and the type, and forgets them on delete", async () => {
    await db.putPhoto("ana/gym/2026-12-18-a.jpg", new Blob(["jpeg bytes"]), "image/jpeg");
    const photo = await db.getPhoto("ana/gym/2026-12-18-a.jpg");
    expect(photo?.contentType).toBe("image/jpeg");
    expect(photo?.blob.type).toBe("image/jpeg");
    expect(await photo?.blob.text()).toBe("jpeg bytes");
    await db.deletePhoto("ana/gym/2026-12-18-a.jpg");
    expect(await db.getPhoto("ana/gym/2026-12-18-a.jpg")).toBeNull();
  });
});

describe("opening the database", () => {
  it("works again after the browser closes the connection", async () => {
    let connection: IDBDatabase | undefined;
    const spying = {
      open: (name: string, version?: number) => {
        const request = factory.open(name, version);
        request.addEventListener("success", () => (connection = request.result));
        return request;
      },
    } as unknown as IDBFactory;
    const phone = createOfflineDb(() => spying);
    await phone.changeOps({ add: [tick("ana", "a")] });
    // A closed connection makes transaction() throw InvalidStateError, as mobile Safari does after it reclaims memory.
    connection?.close();
    expect(await phone.listOps("ana")).toHaveLength(1);
  });

  it("reports unavailable storage as a StoreError, and tries again on the next call", async () => {
    let calls = 0;
    const phone = createOfflineDb(() => {
      if (calls++ === 0) throw new DOMException("blocked", "SecurityError");
      return factory;
    });
    const refused = phone.listOps("ana");
    await expect(refused).rejects.toBeInstanceOf(StoreError);
    await expect(refused).rejects.toMatchObject({ code: "storage" });
    expect(await phone.listOps("ana")).toEqual([]);
  });
});

describe("storage failures", () => {
  it("tags a failed request or write as a storage error, so the sync engine keeps the op", async () => {
    await db.changeOps({ add: [tick("ana", "a")] });
    await db.updateSnapshot("ana", (s) => s);
    // The browser stops the transaction after the request went out, as it can when the phone runs short of space.
    const getAll = IDBIndex.prototype.getAll;
    vi.spyOn(IDBIndex.prototype, "getAll").mockImplementationOnce(function (this: IDBIndex, ...args) {
      const request = getAll.apply(this, args);
      this.objectStore.transaction.abort();
      return request;
    });
    const remove = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementationOnce(function (this: IDBObjectStore, ...args) {
      const request = remove.apply(this, args);
      this.transaction.abort();
      return request;
    });
    const read = db.listOps("ana");
    await expect(read).rejects.toBeInstanceOf(StoreError);
    await expect(read).rejects.toMatchObject({ code: "storage", cause: { name: "AbortError" } });
    const write = db.deleteSnapshot("ana");
    await expect(write).rejects.toBeInstanceOf(StoreError);
    await expect(write).rejects.toMatchObject({ code: "storage" });
    // Nothing was lost: both stores still hold what they held.
    expect(await db.listOps("ana")).toHaveLength(1);
    expect(await db.getSnapshot("ana")).not.toBeNull();
  });
});
