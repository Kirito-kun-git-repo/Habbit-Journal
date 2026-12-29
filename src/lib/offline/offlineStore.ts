import { exerciseKey } from "@/lib/data/normalize";
import { photoPath } from "@/lib/data/photoPath";
import {
  EXERCISE_IN_USE,
  StoreError,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitItem,
  type HabitStore,
  type RemoteStore,
  type Subtask,
} from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
import { draftFromEntry } from "@/lib/quick";
import { createOfflineDb, emptySnapshot, type OfflineDb } from "./idb";
import { createMutex } from "./mutex";
import {
  applyPending,
  entryFromDraft,
  entryKey,
  isEntryOp,
  mergeEntryOp,
  moveOps,
  photoKey,
  withServerItems,
  type EntryOp,
  type Op,
  type Snapshot,
  type StoredOp,
  type View,
} from "./ops";
import { classifyError, createSyncEngine, type SyncEngine, type SyncEvent } from "./sync";

/**
 * The store the app uses. Logging writes (entries, new exercises, new list
 * items, entry photos) go to the outbox on this phone and return at once;
 * the sync engine sends them. Reads ask the server and keep its answer as the
 * phone's copy, and answer from that copy when the network is gone. Habit
 * setup goes straight to the server and needs a connection.
 */

export type OfflineStore = HabitStore & {
  /** The phone's copy with the waiting changes over it, read with no network; null before the first load. */
  readSnapshotView(userId: string): Promise<View | null>;
  hasSnapshot(userId: string): Promise<boolean>;
  /** Moves an entry to an empty day, photos included. Throws when that day has an entry. */
  moveEntry(habitId: string, from: ISODate, to: ISODate): Promise<HabitEntry>;
  /** How many changes wait on this phone, failed ones included. */
  pendingCount(userId: string): Promise<number>;
  /** Starts the sync engine for this user, and stops any other. */
  startSync(userId: string): SyncEngine;
  stopSync(): void;
  /** Events from whichever engine runs. */
  subscribe(listener: (event: SyncEvent) => void): () => void;
  syncNow(): Promise<void>;
  retry(seq: number): Promise<void>;
  discard(seq: number): Promise<void>;
};

export type OfflineStoreOptions = { db?: OfflineDb; isOnline?: () => boolean; now?: () => string };

const NEEDS_CONNECTION = "Needs a connection";

const mapHabit = (id: string, change: Partial<Habit>) => (s: Snapshot): Snapshot => ({
  ...s,
  habits: s.habits.map((h) => (h.id === id ? { ...h, ...change } : h)),
});

/** `id` may be the one this phone chose before it met the server's twin. */
const mapItem = (id: string, change: Partial<HabitItem>) => (s: Snapshot): Snapshot => ({
  ...s,
  items: s.items.map((i) => (i.id === (s.itemAliases[id] ?? id) ? { ...i, ...change } : i)),
});

const mapSubtask = (id: string, change: Partial<Subtask>) => (s: Snapshot): Snapshot => ({
  ...s,
  subtasks: s.subtasks.map((t) => (t.id === id ? { ...t, ...change } : t)),
});

