import { entryPhotoPaths } from "@/lib/data/normalize";
import { StoreError, type EntryDraft, type HabitEntry, type SyncRemote } from "@/lib/data/types";
import { isNetworkError } from "@/lib/pwa/offlineGate";
import type { OfflineDb } from "./idb";
import type { Mutex } from "./mutex";
import {
  decideEntryOp,
  draftPaths,
  entryKey,
  isEntryOp,
  isMoveDelete,
  orphanedPhotos,
  photoKey,
  rebaseAfterWrite,
  rewriteExerciseId,
  rewriteItemId,
  sameContent,
  withoutItem,
  type EntryDeleteOp,
  type EntryOp,
  type EntryPutOp,
  type Op,
  type PhotoUploadOp,
  type Snapshot,
  type StoredOp,
} from "./ops";

/**
 * The sync engine: sends one user's outbox to the server, one op at a time,
 * in queue order. It never throws to its caller. What happened comes out as
 * events: the state for the badge, "changed" when the phone's copy changed,
 * and one event per toast.
 */

export type SyncState = "idle" | "syncing" | "offline" | "failed" | "signedOut";

export type SyncEvent =
  | { type: "state"; state: SyncState; ops: StoredOp[] }
  | { type: "changed" }
  | { type: "conflict"; op: EntryOp }
  | { type: "habitDeleted"; op: EntryOp }
  | { type: "photoFailed"; op: PhotoUploadOp };

export type ErrorKind = "network" | "auth" | "habitGone" | "other";

/**
 * network: try again later (also when this phone's own storage failed).
 * auth: wait for a sign-in. habitGone: drop the op. other: park it.
 */
export function classifyError(error: unknown): ErrorKind {
  if (isNetworkError(error)) return "network";
  if (error instanceof DOMException && (error.name === "AbortError" || error.name === "TimeoutError")) return "network";
  if (error instanceof StoreError) {
    // The server rejected nothing: keep the op, so a photo or an edit is never dropped for a local fault.
    if (error.code === "storage") return "network";
    const status = error.status;
    if (status === 0 || status === 429 || (status !== undefined && status >= 500)) return "network";
    if (status === 401) return "auth";
    if (error.code === "23503") return "habitGone";
  }
  return "other";
}

export const BACKOFF_START_MS = 2000;
export const BACKOFF_MAX_MS = 5 * 60 * 1000;

/** The wait after `failures` network failures in a row: 2 s, 4 s, 8 s … then every 5 min. */
export function backoffMs(failures: number): number {
  return Math.min(BACKOFF_START_MS * 2 ** Math.max(0, failures - 1), BACKOFF_MAX_MS);
}

export type SyncEngine = {
  /** Run a pass now, or once more after the pass that is running. Does nothing while signed out. */
  kick(): Promise<void>;
  /** The Sync now button: a pass with the backoff reset. */
  syncNow(): Promise<void>;
  retry(seq: number): Promise<void>;
  discard(seq: number): Promise<void>;
  subscribe(listener: (event: SyncEvent) => void): () => void;
  /** The seq of the op on its way to the server: merging into it would lose the change. */
  inFlight(): number | null;
  readonly state: SyncState;
  stop(): void;
};

export type SyncEngineDeps = {
  /**
   * Every server call names this user. The session is one per browser, so
   * another tab may have signed in as someone else: the call then fails as
   * signed out, and the ops wait for this user's next sign-in.
   */
  userId: string;
  remote: SyncRemote;
  db: OfflineDb;
  /** Shared with the store's writes. */
  outbox: Mutex;
  isOnline?: () => boolean;
  /** One pass at a time across tabs. */
  withLock?: (run: () => Promise<void>) => Promise<void>;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
};

async function webLock(run: () => Promise<void>): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    await navigator.locks.request("habit-journal-sync", run);
  } else {
    await run();
  }
}

const keyOf = (entry: HabitEntry) => entryKey(entry.habit_id, entry.date);

