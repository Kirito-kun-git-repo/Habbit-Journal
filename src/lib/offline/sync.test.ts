import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { StoreError, type EntryDraft } from "@/lib/data/types";
import { createFakeRemote, FAKE_USER, OTHER_USER } from "./fakeRemote";
import { createOfflineDb, type OfflineDb } from "./idb";
import { createMutex } from "./mutex";
import { entryKey, type EntryDeleteOp, type EntryPutOp, type Op } from "./ops";
import { backoffMs, classifyError, createSyncEngine, type SyncEngine, type SyncEvent } from "./sync";

const USER = FAKE_USER.id;
const GYM = "habit-gym";
const READ = "habit-read";
const DAY = "2026-12-18";
const KEY = entryKey(GYM, DAY);
const PHOTO = `${USER}/${GYM}/${DAY}-p1.jpg`;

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

function put(change: Partial<EntryPutOp> = {}): Op {
  return {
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
}

function remove(change: Partial<EntryDeleteOp> = {}): Op {
  return {
    type: "entry.delete",
    key: KEY,
    habitId: GYM,
    date: DAY,
    editedAt: "2026-12-18T09:00:00.000Z",
    baseStamp: null,
    userId: USER,
    createdAt: "2026-12-18T09:00:00.000Z",
    status: "queued",
    ...change,
  };
}

const upload = (path: string): Op => ({ type: "photo.upload", path, contentType: "image/jpeg", userId: USER, createdAt: "x", status: "queued" });
const removal = (path: string): Op => ({ type: "photo.remove", path, userId: USER, createdAt: "x", status: "queued" });

let fake: ReturnType<typeof createFakeRemote>;
let db: OfflineDb;
let online: boolean;
let timers: number[];
/** Timers set and not yet cleared, by the id setTimer returned. */
let live: Set<number>;
let events: SyncEvent[];
let engine: SyncEngine;

beforeEach(() => {
  // The fake server's clock starts at 11:00:00 and moves 1 s per write.
  fake = createFakeRemote();
  db = createOfflineDb(() => new IDBFactory());
  online = true;
  timers = [];
  live = new Set();
  events = [];
  engine = createSyncEngine({
    userId: USER,
    remote: fake.remote,
    db,
    outbox: createMutex(),
    isOnline: () => online,
    withLock: (run) => run(),
    setTimer: (_run, ms) => {
      timers.push(ms);
      live.add(timers.length);
      return timers.length;
    },
    clearTimer: (timer) => live.delete(timer as number),
  });
  engine.subscribe((event) => events.push(event));
});

const queue = (...ops: Op[]) => db.changeOps({ add: ops });
const lastState = () => [...events].reverse().find((e) => e.type === "state");
const fired = (type: SyncEvent["type"]) => events.filter((e) => e.type === type);

/** The fake server holds its answer to `method` until `land()`. `asked` resolves when the engine calls it. */
function holdAnswer(method: "getEntry" | "upsertEntry" | "createExercise") {
  const original = fake.remote[method] as (...args: unknown[]) => Promise<unknown>;
  let land = () => {};
  const asked = new Promise<void>((resolve) => {
    Object.assign(fake.remote, {
      [method]: (...args: unknown[]) => {
        resolve();
        return new Promise((answer) => (land = () => answer(original(...args))));
      },
    });
  });
  return { asked, land: () => land() };
}

describe("classifyError", () => {
  it("sorts the errors the engine can meet", () => {
    expect(classifyError(new TypeError("Failed to fetch"))).toBe("network");
    expect(classifyError(new AuthRetryableFetchError("Failed to fetch", 0))).toBe("network");
    expect(classifyError(new DOMException("The request timed out.", "TimeoutError"))).toBe("network");
    expect(classifyError(new StoreError("x", { status: 0 }))).toBe("network");
    expect(classifyError(new StoreError("x", { code: "storage" }))).toBe("network");
    expect(classifyError(new StoreError("x", { status: 503 }))).toBe("network");
    expect(classifyError(new StoreError("x", { status: 429 }))).toBe("network");
    expect(classifyError(new StoreError("x", { status: 401 }))).toBe("auth");
    expect(classifyError(new StoreError("x", { code: "23503", status: 409 }))).toBe("habitGone");
    expect(classifyError(new StoreError("x", { status: 400 }))).toBe("other");
    expect(classifyError(new Error("x"))).toBe("other");
  });
});

describe("backoffMs", () => {
  it("doubles from 2 s and stops at 5 min", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(backoffMs)).toEqual([
      2000, 4000, 8000, 16000, 32000, 64000, 128000, 256000, 300000, 300000,
    ]);
  });
});