export function createOfflineStore(remote: RemoteStore, options: OfflineStoreOptions = {}): OfflineStore {
  const db = options.db ?? createOfflineDb();
  const isOnline = options.isOnline ?? (() => navigator.onLine);
  const now = options.now ?? (() => new Date().toISOString());
  const outbox = createMutex();
  const listeners = new Set<(event: SyncEvent) => void>();
  let engine: SyncEngine | null = null;
  /** The user the running engine sends for. */
  let syncUser: string | null = null;
  let unbind = () => {};
  /** Counts sign-outs: a request that began before one must not write the copy it deleted. */
  let session = 0;
  /**
   * What this tab queued, and when: a counter that grows with each logging
   * write. A request keeps the copy's version of whatever was queued after it
   * started, because the engine may send it before the answer comes back.
   */
  let queuedCount = 0;
  const queuedEntryKeys = new Map<string, number>();
  const queuedExerciseIds = new Map<string, number>();
  const queuedItemIds = new Map<string, number>();
  const markQueued = (marks: Map<string, number>, id: string) => marks.set(id, ++queuedCount);
  const queuedSince = (marks: Map<string, number>, count: number) =>
    [...marks].flatMap(([id, at]) => (at > count ? [id] : []));

  const kick = () => void engine?.kick();

  async function userId(): Promise<string> {
    const user = await remote.getCachedUser();
    if (!user) throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
    return user.id;
  }

  /**
   * The user a logging write queues for. Another tab may have signed in as
   * someone else while this one still shows the first user's journal: a tap
   * there must not queue an edit of that journal under the new user.
   */
  async function writerId(): Promise<string> {
    const uid = await userId();
    if (syncUser !== null && uid !== syncUser) {
      throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
    }
    return uid;
  }

  /** The copy with every waiting change over it; an empty copy before the first load. */
  async function currentView(uid: string): Promise<View> {
    return applyPending((await db.getSnapshot(uid)) ?? emptySnapshot(uid), await db.listOps(uid));
  }

  /**
   * The server's answer must not undo what the engine wrote while the request
   * was out. A key, exercise or list item that had an op waiting when the
   * request started, or that this tab queued since, keeps the copy's current
   * version: the engine's write puts the fresh row there.
   */
  function keepPending(current: Snapshot, next: Snapshot, pending: StoredOp[], count: number): Snapshot {
    const keys = new Set([
      ...pending.flatMap((op) => (isEntryOp(op) ? [op.key] : [])),
      ...queuedSince(queuedEntryKeys, count),
    ]);
    const ids = new Set(
      [
        ...pending.flatMap((op) => (op.type === "exercise.create" ? [op.id] : [])),
        ...queuedSince(queuedExerciseIds, count),
      ].flatMap((id) => (current.exerciseAliases[id] ? [id, current.exerciseAliases[id]] : [id])),
    );
    const itemIds = new Set(
      [
        ...pending.flatMap((op) => (op.type === "item.create" ? [op.id] : [])),
        ...queuedSince(queuedItemIds, count),
      ].flatMap((id) => (current.itemAliases[id] ? [id, current.itemAliases[id]] : [id])),
    );
    if (keys.size === 0 && ids.size === 0 && itemIds.size === 0) return next;
    const keyOf = (e: HabitEntry) => entryKey(e.habit_id, e.date);
    return {
      ...next,
      entries: [...next.entries.filter((e) => !keys.has(keyOf(e))), ...current.entries.filter((e) => keys.has(keyOf(e)))],
      exercises: [...next.exercises.filter((e) => !ids.has(e.id)), ...current.exercises.filter((e) => ids.has(e.id))],
      items: [...next.items.filter((i) => !itemIds.has(i.id)), ...current.items.filter((i) => itemIds.has(i.id))],
    };
  }

  /** The server's id for an exercise or item. One that has not synced yet has no row to change there. */
  async function serverId(type: "exercise.create" | "item.create", id: string): Promise<string> {
    const uid = await userId();
    const waiting = (await db.listOps(uid)).find((op) => op.type === type && op.id === id);
    if (waiting?.status === "failed") {
      throw new StoreError("This name did not sync. Retry it from the sync badge.");
    }
    if (waiting) throw new StoreError("This name is still syncing. Try again in a moment.");
    const snapshot = await db.getSnapshot(uid);
    return (type === "item.create" ? snapshot?.itemAliases : snapshot?.exerciseAliases)?.[id] ?? id;
  }
  const serverItemId = (id: string) => serverId("item.create", id);
  const serverExerciseId = (id: string) => serverId("exercise.create", id);

  /** Asks the server and keeps its answer; answers from the copy when the network is gone. */
  async function read<T>(
    fetchRows: () => Promise<T>,
    save: (snapshot: Snapshot, rows: T) => Snapshot,
    pick: (view: View) => T,
  ): Promise<T> {
    const uid = await userId();
    const asked = session;
    const startedAt = queuedCount;
    const pending = await db.listOps(uid);
    let snapshot: Snapshot | null;
    try {
      const rows = await fetchRows();
      // Sign-out deleted the copy while the request was out: answer, but do not write it back.
      if (session !== asked) return pick(applyPending(save(emptySnapshot(uid), rows), await db.listOps(uid)));
      snapshot = await db.updateSnapshot(uid, (s) => ({ ...keepPending(s, save(s, rows), pending, startedAt), savedAt: now() }));
    } catch (error) {
      if (classifyError(error) !== "network") throw error;
      snapshot = await db.getSnapshot(uid);
      if (!snapshot) throw error;
    }
    return pick(applyPending(snapshot, await db.listOps(uid)));
  }

  /** Habit setup: the server first, then the copy. */
  async function setup<T>(write: () => Promise<T>, patch?: (snapshot: Snapshot, result: T) => Snapshot): Promise<T> {
    if (!isOnline()) throw new StoreError(NEEDS_CONNECTION, { status: 0 });
    const uid = patch ? await userId() : null;
    const asked = session;
    const result = await write();
    if (patch && uid && session === asked) await db.updateSnapshot(uid, (s) => patch(s, result));
    return result;
  }

  async function queue(op: Op): Promise<void> {
    await outbox.run(() => db.changeOps({ add: [op] }));
    kick();
  }

  const store: OfflineStore = {
    kind: remote.kind,

    getUser: () => remote.getUser(),
    getCachedUser: (options) => remote.getCachedUser(options),
    signIn: (email, password) => remote.signIn(email, password),
    signUp: (email, password) => remote.signUp(email, password),
    getProfile: () => remote.getProfile(),
    // The account lives on the server: a change to it needs a connection, like a new habit.
    updateProfile: (profile) => setup(() => remote.updateProfile(profile)),
    async signOut() {
      const user = await remote.getCachedUser();
      try {
        await remote.signOut();
      } catch (error) {
        // supabase-js may drop this phone's session even when the server never
        // heard the sign-out. With the session gone, this phone is signed out.
        // A read that fails counts as "still signed in": never delete on a guess.
        if (await remote.getCachedUser({ strict: true }).catch(() => user)) throw error;
      }
      store.stopSync();
      session += 1;
      // The journal goes; the waiting changes stay for this user's next sign-in here.
      if (user) await db.deleteSnapshot(user.id);
    },

    listHabits: () => read(() => remote.listHabits(), (s, habits) => ({ ...s, habits }), (v) => v.habits),
    listSubtasks: () => read(() => remote.listSubtasks(), (s, subtasks) => ({ ...s, subtasks }), (v) => v.subtasks),
    listExercises: () => read(() => remote.listExercises(), (s, exercises) => ({ ...s, exercises }), (v) => v.exercises),
    listItems: () => read(() => remote.listItems(), (s, items) => ({ ...s, items }), (v) => v.items),
    listAllEntries: () => read(() => remote.listAllEntries(), (s, entries) => ({ ...s, entries }), (v) => v.entries),
    listEntries: (from, to) =>
      read(
        () => remote.listEntries(from, to),
        (s, rows) => ({ ...s, entries: [...s.entries.filter((e) => e.date < from || e.date > to), ...rows] }),
        (v) => v.entries.filter((e) => e.date >= from && e.date <= to),
      ),

    createHabit: (name, color, imagePath, settings) =>
      setup(
        () => remote.createHabit(name, color, imagePath, settings),
        (s, habit) => ({ ...s, habits: [...s.habits, habit] }),
      ),
    updateHabitSettings: (id, settings) => setup(() => remote.updateHabitSettings(id, settings), mapHabit(id, settings)),
    renameHabit: (id, name) => setup(() => remote.renameHabit(id, name), mapHabit(id, { name })),
    recolorHabit: (id, color) => setup(() => remote.recolorHabit(id, color), mapHabit(id, { color })),
    describeHabit: (id, description) => setup(() => remote.describeHabit(id, description), mapHabit(id, { description })),
    setHabitImage: (id, path) => setup(() => remote.setHabitImage(id, path), mapHabit(id, { image_path: path })),
    setHabitArchived: (id, archivedOn) =>
      setup(() => remote.setHabitArchived(id, archivedOn), mapHabit(id, { archived_on: archivedOn })),
    deleteHabit: (id) =>
      setup(
        () => remote.deleteHabit(id),
        (s) => ({
          ...s,
          habits: s.habits.filter((h) => h.id !== id),
          subtasks: s.subtasks.filter((t) => t.habit_id !== id),
          entries: s.entries.filter((e) => e.habit_id !== id),
          items: s.items.filter((i) => i.habit_id !== id),
        }),
      ),
    reorderHabits: (orderedIds) =>
      setup(
        () => remote.reorderHabits(orderedIds),
        (s) => ({
          ...s,
          habits: s.habits.map((h) => (orderedIds.includes(h.id) ? { ...h, position: orderedIds.indexOf(h.id) } : h)),
        }),
      ),
    createSubtask: (habitId, name, imagePath) =>
      setup(
        () => remote.createSubtask(habitId, name, imagePath),
        (s, subtask) => ({ ...s, subtasks: [...s.subtasks, subtask] }),
      ),
    renameSubtask: (id, name) => setup(() => remote.renameSubtask(id, name), mapSubtask(id, { name })),
    setSubtaskImage: (id, path) => setup(() => remote.setSubtaskImage(id, path), mapSubtask(id, { image_path: path })),
    deleteSubtask: (id) =>
      setup(() => remote.deleteSubtask(id), (s) => ({ ...s, subtasks: s.subtasks.filter((t) => t.id !== id) })),
    renameExercise: (id, name) =>
      setup(
        async () => remote.renameExercise(await serverExerciseId(id), name.trim()),
        (s) => ({
          ...s,
          exercises: s.exercises.map((e) => (e.id === (s.exerciseAliases[id] ?? id) ? { ...e, name: name.trim() } : e)),
        }),
      ),
    deleteExercise: (id) =>
      setup(
        async () => {
          const target = await serverExerciseId(id);
          // The server does not know a workout that still waits on this phone.
          const { entries } = await currentView(await userId());
          if (entries.some((e) => e.workout.some((b) => b.exercise_id === target || b.exercise_id === id))) {
            throw new StoreError(EXERCISE_IN_USE);
          }
          await remote.deleteExercise(target);
        },
        (s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== (s.exerciseAliases[id] ?? id)) }),
      ),
    renameItem: (id, name) =>
      setup(async () => remote.renameItem(await serverItemId(id), name.trim()), mapItem(id, { name: name.trim() })),
    setItemFinished: (id, finishedOn) =>
      setup(async () => remote.setItemFinished(await serverItemId(id), finishedOn), mapItem(id, { finished_on: finishedOn })),
    setItemImage: (id, path) =>
      setup(async () => {
        // A cover can follow a name added a moment ago: let that name reach the server first.
        const waiting = (await db.listOps(await userId())).some((op) => op.type === "item.create" && op.id === id);
        if (waiting) await engine?.syncNow();
        await remote.setItemImage(await serverItemId(id), path);
      }, mapItem(id, { image_path: path })),
    deleteItem: (id) =>
      setup(
        async () => remote.deleteItem(await serverItemId(id)),
        (s) => ({ ...s, items: s.items.filter((i) => i.id !== (s.itemAliases[id] ?? id)) }),
      ),
    uploadIcon: (file, kind) => setup(() => remote.uploadIcon(file, kind)),

    async upsertEntry(draft) {
      const uid = await writerId();
      const key = entryKey(draft.habit_id, draft.date);
      const saved = await outbox.run(async () => {
        // Read the copy in the same lock section that merges: the engine rebases queued ops under this lock, so a read before it could start from a stale stamp.
        const snapshot = await db.getSnapshot(uid);
        const aliases = snapshot?.exerciseAliases ?? {};
        // A workout may still name an exercise by the id this phone made before it met the server's twin.
        const clean = {
          ...draft,
          workout: draft.workout.map((b) => (aliases[b.exercise_id] ? { ...b, exercise_id: aliases[b.exercise_id] } : b)),
          items: withServerItems(draft.items, snapshot?.itemAliases ?? {}),
        };
        const row = snapshot?.entries.find((e) => entryKey(e.habit_id, e.date) === key);
        const editedAt = now();
        const op: EntryOp = {
          type: "entry.put",
          key,
          draft: clean,
          editedAt,
          baseStamp: row?.updated_at ?? null,
          userId: uid,
          createdAt: editedAt,
          status: "queued",
        };
        await db.changeOps(mergeEntryOp(await db.listOps(uid), op, engine?.inFlight() ?? null));
        // After the commit: a read that lists the outbox before this finds the mark, and one after it finds the op.
        markQueued(queuedEntryKeys, key);
        return entryFromDraft(clean, row, uid, editedAt);
      });
      kick();
      return saved;
    },

    async deleteEntry(habitId, date) {
      const uid = await writerId();
      const key = entryKey(habitId, date);
      await outbox.run(async () => {
        const row = (await db.getSnapshot(uid))?.entries.find((e) => entryKey(e.habit_id, e.date) === key);
        const editedAt = now();
        const op: EntryOp = {
          type: "entry.delete",
          key,
          habitId,
          date,
          editedAt,
          baseStamp: row?.updated_at ?? null,
          userId: uid,
          createdAt: editedAt,
          status: "queued",
        };
        await db.changeOps(mergeEntryOp(await db.listOps(uid), op, engine?.inFlight() ?? null));
        markQueued(queuedEntryKeys, key);
      });
      kick();
    },

    async moveEntry(habitId, from, to) {
      const uid = await writerId();
      const fromKey = entryKey(habitId, from);
      const toKey = entryKey(habitId, to);
      const saved = await outbox.run(async () => {
        const ops = await db.listOps(uid);
        const snapshot = (await db.getSnapshot(uid)) ?? emptySnapshot(uid);
        const shown = applyPending(snapshot, ops).entries;
        const at = (rows: HabitEntry[], key: string) => rows.find((e) => entryKey(e.habit_id, e.date) === key);
        const entry = at(shown, fromKey);
        if (!entry) throw new StoreError("That entry is no longer there.");
        if (at(shown, toKey)) throw new StoreError("That day already has an entry.");
        const draft = { ...draftFromEntry(entry), date: to };
        const editedAt = now();
        const base = { editedAt, userId: uid, createdAt: editedAt, status: "queued" as const };
        const change = moveOps(
          ops,
          { ...base, type: "entry.put", key: toKey, draft, baseStamp: at(snapshot.entries, toKey)?.updated_at ?? null },
          { ...base, type: "entry.delete", key: fromKey, habitId, date: from, baseStamp: at(snapshot.entries, fromKey)?.updated_at ?? null },
          engine?.inFlight() ?? null,
        );
        await db.changeOps(change);
        markQueued(queuedEntryKeys, fromKey);
        markQueued(queuedEntryKeys, toKey);
        return entryFromDraft(draft, undefined, uid, editedAt);
      });
      kick();
      return saved;
    },

    async createExercise(name, id) {
      const uid = await writerId();
      const clean = name.trim();
      const known = (await currentView(uid)).exercises.find((e) => exerciseKey(e.name) === exerciseKey(clean));
      if (known) return known;
      const at = now();
      const exercise: Exercise = { id: id ?? crypto.randomUUID(), user_id: uid, name: clean, created_at: at, updated_at: at };
      await queue({ type: "exercise.create", id: exercise.id, name: clean, userId: uid, createdAt: at, status: "queued" });
      markQueued(queuedExerciseIds, exercise.id);
      return exercise;
    },

    async createItem(habitId, name, id) {
      const uid = await writerId();
      const clean = name.trim();
      const known = (await currentView(uid)).items.find(
        (i) => i.habit_id === habitId && exerciseKey(i.name) === exerciseKey(clean),
      );
      if (known) return known;
      const at = now();
      const item: HabitItem = {
        id: id ?? crypto.randomUUID(),
        habit_id: habitId,
        user_id: uid,
        name: clean,
        finished_on: null,
        image_path: null,
        created_at: at,
        updated_at: at,
      };
      await queue({ type: "item.create", id: item.id, habitId, name: clean, userId: uid, createdAt: at, status: "queued" });
      markQueued(queuedItemIds, item.id);
      return item;
    },

    async uploadPhoto(file, habitId, date) {
      const uid = await writerId();
      const path = photoPath(uid, habitId, date, file.name);
      const contentType = file.type || "image/jpeg";
      await db.putPhoto(path, file, contentType);
      await queue({ type: "photo.upload", path, contentType, userId: uid, createdAt: now(), status: "queued" });
      return path;
    },

    async removePhoto(path) {
      // Habit and subtask icons and covers are setup, not logging.
      if (photoKey(path) === null) return setup(() => remote.removePhoto(path));
      const uid = await writerId();
      await outbox.run(async () => {
        const upload = (await db.listOps(uid)).find((op) => op.type === "photo.upload" && op.path === path);
        if (upload && upload.seq !== engine?.inFlight()) {
          // It never left the phone: cancel the upload instead of removing the file later.
          await db.changeOps({ remove: [upload.seq] });
          await db.deletePhoto(path);
          return;
        }
        await db.changeOps({ add: [{ type: "photo.remove", path, userId: uid, createdAt: now(), status: "queued" }] });
      });
      kick();
    },

    async uploadThumb(path, thumb) {
      // A speed-up for other devices, not data: offline it is skipped, not queued.
      if (isOnline()) await remote.uploadThumb(path, thumb);
    },

    async photoUrl(path) {
      const photo = await db.getPhoto(path).catch(() => null);
      if (photo) return URL.createObjectURL(photo.blob);
      if (!isOnline()) return null;
      return remote.photoUrl(path).catch(() => null);
    },

    async readSnapshotView(uid) {
      return (await db.getSnapshot(uid)) ? currentView(uid) : null;
    },
    async hasSnapshot(uid) {
      return (await db.getSnapshot(uid)) !== null;
    },
    async pendingCount(uid) {
      return (await db.listOps(uid)).length;
    },

    startSync(uid) {
      store.stopSync();
      const next = createSyncEngine({ userId: uid, remote, db, outbox, isOnline });
      const off = next.subscribe((event) => {
        for (const listener of listeners) listener(event);
      });
      engine = next;
      syncUser = uid;
      if (typeof window === "undefined") {
        unbind = off;
      } else {
        // Back online, or back on screen: try again at once.
        const wake = () => void next.kick();
        const onVisible = () => {
          if (document.visibilityState === "visible") void next.kick();
        };
        window.addEventListener("online", wake);
        document.addEventListener("visibilitychange", onVisible);
        unbind = () => {
          off();
          window.removeEventListener("online", wake);
          document.removeEventListener("visibilitychange", onVisible);
        };
      }
      void next.kick();
      return next;
    },
    stopSync() {
      unbind();
      unbind = () => {};
      engine?.stop();
      engine = null;
      syncUser = null;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    syncNow: () => engine?.syncNow() ?? Promise.resolve(),
    retry: (seq) => engine?.retry(seq) ?? Promise.resolve(),
    discard: (seq) => engine?.discard(seq) ?? Promise.resolve(),
  };

  return store;
}