function withoutPhoto(draft: EntryDraft, path: string): EntryDraft {
  return {
    ...draft,
    photo_paths: draft.photo_paths.filter((p) => p !== path),
    subtask_photos: Object.fromEntries(Object.entries(draft.subtask_photos).filter(([, p]) => p !== path)),
  };
}

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  const { userId, remote, db, outbox } = deps;
  const isOnline = deps.isOnline ?? (() => navigator.onLine);
  const withLock = deps.withLock ?? webLock;
  const setTimer = deps.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const clearTimer = deps.clearTimer ?? ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));

  const listeners = new Set<(event: SyncEvent) => void>();
  let state: SyncState = "idle";
  let running: Promise<void> | null = null;
  let again = false;
  let stopped = false;
  let current: number | null = null;
  let failures = 0;
  let timer: unknown = null;
  /** The ops in the last state event: what the badge shows when storage cannot be read. */
  let shown: StoredOp[] = [];

  const emit = (event: SyncEvent) => {
    for (const listener of listeners) listener(event);
  };

  async function report(next: SyncState, ops?: StoredOp[]) {
    state = next;
    shown = ops ?? (await db.listOps(userId));
    emit({ type: "state", state, ops: shown });
  }

  function schedule(ms: number) {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void run();
    }, ms);
  }

  /**
   * The first queued op that may go now. A photo removal waits for every entry
   * op of its habit, not only of the day in its path: the entry may have moved.
   * The delete half of a move waits for the write half. An entry waits while a name it uses is still in the outbox,
   * failed or not: the server may not get that id.
   */
  function pickNext(ops: StoredOp[]): StoredOp | null {
    const habitOf = (key: string) => key.split("|")[0];
    const busy = new Set(ops.flatMap((op) => (isEntryOp(op) ? [habitOf(op.key)] : [])));
    const unsent = new Set(ops.flatMap((op) => (op.type === "item.create" ? [op.id] : [])));
    const waits = (op: StoredOp) => {
      if (op.type === "photo.remove") return busy.has(habitOf(photoKey(op.path) ?? ""));
      if (op.type === "entry.delete") return ops.some((o) => o.type === "entry.put" && isMoveDelete(op, o));
      // An op queued by an older build has no items.
      return op.type === "entry.put" && (op.draft.items?.some((item) => unsent.has(item.item_id)) ?? false);
    };
    return ops.find((op) => op.status === "queued" && !waits(op)) ?? null;
  }

  const snapshotRow = async (key: string) =>
    (await db.getSnapshot(userId))?.entries.find((e) => keyOf(e) === key) ?? null;

  /**
   * Every snapshot write goes through here. Sign-out stops the engine, then
   * deletes the snapshot; a send that lands after that must not bring it back.
   * The op still leaves the outbox: the server holds the write.
   */
  const saveSnapshot = async (change: (current: Snapshot) => Snapshot) => {
    if (!stopped) await db.updateSnapshot(userId, change);
  };

  const keepRow = (key: string, row: HabitEntry | null) =>
    saveSnapshot((s) => ({
      ...s,
      entries: [...s.entries.filter((e) => keyOf(e) !== key), ...(row ? [row] : [])],
    }));

  /**
   * Drops an entry op and the photos only it named: a queued upload goes with
   * its blob, an uploaded photo gets a photo.remove. `before` is the snapshot
   * row the edit started from; without it, the snapshot is read now. Call
   * inside the mutex.
   */
  async function dropEntryOp(op: StoredOp & EntryOp, kept: HabitEntry | null, before?: HabitEntry | null): Promise<void> {
    if (op.type === "entry.put" && op.moved && (await undoMove(op))) return;
    await dropEdit(op, kept, before);
  }

  /**
   * A move that cannot land puts the entry back on the day it came from, with
   * its photos. False when that day holds something newer: then the write
   * drops like any other edit. Call inside the mutex.
   */
  async function undoMove(op: StoredOp & EntryPutOp): Promise<boolean> {
    const from = op.moved!.from;
    const key = entryKey(op.draft.habit_id, from);
    const ops = (await db.listOps(userId)).filter((o) => o.seq !== op.seq);
    const waiting = ops.find((o) => isMoveDelete(o, op));
    // While this write was on its way, the entry moved on. The later move holds it now.
    const onward = ops.find((o): o is StoredOp & EntryDeleteOp => o.type === "entry.delete" && o.key === op.key && !!o.movedTo);
    const next = onward && ops.find((o): o is StoredOp & EntryPutOp => o.type === "entry.put" && isMoveDelete(onward, o));
    if (onward && next) {
      const put: StoredOp[] = [{ ...next, moved: next.draft.date === from ? undefined : { ...next.moved!, from } }];
      if (waiting) put.push({ ...waiting, movedTo: next.draft.date } as StoredOp);
      await db.changeOps({ remove: [op.seq, onward.seq], put });
      return true;
    }
    const row = await snapshotRow(key);
    if (ops.some((o) => o.type === "entry.put" && o.key === key) || (row && !waiting)) return false;
    const draft = { ...op.draft, date: from };
    const back: Op = {
      type: "entry.put",
      key,
      draft,
      editedAt: op.editedAt,
      baseStamp: waiting && isEntryOp(waiting) ? waiting.baseStamp : null,
      userId,
      createdAt: op.createdAt,
      status: "queued",
    };
    await db.changeOps({
      remove: [op.seq, ...(waiting ? [waiting.seq] : [])],
      add: row && sameContent(row, draft) ? [] : [back],
    });
    return true;
  }

  async function dropEdit(op: StoredOp & EntryOp, kept: HabitEntry | null, before?: HabitEntry | null): Promise<void> {
    const ops = await db.listOps(userId);
    const start = before === undefined ? await snapshotRow(op.key) : before;
    const stillNamed = new Set(
      ops.flatMap((o) => (o.seq !== op.seq && o.type === "entry.put" ? draftPaths(o.draft) : [])),
    );
    const orphans =
      op.type === "entry.put" ? orphanedPhotos(op.draft, kept, start ?? undefined).filter((p) => !stillNamed.has(p)) : [];
    const uploads = ops.filter((o): o is StoredOp & PhotoUploadOp => o.type === "photo.upload" && orphans.includes(o.path));
    const uploaded = orphans.filter((path) => !uploads.some((u) => u.path === path));
    await db.changeOps({
      remove: [op.seq, ...uploads.map((u) => u.seq)],
      add: uploaded.map((path): Op => ({ type: "photo.remove", path, userId, createdAt: new Date().toISOString(), status: "queued" })),
    });
    for (const u of uploads) await db.deletePhoto(u.path);
  }

  /** A photo that can never upload leaves the queue and every queued entry that names it. Call inside the mutex. */
  async function dropUpload(op: StoredOp & PhotoUploadOp): Promise<void> {
    const ops = await db.listOps(userId);
    const put = ops
      .filter((o): o is StoredOp & EntryPutOp => o.type === "entry.put" && draftPaths(o.draft).includes(op.path))
      .map((o) => ({ ...o, draft: withoutPhoto(o.draft, op.path) }));
    await db.changeOps({ remove: [op.seq], put });
    await db.deletePhoto(op.path);
  }

  async function sendEntry(op: StoredOp & EntryOp): Promise<void> {
    const habitId = op.type === "entry.put" ? op.draft.habit_id : op.habitId;
    const date = op.type === "entry.put" ? op.draft.date : op.date;
    const server = await remote.getEntry(habitId, date, userId);
    // Sign-out stopped the engine during the read: the next user may be signed in by now.
    if (stopped) return;
    const decision = decideEntryOp(op, server);
    if (decision === "keepServer") {
      // Show the kept row before the edit leaves the queue, so the screen never flashes the old row.
      const before = await snapshotRow(op.key);
      await keepRow(op.key, server);
      await outbox.run(() => dropEntryOp(op, server, before));
      emit({ type: "conflict", op });
      emit({ type: "changed" });
      return;
    }
    let row = server;
    if (decision === "send") {
      if (op.type === "entry.put") {
        row = await remote.upsertEntry(op.draft, userId);
      } else {
        await remote.deleteEntry(habitId, date, userId);
        row = null;
      }
    }
    await keepRow(op.key, row);
    await outbox.run(async () => {
      const ops = await db.listOps(userId);
      await db.changeOps({ remove: [op.seq], put: rebaseAfterWrite(ops, op.key, row?.updated_at ?? null, op.seq) });
    });
    emit({ type: "changed" });
  }

  async function send(op: StoredOp): Promise<void> {
    if (isEntryOp(op)) return sendEntry(op);
    if (op.type === "exercise.create") {
      const saved = await remote.createExercise(op.name, op.id, userId);
      await saveSnapshot((s) => ({
        ...s,
        exercises: s.exercises.some((e) => e.id === saved.id) ? s.exercises : [...s.exercises, saved],
        exerciseAliases: saved.id === op.id ? s.exerciseAliases : { ...s.exerciseAliases, [op.id]: saved.id },
      }));
      await outbox.run(async () => {
        const ops = await db.listOps(userId);
        await db.changeOps({ remove: [op.seq], put: saved.id === op.id ? [] : rewriteExerciseId(ops, op.id, saved.id) });
      });
      emit({ type: "changed" });
      return;
    }
    if (op.type === "item.create") {
      const saved = await remote.createItem(op.habitId, op.name, op.id, userId);
      await saveSnapshot((s) => ({
        ...s,
        items: s.items.some((i) => i.id === saved.id) ? s.items : [...s.items, saved],
        itemAliases: saved.id === op.id ? s.itemAliases : { ...s.itemAliases, [op.id]: saved.id },
      }));
      await outbox.run(async () => {
        const ops = await db.listOps(userId);
        await db.changeOps({ remove: [op.seq], put: saved.id === op.id ? [] : rewriteItemId(ops, op.id, saved.id) });
      });
      emit({ type: "changed" });
      return;
    }
    if (op.type === "photo.upload") {
      const photo = await db.getPhoto(op.path);
      // A photo removed before it uploaded leaves nothing to send.
      if (photo) await remote.uploadPhotoAt(op.path, photo.blob, photo.contentType, userId);
      await outbox.run(() => db.changeOps({ remove: [op.seq] }));
      await db.deletePhoto(op.path);
      return;
    }
    // A conflict may have kept a server row that still shows this photo: it stays.
    // Look at every day, because an entry keeps its photo paths when it moves.
    const entries = (await db.getSnapshot(userId))?.entries ?? [];
    if (!entries.some((e) => entryPhotoPaths(e).includes(op.path))) await remote.removePhoto(op.path, userId);
    await outbox.run(() => db.changeOps({ remove: [op.seq] }));
  }

  async function settle(op: StoredOp, kind: "habitGone" | "other", error: unknown): Promise<void> {
    if (kind === "habitGone" && isEntryOp(op)) {
      await outbox.run(() => dropEdit(op, null));
      emit({ type: "habitDeleted", op });
    } else if (kind === "habitGone" && op.type === "item.create") {
      // Its list went with the habit. The entry that names it says so in its own turn.
      await outbox.run(() => db.changeOps({ remove: [op.seq] }));
    } else if (op.type === "photo.upload") {
      await outbox.run(() => dropUpload(op));
      emit({ type: "photoFailed", op });
    } else {
      const message = error instanceof Error ? error.message : "Could not sync this change.";
      await outbox.run(() => db.changeOps({ put: [{ ...op, status: "failed", error: message }] }));
    }
    emit({ type: "changed" });
  }

  async function pass(): Promise<void> {
    let stop: "offline" | "signedOut" | null = null;
    for (;;) {
      if (stopped) return;
      const op = await outbox.run(async () => {
        const next = pickNext(await db.listOps(userId));
        current = next?.seq ?? null;
        return next;
      });
      if (!op) break;
      if (!isOnline()) {
        current = null;
        stop = "offline";
        break;
      }
      if (state !== "syncing") await report("syncing");
      try {
        await send(op);
        failures = 0;
      } catch (error) {
        const kind = classifyError(error);
        // The badge shows a storage fault as "waiting", so log it here, with the DOMException as its cause.
        if (error instanceof StoreError && error.code === "storage") {
          console.error("Sync could not use this phone's storage", error);
        }
        if (kind === "network") {
          stop = "offline";
          break;
        }
        if (kind === "auth") {
          stop = "signedOut";
          break;
        }
        // Stopped mid-send, the error may come from the next user's session: leave the op for this user's next start.
        if (stopped) return;
        await settle(op, kind, error);
      } finally {
        current = null;
      }
    }
    if (stopped) return;
    if (stop === "offline") {
      failures += 1;
      schedule(backoffMs(failures));
    } else if (stop === "signedOut" && timer !== null) {
      // An earlier backoff must not send while signed out: a sign-in in another tab would make it send as that user.
      clearTimer(timer);
      timer = null;
    }
    const ops = await db.listOps(userId);
    await report(stop ?? (ops.some((op) => op.status === "failed") ? "failed" : "idle"), ops);
  }

  function run(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await withLock(pass);
        } while (again && !stopped);
      } catch (error) {
        // This phone's storage failed outside a send. Say so in the console, show
        // the badge as waiting, not syncing, and try again after a backoff.
        console.error("Sync stopped", error);
        if (!stopped) {
          failures += 1;
          schedule(backoffMs(failures));
          await report("offline", await db.listOps(userId).catch(() => shown));
        }
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    // Signed out, every pass would only meet 401 again, so a kick only refreshes the count the badge shows.
    // Sync now still tries; a new engine starts after sign-in.
    kick: () => {
      if (stopped) return Promise.resolve();
      return state === "signedOut" ? report("signedOut").catch((error) => console.error("Sync could not read the outbox", error)) : run();
    },
    async syncNow() {
      failures = 0;
      if (timer !== null) clearTimer(timer);
      timer = null;
      await run();
    },
    async retry(seq) {
      await outbox.run(async () => {
        const op = (await db.listOps(userId)).find((o) => o.seq === seq);
        if (op?.status === "failed") await db.changeOps({ put: [{ ...op, status: "queued", error: undefined }] });
      });
      emit({ type: "changed" });
      await run();
    },
    async discard(seq) {
      await outbox.run(async () => {
        const ops = await db.listOps(userId);
        const op = ops.find((o) => o.seq === seq);
        if (!op) return;
        if (isEntryOp(op)) {
          await dropEntryOp(op, await snapshotRow(op.key));
        } else {
          await db.changeOps({ remove: [seq], put: op.type === "item.create" ? withoutItem(ops, op.id) : [] });
          if (op.type === "photo.upload") await db.deletePhoto(op.path);
        }
      });
      emit({ type: "changed" });
      await run();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    inFlight: () => current,
    get state() {
      return state;
    },
    stop() {
      stopped = true;
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}
