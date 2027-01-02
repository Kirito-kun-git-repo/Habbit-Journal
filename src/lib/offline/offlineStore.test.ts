import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { StoreError, type EntryDraft } from "@/lib/data/types";
import { createFakeRemote, FAKE_USER, OTHER_USER } from "./fakeRemote";
import { createOfflineDb, type OfflineDb } from "./idb";
import { createOfflineStore, type OfflineStore } from "./offlineStore";
import { entryKey } from "./ops";
import type { SyncEvent } from "./sync";

const USER = FAKE_USER.id;
const DAY = "2026-12-18";
const unreachable = () => new TypeError("Failed to fetch");

let fake: ReturnType<typeof createFakeRemote>;
let db: OfflineDb;
let online: boolean;
let store: OfflineStore;

beforeEach(() => {
  fake = createFakeRemote();
  db = createOfflineDb(() => new IDBFactory());
  online = true;
  let second = 0;
  store = createOfflineStore(fake.remote, {
    db,
    isOnline: () => online,
    // The phone's clock: 09:00:00, 09:00:01, …
    now: () => new Date(Date.UTC(2026, 11, 18, 9, 0, second++)).toISOString(),
  });
});

function draft(habitId: string, change: Partial<EntryDraft> = {}): EntryDraft {
  return {
    habit_id: habitId,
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

describe("reads", () => {
  it("answer from the server and keep the answer as the phone's copy", async () => {
    await fake.remote.createHabit("Gym", "#e11d48");
    expect((await store.listHabits()).map((h) => h.name)).toEqual(["Gym"]);
    expect((await db.getSnapshot(USER))?.habits.map((h) => h.name)).toEqual(["Gym"]);
  });

  it("answer from the phone's copy when the network is gone", async () => {
    await fake.remote.createHabit("Gym", "#e11d48");
    await store.listHabits();
    fake.failNext("listHabits", unreachable());
    expect((await store.listHabits()).map((h) => h.name)).toEqual(["Gym"]);
  });

  it("fail with no copy and no network", async () => {
    fake.failNext("listHabits", unreachable());
    await expect(store.listHabits()).rejects.toThrow("Failed to fetch");
  });

  it("never hide a real server error behind the copy", async () => {
    await store.listHabits();
    fake.failNext("listHabits", new StoreError("Could not load habits", { status: 400 }));
    await expect(store.listHabits()).rejects.toThrow("Could not load habits");
  });

  it("keep other months when one month refreshes", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await fake.remote.upsertEntry(draft(habit.id, { date: "2026-11-02" }));
    await fake.remote.upsertEntry(draft(habit.id));
    await store.listAllEntries();
    expect((await store.listEntries("2026-12-01", "2026-12-31")).map((e) => e.date)).toEqual([DAY]);
    expect((await db.getSnapshot(USER))?.entries).toHaveLength(2);
  });
});

describe("logging", () => {
  it("shows a tick at once, queues it, and sends nothing yet", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.listAllEntries();
    const saved = await store.upsertEntry(draft(habit.id));
    expect(saved).toMatchObject({ completed: true, id: `pending-${entryKey(habit.id, DAY)}` });
    expect(await db.listOps(USER)).toMatchObject([{ type: "entry.put", baseStamp: null }]);
    expect(fake.calls).not.toContain("upsertEntry");
    fake.failNext("listAllEntries", unreachable());
    expect(await store.listAllEntries()).toMatchObject([{ habit_id: habit.id, completed: true }]);
  });

  it("starts an edit from the server row it replaces", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    const row = await fake.remote.upsertEntry(draft(habit.id));
    await store.listAllEntries();
    await store.upsertEntry(draft(habit.id, { amount: 4 }));
    expect(await db.listOps(USER)).toMatchObject([{ baseStamp: row.updated_at }]);
  });

  it("merges two edits of one day, and a put then a delete of a new row leaves nothing", async () => {
    await store.upsertEntry(draft("habit-gym", { amount: 1 }));
    await store.upsertEntry(draft("habit-gym", { amount: 2 }));
    expect(await db.listOps(USER)).toMatchObject([{ type: "entry.put", draft: { amount: 2 } }]);
    await store.deleteEntry("habit-gym", DAY);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("creates an exercise offline once per name", async () => {
    online = false;
    const first = await store.createExercise("Bench press");
    const second = await store.createExercise("  bench PRESS ");
    expect(second.id).toBe(first.id);
    expect(await db.listOps(USER)).toMatchObject([{ type: "exercise.create", id: first.id, name: "Bench press" }]);
  });

  it("saves a workout under the server's exercise id once the phone knows it", async () => {
    await db.updateSnapshot(USER, (s) => ({ ...s, exerciseAliases: { "ex-phone": "ex-server" } }));
    const block = { subtask_id: null, exercise_id: "ex-phone", sets: [{ weight: 60, reps: 5 }] };
    await store.upsertEntry(draft("habit-gym", { workout: [block] }));
    expect(await db.listOps(USER)).toMatchObject([{ draft: { workout: [{ exercise_id: "ex-server" }] } }]);
  });
});

describe("photos", () => {
  it("keeps a new photo on the phone under its final path and queues the upload", async () => {
    const path = await store.uploadPhoto(new File(["jpeg"], "IMG_1.HEIC", { type: "image/heic" }), "habit-gym", DAY);
    expect(path).toMatch(new RegExp(`^${USER}/habit-gym/${DAY}-[0-9a-f-]{36}\\.heic$`));
    expect((await db.getPhoto(path))?.contentType).toBe("image/heic");
    expect(await db.listOps(USER)).toMatchObject([{ type: "photo.upload", path }]);
  });

  it("cancels the upload of a photo removed before it left the phone", async () => {
    const path = await store.uploadPhoto(new File(["jpeg"], "a.jpg", { type: "image/jpeg" }), "habit-gym", DAY);
    await store.removePhoto(path);
    expect(await db.listOps(USER)).toEqual([]);
    expect(await db.getPhoto(path)).toBeNull();
    expect(fake.calls).not.toContain("removePhoto");
  });

  it("queues the removal of a photo that already uploaded", async () => {
    await store.removePhoto(`${USER}/habit-gym/${DAY}-old.jpg`);
    expect(await db.listOps(USER)).toMatchObject([{ type: "photo.remove", path: `${USER}/habit-gym/${DAY}-old.jpg` }]);
  });

  it("removes an icon straight away, and only online", async () => {
    await store.removePhoto(`${USER}/habits/icon.png`);
    expect(fake.calls).toContain("removePhoto");
    online = false;
    await expect(store.removePhoto(`${USER}/habits/icon.png`)).rejects.toThrow("Needs a connection");
  });

  it("shows a photo from the phone first, then from the server, and nothing offline", async () => {
    const local = await store.uploadPhoto(new File(["jpeg"], "a.jpg", { type: "image/jpeg" }), "habit-gym", DAY);
    expect(await store.photoUrl(local)).toMatch(/^blob:/);
    const remote = `${USER}/habit-gym/${DAY}-server.jpg`;
    fake.photos.set(remote, new Blob(["jpeg"]));
    expect(await store.photoUrl(remote)).toBe(`remote:${remote}`);
    online = false;
    expect(await store.photoUrl(remote)).toBeNull();
  });
});

describe("setup", () => {
  it("archives on the server, then in the phone's copy", async () => {
    const habit = await store.createHabit("Swim", "#0ea5e9");
    await store.setHabitArchived(habit.id, "2026-12-22");
    expect(fake.habits[0].archived_on).toBe("2026-12-22");
    expect((await db.getSnapshot(USER))?.habits[0].archived_on).toBe("2026-12-22");
    await store.setHabitArchived(habit.id, null);
    expect((await db.getSnapshot(USER))?.habits[0].archived_on).toBeNull();
  });

  it("refuses to archive without a connection", async () => {
    online = false;
    await expect(store.setHabitArchived("habit-1", "2026-12-22")).rejects.toThrow("Needs a connection");
    expect(fake.calls).not.toContain("setHabitArchived");
  });

  it("needs a connection and sends nothing without one", async () => {
    online = false;
    await expect(store.renameHabit("habit-1", "Pool")).rejects.toThrow("Needs a connection");
    expect(fake.calls).not.toContain("renameHabit");
  });

  it("updates the phone's copy after the server", async () => {
    const habit = await store.createHabit("Swim", "#0ea5e9");
    await store.renameHabit(habit.id, "Pool");
    expect((await db.getSnapshot(USER))?.habits.map((h) => h.name)).toEqual(["Pool"]);
    await fake.remote.upsertEntry(draft(habit.id));
    await store.listAllEntries();
    await store.deleteHabit(habit.id);
    const snapshot = await db.getSnapshot(USER);
    expect(snapshot?.habits).toEqual([]);
    expect(snapshot?.entries).toEqual([]);
  });
});

describe("session and sync", () => {
  it("signing out deletes the journal copy and keeps the waiting changes", async () => {
    await store.listHabits();
    await store.upsertEntry(draft("habit-gym"));
    await store.signOut();
    expect(await db.getSnapshot(USER)).toBeNull();
    expect(await db.listOps(USER)).toHaveLength(1);
  });

  it("signs this phone out when the server cannot hear the sign-out", async () => {
    await store.listHabits();
    await store.upsertEntry(draft("habit-gym"));
    // supabase-js drops this phone's session before it finds the server gone.
    const signOut = fake.remote.signOut;
    fake.remote.signOut = async () => {
      await signOut();
      throw unreachable();
    };
    await store.signOut();
    expect(await db.getSnapshot(USER)).toBeNull();
    expect(await db.listOps(USER)).toHaveLength(1);
  });

  it("stays signed in when a failed sign-out keeps the session", async () => {
    await store.listHabits();
    fake.failNext("signOut", unreachable());
    await expect(store.signOut()).rejects.toThrow("Failed to fetch");
    expect(await db.getSnapshot(USER)).not.toBeNull();
  });

  it("stays signed in when the session cannot be read after a failed sign-out", async () => {
    await store.listHabits();
    fake.failNext("signOut", unreachable());
    const getCachedUser = fake.remote.getCachedUser;
    // The first read finds Ana. The read after the failed sign-out fails, and a lenient read calls that "nobody".
    fake.remote.getCachedUser = async (options) => {
      fake.remote.getCachedUser = async ({ strict = false } = {}) => {
        if (strict) throw new Error("The saved session could not be read.");
        return null;
      };
      return getCachedUser(options);
    };
    await expect(store.signOut()).rejects.toThrow("Failed to fetch");
    expect(await db.getSnapshot(USER)).not.toBeNull();
  });

  it("has no view before the first load, then shows pending changes over the copy", async () => {
    expect(await store.readSnapshotView(USER)).toBeNull();
    expect(await store.hasSnapshot(USER)).toBe(false);
    await store.listAllEntries();
    await store.upsertEntry(draft("habit-gym"));
    expect((await store.readSnapshotView(USER))?.entries).toHaveLength(1);
    expect(await store.hasSnapshot(USER)).toBe(true);
    expect(await store.pendingCount(USER)).toBe(1);
  });

  it("starts an engine that sends what waits, and passes its events on", async () => {
    const events: SyncEvent[] = [];
    store.subscribe((event) => events.push(event));
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.upsertEntry(draft(habit.id));
    const engine = store.startSync(USER);
    await engine.syncNow();
    expect(fake.entries.has(entryKey(habit.id, DAY))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "state", state: "idle" });
    store.stopSync();
  });
});

