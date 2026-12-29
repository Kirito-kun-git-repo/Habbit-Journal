import { StoreError } from "@/lib/data/types";
import type { Op, Snapshot, StoredOp } from "./ops";

/**
 * This phone's copy of the journal, in IndexedDB: one snapshot of server
 * rows per user, the outbox of changes waiting for the server, and the
 * photos that have not uploaded yet. Nothing here knows about the network.
 */

const DB_NAME = "habit-journal-offline";
const DB_VERSION = 1;
const SNAPSHOTS = "snapshots";
const OUTBOX = "outbox";
const PHOTOS = "photos";

export type StoredPhoto = { blob: Blob; contentType: string };
// Bytes, not a Blob: every browser can store an ArrayBuffer, and so can the tests.
type PhotoRecord = { path: string; data: ArrayBuffer; contentType: string };

export type OutboxEdit = { remove?: number[]; put?: StoredOp[]; add?: Op[] };

export type OfflineDb = {
  getSnapshot(userId: string): Promise<Snapshot | null>;
  /** Reads, changes and writes one user's snapshot in one transaction, so two writers never lose a change. */
  updateSnapshot(userId: string, change: (current: Snapshot) => Snapshot): Promise<Snapshot>;
  deleteSnapshot(userId: string): Promise<void>;
  /** One user's ops, in queue order. */
  listOps(userId: string): Promise<StoredOp[]>;
  /** Removes, replaces and adds ops in one transaction. Returns the added ops' seqs, in order. */
  changeOps(edit: OutboxEdit): Promise<number[]>;
  putPhoto(path: string, blob: Blob, contentType: string): Promise<void>;
  getPhoto(path: string): Promise<StoredPhoto | null>;
  deletePhoto(path: string): Promise<void>;
};

export function emptySnapshot(userId: string): Snapshot {
  return {
    userId,
    habits: [],
    subtasks: [],
    exercises: [],
    items: [],
    entries: [],
    exerciseAliases: {},
    itemAliases: {},
    savedAt: new Date(0).toISOString(),
  };
}

/** Fills what a snapshot saved by an older build may lack, down to the fields inside its rows. */
function filled(userId: string, saved: Snapshot): Snapshot {
  const next = { ...emptySnapshot(userId), ...saved };
  return {
    ...next,
    habits: next.habits.map((h) => ({ ...h, has_list: h.has_list ?? false, has_parts: h.has_parts ?? false })),
    entries: next.entries.map((e) => ({ ...e, items: e.items ?? [], parts: e.parts ?? [] })),
  };
}

const UNAVAILABLE = "This phone's offline storage is unavailable.";
const STOPPED = "This phone's offline storage stopped a write.";

/**
 * Every failure of this phone's storage carries code "storage", so the sync
 * engine keeps the op and tries again later instead of blaming the server.
 */
function storageError(message: string, cause: unknown): StoreError {
  return new StoreError(message, { code: "storage", cause });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError("This phone's offline storage could not read or write.", request.error));
  });
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(storageError(STOPPED, tx.error));
    tx.onabort = () => reject(storageError(STOPPED, tx.error));
  });
}

/** `factory` is the browser's IndexedDB by default; tests pass an in-memory one. */
export function createOfflineDb(factory: () => IDBFactory = () => indexedDB): OfflineDb {
  let opening: Promise<IDBDatabase> | null = null;

  const open = () => {
    if (opening) return opening;
    const attempt = new Promise<IDBDatabase>((resolve, reject) => {
      const unavailable = (cause: unknown) => {
        reject(storageError(UNAVAILABLE, cause));
      };
      let request: IDBOpenDBRequest;
      try {
        request = factory().open(DB_NAME, DB_VERSION);
      } catch (error) {
        unavailable(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore(SNAPSHOTS, { keyPath: "userId" });
        db.createObjectStore(OUTBOX, { keyPath: "seq", autoIncrement: true }).createIndex("userId", "userId");
        db.createObjectStore(PHOTOS, { keyPath: "path" });
      };
      request.onsuccess = () => {
        const db = request.result;
        // The browser can close the connection (a phone short of memory). Open a new one on the next call.
        db.onclose = () => {
          opening = null;
        };
        // Let another tab upgrade the database.
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => unavailable(request.error);
    });
    opening = attempt;
    // Private browsing or blocked site data can refuse storage. The next call tries again.
    attempt.catch(() => {
      if (opening === attempt) opening = null;
    });
    return attempt;
  };

  const begin = async (name: string, mode: IDBTransactionMode) => {
    let db = await open();
    let tx: IDBTransaction;
    try {
      tx = db.transaction(name, mode);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "InvalidStateError") throw storageError(UNAVAILABLE, error);
      // The connection closed since it opened. Reopen once.
      opening = null;
      db = await open();
      try {
        tx = db.transaction(name, mode);
      } catch (retryError) {
        throw storageError(UNAVAILABLE, retryError);
      }
    }
    return { tx, store: tx.objectStore(name) };
  };

  return {
    async getSnapshot(userId) {
      const { store } = await begin(SNAPSHOTS, "readonly");
      const found = (await result(store.get(userId))) as Snapshot | undefined;
      return found ? filled(userId, found) : null;
    },

    async updateSnapshot(userId, change) {
      const { tx, store } = await begin(SNAPSHOTS, "readwrite");
      let next = emptySnapshot(userId);
      const request = store.get(userId);
      request.onsuccess = () => {
        const current = request.result as Snapshot | undefined;
        next = change(current ? filled(userId, current) : emptySnapshot(userId));
        store.put(next);
      };
      await committed(tx);
      return next;
    },

    async deleteSnapshot(userId) {
      const { tx, store } = await begin(SNAPSHOTS, "readwrite");
      store.delete(userId);
      await committed(tx);
    },

    async listOps(userId) {
      const { store } = await begin(OUTBOX, "readonly");
      const ops = (await result(store.index("userId").getAll(userId))) as StoredOp[];
      return ops.sort((a, b) => a.seq - b.seq);
    },

    async changeOps({ remove = [], put = [], add = [] }) {
      const { tx, store } = await begin(OUTBOX, "readwrite");
      for (const seq of remove) store.delete(seq);
      for (const op of put) store.put(op);
      const added = add.map((op) => result(store.add(op)));
      await committed(tx);
      return (await Promise.all(added)) as number[];
    },

    async putPhoto(path, blob, contentType) {
      // Read the bytes first: a transaction closes when it waits on anything but IndexedDB.
      const data = await blob.arrayBuffer();
      const { tx, store } = await begin(PHOTOS, "readwrite");
      store.put({ path, data, contentType } satisfies PhotoRecord);
      await committed(tx);
    },

    async getPhoto(path) {
      const { store } = await begin(PHOTOS, "readonly");
      const found = (await result(store.get(path))) as PhotoRecord | undefined;
      if (!found) return null;
      return { blob: new Blob([found.data], { type: found.contentType }), contentType: found.contentType };
    },

    async deletePhoto(path) {
      const { tx, store } = await begin(PHOTOS, "readwrite");
      store.delete(path);
      await committed(tx);
    },
  };
}