describe("createSyncEngine", () => {
  it("sends a queued tick and keeps the server's row in the snapshot", async () => {
    await queue(put());
    await engine.syncNow();
    const row = fake.entries.get(KEY);
    expect(row).toMatchObject({ completed: true, updated_at: "2026-12-18T11:00:01.000Z" });
    expect(await db.listOps(USER)).toEqual([]);
    expect((await db.getSnapshot(USER))?.entries).toEqual([row]);
    expect(lastState()).toEqual({ type: "state", state: "idle", ops: [] });
  });

  it("gives your second tap the first tap's stamp, so your own taps never conflict", async () => {
    await queue(
      put({ editedAt: "2026-12-18T11:00:00.000Z", draft: draft({ amount: 1 }) }),
      put({ editedAt: "2026-12-18T11:00:00.500Z", draft: draft({ amount: 2 }) }),
    );
    await engine.syncNow();
    expect(fake.entries.get(KEY)?.amount).toBe(2);
    expect(fired("conflict")).toEqual([]);
  });

  it("keeps a newer row from another device, and says so", async () => {
    await queue(put({ draft: draft({ amount: 1 }) }));
    const laptop = fake.writeElsewhere(draft({ amount: 3 }), "2026-12-18T10:00:05.000Z");
    await engine.syncNow();
    expect(fake.entries.get(KEY)?.amount).toBe(3);
    expect(fake.calls).not.toContain("upsertEntry");
    expect(fired("conflict")).toHaveLength(1);
    expect((await db.getSnapshot(USER))?.entries).toEqual([laptop]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("shows the kept row before it drops your edit, so the old row never flashes", async () => {
    const start = fake.writeElsewhere(draft({ amount: 1 }), "2026-12-18T08:00:00.000Z");
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: [start] }));
    await queue(put({ baseStamp: start.updated_at, draft: draft({ amount: 2 }) }));
    fake.writeElsewhere(draft({ amount: 3 }), "2026-12-18T10:00:05.000Z");
    // Read the snapshot at the moment the op leaves the queue.
    const changeOps = db.changeOps;
    let shown: number | null | undefined;
    db.changeOps = async (edit) => {
      if (edit.remove?.length) shown = (await db.getSnapshot(USER))?.entries[0]?.amount;
      return changeOps(edit);
    };
    await engine.syncNow();
    expect(fired("conflict")).toHaveLength(1);
    expect(shown).toBe(3);
  });

  it("overwrites an older row from another device", async () => {
    await queue(put({ draft: draft({ amount: 1 }) }));
    fake.writeElsewhere(draft({ amount: 3 }), "2026-12-18T08:30:00.000Z");
    await engine.syncNow();
    expect(fake.entries.get(KEY)?.amount).toBe(1);
    expect(fired("conflict")).toEqual([]);
  });

  it("treats a change the server already holds as sent: the first answer was lost", async () => {
    await queue(put({ draft: draft({ amount: 2 }) }));
    fake.writeElsewhere(draft({ amount: 2 }), "2026-12-18T11:30:00.000Z");
    await engine.syncNow();
    expect(fake.calls).not.toContain("upsertEntry");
    expect(fired("conflict")).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("sends an edit whose row another device deleted: Postgres keeps no time for a delete", async () => {
    await queue(put({ baseStamp: "2026-12-18T08:00:00.000Z", draft: draft({ amount: 2 }) }));
    await engine.syncNow();
    expect(fake.calls).toContain("upsertEntry");
    expect(fake.entries.get(KEY)?.amount).toBe(2);
    expect(fired("conflict")).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("sends a delete of the row it started from, and takes the row out of the snapshot", async () => {
    const start = fake.writeElsewhere(draft(), "2026-12-18T08:00:00.000Z");
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: [start] }));
    await queue(remove({ baseStamp: start.updated_at }));
    await engine.syncNow();
    expect(fake.calls).toContain("deleteEntry");
    expect(fake.entries.has(KEY)).toBe(false);
    expect((await db.getSnapshot(USER))?.entries).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
    expect(fired("conflict")).toEqual([]);
  });

  it("treats a delete the server already holds as sent: the first answer was lost", async () => {
    const start = fake.writeElsewhere(draft(), "2026-12-18T08:00:00.000Z");
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: [start] }));
    await queue(remove({ baseStamp: start.updated_at }));
    fake.entries.delete(KEY);
    await engine.syncNow();
    expect(fake.calls).not.toContain("deleteEntry");
    expect((await db.getSnapshot(USER))?.entries).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
    expect(fired("conflict")).toEqual([]);
  });

  it("keeps a newer row from another device over a delete, and says so", async () => {
    const start = fake.writeElsewhere(draft(), "2026-12-18T08:00:00.000Z");
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: [start] }));
    await queue(remove({ baseStamp: start.updated_at }));
    const laptop = fake.writeElsewhere(draft({ amount: 3 }), "2026-12-18T10:00:05.000Z");
    await engine.syncNow();
    expect(fake.calls).not.toContain("deleteEntry");
    expect(fake.entries.get(KEY)).toEqual(laptop);
    expect(fired("conflict")).toHaveLength(1);
    expect((await db.getSnapshot(USER))?.entries).toEqual([laptop]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("stops on a network error, keeps the op, and backs off", async () => {
    await queue(put());
    fake.failNext("getEntry", new TypeError("Failed to fetch"));
    await engine.syncNow();
    expect(await db.listOps(USER)).toHaveLength(1);
    expect(lastState()).toMatchObject({ state: "offline" });
    fake.failNext("getEntry", new StoreError("Could not read the entry", { status: 0 }));
    await engine.kick();
    expect(timers).toEqual([2000, 4000]);
    await engine.syncNow();
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("shows offline and tries again later when this phone's storage fails outside a send", async () => {
    await queue(put());
    const listOps = db.listOps;
    db.listOps = async () => {
      db.listOps = listOps;
      throw new StoreError("This phone's offline storage could not read or write.", { code: "storage" });
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await engine.syncNow();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect(lastState()).toMatchObject({ state: "offline", ops: [{ type: "entry.put", status: "queued" }] });
    expect(timers).toEqual([2000]);
    await engine.syncNow();
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("logs a storage failure inside a send, which the badge alone would hide", async () => {
    await queue(put());
    const failure = new StoreError("This phone's offline storage could not read or write.", {
      code: "storage",
      cause: new DOMException("The quota has been exceeded.", "QuotaExceededError"),
    });
    // The server write lands, then the phone cannot keep the row.
    const updateSnapshot = db.updateSnapshot;
    db.updateSnapshot = async () => {
      db.updateSnapshot = updateSnapshot;
      throw failure;
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await engine.syncNow();
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure);
    logged.mockRestore();
    expect(fake.entries.has(KEY)).toBe(true);
    expect(await db.listOps(USER)).toHaveLength(1);
    expect(lastState()).toMatchObject({ state: "offline" });
  });

  it("waits while the browser is offline", async () => {
    online = false;
    await queue(put());
    await engine.syncNow();
    expect(fake.calls).toEqual([]);
    expect(lastState()).toMatchObject({ state: "offline" });
  });

  it("stops when the session ended, keeps the queue, and sets no timer", async () => {
    await queue(put());
    fake.failNext("getEntry", new StoreError("You are signed out.", { status: 401 }));
    await engine.syncNow();
    expect(lastState()).toMatchObject({ state: "signedOut" });
    expect(await db.listOps(USER)).toHaveLength(1);
    expect(timers).toEqual([]);
  });

  it("clears a backoff timer when the session ends, so no pass runs while signed out", async () => {
    await queue(put());
    fake.failNext("getEntry", new TypeError("Failed to fetch"));
    await engine.kick();
    expect(live.size).toBe(1);
    fake.failNext("getEntry", new StoreError("You are signed out.", { status: 401 }));
    await engine.kick();
    expect(lastState()).toMatchObject({ state: "signedOut" });
    expect(live.size).toBe(0);
  });

  it("holds the signed-out state: a kick waits for sign-in, Sync now tries again", async () => {
    await queue(put());
    fake.failNext("getEntry", new StoreError("You are signed out.", { status: 401 }));
    await engine.syncNow();
    const before = fake.calls.length;
    await engine.kick();
    expect(fake.calls).toHaveLength(before);
    expect(lastState()).toMatchObject({ state: "signedOut" });
    await engine.syncNow();
    expect(fake.calls.length).toBeGreaterThan(before);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("keeps the badge count fresh while signed out, and still sends nothing", async () => {
    await queue(put());
    fake.failNext("getEntry", new StoreError("You are signed out.", { status: 401 }));
    await engine.syncNow();
    const before = fake.calls.length;
    await queue(upload("u/habit-gym/2026-12-18-a.jpg"));
    await engine.kick();
    expect(fake.calls).toHaveLength(before);
    expect(lastState()).toMatchObject({ state: "signedOut", ops: [{ status: "queued" }, { status: "queued" }] });
  });

  it("logs it when the outbox cannot be read while signed out, and a kick still resolves", async () => {
    await queue(put());
    fake.failNext("getEntry", new StoreError("You are signed out.", { status: 401 }));
    await engine.syncNow();
    const listOps = db.listOps;
    db.listOps = async () => {
      db.listOps = listOps;
      throw new StoreError("This phone's offline storage could not read or write.", { code: "storage" });
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(engine.kick()).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("writes no snapshot for a send that lands after stop, because sign-out deleted it", async () => {
    await db.updateSnapshot(USER, (s) => s);
    await queue(put());
    const upsert = holdAnswer("upsertEntry");
    const sending = engine.syncNow();
    await upsert.asked;
    // Sign-out stops the engine, then deletes this user's copy.
    engine.stop();
    await db.deleteSnapshot(USER);
    upsert.land();
    await sending;
    expect(fake.entries.has(KEY)).toBe(true);
    expect(await db.getSnapshot(USER)).toBeNull();
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("writes no snapshot for an exercise that lands after stop", async () => {
    await db.updateSnapshot(USER, (s) => s);
    await queue({ type: "exercise.create", id: "ex-phone", name: "Bench press", userId: USER, createdAt: "x", status: "queued" });
    const create = holdAnswer("createExercise");
    const sending = engine.syncNow();
    await create.asked;
    engine.stop();
    await db.deleteSnapshot(USER);
    create.land();
    await sending;
    expect(fake.exercises.map((e) => e.id)).toEqual(["ex-phone"]);
    expect(await db.getSnapshot(USER)).toBeNull();
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("sends nothing while another user is signed in here, and keeps every op and photo for its own user", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    // Another tab signed out, then signed in as Bo. This engine still runs for Ana.
    fake.switchUser(OTHER_USER);
    await engine.syncNow();
    expect([...fake.entries.values()]).toEqual([]);
    expect([...fake.photos.keys()]).toEqual([]);
    expect((await db.listOps(USER)).map((op) => [op.type, op.status])).toEqual([
      ["photo.upload", "queued"],
      ["entry.put", "queued"],
    ]);
    expect(await db.getPhoto(PHOTO)).not.toBeNull();
    expect(lastState()).toMatchObject({ state: "signedOut" });
  });

  it.each([
    ["an entry", () => put({ baseStamp: "2026-12-18T08:00:00.000Z", draft: draft({ amount: 2 }) })],
    ["a delete", (): Op => ({ type: "entry.delete", key: KEY, habitId: GYM, date: DAY, editedAt: "2026-12-18T09:00:00.000Z", baseStamp: "2026-12-18T08:00:00.000Z", userId: USER, createdAt: "x", status: "queued" })],
    ["a new exercise", (): Op => ({ type: "exercise.create", id: "ex-phone", name: "Bench press", userId: USER, createdAt: "x", status: "queued" })],
    ["a photo removal", () => removal(PHOTO)],
  ])("sends %s as nobody else", async (_name, op) => {
    const row = fake.writeElsewhere(draft({ amount: 1 }), "2026-12-18T08:00:00.000Z");
    fake.photos.set(PHOTO, new Blob(["jpeg"]));
    await queue(op());
    fake.switchUser(OTHER_USER);
    await engine.syncNow();
    expect([...fake.entries.values()]).toEqual([row]);
    expect([...fake.photos.keys()]).toEqual([PHOTO]);
    expect(fake.exercises).toEqual([]);
    expect(await db.listOps(USER)).toMatchObject([{ status: "queued" }]);
    expect(lastState()).toMatchObject({ state: "signedOut" });
  });

  it("starts no server write after sign-out stopped it during the read", async () => {
    await queue(put());
    const read = holdAnswer("getEntry");
    const sending = engine.syncNow();
    await read.asked;
    engine.stop();
    read.land();
    await sending;
    expect(fake.calls).not.toContain("upsertEntry");
    expect(fake.entries.size).toBe(0);
    expect(await db.listOps(USER)).toMatchObject([{ type: "entry.put", status: "queued" }]);
  });

  it("drops a change for a habit another device deleted, and goes on", async () => {
    await queue(put(), put({ key: entryKey(READ, DAY), draft: draft({ habit_id: READ }) }));
    fake.failNext("upsertEntry", new StoreError("Could not save the entry", { code: "23503", status: 409 }));
    await engine.syncNow();
    expect(fired("habitDeleted")).toHaveLength(1);
    expect(fake.entries.has(entryKey(READ, DAY))).toBe(true);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("parks any other error as failed; Retry sends it, Discard drops it", async () => {
    await queue(put());
    fake.failNext("upsertEntry", new StoreError("Could not save the entry: bad value", { status: 400 }));
    await engine.syncNow();
    const [failed] = await db.listOps(USER);
    expect(failed).toMatchObject({ status: "failed", error: "Could not save the entry: bad value" });
    expect(lastState()).toMatchObject({ state: "failed" });
    await engine.retry(failed.seq);
    expect(fake.entries.has(KEY)).toBe(true);
    expect(lastState()).toMatchObject({ state: "idle", ops: [] });

    await queue(put({ baseStamp: fake.entries.get(KEY)?.updated_at ?? null, draft: draft({ amount: 5 }) }));
    fake.failNext("upsertEntry", new StoreError("Could not save the entry: bad value", { status: 400 }));
    await engine.syncNow();
    const [again] = await db.listOps(USER);
    await engine.discard(again.seq);
    expect(await db.listOps(USER)).toEqual([]);
    expect(fake.entries.get(KEY)?.amount).toBeNull();
  });

  it("points a workout at the server's exercise when the name was already there", async () => {
    fake.exercises.push({ id: "ex-server", user_id: USER, name: "Bench press", created_at: "x", updated_at: "x" });
    const block = { subtask_id: null, exercise_id: "ex-phone", sets: [{ weight: 60, reps: 5 }] };
    await queue(
      { type: "exercise.create", id: "ex-phone", name: "bench press", userId: USER, createdAt: "x", status: "queued" },
      put({ draft: draft({ workout: [block] }) }),
    );
    await engine.syncNow();
    expect(fake.entries.get(KEY)?.workout[0].exercise_id).toBe("ex-server");
    const snapshot = await db.getSnapshot(USER);
    expect(snapshot?.exerciseAliases).toEqual({ "ex-phone": "ex-server" });
    expect(snapshot?.exercises.map((e) => e.id)).toEqual(["ex-server"]);
  });

  it("uploads a photo before the entry that names it, then forgets the blob", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    await engine.syncNow();
    expect(fake.calls.indexOf("uploadPhotoAt")).toBeLessThan(fake.calls.indexOf("upsertEntry"));
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(await db.getPhoto(PHOTO)).toBeNull();
  });

  it("keeps a photo when this phone's storage fails during its upload, and sends it on the next pass", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    const getPhoto = db.getPhoto;
    db.getPhoto = async () => {
      db.getPhoto = getPhoto;
      throw new StoreError("This phone's offline storage could not read or write.", { code: "storage" });
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await engine.syncNow();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect(fired("photoFailed")).toEqual([]);
    expect(lastState()).toMatchObject({ state: "offline" });
    expect(await db.getPhoto(PHOTO)).not.toBeNull();
    const ops = await db.listOps(USER);
    expect(ops.map((op) => [op.type, op.status])).toEqual([["photo.upload", "queued"], ["entry.put", "queued"]]);
    expect(ops[1]).toMatchObject({ draft: { photo_paths: [PHOTO] } });
    await engine.syncNow();
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(fake.entries.get(KEY)?.photo_paths).toEqual([PHOTO]);
  });

  it("drops a photo that cannot upload, and takes it out of the entry", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    fake.failNext("uploadPhotoAt", new StoreError("Photo upload failed: too large", { status: 413 }));
    await engine.syncNow();
    expect(fired("photoFailed")).toHaveLength(1);
    expect(fake.entries.get(KEY)?.photo_paths).toEqual([]);
    expect(await db.getPhoto(PHOTO)).toBeNull();
  });

  it("keeps a photo whose upload fails after sign-out stopped the engine", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    // The upload went out as this user, then storage refused the next user's token.
    fake.remote.uploadPhotoAt = async () => {
      engine.stop();
      throw new StoreError("Photo upload failed: new row violates row-level security policy", { status: 403 });
    };
    await engine.syncNow();
    expect(fired("photoFailed")).toEqual([]);
    expect(await db.getPhoto(PHOTO)).not.toBeNull();
    const ops = await db.listOps(USER);
    expect(ops.map((op) => [op.type, op.status])).toEqual([["photo.upload", "queued"], ["entry.put", "queued"]]);
    expect(ops[1]).toMatchObject({ draft: { photo_paths: [PHOTO] } });
  });

  it("removes a photo only after the entry stops naming it", async () => {
    const before = fake.writeElsewhere(draft({ photo_paths: [PHOTO] }), "2026-12-18T08:00:00.000Z");
    fake.photos.set(PHOTO, new Blob(["jpeg"]));
    await db.updateSnapshot(USER, (s) => ({ ...s, entries: [before] }));
    // The removal was queued first, as EntryDialog does, but must wait for the entry.
    await queue(removal(PHOTO), put({ baseStamp: before.updated_at, draft: draft({ photo_paths: [] }) }));
    await engine.syncNow();
    expect(fake.calls.indexOf("upsertEntry")).toBeLessThan(fake.calls.indexOf("removePhoto"));
    expect(fake.photos.has(PHOTO)).toBe(false);
  });

  it("keeps a photo that the row a conflict kept still shows", async () => {
    fake.photos.set(PHOTO, new Blob(["jpeg"]));
    fake.writeElsewhere(draft({ photo_paths: [PHOTO] }), "2026-12-18T10:00:05.000Z");
    await queue(put({ draft: draft({ photo_paths: [] }) }), removal(PHOTO));
    await engine.syncNow();
    expect(fired("conflict")).toHaveLength(1);
    expect(fake.calls).not.toContain("removePhoto");
    expect(fake.photos.has(PHOTO)).toBe(true);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("deletes the photos only a dropped edit used", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    fake.writeElsewhere(draft({ amount: 3 }), "2026-12-18T10:00:05.000Z");
    await engine.syncNow();
    expect(fired("conflict")).toHaveLength(1);
    expect(fake.photos.has(PHOTO)).toBe(false);
    expect(await db.listOps(USER)).toEqual([]);
  });
});

describe("list items", () => {
  const create = (): Op => ({ type: "item.create", id: "i-phone", habitId: GYM, name: "Dune", userId: USER, createdAt: "x", status: "queued" });

  it("sends the name before the entry that uses it", async () => {
    await queue(create(), put({ draft: draft({ amount: 1, items: [{ item_id: "i-phone", count: 1 }] }) }));
    await engine.syncNow();
    expect(fake.calls.indexOf("createItem")).toBeLessThan(fake.calls.indexOf("upsertEntry"));
    expect(fake.items.map((i) => i.id)).toEqual(["i-phone"]);
    expect((await db.getSnapshot(USER))?.items.map((i) => i.id)).toEqual(["i-phone"]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("points the entry at the server's item when the name was already there", async () => {
    fake.items.push({ id: "i-server", habit_id: GYM, user_id: USER, name: "dune", finished_on: null, image_path: null, created_at: "x", updated_at: "x" });
    await queue(create(), put({ draft: draft({ amount: 1, items: [{ item_id: "i-phone", count: 1 }] }) }));
    await engine.syncNow();
    expect(fake.entries.get(KEY)?.items).toEqual([{ item_id: "i-server", count: 1 }]);
    const snapshot = await db.getSnapshot(USER);
    expect(snapshot?.itemAliases).toEqual({ "i-phone": "i-server" });
    expect(snapshot?.items.map((i) => i.id)).toEqual(["i-server"]);
  });

  it("drops the name when another device deleted the habit", async () => {
    await queue(create());
    fake.failNext("createItem", new StoreError("Could not add it to the list", { code: "23503", status: 409 }));
    await engine.syncNow();
    expect(await db.listOps(USER)).toEqual([]);
    expect(lastState()).toMatchObject({ state: "idle" });
  });

  it("parks any other error, so the sync sheet can offer Retry", async () => {
    await queue(create());
    fake.failNext("createItem", new StoreError("Could not add it to the list: bad value", { status: 400 }));
    await engine.syncNow();
    const [failed] = await db.listOps(USER);
    expect(failed).toMatchObject({ type: "item.create", status: "failed" });
    await engine.retry(failed.seq);
    expect(fake.items).toHaveLength(1);
  });

  it("counts its own row as sent, though another device renamed it: the first answer was lost", async () => {
    fake.items.push({ id: "i-phone", habit_id: GYM, user_id: USER, name: "Dune Messiah", finished_on: null, image_path: null, created_at: "x", updated_at: "x" });
    await queue(create());
    await engine.syncNow();
    expect(await db.listOps(USER)).toEqual([]);
    expect(fake.items.map((i) => i.name)).toEqual(["Dune Messiah"]);
  });

  const named = () => put({ draft: draft({ amount: 1, items: [{ item_id: "i-phone", count: 1 }] }) });
  const otherKey = entryKey(GYM, "2026-12-17");
  const otherDay = () => put({ key: otherKey, draft: draft({ date: "2026-12-17" }) });
  /** The name is refused; returns its parked op. */
  async function park() {
    fake.failNext("createItem", new StoreError("Could not add it to the list", { status: 400 }));
    await queue(create(), named(), otherDay());
    await engine.syncNow();
    return (await db.listOps(USER))[0];
  }

  it("holds back the entry that names a parked item, and sends the other days", async () => {
    await park();
    expect([...fake.entries.keys()]).toEqual([otherKey]);
    expect(await db.listOps(USER)).toMatchObject([
      { type: "item.create", status: "failed" },
      { type: "entry.put", key: KEY, status: "queued" },
    ]);
    expect(lastState()).toMatchObject({ state: "failed" });
  });

  it("sends the name and then its entry on Retry", async () => {
    const failed = await park();
    await engine.retry(failed.seq);
    expect(fake.items.map((i) => i.id)).toEqual(["i-phone"]);
    expect(fake.entries.get(KEY)?.items).toEqual([{ item_id: "i-phone", count: 1 }]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("sends the held entry under the server's twin on Retry", async () => {
    const failed = await park();
    fake.items.push({ id: "i-server", habit_id: GYM, user_id: USER, name: "dune", finished_on: null, image_path: null, created_at: "x", updated_at: "x" });
    await engine.retry(failed.seq);
    expect(fake.entries.get(KEY)?.items).toEqual([{ item_id: "i-server", count: 1 }]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("sends the entry with its amount and without the item on Discard", async () => {
    const failed = await park();
    await engine.discard(failed.seq);
    expect(fake.entries.get(KEY)).toMatchObject({ amount: 1, items: [] });
    expect(fake.items).toEqual([]);
    expect(await db.listOps(USER)).toEqual([]);
  });

  it("takes a discarded name out of a failed entry too, and leaves an older build's op alone", async () => {
    const old = draft({ date: "2026-12-16" }) as Partial<EntryDraft>;
    delete old.items;
    await queue(
      { ...create(), status: "failed" },
      { ...named(), status: "failed" },
      put({ key: entryKey(GYM, "2026-12-16"), draft: old as EntryDraft, status: "failed" }),
    );
    const [first] = await db.listOps(USER);
    await engine.discard(first.seq);
    const [entry, older] = await db.listOps(USER);
    expect(entry).toMatchObject({ status: "failed", draft: { amount: 1, items: [] } });
    expect(older).toMatchObject({ draft: old });
  });
});