describe("a tab that still shows another user's journal", () => {
  it.each([
    ["a tick", (s: OfflineStore) => s.upsertEntry(draft("habit-gym"))],
    ["a delete", (s: OfflineStore) => s.deleteEntry("habit-gym", DAY)],
    ["a new exercise", (s: OfflineStore) => s.createExercise("Bench press")],
    ["a photo", (s: OfflineStore) => s.uploadPhoto(new File(["jpeg"], "a.jpg", { type: "image/jpeg" }), "habit-gym", DAY)],
    ["a photo removal", (s: OfflineStore) => s.removePhoto(`${USER}/habit-gym/${DAY}-old.jpg`)],
  ])("refuses %s as signed out and queues nothing", async (_name, write) => {
    store.startSync(USER);
    // Another tab signed out, then signed in as Bo. This tab still shows Ana's journal.
    fake.switchUser(OTHER_USER);
    await expect(write(store)).rejects.toMatchObject({ status: 401 });
    expect(await db.listOps(USER)).toEqual([]);
    expect(await db.listOps(OTHER_USER.id)).toEqual([]);
    store.stopSync();
  });
});

describe("a tap while the engine sends", () => {
  it("reads the phone's copy inside the outbox lock, so a tap never starts from a stale row", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    // Hold the server's answer to the first send.
    const original = fake.remote.upsertEntry;
    let land = () => {};
    let asked = () => {};
    const sending = new Promise<void>((resolve) => (asked = resolve));
    fake.remote.upsertEntry = (d) => {
      // Only the first send waits.
      fake.remote.upsertEntry = original;
      asked();
      return new Promise((answer) => (land = () => answer(original(d))));
    };
    // The second tap's read of the copy is slow: the answer it gets is the copy as it was before the first send landed.
    let open = () => {};
    let gated = false;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const slow: OfflineDb = {
      ...db,
      async getSnapshot(userId) {
        const wait = gated;
        gated = false;
        // The read happens now; the answer reaches the tap only when the gate opens.
        const copy = await db.getSnapshot(userId);
        if (wait) await gate;
        return copy;
      },
    };
    store = createOfflineStore(fake.remote, { db: slow, isOnline: () => online, now: () => "2026-12-18T09:00:00.000Z" });
    const events: SyncEvent[] = [];
    store.subscribe((event) => events.push(event));

    await store.listAllEntries();
    await store.upsertEntry(draft(habit.id));
    const engine = store.startSync(USER);
    await sending;
    gated = true;
    const tap = store.upsertEntry(draft(habit.id, { amount: 4 }));
    // The first send lands while the tap still waits to read the copy.
    land();
    await Promise.race([new Promise((resolve) => setTimeout(resolve, 50)), engine.syncNow()]);
    open();
    await tap;
    await engine.syncNow();

    expect(events.filter((e) => e.type === "conflict")).toEqual([]);
    expect(fake.entries.get(entryKey(habit.id, DAY))).toMatchObject({ amount: 4 });
    expect(await db.listOps(USER)).toEqual([]);
    store.stopSync();
  });
});

/** The fake server holds its answer to `method` until `deliver()`. The rows are read when the call starts. */
function holdRead(method: "listAllEntries" | "listEntries" | "listExercises" | "listHabits" | "listItems") {
  const original = fake.remote[method] as (...args: unknown[]) => Promise<unknown>;
  let deliver = () => {};
  let asked = () => {};
  const waiting = new Promise<void>((resolve) => (asked = resolve));
  Object.assign(fake.remote, {
    [method]: async (...args: unknown[]) => {
      const rows = await original(...args);
      asked();
      return new Promise((answer) => (deliver = () => answer(rows)));
    },
  });
  return { asked: waiting, deliver: () => deliver() };
}

describe("a read or a setup write in flight at sign-out", () => {
  it("does not bring the journal copy back", async () => {
    await store.listHabits();
    const held = holdRead("listAllEntries");
    const reading = store.listAllEntries();
    await held.asked;
    await store.signOut();
    held.deliver();
    await reading;
    expect(await db.getSnapshot(USER)).toBeNull();
  });

  it("does not bring the copy back after a habit change", async () => {
    const habit = await store.createHabit("Swim", "#0ea5e9");
    const rename = fake.remote.renameHabit;
    let land = () => {};
    let asked = () => {};
    const sent = new Promise<void>((resolve) => (asked = resolve));
    fake.remote.renameHabit = async (id, name) => {
      await rename(id, name);
      asked();
      await new Promise<void>((resolve) => (land = resolve));
    };
    const renaming = store.renameHabit(habit.id, "Pool");
    await sent;
    await store.signOut();
    land();
    await renaming;
    expect(await db.getSnapshot(USER)).toBeNull();
  });
});

describe("a refresh answered before a send landed", () => {
  it("keeps the row the engine wrote", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.listAllEntries();
    await store.upsertEntry(draft(habit.id));
    const held = holdRead("listAllEntries");
    const reading = store.listAllEntries();
    await held.asked;
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    expect(await db.listOps(USER)).toEqual([]);
    held.deliver();
    expect(await reading).toHaveLength(1);
    expect((await db.getSnapshot(USER))?.entries).toMatchObject([{ habit_id: habit.id, completed: true }]);
  });

  it("keeps the row in the month it refreshes", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.listAllEntries();
    await store.upsertEntry(draft(habit.id));
    const held = holdRead("listEntries");
    const reading = store.listEntries("2026-12-01", "2026-12-31");
    await held.asked;
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    held.deliver();
    expect(await reading).toHaveLength(1);
    expect((await db.getSnapshot(USER))?.entries).toHaveLength(1);
  });

  it("keeps an exercise the engine created", async () => {
    await store.listExercises();
    const exercise = await store.createExercise("Bench press");
    const held = holdRead("listExercises");
    const reading = store.listExercises();
    await held.asked;
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    expect(fake.exercises.map((e) => e.id)).toEqual([exercise.id]);
    held.deliver();
    expect((await reading).map((e) => e.id)).toEqual([exercise.id]);
    expect((await db.getSnapshot(USER))?.exercises.map((e) => e.id)).toEqual([exercise.id]);
  });

  it("keeps the server's exercise when another device made it first", async () => {
    await store.listExercises();
    const phone = await store.createExercise("Bench press");
    const held = holdRead("listExercises");
    const reading = store.listExercises();
    await held.asked;
    // Another device adds the same exercise after the server answered; the engine meets it and aliases.
    const twin = await fake.remote.createExercise("bench press");
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    held.deliver();
    expect((await reading).map((e) => e.id)).toEqual([twin.id]);
    expect((await db.getSnapshot(USER))?.exercises.map((e) => e.id)).toEqual([twin.id]);
    expect(phone.id).not.toBe(twin.id);
  });
});

describe("deleting an entry that has photos", () => {
  it("leaves no photo in storage when the entry goes first and the photos after, as the app does it", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    const a = `${USER}/${habit.id}/${DAY}-a.jpg`;
    const b = `${USER}/${habit.id}/${DAY}-b.jpg`;
    fake.photos.set(a, new Blob(["jpeg"]));
    fake.photos.set(b, new Blob(["jpeg"]));
    await fake.remote.upsertEntry(draft(habit.id, { photo_paths: [a, b] }));
    await store.listAllEntries();
    const engine = store.startSync(USER);
    await engine.syncNow();
    await store.deleteEntry(habit.id, DAY);
    await Promise.all([a, b].map((path) => store.removePhoto(path)));
    await engine.syncNow();
    store.stopSync();
    expect(fake.entries.has(entryKey(habit.id, DAY))).toBe(false);
    expect([...fake.photos.keys()]).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
  });
});

/** A store whose next outbox write waits for `commit()`. `writing` resolves when the write starts. */
function holdNextOutboxWrite() {
  let commit = () => {};
  let started = () => {};
  const writing = new Promise<void>((resolve) => (started = resolve));
  const gate = new Promise<void>((resolve) => (commit = resolve));
  let held = false;
  const slow: OfflineDb = {
    ...db,
    async changeOps(edit) {
      if (!held) {
        held = true;
        started();
        await gate;
      }
      return db.changeOps(edit);
    },
  };
  store = createOfflineStore(fake.remote, { db: slow, isOnline: () => online });
  return { writing, commit };
}

describe("a refresh that starts while a tap's op is still being written", () => {
  it("keeps the row the engine sends", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.listAllEntries();
    const write = holdNextOutboxWrite();
    const tap = store.upsertEntry(draft(habit.id));
    await write.writing;
    // The refresh lists the outbox before the op is in it.
    const held = holdRead("listAllEntries");
    const reading = store.listAllEntries();
    await held.asked;
    write.commit();
    await tap;
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    expect(fake.entries.has(entryKey(habit.id, DAY))).toBe(true);
    held.deliver();
    await reading;
    expect((await db.getSnapshot(USER))?.entries).toMatchObject([{ habit_id: habit.id, completed: true }]);
  });

  it("keeps the exercise the engine creates", async () => {
    await store.listExercises();
    const write = holdNextOutboxWrite();
    const creating = store.createExercise("Bench press");
    await write.writing;
    const held = holdRead("listExercises");
    const reading = store.listExercises();
    await held.asked;
    write.commit();
    const exercise = await creating;
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    expect(fake.exercises.map((e) => e.id)).toEqual([exercise.id]);
    held.deliver();
    await reading;
    expect((await db.getSnapshot(USER))?.exercises.map((e) => e.id)).toEqual([exercise.id]);
  });
});

describe("a tap made during a slow refresh", () => {
  it("keeps the row when the engine sent it before the answer came", async () => {
    const habit = await fake.remote.createHabit("Gym", "#e11d48");
    await store.listAllEntries();
    const engine = store.startSync(USER);
    await engine.syncNow();
    const held = holdRead("listAllEntries");
    const reading = store.listAllEntries();
    await held.asked;
    await store.upsertEntry(draft(habit.id));
    await engine.syncNow();
    store.stopSync();
    expect(fake.entries.has(entryKey(habit.id, DAY))).toBe(true);
    expect(await db.listOps(USER)).toEqual([]);
    held.deliver();
    expect(await reading).toHaveLength(1);
    expect((await db.getSnapshot(USER))?.entries).toHaveLength(1);
  });

  it("keeps an exercise created during a slow exercise refresh", async () => {
    await store.listExercises();
    const engine = store.startSync(USER);
    await engine.syncNow();
    const held = holdRead("listExercises");
    const reading = store.listExercises();
    await held.asked;
    const exercise = await store.createExercise("Bench press");
    await engine.syncNow();
    store.stopSync();
    expect(fake.exercises.map((e) => e.id)).toEqual([exercise.id]);
    held.deliver();
    expect((await reading).map((e) => e.id)).toEqual([exercise.id]);
    expect((await db.getSnapshot(USER))?.exercises.map((e) => e.id)).toEqual([exercise.id]);
  });
});

describe("exercises in Manage habits", () => {
  const logged = (exercise_id: string) => draft("habit-gym", { workout: [{ subtask_id: null, exercise_id, sets: [{ weight: 60, reps: 5 }] }] });

  it("renames and deletes on the server and in the phone's copy", async () => {
    const exercise = await fake.remote.createExercise("Ex 01");
    await store.listExercises();
    await store.renameExercise(exercise.id, " Bench press ");
    expect(fake.exercises).toMatchObject([{ name: "Bench press" }]);
    expect((await db.getSnapshot(USER))?.exercises).toMatchObject([{ name: "Bench press" }]);
    await store.deleteExercise(exercise.id);
    expect(fake.exercises).toEqual([]);
    expect((await db.getSnapshot(USER))?.exercises).toEqual([]);
  });

  it("reaches the server's row through the phone's own id", async () => {
    const twin = await fake.remote.createExercise("Ex 01");
    await store.listExercises();
    await db.updateSnapshot(USER, (s) => ({ ...s, exerciseAliases: { "ex-phone": twin.id } }));
    await store.renameExercise("ex-phone", "Bench press");
    expect(fake.exercises).toMatchObject([{ id: twin.id, name: "Bench press" }]);
    expect((await db.getSnapshot(USER))?.exercises).toMatchObject([{ id: twin.id, name: "Bench press" }]);
    await store.deleteExercise("ex-phone");
    expect(fake.exercises).toEqual([]);
    expect((await db.getSnapshot(USER))?.exercises).toEqual([]);
  });

  it("refuses to change one that still waits to sync, or that did not sync", async () => {
    const exercise = await store.createExercise("Bench press");
    await expect(store.renameExercise(exercise.id, "Row")).rejects.toThrow("This name is still syncing. Try again in a moment.");
    await expect(store.deleteExercise(exercise.id)).rejects.toThrow("This name is still syncing. Try again in a moment.");
    const [op] = await db.listOps(USER);
    await db.changeOps({ put: [{ ...op, status: "failed", error: "x" }] });
    await expect(store.renameExercise(exercise.id, "Row")).rejects.toThrow("This name did not sync. Retry it from the sync badge.");
    expect(fake.calls).not.toContain("renameExercise");
    expect(fake.calls).not.toContain("deleteExercise");
  });

  it("keeps one that a workout waiting on this phone uses", async () => {
    const exercise = await fake.remote.createExercise("Bench press");
    await store.listExercises();
    await store.upsertEntry(logged(exercise.id));
    await expect(store.deleteExercise(exercise.id)).rejects.toThrow("An entry uses this exercise, so it stays.");
    expect(fake.calls).not.toContain("deleteExercise");
  });

  it("refuses both offline", async () => {
    const exercise = await fake.remote.createExercise("Bench press");
    await store.listExercises();
    online = false;
    await expect(store.renameExercise(exercise.id, "Row")).rejects.toThrow("Needs a connection");
    await expect(store.deleteExercise(exercise.id)).rejects.toThrow("Needs a connection");
  });
});

describe("lists", () => {
  it("adds a name offline once per habit", async () => {
    online = false;
    const first = await store.createItem("habit-read", "Dune");
    const second = await store.createItem("habit-read", "  dune ");
    const other = await store.createItem("habit-sd", "Dune");
    expect(second.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
    expect(await db.listOps(USER)).toMatchObject([
      { type: "item.create", id: first.id, habitId: "habit-read", name: "Dune" },
      { type: "item.create", id: other.id, habitId: "habit-sd" },
    ]);
  });

  it("saves a day under the server's item id once the phone knows it", async () => {
    await db.updateSnapshot(USER, (s) => ({ ...s, itemAliases: { "i-phone": "i-server" } }));
    await store.upsertEntry(draft("habit-read", { amount: 1, items: [{ item_id: "i-phone", count: 1 }] }));
    expect(await db.listOps(USER)).toMatchObject([{ draft: { items: [{ item_id: "i-server", count: 1 }] } }]);
  });

  it("changes an item on the server and in the phone's copy", async () => {
    const item = await fake.remote.createItem("habit-read", "Dune");
    await store.listItems();
    await store.renameItem(item.id, " Dune Messiah ");
    await store.setItemFinished(item.id, "2026-12-22");
    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ name: "Dune Messiah", finished_on: "2026-12-22" }]);
    expect(fake.items).toMatchObject([{ name: "Dune Messiah", finished_on: "2026-12-22" }]);
    await store.deleteItem(item.id);
    expect((await db.getSnapshot(USER))?.items).toEqual([]);
    expect(fake.items).toEqual([]);
  });

  it("refuses to change the list offline, or an item that still waits to sync", async () => {
    const item = await store.createItem("habit-read", "Dune");
    await expect(store.deleteItem(item.id)).rejects.toThrow("This name is still syncing. Try again in a moment.");
    online = false;
    await expect(store.renameItem(item.id, "Emma")).rejects.toThrow("Needs a connection");
    expect(fake.calls).not.toContain("deleteItem");
  });

  it("changes the server's row and the phone's copy through the phone's own id", async () => {
    const twin = await fake.remote.createItem("habit-read", "Dune");
    await store.listItems();
    await db.updateSnapshot(USER, (s) => ({ ...s, itemAliases: { "i-phone": twin.id } }));
    await store.renameItem("i-phone", "Dune Messiah");
    await store.setItemFinished("i-phone", "2026-12-22");
    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ id: twin.id, name: "Dune Messiah", finished_on: "2026-12-22" }]);
    expect(fake.items).toMatchObject([{ id: twin.id, name: "Dune Messiah", finished_on: "2026-12-22" }]);
    await store.deleteItem("i-phone");
    expect((await db.getSnapshot(USER))?.items).toEqual([]);
    expect(fake.items).toEqual([]);
  });

  it("puts a cover on an item, and takes it off", async () => {
    const item = await fake.remote.createItem("habit-read", "Dune");
    await store.listItems();
    await store.setItemImage(item.id, "u/items/dune.jpg");
    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ image_path: "u/items/dune.jpg" }]);
    expect(fake.items).toMatchObject([{ image_path: "u/items/dune.jpg" }]);
    await store.setItemImage(item.id, null);
    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ image_path: null }]);
    expect(fake.items).toMatchObject([{ image_path: null }]);
  });

  it("sends a name added a moment ago before its cover, also when the server has a twin", async () => {
    const twin = await fake.remote.createItem("habit-read", "Dune");
    online = false;
    const typed = await store.createItem("habit-read", "Dune");
    expect(typed.id).not.toBe(twin.id);
    online = true;
    store.startSync(USER);
    await store.setItemImage(typed.id, "u/items/dune.jpg");
    store.stopSync();
    expect(fake.items).toMatchObject([{ id: twin.id, image_path: "u/items/dune.jpg" }]);
    expect((await db.getSnapshot(USER))?.items).toMatchObject([{ id: twin.id, image_path: "u/items/dune.jpg" }]);
  });

  it("refuses a cover offline", async () => {
    online = false;
    await expect(store.setItemImage("i-1", "u/items/dune.jpg")).rejects.toThrow("Needs a connection");
    expect(fake.calls).not.toContain("setItemImage");
  });

  it("points to the sync badge for a name that did not sync", async () => {
    const item = await store.createItem("habit-read", "Dune");
    const [op] = await db.listOps(USER);
    await db.changeOps({ put: [{ ...op, status: "failed", error: "x" }] });
    const message = "This name did not sync. Retry it from the sync badge.";
    await expect(store.renameItem(item.id, "Emma")).rejects.toThrow(message);
    await expect(store.setItemFinished(item.id, "2026-12-22")).rejects.toThrow(message);
    await expect(store.deleteItem(item.id)).rejects.toThrow(message);
  });

  it("keeps a name typed during a slow refresh of the list", async () => {
    await store.listItems();
    const held = holdRead("listItems");
    const reading = store.listItems();
    await held.asked;
    const typed = await store.createItem("habit-read", "Dune");
    const engine = store.startSync(USER);
    await engine.syncNow();
    store.stopSync();
    held.deliver();
    expect((await reading).map((i) => i.id)).toEqual([typed.id]);
    expect((await db.getSnapshot(USER))?.items.map((i) => i.id)).toEqual([typed.id]);
  });

  it("reads a copy saved by an older build", async () => {
    await db.updateSnapshot(USER, (s) => {
      const old: Partial<typeof s> = { ...s };
      delete old.items;
      delete old.itemAliases;
      return old as typeof s;
    });
    fake.failNext("listItems", unreachable());
    expect(await store.listItems()).toEqual([]);
  });
});

describe("moving an entry to another day", () => {
  const TO = "2026-12-17";
  const FROM_KEY = entryKey("habit-gym", DAY);
  const TO_KEY = entryKey("habit-gym", TO);
  const PHOTO = `${USER}/habit-gym/${DAY}-p1.jpg`;
  const logged = (change: Partial<EntryDraft> = {}) => draft("habit-gym", { note: "legs", photo_paths: [PHOTO], ...change });
  const days = async () => (await store.readSnapshotView(USER))?.entries.map((e) => [e.date, e.note]) ?? [];
  const sync = async () => {
    const engine = store.startSync(USER);
    await engine.syncNow();
  };
  /** An entry the server and the phone both hold, with its photo. */
  const synced = async () => {
    fake.photos.set(PHOTO, new Blob(["x"]));
    await fake.remote.upsertEntry(logged());
    await store.listAllEntries();
  };

  it("shows it on the new day at once, and moves it on the server with its photo", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    expect(await days()).toEqual([[TO, "legs"]]);
    await sync();
    expect([...fake.entries.keys()]).toEqual([TO_KEY]);
    expect(fake.entries.get(TO_KEY)).toMatchObject({ date: TO, note: "legs", photo_paths: [PHOTO] });
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(await store.pendingCount(USER)).toBe(0);
  });

  it("writes the new day before it deletes the old one", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    fake.failNext("upsertEntry", new StoreError("no", { status: 400 }));
    await sync();
    // The write was refused: the old day must still be on the server.
    expect([...fake.entries.keys()]).toEqual([FROM_KEY]);
    expect(await days()).toEqual([[TO, "legs"]]);
    const failed = (await db.listOps(USER)).find((op) => op.status === "failed");
    await store.discard(failed!.seq);
    expect(await days()).toEqual([[DAY, "legs"]]);
    expect(await store.pendingCount(USER)).toBe(0);
    expect(fake.photos.has(PHOTO)).toBe(true);
  });

  it("puts it back when another device filled the new day first", async () => {
    await synced();
    await fake.remote.upsertEntry({ ...draft("habit-gym"), date: TO, note: "theirs" });
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: s.entries.filter((e) => e.date !== TO) }));
    // The move is newer than their row by the phone's clock, and still must not write over it.
    store = createOfflineStore(fake.remote, { db, isOnline: () => online, now: () => "2027-01-01T00:00:00.000Z" });
    const events: SyncEvent[] = [];
    store.subscribe((event) => events.push(event));
    await store.moveEntry("habit-gym", DAY, TO);
    await sync();
    expect(fake.entries.get(TO_KEY)).toMatchObject({ note: "theirs" });
    expect(fake.entries.get(FROM_KEY)).toMatchObject({ note: "legs", photo_paths: [PHOTO] });
    expect((await days()).sort()).toEqual([[TO, "theirs"], [DAY, "legs"]]);
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(events.some((e) => e.type === "conflict")).toBe(true);
    expect(await store.pendingCount(USER)).toBe(0);
  });

  it("puts back an entry the server never had", async () => {
    online = false;
    await store.upsertEntry(logged({ photo_paths: [] }));
    await store.moveEntry("habit-gym", DAY, TO);
    await fake.remote.upsertEntry({ ...draft("habit-gym"), date: TO, note: "theirs" });
    online = true;
    await db.changeOps({ put: (await db.listOps(USER)).map((op) => (op.type === "entry.put" ? { ...op, moved: { ...op.moved!, at: "2027-01-01T00:00:00.000Z" } } : op)) });
    await sync();
    expect(fake.entries.get(TO_KEY)).toMatchObject({ note: "theirs" });
    expect(fake.entries.get(FROM_KEY)).toMatchObject({ note: "legs" });
  });

  it("moves one that was never sent, with the photo still on the phone", async () => {
    online = false;
    const path = await store.uploadPhoto(new File(["x"], "a.jpg", { type: "image/jpeg" }), "habit-gym", DAY);
    await store.upsertEntry(logged({ photo_paths: [path] }));
    await store.moveEntry("habit-gym", DAY, TO);
    expect((await db.listOps(USER)).map((op) => op.type)).toEqual(["photo.upload", "entry.put"]);
    online = true;
    await sync();
    expect([...fake.entries.keys()]).toEqual([TO_KEY]);
    expect(fake.photos.has(path)).toBe(true);
  });

  it("comes back whole on Undo, before and after a sync", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    await store.moveEntry("habit-gym", TO, DAY);
    expect(await days()).toEqual([[DAY, "legs"]]);
    await sync();
    expect([...fake.entries.keys()]).toEqual([FROM_KEY]);
    await store.moveEntry("habit-gym", DAY, TO);
    await store.syncNow();
    await store.moveEntry("habit-gym", TO, DAY);
    await store.syncNow();
    expect([...fake.entries.keys()]).toEqual([FROM_KEY]);
    expect(fake.entries.get(FROM_KEY)).toMatchObject({ note: "legs", photo_paths: [PHOTO] });
    expect(fake.photos.has(PHOTO)).toBe(true);
  });

  it("keeps the first day until a second move lands", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    await store.moveEntry("habit-gym", TO, "2026-12-16");
    fake.failNext("upsertEntry", new StoreError("no", { status: 400 }));
    await sync();
    expect([...fake.entries.keys()]).toEqual([FROM_KEY]);
    const failed = (await db.listOps(USER)).find((op) => op.status === "failed");
    await store.retry(failed!.seq);
    expect([...fake.entries.keys()]).toEqual([entryKey("habit-gym", "2026-12-16")]);
  });

  it("keeps the move through a later edit of the new day", async () => {
    await synced();
    online = false;
    await store.moveEntry("habit-gym", DAY, TO);
    await store.upsertEntry({ ...logged({ note: "edited" }), date: TO });
    online = true;
    await sync();
    expect([...fake.entries.values()]).toMatchObject([{ date: TO, note: "edited" }]);
  });

  it("deletes the photo with the moved entry, though its name holds the old day", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    await sync();
    await store.deleteEntry("habit-gym", TO);
    await store.removePhoto(PHOTO);
    await store.syncNow();
    expect(fake.entries.size).toBe(0);
    expect(fake.photos.has(PHOTO)).toBe(false);
  });

  it("keeps a photo while the moved entry still shows it", async () => {
    await synced();
    await store.moveEntry("habit-gym", DAY, TO);
    await sync();
    await store.removePhoto(PHOTO);
    await store.syncNow();
    expect(fake.photos.has(PHOTO)).toBe(true);
  });

  it("falls back to the first day when a move already on its way meets another row", async () => {
    await synced();
    const third = "2026-12-16";
    const getEntry = fake.remote.getEntry;
    let moved = false;
    fake.remote.getEntry = async (habitId, date, asUser) => {
      if (date === TO && !moved) {
        // While the first move is out, the user drags the entry on, and another device fills the day.
        moved = true;
        await store.moveEntry("habit-gym", TO, third);
        fake.writeElsewhere({ ...draft("habit-gym"), date: TO, note: "theirs" }, "2026-12-18T08:00:00.000Z");
      }
      return getEntry(habitId, date, asUser);
    };
    await store.moveEntry("habit-gym", DAY, TO);
    await sync();
    await store.syncNow();
    expect(moved).toBe(true);
    expect([...fake.entries.values()].map((e) => [e.date, e.note]).sort()).toEqual([[third, "legs"], [TO, "theirs"]]);
    expect(fake.entries.get(entryKey("habit-gym", third))).toMatchObject({ photo_paths: [PHOTO] });
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(await store.pendingCount(USER)).toBe(0);
  });

  it("refuses a day that has an entry, and a day with nothing to move", async () => {
    await synced();
    await store.upsertEntry({ ...draft("habit-gym"), date: TO });
    await expect(store.moveEntry("habit-gym", DAY, TO)).rejects.toThrow("That day already has an entry.");
    await expect(store.moveEntry("habit-gym", "2026-12-01", "2026-12-02")).rejects.toThrow("That entry is no longer there.");
  });
});
