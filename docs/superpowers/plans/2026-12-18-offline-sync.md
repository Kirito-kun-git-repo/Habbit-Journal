# Offline logging and sync — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ticks, amounts, notes, workouts (with a new exercise) and entry photos save on the phone with no network, and sync to the server when the network comes back, where the newest edit wins per habit and day.

**Architecture:** A local-first layer sits in front of the existing backend, behind the same `HabitStore` interface. IndexedDB holds a snapshot of server rows per user, an outbox of logging changes, and photo blobs. A sync engine sends the outbox one op at a time, runs the conflict check against the server row, and emits events that the screens and a header badge follow.

**Tech Stack:** Next 15 (app router), React 19, TypeScript strict, Tailwind v4 tokens, zustand 5, supabase-js 2 with @supabase/ssr, Vitest 3 (node environment), IndexedDB, `fake-indexeddb` (tests only).

**Spec:** `docs/superpowers/specs/2026-12-18-offline-sync-design.md`

## Global Constraints

- No new runtime dependency. One new devDependency: `fake-indexeddb`, pinned exactly to `6.2.8`.
- No database migration.
- Never connect to the real Supabase project. Browser checks run in demo mode only, with `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=` empty. Never create `.env.local`.
- IndexedDB database `habit-journal-offline`, version 1, stores `snapshots` (key `userId`), `outbox` (auto-increment key `seq`, index `userId`), `photos` (key `path`). The demo store's own database `habit-journal-photos` stays as it is.
- Data requests time out after 10 s, photo uploads after 60 s. Backoff after a network failure: 2 s, 4 s, 8 s … up to 5 min.
- One sender at a time across tabs: Web Lock `habit-journal-sync`.
- The conflict rule (spec section 3): stamp equals `baseStamp` → send. Server row already equals the op's result → treat as sent, no toast. Different stamp newer than `editedAt` → drop the op, keep the server row, conflict toast. Different stamp older than `editedAt` → send. No row but `baseStamp` not null → send.
- UI copy, verbatim:
  - Banner: `Offline — changes save on this phone and sync when you're back online.`
  - Old photo offline: `Photo shows when you're online`
  - Setup offline: `Needs a connection`
  - Conflict toast: `<Habit> · <Mon D>: kept a newer change from another device.` (for example `Gym · Dec 18: kept a newer change from another device.`)
  - Habit deleted toast: `<Habit> was deleted on another device. Its <Mon D> change was dropped.`
  - Photo failed toast: `Photo could not upload`
  - Sign-out dialog: `<N> changes haven't synced yet.` (`1 change hasn't synced yet.` for one), buttons `Sync first` and `Sign out anyway`
  - Session ended: `Sign in again to sync`
  - Sync sheet buttons: `Sync now`, `Retry`, `Discard`
- Tests: Vitest, node environment, files `src/**/*.test.ts`. Write the test first, watch it fail, then make it pass.
- Code style: match the surrounding code — comment density (a short "why" comment on non-obvious lines, a doc comment on exported functions), naming, Tailwind tokens (`text-ink`, `text-ink-soft`, `text-muted`, `bg-surface`, `bg-sunken`, `bg-page`, `border-line`, `border-line-strong`, `bg-accent-tint`, `text-accent-strong`, `text-danger`).
- Commits: the repo's style — sentence case, imperative, names the user-visible change. End each message with the `Co-Authored-By:` line the dispatch gives you.

## File map

| File | Task | Responsibility |
|---|---|---|
| `src/lib/offline/ops.ts` (+ test) | 1 | Op and snapshot types; pure outbox rules: merge, apply pending ops, rebase, conflict decision |
| `src/lib/offline/idb.ts` (+ test) | 2 | IndexedDB wrapper: snapshots, outbox, photos |
| `src/lib/data/types.ts` | 3 | `StoreError` with `code`/`status`; `SyncRemote`, `RemoteStore`; `createExercise(name, id?)` |
| `src/lib/data/photoPath.ts` (+ test) | 3 | The one entry-photo path rule |
| `src/lib/data/supabaseStore.ts` (+ test) | 3 | `getEntry`, `uploadPhotoAt`, `createExercise` with an ID, errors keep their cause |
| `src/lib/data/localStore.ts` | 3 | The same additions for demo mode, with the same error codes |
| `src/lib/supabase/client.ts` (+ `timeout.ts`, test) | 3 | Request timeouts |
| `src/lib/offline/demoRemote.ts` (+ test) | 3 | Demo backend that fails like a server while the browser is offline |
| `src/lib/offline/mutex.ts` (+ test) | 4 | One outbox writer at a time inside a tab |
| `src/lib/offline/sync.ts` (+ test) | 4 | The sync engine |
| `src/lib/offline/fakeRemote.ts` | 4 | In-memory `RemoteStore` for the engine and store tests |
| `src/lib/offline/offlineStore.ts` (+ test) | 5 | The `HabitStore` the app uses |
| `src/lib/data/index.ts`, `src/lib/seed.ts` | 5 | Wiring |
| `src/lib/pwa/offlineGate.ts` (+ test), `src/app/page.tsx` | 6 | Startup from the phone's copy |
| `src/lib/hooks/useHabitData.ts`, `src/components/HabitTracker.tsx` (one line) | 6 | Show the snapshot first, follow engine events |
| `src/components/entries/EntryPhoto.tsx` | 6 | Offline photo box, no cached failures |
| `src/lib/dates.ts` (+ test), `src/lib/offline/describe.ts` (+ test) | 7 | "Dec 18" and the sheet/toast texts |
| `src/lib/offline/syncStatus.ts`, `src/lib/hooks/useSync.ts` | 7 | Badge state and toasts |
| `src/components/sync/SyncBadge.tsx`, `SyncSheet.tsx`, `SignOutDialog.tsx` | 7 | The sync UI |
| `src/components/ui/icons.tsx`, `src/components/calendar/CalendarHeader.tsx`, `src/components/HabitTracker.tsx`, `src/components/habits/HabitManager.tsx`, `src/components/lifts/LiftsView.tsx` | 7 | Badge slot, banner, sign-out guard, setup greyed out |
| `src/lib/pwa/swHarness.ts`, `swBehaviour.test.ts`, `swSource.ts`, `updates.ts` (+ test), `src/components/pwa/ServiceWorkerSetup.tsx` | 8 | Piece-2 carry-overs |
| `README.md` | 9 | Offline logging and the badge |

---

### Task 1: The outbox rules (`ops.ts`)

Pure functions and types. No IndexedDB, no network, no React.

**Files:**
- Create: `src/lib/offline/ops.ts`
- Test: `src/lib/offline/ops.test.ts`

**Interfaces:**
- Consumes: `normalizeEntry`, `entryPhotoPaths` (`src/lib/data/normalize.ts`); types `EntryDraft`, `Exercise`, `Habit`, `HabitEntry`, `Subtask` (`src/lib/data/types.ts`); `ISODate` (`src/lib/dates.ts`).
- Produces (later tasks import these exact names):
  - types `EntryPutOp`, `EntryDeleteOp`, `ExerciseCreateOp`, `PhotoUploadOp`, `PhotoRemoveOp`, `EntryOp`, `Op`, `StoredOp` (`Op & { seq: number }`), `Snapshot`, `View`, `OutboxChange` (`{ remove: number[]; add: Op[] }`), `Decision` (`"send" | "already" | "keepServer"`)
  - `entryKey(habitId: string, date: ISODate): string` → `"habitId|date"`
  - `isEntryOp(op: Op): op is EntryOp`
  - `photoKey(path: string): string | null`
  - `draftPaths(draft: EntryDraft): string[]`
  - `entryFromDraft(draft: EntryDraft, previous: HabitEntry | undefined, userId: string, editedAt: string): HabitEntry`
  - `applyPending(snapshot: View, ops: StoredOp[]): View`
  - `mergeEntryOp(queue: StoredOp[], next: EntryOp, inFlight: number | null): OutboxChange`
  - `rebaseAfterWrite(queue: StoredOp[], key: string, stamp: string | null, sentSeq: number): StoredOp[]`
  - `rewriteExerciseId(queue: StoredOp[], from: string, to: string): StoredOp[]`
  - `sameContent(row: HabitEntry, draft: EntryDraft): boolean`
  - `stampMs(stamp: string): number`
  - `decideEntryOp(op: EntryOp, server: HabitEntry | null): Decision`
  - `orphanedPhotos(draft: EntryDraft, kept: HabitEntry | null, before: HabitEntry | undefined): string[]`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/offline/ops.test.ts`:

```ts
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
  const { seq: _seq, ...rest } = op;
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
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx vitest run src/lib/offline/ops.test.ts`
Expected: FAIL — `Cannot find module './ops'` (or "Failed to resolve import").

- [ ] **Step 3: Write `ops.ts`**

Create `src/lib/offline/ops.ts`:

```ts
import { entryPhotoPaths, normalizeEntry } from "@/lib/data/normalize";
import type { EntryDraft, Exercise, Habit, HabitEntry, Subtask } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";

/**
 * The outbox: logging changes made on this phone that wait for the server,
 * and the rules for how they queue, show and sync. Everything here is pure,
 * so the rules are tested without IndexedDB or a network.
 */

type OpBase = {
  userId: string;
  /** When the op was queued. */
  createdAt: string;
  /** A failed op left the queue: it waits for Retry or Discard in the sync sheet. */
  status: "queued" | "failed";
  /** Why a failed op failed, for the sync sheet. */
  error?: string;
};

export type EntryPutOp = OpBase & {
  type: "entry.put";
  key: string;
  draft: EntryDraft;
  /** When you made the edit, by the phone clock. */
  editedAt: string;
  /** The server row's updated_at when you made the edit; null when the server had no row. */
  baseStamp: string | null;
};

export type EntryDeleteOp = OpBase & {
  type: "entry.delete";
  key: string;
  habitId: string;
  date: ISODate;
  editedAt: string;
  baseStamp: string | null;
};

export type ExerciseCreateOp = OpBase & { type: "exercise.create"; id: string; name: string };
export type PhotoUploadOp = OpBase & { type: "photo.upload"; path: string; contentType: string };
export type PhotoRemoveOp = OpBase & { type: "photo.remove"; path: string };

export type EntryOp = EntryPutOp | EntryDeleteOp;
export type Op = EntryOp | ExerciseCreateOp | PhotoUploadOp | PhotoRemoveOp;
/** An op as the outbox holds it: `seq` is its place in the queue. */
export type StoredOp = Op & { seq: number };

/** The server's rows for one user, as last read. Pending ops never go in here. */
export type Snapshot = {
  userId: string;
  habits: Habit[];
  subtasks: Subtask[];
  exercises: Exercise[];
  entries: HabitEntry[];
  /** An exercise made on this phone that the server already had: phone id → server id. */
  exerciseAliases: Record<string, string>;
  savedAt: string;
};

/** What the screens show: the snapshot with the pending ops over it. */
export type View = Pick<Snapshot, "habits" | "subtasks" | "exercises" | "entries">;

/** How the outbox changes: ops to delete by seq, and ops to append. */
export type OutboxChange = { remove: number[]; add: Op[] };

export type Decision = "send" | "already" | "keepServer";

export const entryKey = (habitId: string, date: ISODate) => `${habitId}|${date}`;

export function isEntryOp(op: Op): op is EntryOp {
  return op.type === "entry.put" || op.type === "entry.delete";
}

/**
 * The habit and day an entry photo belongs to, read from its path
 * (userId/habitId/YYYY-MM-DD-uuid.ext). Null for habit and subtask icons.
 */
export function photoKey(path: string): string | null {
  const [, folder, file] = path.split("/");
  const date = file?.slice(0, 10) ?? "";
  if (!folder || folder === "habits" || folder === "subtasks") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || file[10] !== "-") return null;
  return entryKey(folder, date);
}

/** Every photo a draft names. */
export function draftPaths(draft: EntryDraft): string[] {
  return [...draft.photo_paths, ...Object.values(draft.subtask_photos)];
}

/** The entry a draft makes, on top of the row it replaces. */
export function entryFromDraft(
  draft: EntryDraft,
  previous: HabitEntry | undefined,
  userId: string,
  editedAt: string,
): HabitEntry {
  return normalizeEntry({
    id: previous?.id ?? `pending-${entryKey(draft.habit_id, draft.date)}`,
    user_id: userId,
    created_at: previous?.created_at ?? editedAt,
    updated_at: editedAt,
    ...draft,
  });
}

/** The snapshot with every op over it, in queue order. Failed ops show too, until discarded. */
export function applyPending(snapshot: View, ops: StoredOp[]): View {
  const entries = new Map(snapshot.entries.map((e) => [entryKey(e.habit_id, e.date), e]));
  const exercises = [...snapshot.exercises];
  for (const op of [...ops].sort((a, b) => a.seq - b.seq)) {
    if (op.type === "entry.put") {
      entries.set(op.key, entryFromDraft(op.draft, entries.get(op.key), op.userId, op.editedAt));
    } else if (op.type === "entry.delete") {
      entries.delete(op.key);
    } else if (op.type === "exercise.create" && !exercises.some((e) => e.id === op.id)) {
      exercises.push({ id: op.id, user_id: op.userId, name: op.name, created_at: op.createdAt, updated_at: op.createdAt });
    }
  }
  return {
    habits: snapshot.habits,
    subtasks: snapshot.subtasks,
    exercises: exercises.sort((a, b) => a.name.localeCompare(b.name)),
    entries: [...entries.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/**
 * How a new entry op joins the queue. A queued op for the same key that is
 * not in flight gives way: the new op goes to the end of the queue, after
 * any photo upload it names, and keeps the old op's baseStamp, because that
 * is the server row the edits started from. A put then a delete of a row the
 * server never had cancels both, unless an op for that key is in flight.
 */
export function mergeEntryOp(queue: StoredOp[], next: EntryOp, inFlight: number | null): OutboxChange {
  const sameKey = queue.filter((op): op is StoredOp & EntryOp => isEntryOp(op) && op.key === next.key);
  const previous = [...sameKey].reverse().find((op) => op.status === "queued" && op.seq !== inFlight);
  if (!previous) return { remove: [], add: [next] };
  const keyInFlight = sameKey.some((op) => op.seq === inFlight);
  if (next.type === "entry.delete" && previous.type === "entry.put" && previous.baseStamp === null && !keyInFlight) {
    return { remove: [previous.seq], add: [] };
  }
  return { remove: [previous.seq], add: [{ ...next, baseStamp: previous.baseStamp }] };
}

/**
 * After the op numbered `sentSeq` wrote `key` and the server returned
 * `stamp`, the later queued ops for that key start from it. Without this,
 * your own second tap would look older than your first tap's stamp.
 */
export function rebaseAfterWrite(queue: StoredOp[], key: string, stamp: string | null, sentSeq: number): StoredOp[] {
  return queue
    .filter((op) => isEntryOp(op) && op.key === key && op.seq > sentSeq && op.status === "queued")
    .map((op) => ({ ...op, baseStamp: stamp }) as StoredOp);
}

/** The server already had this exercise under another id: point queued workouts at it. */
export function rewriteExerciseId(queue: StoredOp[], from: string, to: string): StoredOp[] {
  const changed: StoredOp[] = [];
  for (const op of queue) {
    if (op.type !== "entry.put" || !op.draft.workout.some((b) => b.exercise_id === from)) continue;
    const workout = op.draft.workout.map((b) => (b.exercise_id === from ? { ...b, exercise_id: to } : b));
    changed.push({ ...op, draft: { ...op.draft, workout } });
  }
  return changed;
}

const CONTENT = ["completed", "completed_subtasks", "note", "photo_paths", "subtask_photos", "amount", "workout"] as const;

/** JSON with object keys sorted, so two equal objects always print the same. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(record[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Whether the server row already says what the draft says. */
export function sameContent(row: HabitEntry, draft: EntryDraft): boolean {
  const server = normalizeEntry(row);
  const edit = entryFromDraft(draft, undefined, row.user_id, row.updated_at);
  return CONTENT.every((field) => stable(server[field]) === stable(edit[field]));
}

/** Milliseconds for a stamp. Postgres writes microseconds, which not every Date parser reads. */
export function stampMs(stamp: string): number {
  return Date.parse(stamp.replace(/(\.\d{3})\d+/, "$1"));
}

/**
 * The conflict rule: the newest edit wins per habit and day. The server row
 * stays when another device wrote it after this edit was made.
 */
export function decideEntryOp(op: EntryOp, server: HabitEntry | null): Decision {
  const stamp = server?.updated_at ?? null;
  if (stamp === op.baseStamp) return "send";
  const landed = op.type === "entry.put" ? server !== null && sameContent(server, op.draft) : server === null;
  if (landed) return "already";
  // Another device deleted the row; Postgres keeps no time for that, so the edit wins.
  if (server === null) return "send";
  return stampMs(server.updated_at) > stampMs(op.editedAt) ? "keepServer" : "send";
}

/** Photos a dropped edit named that neither the kept row nor the row it started from name. */
export function orphanedPhotos(draft: EntryDraft, kept: HabitEntry | null, before: HabitEntry | undefined): string[] {
  const keep = new Set([...(kept ? entryPhotoPaths(kept) : []), ...(before ? entryPhotoPaths(before) : [])]);
  return draftPaths(draft).filter((path) => !keep.has(path));
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx vitest run src/lib/offline/ops.test.ts`
Expected: PASS, every test in the file.

Then: `npx tsc --noEmit` → exit 0, and `npm run lint` → no warnings.

- [ ] **Step 5: Commit**

```bash
git add src/lib/offline/ops.ts src/lib/offline/ops.test.ts
git commit -m "Add the outbox rules for offline changes

<Co-Authored-By line from the dispatch>"
```

---

### Task 2: The phone's storage (`idb.ts`)

**Files:**
- Modify: `package.json`, `package-lock.json` (devDependency)
- Create: `src/lib/offline/idb.ts`
- Test: `src/lib/offline/idb.test.ts`

**Interfaces:**
- Consumes: `Op`, `StoredOp`, `Snapshot` from `./ops` (Task 1); `StoreError` from `@/lib/data/types`.
- Produces:
  - `type StoredPhoto = { blob: Blob; contentType: string }`
  - `type OutboxEdit = { remove?: number[]; put?: StoredOp[]; add?: Op[] }`
  - `type OfflineDb` with `getSnapshot(userId): Promise<Snapshot | null>`, `updateSnapshot(userId, change: (current: Snapshot) => Snapshot): Promise<Snapshot>`, `deleteSnapshot(userId): Promise<void>`, `listOps(userId): Promise<StoredOp[]>` (queue order), `changeOps(edit: OutboxEdit): Promise<number[]>` (seqs of the added ops, in order), `putPhoto(path, blob, contentType): Promise<void>`, `getPhoto(path): Promise<StoredPhoto | null>`, `deletePhoto(path): Promise<void>`
  - `emptySnapshot(userId: string): Snapshot`
  - `createOfflineDb(factory?: () => IDBFactory): OfflineDb` (default: the browser's `indexedDB`, opened on first use, never at import)

- [ ] **Step 1: Add the test dependency**

Run: `npm install --save-dev --save-exact fake-indexeddb@6.2.8`
Expected: `package.json` gains `"fake-indexeddb": "6.2.8"` under devDependencies.

- [ ] **Step 2: Write the failing tests**

Create `src/lib/offline/idb.test.ts`:

```ts
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import type { Habit } from "@/lib/data/types";
import { createOfflineDb, emptySnapshot, type OfflineDb } from "./idb";
import type { Op } from "./ops";

let factory: IDBFactory;
let db: OfflineDb;

beforeEach(() => {
  // A fresh in-memory IndexedDB per test.
  factory = new IDBFactory();
  db = createOfflineDb(() => factory);
});

const habit = (id: string) => ({ id, name: id }) as Habit;

function tick(userId: string, key: string): Op {
  return {
    type: "entry.put",
    key,
    draft: { habit_id: key, date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [] },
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
```

- [ ] **Step 3: Run the tests and watch them fail**

Run: `npx vitest run src/lib/offline/idb.test.ts`
Expected: FAIL — `Cannot find module './idb'`.

- [ ] **Step 4: Write `idb.ts`**

Create `src/lib/offline/idb.ts`:

```ts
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
    entries: [],
    exerciseAliases: {},
    savedAt: new Date(0).toISOString(),
  };
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new StoreError("This phone's offline storage stopped a write."));
  });
}

/** `factory` is the browser's IndexedDB by default; tests pass an in-memory one. */
export function createOfflineDb(factory: () => IDBFactory = () => indexedDB): OfflineDb {
  let opening: Promise<IDBDatabase> | null = null;

  const open = () =>
    (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore(SNAPSHOTS, { keyPath: "userId" });
        db.createObjectStore(OUTBOX, { keyPath: "seq", autoIncrement: true }).createIndex("userId", "userId");
        db.createObjectStore(PHOTOS, { keyPath: "path" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        // Private browsing can refuse storage. The next call tries again.
        opening = null;
        reject(new StoreError("This phone's offline storage is unavailable."));
      };
    }));

  const begin = async (name: string, mode: IDBTransactionMode) => {
    const tx = (await open()).transaction(name, mode);
    return { tx, store: tx.objectStore(name) };
  };

  return {
    async getSnapshot(userId) {
      const { store } = await begin(SNAPSHOTS, "readonly");
      const found = (await result(store.get(userId))) as Snapshot | undefined;
      // Fill fields a snapshot saved by an older build may lack.
      return found ? { ...emptySnapshot(userId), ...found } : null;
    },

    async updateSnapshot(userId, change) {
      const { tx, store } = await begin(SNAPSHOTS, "readwrite");
      let next = emptySnapshot(userId);
      const request = store.get(userId);
      request.onsuccess = () => {
        const current = request.result as Snapshot | undefined;
        next = change(current ? { ...emptySnapshot(userId), ...current } : emptySnapshot(userId));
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
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `npx vitest run src/lib/offline/idb.test.ts`
Expected: PASS. Then `npx tsc --noEmit` and `npm run lint` are clean.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/offline/idb.ts src/lib/offline/idb.test.ts
git commit -m "Keep a copy of the journal and an outbox on the phone

<Co-Authored-By line from the dispatch>"
```

---
### Task 3: The backends learn what the sync engine needs

`StoreError` keeps the cause, both stores get `getEntry`, `uploadPhotoAt` and `createExercise(name, id?)`, every Supabase request gets a timeout, and demo mode gets a backend that fails like a server while the browser is offline.

**Files:**
- Modify: `src/lib/data/types.ts`
- Create: `src/lib/data/photoPath.ts`, test `src/lib/data/photoPath.test.ts`
- Modify: `src/lib/data/supabaseStore.ts`; create test `src/lib/data/supabaseStore.test.ts`
- Modify: `src/lib/data/localStore.ts`, `src/lib/data/localStore.test.ts`
- Create: `src/lib/supabase/timeout.ts`, test `src/lib/supabase/timeout.test.ts`; modify `src/lib/supabase/client.ts`
- Create: `src/lib/offline/demoRemote.ts`, test `src/lib/offline/demoRemote.test.ts`

**Interfaces:**
- Consumes: `isNetworkError` from `@/lib/pwa/offlineGate`; `normalizeEntry` from `./normalize`.
- Produces:
  - `class StoreError extends Error { readonly code?: string; readonly status?: number; constructor(message: string, options?: { code?: string; status?: number; cause?: unknown }) }` — `status` 0 means the request never reached the server.
  - `interface SyncRemote { getEntry(habitId: string, date: ISODate): Promise<HabitEntry | null>; upsertEntry(draft: EntryDraft): Promise<HabitEntry>; deleteEntry(habitId: string, date: ISODate): Promise<void>; createExercise(name: string, id?: string): Promise<Exercise>; uploadPhotoAt(path: string, file: Blob, contentType: string): Promise<void>; removePhoto(path: string): Promise<void> }`
  - `type RemoteStore = HabitStore & SyncRemote`; `HabitStore.createExercise(name: string, id?: string)`
  - `photoPath(userId: string, habitId: string, date: ISODate, fileName: string, id?: string): string`
  - `supabaseStore: RemoteStore`, `localStore: RemoteStore`
  - `DATA_TIMEOUT_MS = 10_000`, `UPLOAD_TIMEOUT_MS = 60_000`, `timeoutFor(input: RequestInfo | URL, init?: RequestInit): number`, `withTimeout(fetchImpl: typeof fetch): typeof fetch`
  - `demoRemote(local: RemoteStore, online?: () => boolean): RemoteStore`
  - Error contract the engine relies on: a request that never reached the server → `StoreError` with `status: 0` (or a raw `TypeError`/`AuthRetryableFetchError`); signed out → `status: 401`; foreign key → `code: "23503"`.

- [ ] **Step 1: Change the types**

In `src/lib/data/types.ts`, replace the `createExercise` line of `HabitStore` and its comment with:

```ts
  /**
   * Returns the existing row when the name clashes (case and outer spaces
   * ignored). `id` is the ID a phone chose offline, so a retry finds its own row.
   */
  createExercise(name: string, id?: string): Promise<Exercise>;
```

Replace `export class StoreError extends Error {}` with:

```ts
/** What the sync engine needs from a backend. */
export interface SyncRemote {
  /** One entry, or null when the server has no row for that habit and day. */
  getEntry(habitId: string, date: ISODate): Promise<HabitEntry | null>;
  upsertEntry(draft: EntryDraft): Promise<HabitEntry>;
  deleteEntry(habitId: string, date: ISODate): Promise<void>;
  createExercise(name: string, id?: string): Promise<Exercise>;
  /** Uploads to a path chosen in advance. A file already there counts as done: the op may be a retry. */
  uploadPhotoAt(path: string, file: Blob, contentType: string): Promise<void>;
  removePhoto(path: string): Promise<void>;
}

/** A backend: what the app calls, and what the sync engine calls. */
export type RemoteStore = HabitStore & SyncRemote;

export class StoreError extends Error {
  /** The Postgres error code, e.g. "23503" for a foreign key. */
  readonly code?: string;
  /** The HTTP status; 0 when the request never reached the server. */
  readonly status?: number;

  constructor(message: string, options: { code?: string; status?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.code = options.code;
    this.status = options.status;
  }
}
```

- [ ] **Step 2: Write the failing tests for `photoPath`**

Create `src/lib/data/photoPath.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { photoKey } from "@/lib/offline/ops";
import { photoPath } from "./photoPath";

describe("photoPath", () => {
  it("files a photo under its user, habit and day, with the file's extension", () => {
    expect(photoPath("user-1", "habit-gym", "2026-12-18", "IMG_0042.HEIC", "abc")).toBe("user-1/habit-gym/2026-12-18-abc.heic");
  });

  it("falls back to jpg when the name has no usable extension", () => {
    expect(photoPath("u", "h", "2026-12-18", "photo", "abc")).toBe("u/h/2026-12-18-abc.jpg");
    expect(photoPath("u", "h", "2026-12-18", ".hidden", "abc")).toBe("u/h/2026-12-18-abc.jpg");
    expect(photoPath("u", "h", "2026-12-18", "a.!!", "abc")).toBe("u/h/2026-12-18-abc.jpg");
  });

  it("makes a new id each time when none is given", () => {
    expect(photoPath("u", "h", "2026-12-18", "a.jpg")).not.toBe(photoPath("u", "h", "2026-12-18", "a.jpg"));
  });

  it("gives a path the offline layer can read the habit and day from", () => {
    expect(photoKey(photoPath("u", "habit-gym", "2026-12-18", "a.png"))).toBe("habit-gym|2026-12-18");
  });
});
```

Run: `npx vitest run src/lib/data/photoPath.test.ts` → FAIL (`Cannot find module './photoPath'`).

- [ ] **Step 3: Write `photoPath.ts`**

```ts
import type { ISODate } from "@/lib/dates";

/**
 * Where an entry photo lives in storage: userId/habitId/date-uuid.ext. Both
 * stores and the offline layer build paths here, so the path a phone picks
 * with no network is the path the server keeps.
 */
export function photoPath(
  userId: string,
  habitId: string,
  date: ISODate,
  fileName: string,
  id: string = crypto.randomUUID(),
): string {
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return `${userId}/${habitId}/${date}-${id}.${ext || "jpg"}`;
}
```

Run the test again → PASS.

- [ ] **Step 4: Write the failing tests for the request timeout**

Create `src/lib/supabase/timeout.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DATA_TIMEOUT_MS, UPLOAD_TIMEOUT_MS, timeoutFor, withTimeout } from "./timeout";

/** A fetch that never answers, and fails only when its signal aborts. */
const hanging = vi.fn(
  (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }),
);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("timeoutFor", () => {
  it("gives data requests 10 s and photo uploads 60 s", () => {
    expect(timeoutFor("https://db.test/rest/v1/habit_entries?select=*")).toBe(DATA_TIMEOUT_MS);
    expect(timeoutFor("https://db.test/storage/v1/object/habit-photos/u/h/a.jpg", { method: "POST" })).toBe(UPLOAD_TIMEOUT_MS);
    expect(timeoutFor(new URL("https://db.test/storage/v1/object/habit-photos/u/h/a.jpg"))).toBe(DATA_TIMEOUT_MS);
  });
});

describe("withTimeout", () => {
  it("gives up on a data request after 10 s with a TimeoutError", async () => {
    const request = withTimeout(hanging)("https://db.test/rest/v1/habits");
    const outcome = expect(request).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS);
    await outcome;
  });

  it("lets an upload run past 10 s", async () => {
    const request = withTimeout(hanging)("https://db.test/storage/v1/object/habit-photos/a.jpg", { method: "POST" });
    let settled = false;
    request.catch(() => (settled = true));
    await vi.advanceTimersByTimeAsync(DATA_TIMEOUT_MS + 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS);
    expect(settled).toBe(true);
  });

  it("still stops when the caller aborts", async () => {
    const caller = new AbortController();
    const request = withTimeout(hanging)("https://db.test/rest/v1/habits", { signal: caller.signal });
    const outcome = expect(request).rejects.toBeDefined();
    caller.abort();
    await outcome;
  });

  it("passes an answer through and clears its timer", async () => {
    const answer = new Response("ok");
    const request = withTimeout(async () => answer)("https://db.test/rest/v1/habits");
    expect(await request).toBe(answer);
    expect(vi.getTimerCount()).toBe(0);
  });
});
```

Run: `npx vitest run src/lib/supabase/timeout.test.ts` → FAIL (`Cannot find module './timeout'`).

- [ ] **Step 5: Write `timeout.ts` and use it in the client**

Create `src/lib/supabase/timeout.ts`:

```ts
/**
 * Every Supabase request gets a deadline, so a weak signal fails fast and
 * the offline layer answers from the phone's copy instead of waiting.
 */

export const DATA_TIMEOUT_MS = 10_000;
/** Uploads carry a photo: give them longer on a slow link. */
export const UPLOAD_TIMEOUT_MS = 60_000;

export function timeoutFor(input: RequestInfo | URL, init?: RequestInit): number {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
  return method !== "GET" && url.includes("/storage/v1/object/") ? UPLOAD_TIMEOUT_MS : DATA_TIMEOUT_MS;
}

export function withTimeout(fetchImpl: typeof fetch): typeof fetch {
  return (input, init) => {
    const controller = new AbortController();
    const outer = init?.signal;
    const forward = () => controller.abort(outer?.reason);
    if (outer?.aborted) forward();
    else outer?.addEventListener("abort", forward, { once: true });
    const timer = setTimeout(
      () => controller.abort(new DOMException("The request timed out.", "TimeoutError")),
      timeoutFor(input, init),
    );
    return fetchImpl(input, { ...init, signal: controller.signal }).finally(() => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", forward);
    });
  };
}
```

In `src/lib/supabase/client.ts`, add `import { withTimeout } from "./timeout";` and change the client line to:

```ts
  if (!cached) {
    cached = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { fetch: withTimeout((input, init) => fetch(input, init)) },
    });
  }
```

Run the timeout test → PASS.

- [ ] **Step 6: Write the failing tests for the Supabase additions**

Create `src/lib/data/supabaseStore.test.ts`:

```ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreError } from "./types";

// A real supabase-js client on a fake network: the tests check the requests
// the store sends and how it reads each answer, with no server.
const net = vi.hoisted(() => ({ client: null as unknown as SupabaseClient }));
vi.mock("@/lib/supabase/client", () => ({ supabaseClient: () => net.client, isSupabaseConfigured: true }));

import { supabaseStore } from "./supabaseStore";

type Call = { method: string; url: URL; body: unknown };
const calls: Call[] = [];
let answer: (call: Call) => Response | Promise<Response>;

const USER = { id: "11111111-2222-4333-8444-555555555555", email: "ana@example.com" };
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const userReply = () =>
  json({ ...USER, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** An unsigned JWT that expires in an hour. The client only decodes it. */
function accessToken() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: USER.id, exp, aud: "authenticated", role: "authenticated" })}.sig`;
}

function newClient() {
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    const call = { method: (init?.method ?? "GET").toUpperCase(), url, body };
    calls.push(call);
    return answer(call);
  };
  return createClient("http://db.test", "anon-key", {
    global: { fetch: fakeFetch as typeof fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const ENTRY = {
  id: "row-1",
  user_id: USER.id,
  habit_id: "habit-gym",
  date: "2026-12-18",
  completed: true,
  completed_subtasks: [],
  note: null,
  photo_paths: [],
  subtask_photos: {},
  amount: null,
  workout: [],
  created_at: "2026-12-18T08:00:00+00:00",
  updated_at: "2026-12-18T10:00:05.123456+00:00",
};
const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [] };

beforeEach(async () => {
  answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([]));
  net.client = newClient();
  await net.client.auth.setSession({ access_token: accessToken(), refresh_token: "refresh" });
  calls.length = 0;
});

describe("getEntry", () => {
  it("asks for one habit and day and returns the row", async () => {
    answer = () => json([ENTRY]);
    expect(await supabaseStore.getEntry("habit-gym", "2026-12-18")).toMatchObject({ id: "row-1", updated_at: ENTRY.updated_at });
    const { url } = calls[0];
    expect(url.pathname).toBe("/rest/v1/habit_entries");
    expect(url.searchParams.get("habit_id")).toBe("eq.habit-gym");
    expect(url.searchParams.get("date")).toBe("eq.2026-12-18");
  });

  it("returns null when the server has no row", async () => {
    answer = () => json([]);
    expect(await supabaseStore.getEntry("habit-gym", "2026-12-18")).toBeNull();
  });
});

describe("createExercise with the phone's id", () => {
  it("inserts the row under that id", async () => {
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ id: "ex-phone", user_id: USER.id, name: "Bench press", created_at: "x", updated_at: "x" }, 201);
      return json([]);
    };
    const exercise = await supabaseStore.createExercise("Bench press", "ex-phone");
    expect(exercise.id).toBe("ex-phone");
    const insert = calls.find((c) => c.method === "POST" && c.url.pathname === "/rest/v1/exercises");
    expect(insert?.body).toMatchObject({ id: "ex-phone", name: "Bench press", user_id: USER.id });
  });

  it("returns the server's twin when another device added the name first", async () => {
    let lists = 0;
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
      lists += 1;
      return json(lists === 1 ? [] : [{ id: "ex-server", user_id: USER.id, name: "bench press", created_at: "x", updated_at: "x" }]);
    };
    expect((await supabaseStore.createExercise("Bench press", "ex-phone")).id).toBe("ex-server");
  });
});

describe("uploadPhotoAt", () => {
  const path = `${USER.id}/habit-gym/2026-12-18-abc.jpg`;

  it("uploads to the given path", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json({ Key: `habit-photos/${path}` }));
    await supabaseStore.uploadPhotoAt(path, new Blob(["x"], { type: "image/jpeg" }), "image/jpeg");
    expect(calls.some((c) => c.method === "POST" && c.url.pathname === `/storage/v1/object/habit-photos/${path}`)).toBe(true);
  });

  it("counts a file already at the path as uploaded: the first try's answer was lost", async () => {
    answer = () => json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400);
    await expect(supabaseStore.uploadPhotoAt(path, new Blob(["x"]), "image/jpeg")).resolves.toBeUndefined();
  });

  it("throws any other refusal with its status", async () => {
    answer = () => json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, 403);
    await expect(supabaseStore.uploadPhotoAt(path, new Blob(["x"]), "image/jpeg")).rejects.toMatchObject({ status: 403 });
  });
});

describe("errors keep their cause", () => {
  it("passes on the Postgres code and the HTTP status", async () => {
    answer = (call) =>
      call.url.pathname === "/auth/v1/user"
        ? userReply()
        : json({ code: "23503", message: "insert or update on table violates foreign key constraint", details: "", hint: "" }, 409);
    const error = await supabaseStore.upsertEntry(DRAFT).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StoreError);
    expect(error).toMatchObject({ code: "23503", status: 409 });
  });

  it("gives status 0 when the request never reached the server", async () => {
    answer = () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(supabaseStore.listHabits()).rejects.toMatchObject({ status: 0 });
    await expect(supabaseStore.upsertEntry(DRAFT)).rejects.toMatchObject({ status: 0 });
  });

  it("gives status 401 when nobody is signed in", async () => {
    net.client = newClient();
    await expect(supabaseStore.upsertEntry(DRAFT)).rejects.toMatchObject({ status: 401 });
  });
});
```

Run: `npx vitest run src/lib/data/supabaseStore.test.ts` → FAIL (`supabaseStore.getEntry is not a function`, and the error tests fail on missing `code`/`status`).

If supabase-js answers differ in a detail from what these fakes send (for example the shape of a storage error), keep each test's intent and change the fake reply to what the real client reads. Do not weaken what the test checks.

- [ ] **Step 7: Change `supabaseStore.ts`**

Add `import { isNetworkError } from "@/lib/pwa/offlineGate";` and `import { photoPath } from "./photoPath";`. Change the type annotation to `export const supabaseStore: RemoteStore = {` and import `RemoteStore` with the other types.

Replace `fail` and `requireUserId` with:

```ts
type ApiError = { message?: string; code?: unknown; status?: number; name?: string } | null;

// What a request that never reached the server says, in each browser and in supabase-js.
const UNREACHED = /Failed to fetch|NetworkError|Load failed|AbortError|TimeoutError/;

function fail(message: string, error: ApiError, status?: number): never {
  const code = typeof error?.code === "string" && error.code ? error.code : undefined;
  let httpStatus = status ?? error?.status;
  // storage-js reports a request that never got an answer as StorageUnknownError.
  if (error?.name === "StorageUnknownError" || (!httpStatus && UNREACHED.test(error?.message ?? ""))) httpStatus = 0;
  throw new StoreError(error?.message ? `${message}: ${error.message}` : message, {
    code,
    status: httpStatus,
    cause: error,
  });
}

async function requireUserId(): Promise<string> {
  const { data, error } = await supabaseClient().auth.getUser();
  // No answer is not "signed out": the sync engine waits and tries again.
  if (error && isNetworkError(error)) throw new StoreError("You're offline.", { status: 0, cause: error });
  if (!data.user) throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
  return data.user.id;
}
```

In **every** method that reads `{ data, error }` or `{ error }` from a PostgREST query (`listHabits`, `createHabit`, `renameHabit`, `recolorHabit`, `setHabitImage`, `updateHabitSettings`, `listSubtasks`, `createSubtask`, `renameSubtask`, `setSubtaskImage`, `deleteSubtask`, `deleteHabit`, `listEntries`, `listAllEntries`, `upsertEntry`, `deleteEntry`, `listExercises`, `createExercise`, `renameExercise`), also read `status` and pass it as the third argument. For example:

```ts
  async listHabits() {
    const { data, error, status } = await supabaseClient()
      .from("habits")
      .select("*")
      .eq("is_active", true)
      .order("position", { ascending: true });
    if (error) fail("Could not load habits", error, status);
    return ((data ?? []) as Habit[]).map(normalizeHabit);
  },
```

In `reorderHabits`, pass `failed.status`. Auth calls (`signIn`, `signUp`, `signOut`) keep `fail(message, error)`: their errors carry their own `status`.

Add `getEntry` after `listAllEntries`:

```ts
  async getEntry(habitId, date) {
    const { data, error, status } = await supabaseClient()
      .from("habit_entries")
      .select("*")
      .eq("habit_id", habitId)
      .eq("date", date)
      .maybeSingle();
    if (error) fail("Could not read the entry", error, status);
    return data ? normalizeEntry(data as HabitEntry) : null;
  },
```

Replace `createExercise` with:

```ts
  async createExercise(name, id) {
    const userId = await requireUserId();
    const clean = name.trim();
    const match = (rows: Exercise[]) =>
      rows.find((e) => exerciseKey(e.name) === exerciseKey(clean));
    const existing = match(await this.listExercises());
    if (existing) return existing;
    const { data, error, status } = await supabaseClient()
      .from("exercises")
      .insert({ user_id: userId, name: clean, ...(id ? { id } : {}) })
      .select()
      .single();
    // 23505 is a unique index: another tab or device added the same name, or
    // a retry finds its own row (same id) since the read.
    if (error?.code === "23505") {
      const twin = match(await this.listExercises());
      if (twin) return twin;
    }
    if (error || !data) fail("Could not add the exercise", error, status);
    return data as Exercise;
  },
```

Replace `uploadPhoto` with these two methods:

```ts
  async uploadPhoto(file, habitId, date) {
    const path = photoPath(await requireUserId(), habitId, date, file.name);
    await this.uploadPhotoAt(path, file, file.type);
    return path;
  },

  async uploadPhotoAt(path, file, contentType) {
    const { error } = await supabaseClient()
      .storage.from(BUCKET)
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType });
    if (!error) return;
    // A retry of an upload whose answer was lost finds its own file there.
    const statusCode = String((error as { statusCode?: unknown }).statusCode ?? "");
    if (statusCode === "409" || /already exists/i.test(error.message)) return;
    fail("Photo upload failed", error);
  },
```

Keep `uploadIcon` as it is. `removePhoto` keeps `fail(..., error)`: storage errors carry their own `status`.

Run: `npx vitest run src/lib/data/supabaseStore.test.ts` → PASS.

- [ ] **Step 8: Change `localStore.ts` and its tests**

Add to `src/lib/data/localStore.test.ts`:

```ts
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
  };

  it("reads one entry, or null", async () => {
    const habit = await localStore.createHabit("Gym", "#e11d48");
    expect(await localStore.getEntry(habit.id, "2026-12-18")).toBeNull();
    const saved = await localStore.upsertEntry({ ...draft, habit_id: habit.id });
    expect(await localStore.getEntry(habit.id, "2026-12-18")).toEqual(saved);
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
});
```

Run: `npx vitest run src/lib/data/localStore.test.ts` → the four new tests FAIL.

In `src/lib/data/localStore.ts`:
- type the store as `export const localStore: RemoteStore = {` (import `RemoteStore`), and import `photoPath` from `./photoPath`;
- `currentUserId()` throws `new StoreError("You are signed out. Sign in again to continue.", { status: 401 })`;
- in `upsertEntry`, the missing habit throws `new StoreError("That habit no longer exists.", { code: "23503" })`;
- `readAsDataUrl(file: File)` becomes `readAsDataUrl(file: Blob)`;
- add after `listAllEntries`:

```ts
  async getEntry(habitId, date) {
    const userId = currentUserId();
    const found = read().entries.find(
      (e) => e.user_id === userId && e.habit_id === habitId && e.date === date,
    );
    return found ? normalizeEntry(found) : null;
  },
```

- in `createExercise(name, id)`, build the new row with `id: id ?? crypto.randomUUID()`;
- replace `uploadPhoto` with:

```ts
  async uploadPhoto(file, habitId, date) {
    const path = photoPath(currentUserId(), habitId, date, file.name);
    await localStore.uploadPhotoAt(path, file, file.type);
    return path;
  },

  async uploadPhotoAt(path, file) {
    currentUserId();
    const dataUrl = await readAsDataUrl(file);
    await photoTx("readwrite", (store) => store.put(dataUrl, path));
  },
```

Run: `npx vitest run src/lib/data/localStore.test.ts` → PASS.

- [ ] **Step 9: Write the demo backend, test first**

Create `src/lib/offline/demoRemote.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { RemoteStore } from "@/lib/data/types";
import { isNetworkError } from "@/lib/pwa/offlineGate";
import { demoRemote } from "./demoRemote";

const local = {
  kind: "local",
  listHabits: vi.fn(async () => []),
  getCachedUser: vi.fn(async () => ({ id: "user-1", email: null })),
} as unknown as RemoteStore;

describe("demoRemote", () => {
  it("passes calls through while the browser is online", async () => {
    expect(await demoRemote(local, () => true).listHabits()).toEqual([]);
    expect(local.listHabits).toHaveBeenCalledOnce();
  });

  it("fails like an unreachable server while the browser is offline", async () => {
    const error = await demoRemote(local, () => false).listHabits().catch((e: unknown) => e);
    expect(isNetworkError(error)).toBe(true);
  });

  it("still reads the signed-in user offline: that needs no network", async () => {
    expect(await demoRemote(local, () => false).getCachedUser()).toEqual({ id: "user-1", email: null });
  });

  it("keeps plain fields", () => {
    expect(demoRemote(local, () => false).kind).toBe("local");
  });
});
```

Run → FAIL (`Cannot find module './demoRemote'`). Then create `src/lib/offline/demoRemote.ts`:

```ts
import type { RemoteStore } from "@/lib/data/types";

/**
 * Demo mode's backend: the browser-local store, made to fail like a server
 * while the browser is offline. The offline layer then runs for real in demo
 * mode, and browser checks can test it with no Supabase project.
 */
export function demoRemote(local: RemoteStore, online: () => boolean = () => navigator.onLine): RemoteStore {
  return new Proxy(local, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      // The signed-in user is on this device either way, as with Supabase.
      if (typeof value !== "function" || prop === "getCachedUser") return value;
      return (...args: unknown[]) =>
        online() ? value.apply(target, args) : Promise.reject(new TypeError("Failed to fetch"));
    },
  });
}
```

Run → PASS.

- [ ] **Step 10: Check everything**

Run: `npm test` → all pass. `npx tsc --noEmit` → exit 0 (fix any caller that relied on the old `uploadPhoto` path code). `npm run lint` → clean.

- [ ] **Step 11: Commit**

```bash
git add src/lib/data src/lib/supabase src/lib/offline/demoRemote.ts src/lib/offline/demoRemote.test.ts
git commit -m "Teach both backends what the offline sync needs

<Co-Authored-By line from the dispatch>"
```

---
### Task 4: The sync engine

**Files:**
- Create: `src/lib/offline/mutex.ts`, test `src/lib/offline/mutex.test.ts`
- Create: `src/lib/offline/fakeRemote.ts` (a test helper; it ships in `src/` like `src/lib/testFixtures.ts`)
- Create: `src/lib/offline/sync.ts`, test `src/lib/offline/sync.test.ts`

**Interfaces:**
- Consumes: Task 1 (`ops.ts`: `decideEntryOp`, `draftPaths`, `entryKey`, `isEntryOp`, `orphanedPhotos`, `photoKey`, `rebaseAfterWrite`, `rewriteExerciseId`, op types), Task 2 (`OfflineDb`, `createOfflineDb`), Task 3 (`SyncRemote`, `RemoteStore`, `StoreError` with `code`/`status`); `isNetworkError` from `@/lib/pwa/offlineGate`; `entryPhotoPaths`, `exerciseKey`, `normalizeEntry` from `@/lib/data/normalize`.
- Produces:
  - `type Mutex = { run<T>(task: () => Promise<T>): Promise<T> }`, `createMutex(): Mutex`
  - `type SyncState = "idle" | "syncing" | "offline" | "failed" | "signedOut"`
  - `type SyncEvent = { type: "state"; state: SyncState; ops: StoredOp[] } | { type: "changed" } | { type: "conflict"; op: EntryOp } | { type: "habitDeleted"; op: EntryOp } | { type: "photoFailed"; op: PhotoUploadOp }`
  - `type ErrorKind = "network" | "auth" | "habitGone" | "other"`, `classifyError(error: unknown): ErrorKind`
  - `BACKOFF_START_MS = 2000`, `BACKOFF_MAX_MS = 300000`, `backoffMs(failures: number): number`
  - `type SyncEngine = { kick(): Promise<void>; syncNow(): Promise<void>; retry(seq: number): Promise<void>; discard(seq: number): Promise<void>; subscribe(listener: (event: SyncEvent) => void): () => void; inFlight(): number | null; readonly state: SyncState; stop(): void }`
  - `type SyncEngineDeps = { userId: string; remote: SyncRemote; db: OfflineDb; outbox: Mutex; isOnline?: () => boolean; withLock?: (run: () => Promise<void>) => Promise<void>; setTimer?: (run: () => void, ms: number) => unknown; clearTimer?: (timer: unknown) => void }`
  - `createSyncEngine(deps: SyncEngineDeps): SyncEngine`
  - `createFakeRemote(start?: string)` → `{ remote: RemoteStore; habits; subtasks; exercises; entries: Map<string, HabitEntry>; photos: Map<string, Blob>; calls: string[]; failNext(method: keyof RemoteStore, error: unknown): void; writeElsewhere(draft: EntryDraft, at: string): HabitEntry }`, `FAKE_USER: SessionUser`

How a pass works (the code below follows this):

1. Under the outbox mutex, list the ops and pick the first queued op that is ready. A `photo.remove` is ready only when no entry op for its habit and day is left in the queue. Mark the op in flight.
2. With the browser offline, stop with state `offline`.
3. Send the op. An entry op reads the server row first and follows `decideEntryOp`.
4. On success, update the snapshot first, then remove the op (so the screen never loses the change for a moment), then rebase later ops for the same key.
5. On failure, sort the error with `classifyError`:
   - `network` → stop, back off (2 s, 4 s … 5 min);
   - `auth` → stop with state `signedOut`, no timer;
   - `habitGone` → drop the op and the photos only it named, emit `habitDeleted`, go on;
   - `photo.upload` with any other error → drop the upload, strip its path from queued entry ops, delete the blob, emit `photoFailed`, go on;
   - anything else → mark the op `failed` with the error message, go on.
6. When nothing is ready, emit the final state: `failed` if any op failed, otherwise `idle`.

- [ ] **Step 1: The mutex, test first**

Create `src/lib/offline/mutex.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createMutex } from "./mutex";

describe("createMutex", () => {
  it("runs tasks one after another, in call order", async () => {
    const mutex = createMutex();
    const log: string[] = [];
    const slow = mutex.run(async () => {
      log.push("a start");
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push("a end");
    });
    const fast = mutex.run(async () => void log.push("b"));
    await Promise.all([slow, fast]);
    expect(log).toEqual(["a start", "a end", "b"]);
  });

  it("returns each task's value, and a failure does not block the next task", async () => {
    const mutex = createMutex();
    await expect(mutex.run(async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await mutex.run(async () => 42)).toBe(42);
  });
});
```

Run `npx vitest run src/lib/offline/mutex.test.ts` → FAIL. Create `src/lib/offline/mutex.ts`:

```ts
/**
 * One task at a time. The sync engine and the store's writes both change the
 * outbox; without this, a tap could merge into an op the engine is sending.
 */
export type Mutex = { run<T>(task: () => Promise<T>): Promise<T> };

export function createMutex(): Mutex {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run(task) {
      const result = tail.then(task);
      tail = result.catch(() => {});
      return result;
    },
  };
}
```

Run → PASS.

- [ ] **Step 2: The fake backend**

Create `src/lib/offline/fakeRemote.ts`:

```ts
import { exerciseKey, normalizeEntry } from "@/lib/data/normalize";
import type { EntryDraft, Exercise, Habit, HabitEntry, RemoteStore, SessionUser, Subtask } from "@/lib/data/types";
import { entryKey } from "./ops";

/**
 * An in-memory backend for the sync engine and offline store tests. Its
 * clock moves one second per write, so each row gets its own stamp, and
 * `failNext` makes the next call to one method throw.
 */

export const FAKE_USER: SessionUser = { id: "user-1", email: "ana@example.com" };

export function createFakeRemote(start = "2026-12-18T11:00:00.000Z") {
  let clock = Date.parse(start);
  const tick = () => new Date((clock += 1000)).toISOString();
  const habits: Habit[] = [];
  const subtasks: Subtask[] = [];
  const exercises: Exercise[] = [];
  const entries = new Map<string, HabitEntry>();
  const photos = new Map<string, Blob>();
  const failures = new Map<string, unknown>();
  const calls: string[] = [];
  let user: SessionUser | null = FAKE_USER;

  const call = (method: keyof RemoteStore) => {
    calls.push(method);
    if (!failures.has(method)) return;
    const error = failures.get(method);
    failures.delete(method);
    throw error;
  };

  const writeRow = (draft: EntryDraft, at: string): HabitEntry => {
    const key = entryKey(draft.habit_id, draft.date);
    const previous = entries.get(key);
    const row = normalizeEntry({
      id: previous?.id ?? `row-${entries.size + 1}`,
      user_id: FAKE_USER.id,
      created_at: previous?.created_at ?? at,
      updated_at: at,
      ...draft,
    });
    entries.set(key, row);
    return row;
  };

  const remote: RemoteStore = {
    kind: "supabase",
    async getUser() {
      call("getUser");
      return user;
    },
    async getCachedUser() {
      return user;
    },
    async signIn() {
      call("signIn");
      user = FAKE_USER;
      return FAKE_USER;
    },
    async signUp() {
      call("signUp");
      return FAKE_USER;
    },
    async signOut() {
      call("signOut");
      user = null;
    },
    async listHabits() {
      call("listHabits");
      return [...habits];
    },
    async createHabit(name, color, imagePath = null) {
      call("createHabit");
      const at = tick();
      const habit: Habit = {
        id: `habit-${habits.length + 1}`,
        user_id: FAKE_USER.id,
        name,
        color,
        image_path: imagePath,
        position: habits.length,
        is_active: true,
        schedule: "daily",
        weekdays: [],
        tracking: "check",
        target: null,
        unit: null,
        created_at: at,
        updated_at: at,
      };
      habits.push(habit);
      return habit;
    },
    async updateHabitSettings() {
      call("updateHabitSettings");
    },
    async renameHabit(id, name) {
      call("renameHabit");
      const habit = habits.find((h) => h.id === id);
      if (habit) habit.name = name;
    },
    async recolorHabit() {
      call("recolorHabit");
    },
    async setHabitImage() {
      call("setHabitImage");
    },
    async deleteHabit(id) {
      call("deleteHabit");
      const index = habits.findIndex((h) => h.id === id);
      if (index >= 0) habits.splice(index, 1);
      for (const [key, entry] of entries) if (entry.habit_id === id) entries.delete(key);
    },
    async reorderHabits() {
      call("reorderHabits");
    },
    async listSubtasks() {
      call("listSubtasks");
      return [...subtasks];
    },
    async createSubtask(habitId, name, imagePath = null) {
      call("createSubtask");
      const at = tick();
      const subtask: Subtask = { id: `sub-${subtasks.length + 1}`, habit_id: habitId, user_id: FAKE_USER.id, name, position: subtasks.length, image_path: imagePath, created_at: at, updated_at: at };
      subtasks.push(subtask);
      return subtask;
    },
    async renameSubtask() {
      call("renameSubtask");
    },
    async setSubtaskImage() {
      call("setSubtaskImage");
    },
    async deleteSubtask() {
      call("deleteSubtask");
    },
    async listEntries(from, to) {
      call("listEntries");
      return [...entries.values()].filter((e) => e.date >= from && e.date <= to);
    },
    async listAllEntries() {
      call("listAllEntries");
      return [...entries.values()];
    },
    async getEntry(habitId, date) {
      call("getEntry");
      return entries.get(entryKey(habitId, date)) ?? null;
    },
    async upsertEntry(draft) {
      call("upsertEntry");
      return writeRow(draft, tick());
    },
    async deleteEntry(habitId, date) {
      call("deleteEntry");
      entries.delete(entryKey(habitId, date));
    },
    async listExercises() {
      call("listExercises");
      return [...exercises];
    },
    async createExercise(name, id) {
      call("createExercise");
      const clean = name.trim();
      const twin = exercises.find((e) => exerciseKey(e.name) === exerciseKey(clean));
      if (twin) return twin;
      const at = tick();
      const exercise: Exercise = { id: id ?? `ex-${exercises.length + 1}`, user_id: FAKE_USER.id, name: clean, created_at: at, updated_at: at };
      exercises.push(exercise);
      return exercise;
    },
    async renameExercise() {
      call("renameExercise");
    },
    async uploadPhoto(file, habitId, date) {
      call("uploadPhoto");
      const path = `${FAKE_USER.id}/${habitId}/${date}-direct.jpg`;
      photos.set(path, file);
      return path;
    },
    async uploadPhotoAt(path, file) {
      call("uploadPhotoAt");
      photos.set(path, file);
    },
    async uploadIcon() {
      call("uploadIcon");
      return `${FAKE_USER.id}/habits/icon.png`;
    },
    async removePhoto(path) {
      call("removePhoto");
      photos.delete(path);
    },
    async photoUrl(path) {
      call("photoUrl");
      return photos.has(path) ? `remote:${path}` : null;
    },
  };

  return {
    remote,
    habits,
    subtasks,
    exercises,
    entries,
    photos,
    calls,
    /** The next call to `method` throws `error`. */
    failNext(method: keyof RemoteStore, error: unknown) {
      failures.set(method, error);
    },
    /** Another device writes this row, stamped `at`. */
    writeElsewhere(draft: EntryDraft, at: string): HabitEntry {
      return writeRow(draft, at);
    },
  };
}
```

- [ ] **Step 3: Write the failing engine tests**

Create `src/lib/offline/sync.test.ts`:

```ts
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { StoreError, type EntryDraft } from "@/lib/data/types";
import { createFakeRemote, FAKE_USER } from "./fakeRemote";
import { createOfflineDb, type OfflineDb } from "./idb";
import { createMutex } from "./mutex";
import { entryKey, type EntryPutOp, type Op } from "./ops";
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

const upload = (path: string): Op => ({ type: "photo.upload", path, contentType: "image/jpeg", userId: USER, createdAt: "x", status: "queued" });
const removal = (path: string): Op => ({ type: "photo.remove", path, userId: USER, createdAt: "x", status: "queued" });

let fake: ReturnType<typeof createFakeRemote>;
let db: OfflineDb;
let online: boolean;
let timers: number[];
let events: SyncEvent[];
let engine: SyncEngine;

beforeEach(() => {
  // The fake server's clock starts at 11:00:00 and moves 1 s per write.
  fake = createFakeRemote();
  db = createOfflineDb(() => new IDBFactory());
  online = true;
  timers = [];
  events = [];
  engine = createSyncEngine({
    userId: USER,
    remote: fake.remote,
    db,
    outbox: createMutex(),
    isOnline: () => online,
    withLock: (run) => run(),
    setTimer: (_run, ms) => timers.push(ms),
    clearTimer: () => {},
  });
  engine.subscribe((event) => events.push(event));
});

const queue = (...ops: Op[]) => db.changeOps({ add: ops });
const lastState = () => [...events].reverse().find((e) => e.type === "state");
const fired = (type: SyncEvent["type"]) => events.filter((e) => e.type === type);

describe("classifyError", () => {
  it("sorts the errors the engine can meet", () => {
    expect(classifyError(new TypeError("Failed to fetch"))).toBe("network");
    expect(classifyError(new AuthRetryableFetchError("Failed to fetch", 0))).toBe("network");
    expect(classifyError(new DOMException("The request timed out.", "TimeoutError"))).toBe("network");
    expect(classifyError(new StoreError("x", { status: 0 }))).toBe("network");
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

    await queue(put({ draft: draft({ amount: 5 }) }));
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

  it("drops a photo that cannot upload, and takes it out of the entry", async () => {
    await db.putPhoto(PHOTO, new Blob(["jpeg"]), "image/jpeg");
    await queue(upload(PHOTO), put({ draft: draft({ photo_paths: [PHOTO] }) }));
    fake.failNext("uploadPhotoAt", new StoreError("Photo upload failed: too large", { status: 413 }));
    await engine.syncNow();
    expect(fired("photoFailed")).toHaveLength(1);
    expect(fake.entries.get(KEY)?.photo_paths).toEqual([]);
    expect(await db.getPhoto(PHOTO)).toBeNull();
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
```

Run: `npx vitest run src/lib/offline/sync.test.ts` → FAIL (`Cannot find module './sync'`).

- [ ] **Step 4: Write `sync.ts`**

Create `src/lib/offline/sync.ts`:

```ts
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
  orphanedPhotos,
  photoKey,
  rebaseAfterWrite,
  rewriteExerciseId,
  type EntryOp,
  type EntryPutOp,
  type Op,
  type PhotoUploadOp,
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

/** network: try again later. auth: wait for a sign-in. habitGone: drop the op. other: park it. */
export function classifyError(error: unknown): ErrorKind {
  if (isNetworkError(error)) return "network";
  if (error instanceof DOMException && (error.name === "AbortError" || error.name === "TimeoutError")) return "network";
  if (error instanceof StoreError) {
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
  /** Run a pass now, or once more after the pass that is running. */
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

  const emit = (event: SyncEvent) => {
    for (const listener of listeners) listener(event);
  };

  async function report(next: SyncState, ops?: StoredOp[]) {
    state = next;
    emit({ type: "state", state, ops: ops ?? (await db.listOps(userId)) });
  }

  function schedule(ms: number) {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void run();
    }, ms);
  }

  /** The first queued op that may go now. A photo removal waits for every entry op of its day. */
  function pickNext(ops: StoredOp[]): StoredOp | null {
    const busy = new Set(ops.flatMap((op) => (isEntryOp(op) ? [op.key] : [])));
    return (
      ops.find((op) => op.status === "queued" && !(op.type === "photo.remove" && busy.has(photoKey(op.path) ?? ""))) ?? null
    );
  }

  const keepRow = (key: string, row: HabitEntry | null) =>
    db.updateSnapshot(userId, (s) => ({
      ...s,
      entries: [...s.entries.filter((e) => keyOf(e) !== key), ...(row ? [row] : [])],
    }));

  /**
   * Drops an entry op and the photos only it named: a queued upload goes with
   * its blob, an uploaded photo gets a photo.remove. Call inside the mutex.
   */
  async function dropEntryOp(op: StoredOp & EntryOp, kept: HabitEntry | null): Promise<void> {
    const ops = await db.listOps(userId);
    const before = (await db.getSnapshot(userId))?.entries.find((e) => keyOf(e) === op.key);
    const stillNamed = new Set(
      ops.flatMap((o) => (o.seq !== op.seq && o.type === "entry.put" ? draftPaths(o.draft) : [])),
    );
    const orphans =
      op.type === "entry.put" ? orphanedPhotos(op.draft, kept, before).filter((p) => !stillNamed.has(p)) : [];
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
    const server = await remote.getEntry(habitId, date);
    const decision = decideEntryOp(op, server);
    if (decision === "keepServer") {
      await outbox.run(() => dropEntryOp(op, server));
      await keepRow(op.key, server);
      emit({ type: "conflict", op });
      emit({ type: "changed" });
      return;
    }
    let row = server;
    if (decision === "send") {
      if (op.type === "entry.put") {
        row = await remote.upsertEntry(op.draft);
      } else {
        await remote.deleteEntry(habitId, date);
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
      const saved = await remote.createExercise(op.name, op.id);
      await db.updateSnapshot(userId, (s) => ({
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
    if (op.type === "photo.upload") {
      const photo = await db.getPhoto(op.path);
      // A photo removed before it uploaded leaves nothing to send.
      if (photo) await remote.uploadPhotoAt(op.path, photo.blob, photo.contentType);
      await outbox.run(() => db.changeOps({ remove: [op.seq] }));
      await db.deletePhoto(op.path);
      return;
    }
    const key = photoKey(op.path);
    const row = (await db.getSnapshot(userId))?.entries.find((e) => keyOf(e) === key);
    // A conflict kept a server row that still shows this photo: it stays.
    if (!row || !entryPhotoPaths(row).includes(op.path)) await remote.removePhoto(op.path);
    await outbox.run(() => db.changeOps({ remove: [op.seq] }));
  }

  async function settle(op: StoredOp, kind: "habitGone" | "other", error: unknown): Promise<void> {
    if (kind === "habitGone" && isEntryOp(op)) {
      await outbox.run(() => dropEntryOp(op, null));
      emit({ type: "habitDeleted", op });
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
        if (kind === "network") {
          stop = "offline";
          break;
        }
        if (kind === "auth") {
          stop = "signedOut";
          break;
        }
        await settle(op, kind, error);
      } finally {
        current = null;
      }
    }
    if (stopped) return;
    if (stop === "offline") {
      failures += 1;
      schedule(backoffMs(failures));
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
        // Storage itself failed. Say so in the console; the next kick tries again.
        console.error("Sync stopped", error);
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    kick: () => (stopped ? Promise.resolve() : run()),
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
        const op = (await db.listOps(userId)).find((o) => o.seq === seq);
        if (!op) return;
        if (isEntryOp(op)) {
          const row = (await db.getSnapshot(userId))?.entries.find((e) => keyOf(e) === op.key) ?? null;
          await dropEntryOp(op, row);
        } else {
          await db.changeOps({ remove: [seq] });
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
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `npx vitest run src/lib/offline/sync.test.ts src/lib/offline/mutex.test.ts`
Expected: PASS, every test. Then `npm test`, `npx tsc --noEmit` and `npm run lint` are clean.

If a test fails, find the cause in the engine; do not loosen the test. The tests state the spec's rules (section 3 of the spec).

- [ ] **Step 6: Commit**

```bash
git add src/lib/offline/mutex.ts src/lib/offline/mutex.test.ts src/lib/offline/fakeRemote.ts src/lib/offline/sync.ts src/lib/offline/sync.test.ts
git commit -m "Sync the outbox to the server, newest edit wins

<Co-Authored-By line from the dispatch>"
```

---
### Task 5: The store the app uses (`offlineStore.ts`)

**Files:**
- Create: `src/lib/offline/offlineStore.ts`, test `src/lib/offline/offlineStore.test.ts`
- Modify: `src/lib/data/index.ts`, `src/lib/seed.ts` (one import line)

**Interfaces:**
- Consumes: Tasks 1–4 (`applyPending`, `entryFromDraft`, `entryKey`, `mergeEntryOp`, `photoKey`, op types, `View`, `Snapshot`; `createOfflineDb`, `emptySnapshot`, `OfflineDb`; `RemoteStore`, `StoreError`, `photoPath`; `createMutex`, `createSyncEngine`, `classifyError`, `SyncEngine`, `SyncEvent`; `createFakeRemote` in tests); `exerciseKey` from `@/lib/data/normalize`.
- Produces:
  - `type OfflineStore = HabitStore & { readSnapshotView(userId: string): Promise<View | null>; hasSnapshot(userId: string): Promise<boolean>; pendingCount(userId: string): Promise<number>; startSync(userId: string): SyncEngine; stopSync(): void; subscribe(listener: (event: SyncEvent) => void): () => void; syncNow(): Promise<void>; retry(seq: number): Promise<void>; discard(seq: number): Promise<void> }`
  - `createOfflineStore(remote: RemoteStore, options?: { db?: OfflineDb; isOnline?: () => boolean; now?: () => string }): OfflineStore`
  - From `@/lib/data`: `store: HabitStore` (the offline store), `offlineStore: OfflineStore` (the same object, with the sync calls), `remoteStore: RemoteStore` (the backend itself), `isDemoBackend`.

Rules this store follows (spec section 2):
- A read asks the remote and stores the answer in the snapshot. On a **network** error it answers from the snapshot; any other error, or no snapshot, throws. Pending ops always show over the rows.
- Logging writes (`upsertEntry`, `deleteEntry`, `createExercise`, `uploadPhoto`, `removePhoto` of an entry photo) go to the outbox, kick the engine, and return at once — online too, so there is one path.
- Setup writes go to the remote and then patch the snapshot. With no network they throw `StoreError("Needs a connection")` before any request.
- `signOut` deletes that user's snapshot and keeps the outbox.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/offline/offlineStore.test.ts`:

```ts
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { StoreError, type EntryDraft } from "@/lib/data/types";
import { createFakeRemote, FAKE_USER } from "./fakeRemote";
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
```

Run: `npx vitest run src/lib/offline/offlineStore.test.ts` → FAIL (`Cannot find module './offlineStore'`).

- [ ] **Step 2: Write `offlineStore.ts`**

```ts
import { exerciseKey } from "@/lib/data/normalize";
import { photoPath } from "@/lib/data/photoPath";
import {
  StoreError,
  type Exercise,
  type Habit,
  type HabitStore,
  type RemoteStore,
  type Subtask,
} from "@/lib/data/types";
import { createOfflineDb, emptySnapshot, type OfflineDb } from "./idb";
import { createMutex } from "./mutex";
import {
  applyPending,
  entryFromDraft,
  entryKey,
  mergeEntryOp,
  photoKey,
  type EntryOp,
  type Op,
  type Snapshot,
  type View,
} from "./ops";
import { classifyError, createSyncEngine, type SyncEngine, type SyncEvent } from "./sync";

/**
 * The store the app uses. Logging writes (entries, new exercises, entry
 * photos) go to the outbox on this phone and return at once; the sync engine
 * sends them. Reads ask the server and keep its answer as the phone's copy,
 * and answer from that copy when the network is gone. Habit setup goes
 * straight to the server and needs a connection.
 */

export type OfflineStore = HabitStore & {
  /** The phone's copy with the waiting changes over it, read with no network; null before the first load. */
  readSnapshotView(userId: string): Promise<View | null>;
  hasSnapshot(userId: string): Promise<boolean>;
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
  let unbind = () => {};

  const kick = () => void engine?.kick();

  async function userId(): Promise<string> {
    const user = await remote.getCachedUser();
    if (!user) throw new StoreError("You are signed out. Sign in again to continue.", { status: 401 });
    return user.id;
  }

  /** The copy with every waiting change over it; an empty copy before the first load. */
  async function currentView(uid: string): Promise<View> {
    return applyPending((await db.getSnapshot(uid)) ?? emptySnapshot(uid), await db.listOps(uid));
  }

  /** Asks the server and keeps its answer; answers from the copy when the network is gone. */
  async function read<T>(
    fetchRows: () => Promise<T>,
    save: (snapshot: Snapshot, rows: T) => Snapshot,
    pick: (view: View) => T,
  ): Promise<T> {
    const uid = await userId();
    let snapshot: Snapshot | null;
    try {
      const rows = await fetchRows();
      snapshot = await db.updateSnapshot(uid, (s) => ({ ...save(s, rows), savedAt: now() }));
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
    const result = await write();
    if (patch) {
      const uid = await userId();
      await db.updateSnapshot(uid, (s) => patch(s, result));
    }
    return result;
  }

  async function queueEntry(op: EntryOp): Promise<void> {
    await outbox.run(async () => {
      const queue = await db.listOps(op.userId);
      await db.changeOps(mergeEntryOp(queue, op, engine?.inFlight() ?? null));
    });
    kick();
  }

  async function queue(op: Op): Promise<void> {
    await outbox.run(() => db.changeOps({ add: [op] }));
    kick();
  }

  const store: OfflineStore = {
    kind: remote.kind,

    getUser: () => remote.getUser(),
    getCachedUser: () => remote.getCachedUser(),
    signIn: (email, password) => remote.signIn(email, password),
    signUp: (email, password) => remote.signUp(email, password),
    async signOut() {
      const user = await remote.getCachedUser();
      await remote.signOut();
      store.stopSync();
      // The journal goes; the waiting changes stay for this user's next sign-in here.
      if (user) await db.deleteSnapshot(user.id);
    },

    listHabits: () => read(() => remote.listHabits(), (s, habits) => ({ ...s, habits }), (v) => v.habits),
    listSubtasks: () => read(() => remote.listSubtasks(), (s, subtasks) => ({ ...s, subtasks }), (v) => v.subtasks),
    listExercises: () => read(() => remote.listExercises(), (s, exercises) => ({ ...s, exercises }), (v) => v.exercises),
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
    setHabitImage: (id, path) => setup(() => remote.setHabitImage(id, path), mapHabit(id, { image_path: path })),
    deleteHabit: (id) =>
      setup(
        () => remote.deleteHabit(id),
        (s) => ({
          ...s,
          habits: s.habits.filter((h) => h.id !== id),
          subtasks: s.subtasks.filter((t) => t.habit_id !== id),
          entries: s.entries.filter((e) => e.habit_id !== id),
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
        () => remote.renameExercise(id, name),
        (s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === id ? { ...e, name: name.trim() } : e)) }),
      ),
    uploadIcon: (file, kind) => setup(() => remote.uploadIcon(file, kind)),

    async upsertEntry(draft) {
      const uid = await userId();
      const snapshot = await db.getSnapshot(uid);
      const aliases = snapshot?.exerciseAliases ?? {};
      // A workout may still name an exercise by the id this phone made before it met the server's twin.
      const clean = {
        ...draft,
        workout: draft.workout.map((b) => (aliases[b.exercise_id] ? { ...b, exercise_id: aliases[b.exercise_id] } : b)),
      };
      const key = entryKey(draft.habit_id, draft.date);
      const row = snapshot?.entries.find((e) => entryKey(e.habit_id, e.date) === key);
      const editedAt = now();
      await queueEntry({
        type: "entry.put",
        key,
        draft: clean,
        editedAt,
        baseStamp: row?.updated_at ?? null,
        userId: uid,
        createdAt: editedAt,
        status: "queued",
      });
      return entryFromDraft(clean, row, uid, editedAt);
    },

    async deleteEntry(habitId, date) {
      const uid = await userId();
      const key = entryKey(habitId, date);
      const row = (await db.getSnapshot(uid))?.entries.find((e) => entryKey(e.habit_id, e.date) === key);
      const editedAt = now();
      await queueEntry({
        type: "entry.delete",
        key,
        habitId,
        date,
        editedAt,
        baseStamp: row?.updated_at ?? null,
        userId: uid,
        createdAt: editedAt,
        status: "queued",
      });
    },

    async createExercise(name, id) {
      const uid = await userId();
      const clean = name.trim();
      const known = (await currentView(uid)).exercises.find((e) => exerciseKey(e.name) === exerciseKey(clean));
      if (known) return known;
      const at = now();
      const exercise: Exercise = { id: id ?? crypto.randomUUID(), user_id: uid, name: clean, created_at: at, updated_at: at };
      await queue({ type: "exercise.create", id: exercise.id, name: clean, userId: uid, createdAt: at, status: "queued" });
      return exercise;
    },

    async uploadPhoto(file, habitId, date) {
      const uid = await userId();
      const path = photoPath(uid, habitId, date, file.name);
      const contentType = file.type || "image/jpeg";
      await db.putPhoto(path, file, contentType);
      await queue({ type: "photo.upload", path, contentType, userId: uid, createdAt: now(), status: "queued" });
      return path;
    },

    async removePhoto(path) {
      // Habit and subtask icons are setup, not logging.
      if (photoKey(path) === null) return setup(() => remote.removePhoto(path));
      const uid = await userId();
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
```

Run: `npx vitest run src/lib/offline/offlineStore.test.ts` → PASS.

- [ ] **Step 3: Wire it in**

Replace `src/lib/data/index.ts` with:

```ts
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { demoRemote } from "@/lib/offline/demoRemote";
import { createOfflineStore } from "@/lib/offline/offlineStore";
import { localStore } from "./localStore";
import { supabaseStore } from "./supabaseStore";
import type { HabitStore, RemoteStore } from "./types";

/** The backend: Supabase when configured, browser-local otherwise. */
export const remoteStore: RemoteStore = isSupabaseConfigured ? supabaseStore : demoRemote(localStore);

/** The app's store: logging works offline, and syncs to the backend. */
export const offlineStore = createOfflineStore(remoteStore);
export const store: HabitStore = offlineStore;

export const isDemoBackend = remoteStore.kind === "local";

export * from "./normalize";
export * from "./types";
```

In `src/lib/seed.ts`, change the import to `import { remoteStore as store, type HabitSettings, type Subtask, type WorkoutBlock, type WorkoutSet } from "@/lib/data";`. The demo seed writes hundreds of rows at once; they go straight to the demo backend, not through the outbox, and `onSeeded` reloads them.

- [ ] **Step 4: Check everything**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean. (`createOfflineStore` must open nothing at import, so the build's server render does not touch IndexedDB.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/offline/offlineStore.ts src/lib/offline/offlineStore.test.ts src/lib/data/index.ts src/lib/seed.ts
git commit -m "Save logging on the phone first and sync it after

<Co-Authored-By line from the dispatch>"
```

---
### Task 6: Open from the phone's copy

The journal opens at once from the snapshot and refreshes behind it. With no network and a saved session, it opens the journal instead of the offline screen. The screens follow the engine's changes. A photo that cannot show offline says so.

**Files:**
- Modify: `src/lib/pwa/offlineGate.ts`, `src/lib/pwa/offlineGate.test.ts`
- Modify: `src/app/page.tsx` (`SessionGate`)
- Modify: `src/lib/hooks/useHabitData.ts`
- Modify: `src/components/HabitTracker.tsx` (the `useHabitData` call only)
- Modify: `src/components/entries/EntryPhoto.tsx`

**Interfaces:**
- Consumes: `offlineStore` from `@/lib/data` (Task 5: `readSnapshotView`, `hasSnapshot`, `pendingCount`, `subscribe`); `View` from `@/lib/offline/ops`; `useOnline` from `@/lib/hooks/useOnline`.
- Produces:
  - `gateFor({ online, user, cachedUser, networkError, hasSnapshot }: { …; hasSnapshot?: boolean }): Gate` — `hasSnapshot` defaults to `false`.
  - `useHabitData(userId: string, onError: (message: string) => void)` — same return object as before; `reload(quiet?: boolean)`.

- [ ] **Step 1: The gate, test first**

Add to `src/lib/pwa/offlineGate.test.ts`, inside `describe("gateFor")`:

```ts
  it("opens the journal from the phone's copy when the server cannot be asked", () => {
    expect(gateFor({ online: false, user: null, cachedUser: ana, networkError: false, hasSnapshot: true })).toBe("app");
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: true, hasSnapshot: true })).toBe("app");
  });

  it("still asks for a sign-in when the server answers that the session ended", () => {
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: false, hasSnapshot: true })).toBe("auth");
  });
```

Run `npx vitest run src/lib/pwa/offlineGate.test.ts` → the first new test FAILS (`"offline"`). Then change `gateFor`:

```ts
/**
 * Which screen the app opens on. A user the store confirms gets the app. A
 * user signed in on this device whom the server cannot be asked about (no
 * network, or no answer) gets the journal from the phone's copy, or the
 * offline screen when this phone has no copy yet. Everyone else signs in.
 */
export function gateFor({
  online,
  user,
  cachedUser,
  networkError,
  hasSnapshot = false,
}: {
  online: boolean;
  user: SessionUser | null;
  cachedUser: SessionUser | null;
  networkError: boolean;
  hasSnapshot?: boolean;
}): Gate {
  if (user) return "app";
  if ((!online || networkError) && cachedUser) return hasSnapshot ? "app" : "offline";
  return "auth";
}
```

Run → PASS.

- [ ] **Step 2: `SessionGate` opens from the copy**

In `src/app/page.tsx`, import `offlineStore` with `store` (`import { offlineStore, store, type SessionUser } from "@/lib/data";`) and replace the `useEffect` in `SessionGate` with:

```tsx
  useEffect(() => {
    let cancelled = false;

    // The journal is already open from the phone's copy; ask the server behind it.
    const confirm = async (cachedUser: SessionUser) => {
      let session: SessionUser | null;
      try {
        session = await store.getUser();
      } catch (error) {
        // No answer: stay in the journal. The sync engine tries again later.
        if (navigator.onLine && !isNetworkError(error)) console.error(error);
        return;
      }
      if (cancelled) return;
      if (session) {
        if (session.id !== cachedUser.id) setUser(session);
        return;
      }
      // The session ended. With changes waiting, the journal stays open and
      // the sync badge asks for a new sign-in; with none, sign in as before.
      if ((await offlineStore.pendingCount(cachedUser.id)) === 0 && !cancelled) setUser(null);
    };

    const check = async () => {
      const cachedUser = await store.getCachedUser().catch(() => null);
      const hasSnapshot = cachedUser ? await offlineStore.hasSnapshot(cachedUser.id).catch(() => false) : false;
      if (cancelled) return;
      if (cachedUser && hasSnapshot) {
        setUser(cachedUser);
        setOffline(false);
        setChecking(false);
        void confirm(cachedUser);
        return;
      }
      let session: SessionUser | null = null;
      let networkError = false;
      try {
        session = await store.getUser();
      } catch (error) {
        networkError = isNetworkError(error);
        if (!networkError && navigator.onLine) console.error(error);
      }
      if (cancelled) return;
      const gate = gateFor({ online: navigator.onLine, user: session, cachedUser, networkError, hasSnapshot });
      setUser(gate === "app" ? (session ?? cachedUser) : null);
      setOffline(gate === "offline");
      setChecking(false);
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [attempt]);
```

- [ ] **Step 3: `useHabitData` shows the copy first and follows the engine**

In `src/lib/hooks/useHabitData.ts`:

1. Imports: `import { offlineStore, store } from "@/lib/data";` (keep the other names it imports from `@/lib/data`) and `import type { View } from "@/lib/offline/ops";`.
2. Signature: `export function useHabitData(userId: string, onError: (message: string) => void) {`
3. After the `writes` ref, add:

```ts
  // Keys with a write still on its way through the store. A view of the
  // phone's copy read at that moment may not hold the write yet, and must not
  // undo it on screen.
  const pendingWrites = useRef(new Map<string, number>());
  const markPending = (k: string, delta: 1 | -1) => {
    const next = (pendingWrites.current.get(k) ?? 0) + delta;
    if (next > 0) pendingWrites.current.set(k, next);
    else pendingWrites.current.delete(k);
  };

  /** Shows a view of the journal, except for keys a write is still changing. */
  const applyView = useCallback((view: View) => {
    setHabits(view.habits);
    setSubtasks(view.subtasks);
    setExercises(view.exercises);
    setEntries((current) => {
      const next: Record<string, HabitEntry> = Object.fromEntries(
        view.entries.map((e) => [key(e.habit_id, e.date), e]),
      );
      for (const k of pendingWrites.current.keys()) {
        if (current[k]) next[k] = current[k];
        else delete next[k];
      }
      return next;
    });
  }, []);
```

4. Replace `reload` and the `useEffect` that calls it with:

```ts
  const reload = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const [nextHabits, nextSubtasks, allEntries, nextExercises] = await Promise.all([
          store.listHabits(),
          store.listSubtasks(),
          store.listAllEntries(),
          store.listExercises(),
        ]);
        loadedAll.current = true;
        applyView({ habits: nextHabits, subtasks: nextSubtasks, exercises: nextExercises, entries: allEntries });
      } catch (error) {
        // Behind the phone's copy, a failed refresh changes nothing on screen.
        if (!quiet) onError(errorMessage(error, "Could not load your journal."));
      } finally {
        setLoading(false);
      }
    },
    [applyView, onError],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // The phone's copy first, so a weak signal never holds the journal back; then the server.
      const view = await offlineStore.readSnapshotView(userId).catch(() => null);
      if (cancelled) return;
      if (view) {
        applyView(view);
        loadedAll.current = true;
        setLoading(false);
      }
      await reload(view !== null);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyView, reload, userId]);

  // The sync engine changed the phone's copy: a write landed, a conflict kept
  // another device's row, an exercise got the server's id. Show it.
  useEffect(() => {
    let reading = false;
    let again = false;
    const refresh = async () => {
      if (reading) {
        again = true;
        return;
      }
      reading = true;
      try {
        do {
          again = false;
          const view = await offlineStore.readSnapshotView(userId);
          if (view) applyView(view);
        } while (again);
      } catch {
        // The next change reads again.
      } finally {
        reading = false;
      }
    };
    return offlineStore.subscribe((event) => {
      if (event.type === "changed") void refresh();
    });
  }, [applyView, userId]);
```

5. In `saveEntry`, call `markPending(k, 1);` just before `const { seq, done } = writes.current.run(...)`, and add `finally { markPending(k, -1); }` to its `try`/`catch`. Do the same in `removeEntry`.

In `src/components/HabitTracker.tsx`, change `useHabitData(onError)` to `useHabitData(user.id, onError)`.

- [ ] **Step 4: `EntryPhoto` says why a photo is missing**

Replace the top of `src/components/entries/EntryPhoto.tsx` (imports through the end of the first `useEffect`) with:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { store } from "@/lib/data";
import { useOnline } from "@/lib/hooks/useOnline";

// Signed URLs are valid for an hour; resolving each path once per session keeps
// the journal from re-signing the same photo on every render. A miss is not
// kept: offline it only means the photo is not on this phone.
const cache = new Map<string, Promise<string | null>>();

function resolve(path: string) {
  let found = cache.get(path);
  if (!found) {
    found = store.photoUrl(path).then((url) => {
      if (!url) cache.delete(path);
      return url;
    });
    cache.set(path, found);
  }
  return found;
}

export function EntryPhoto({
  path,
  alt,
  className = "",
  fit = "cover",
}: {
  path: string;
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
}) {
  const online = useOnline();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // A photo that could not show offline gets one more try when the network returns.
  const missedOffline = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    void resolve(path).then((value) => {
      if (cancelled) return;
      if (value) setUrl(value);
      else {
        setFailed(true);
        missedOffline.current = !navigator.onLine;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  useEffect(() => {
    if (online && missedOffline.current) {
      missedOffline.current = false;
      setAttempt((n) => n + 1);
    }
  }, [online]);
```

and change the failed box's text to `{online ? "Photo unavailable" : "Photo shows when you're online"}`.

- [ ] **Step 5: Check everything**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean.

Then a short smoke check in demo mode (the full walk is Task 9). Start `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run dev -- -p 3300` in the background, and with Playwright (`playwright-core` from `/tmp/claude-1000/hj-walk/`, system Chrome `/usr/bin/google-chrome`, headless):

1. Sign up a throwaway account and load the demo data.
2. Reload the page: the journal shows with no skeleton flash longer than one frame.
3. `context.setOffline(true)`, tick a habit, reload: the tick is still there.
4. `context.setOffline(false)`: the tick reaches the demo store (`localStorage["habit-journal/v1"]` has the entry).

Stop the server: find the PID with `ss -ltnp | grep :3300` and kill that PID. Never use `pkill -f "next dev"`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/pwa/offlineGate.ts src/lib/pwa/offlineGate.test.ts src/app/page.tsx src/lib/hooks/useHabitData.ts src/components/HabitTracker.tsx src/components/entries/EntryPhoto.tsx
git commit -m "Open the journal from the phone's copy, even with no network

<Co-Authored-By line from the dispatch>"
```

---

### Task 7: The sync badge, the sheet and the offline guards

**Files:**
- Modify: `src/lib/dates.ts`, `src/lib/dates.test.ts`
- Create: `src/lib/offline/describe.ts`, test `src/lib/offline/describe.test.ts`
- Create: `src/lib/offline/syncStatus.ts`, `src/lib/hooks/useSync.ts`
- Create: `src/components/sync/SyncBadge.tsx`, `src/components/sync/SyncSheet.tsx`, `src/components/sync/SignOutDialog.tsx`
- Modify: `src/components/ui/icons.tsx` (`CloudIcon`), `src/components/calendar/CalendarHeader.tsx`, `src/components/HabitTracker.tsx`, `src/components/habits/HabitManager.tsx`, `src/components/lifts/LiftsView.tsx`

**Interfaces:**
- Consumes: `offlineStore` (Task 5: `subscribe`, `startSync`, `stopSync`, `syncNow`, `retry`, `discard`); `SyncState`, `SyncEvent` (Task 4); `StoredOp`, `EntryOp`, `photoKey` (Task 1); `useToast`, `Modal`, `Button`; `useOnline`.
- Produces:
  - `formatMonthDay(iso: ISODate): string` → `"Dec 18"`
  - `type HabitName = (habitId: string) => string`; `describeOp(op: StoredOp, habitName: HabitName): string`; `conflictMessage(op: EntryOp, habitName: HabitName): string`; `habitDeletedMessage(op: EntryOp, habitName: HabitName): string`; `waitingMessage(count: number): string`
  - `useSyncStatus` (zustand: `{ state: SyncState; ops: StoredOp[]; set(state, ops): void; reset(): void }`)
  - `useSync(userId: string, habits: Habit[]): void`
  - `<SyncBadge phone onOpen />`, `<SyncSheet open onClose habits onSignIn />`, `<SignOutDialog open count busy onClose onSyncFirst onSignOutAnyway />`
  - `CalendarHeader` prop `syncBadge?: React.ReactNode`

- [ ] **Step 1: The texts, test first**

Add to `src/lib/dates.test.ts` (import `formatMonthDay`):

```ts
describe("formatMonthDay", () => {
  it("names the month and day in fixed English", () => {
    expect(formatMonthDay("2026-12-18")).toBe("Dec 18");
    expect(formatMonthDay("2027-01-03")).toBe("Jan 3");
  });
});
```

Create `src/lib/offline/describe.test.ts`:

```ts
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
    ...change,
  };
  return { ...base, type: "entry.put", key: entryKey("habit-gym", "2026-12-18"), draft, editedAt: "x", baseStamp: null };
}

describe("describeOp", () => {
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

  it("count the waiting changes for the sign-out dialog", () => {
    expect(waitingMessage(1)).toBe("1 change hasn't synced yet.");
    expect(waitingMessage(3)).toBe("3 changes haven't synced yet.");
  });
});
```

Run `npx vitest run src/lib/dates.test.ts src/lib/offline/describe.test.ts` → FAIL. Then add to `src/lib/dates.ts`, after `formatDayShort`:

```ts
/** "Dec 18": a day in toasts and the sync sheet. Fixed English, like the phone header. */
export function formatMonthDay(iso: ISODate): string {
  return `${monthAbbr(iso)} ${dayOfMonth(iso)}`;
}
```

Create `src/lib/offline/describe.ts`:

```ts
import { formatMonthDay } from "@/lib/dates";
import { photoKey, type EntryOp, type StoredOp } from "./ops";

/** A habit's name by id: the caller says what to call a habit that is gone. */
export type HabitName = (habitId: string) => string;

function dayOf(key: string) {
  const [habitId, date] = key.split("|");
  return { habitId, date };
}

/** One line in the sync sheet, e.g. "Gym · Dec 18 — tick". */
export function describeOp(op: StoredOp, habitName: HabitName): string {
  switch (op.type) {
    case "entry.put": {
      const { draft } = op;
      const what =
        draft.workout.length > 0
          ? "workout"
          : draft.amount !== null
            ? String(draft.amount)
            : draft.note
              ? "note"
              : draft.completed || draft.completed_subtasks.length > 0
                ? "tick"
                : "change";
      return `${habitName(draft.habit_id)} · ${formatMonthDay(draft.date)} — ${what}`;
    }
    case "entry.delete":
      return `${habitName(op.habitId)} · ${formatMonthDay(op.date)} — cleared`;
    case "exercise.create":
      return `New exercise · ${op.name}`;
    case "photo.upload":
    case "photo.remove": {
      const label = op.type === "photo.upload" ? "Photo" : "Remove photo";
      const key = photoKey(op.path);
      if (!key) return label;
      const { habitId, date } = dayOf(key);
      return `${label} · ${habitName(habitId)} · ${formatMonthDay(date)}`;
    }
  }
}

export function conflictMessage(op: EntryOp, habitName: HabitName): string {
  const { habitId, date } = dayOf(op.key);
  return `${habitName(habitId)} · ${formatMonthDay(date)}: kept a newer change from another device.`;
}

export function habitDeletedMessage(op: EntryOp, habitName: HabitName): string {
  const { habitId, date } = dayOf(op.key);
  return `${habitName(habitId)} was deleted on another device. Its ${formatMonthDay(date)} change was dropped.`;
}

export function waitingMessage(count: number): string {
  return count === 1 ? "1 change hasn't synced yet." : `${count} changes haven't synced yet.`;
}
```

Run the two test files → PASS.

- [ ] **Step 2: The status store and the hook**

Create `src/lib/offline/syncStatus.ts`:

```ts
"use client";

import { create } from "zustand";
import type { StoredOp } from "./ops";
import type { SyncState } from "./sync";

type SyncStatus = {
  state: SyncState;
  /** Every change on this phone that has not synced: queued and failed. */
  ops: StoredOp[];
  set(state: SyncState, ops: StoredOp[]): void;
  reset(): void;
};

/** What the sync badge and sheet show. The engine's state events fill it. */
export const useSyncStatus = create<SyncStatus>((set) => ({
  state: "idle",
  ops: [],
  set: (state, ops) => set({ state, ops }),
  reset: () => set({ state: "idle", ops: [] }),
}));
```

Create `src/lib/hooks/useSync.ts`:

```ts
"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { offlineStore, type Habit } from "@/lib/data";
import { conflictMessage, habitDeletedMessage } from "@/lib/offline/describe";
import { useSyncStatus } from "@/lib/offline/syncStatus";

/**
 * Runs the sync engine while the journal is open. It feeds the badge, and
 * turns what the engine did on its own into toasts.
 */
export function useSync(userId: string, habits: Habit[]): void {
  const { notify } = useToast();
  // The newest names, without restarting the engine each time a habit changes.
  const habitsRef = useRef(habits);
  habitsRef.current = habits;

  useEffect(() => {
    const name = (habitId: string) => habitsRef.current.find((h) => h.id === habitId)?.name ?? "A habit";
    const off = offlineStore.subscribe((event) => {
      if (event.type === "state") useSyncStatus.getState().set(event.state, event.ops);
      else if (event.type === "conflict") notify(conflictMessage(event.op, name), "info");
      else if (event.type === "habitDeleted") notify(habitDeletedMessage(event.op, name), "error");
      else if (event.type === "photoFailed") notify("Photo could not upload", "error");
    });
    offlineStore.startSync(userId);
    return () => {
      off();
      offlineStore.stopSync();
      useSyncStatus.getState().reset();
    };
  }, [notify, userId]);
}
```

- [ ] **Step 3: The icon, the badge, the sheet and the dialog**

Add to `src/components/ui/icons.tsx`:

```tsx
/** A cloud: changes on this phone that wait to sync. */
export function CloudIcon({ className = "", style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <path d="M6 15.5h8.25a3.25 3.25 0 0 0 .4-6.48A4.75 4.75 0 0 0 5.5 8.1 3.75 3.75 0 0 0 6 15.5Z" {...stroke} />
    </svg>
  );
}
```

Create `src/components/sync/SyncBadge.tsx`:

```tsx
"use client";

import { CloudIcon } from "@/components/ui/icons";
import { useSyncStatus } from "@/lib/offline/syncStatus";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The header's sync badge: ☁ N while changes wait, a spinner while they
 * send, "!" when one failed or the session ended. Nothing once all synced.
 */
export function SyncBadge({ phone, onOpen }: { phone: boolean; onOpen: () => void }) {
  const state = useSyncStatus((s) => s.state);
  const ops = useSyncStatus((s) => s.ops);
  const waiting = ops.filter((op) => op.status === "queued").length;
  const failed = ops.length - waiting;
  const alert = failed > 0 || state === "signedOut";
  if (!alert && waiting === 0 && state !== "syncing") return null;

  const label =
    state === "signedOut"
      ? "Sign in again to sync"
      : failed > 0
        ? `${plural(failed, "change", "changes")} could not sync`
        : state === "syncing"
          ? `Syncing ${plural(waiting, "change", "changes")}`
          : `${plural(waiting, "change waits", "changes wait")} to sync`;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      title={label}
      className={`flex shrink-0 items-center gap-1 rounded-sm px-2 text-[13.5px] font-medium text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
        phone ? "h-11" : "h-8"
      }`}
    >
      {state === "syncing" ? (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-accent motion-reduce:animate-none"
        />
      ) : (
        <CloudIcon className="h-[18px] w-[18px]" />
      )}
      {waiting > 0 && <span className="tabular-nums">{waiting}</span>}
      {alert && (
        <span
          aria-hidden="true"
          className="flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white"
        >
          !
        </span>
      )}
    </button>
  );
}
```

Create `src/components/sync/SyncSheet.tsx` (its layout follows `MoreSheet.tsx`: `pb-safe`, a header row with a close button, sections with the same small uppercase heading):

```tsx
"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { offlineStore, type Habit } from "@/lib/data";
import { useOnline } from "@/lib/hooks/useOnline";
import { describeOp } from "@/lib/offline/describe";
import { useSyncStatus } from "@/lib/offline/syncStatus";

const HEADING = "pb-2 text-[12px] font-semibold uppercase tracking-[0.08em]";

/** What waits on this phone, what could not sync, and Sync now. */
export function SyncSheet({
  open,
  onClose,
  habits,
  onSignIn,
}: {
  open: boolean;
  onClose: () => void;
  habits: Habit[];
  onSignIn: () => void;
}) {
  const titleId = useId();
  const online = useOnline();
  const state = useSyncStatus((s) => s.state);
  const ops = useSyncStatus((s) => s.ops);
  const name = (id: string) => habits.find((h) => h.id === id)?.name ?? "A habit";
  const waiting = ops.filter((op) => op.status === "queued");
  const failed = ops.filter((op) => op.status === "failed");

  const status =
    state === "signedOut"
      ? "Your session ended. Sign in again to sync these changes."
      : !online
        ? "Offline — changes save on this phone and sync when you're back online."
        : state === "syncing"
          ? "Syncing…"
          : waiting.length > 0
            ? "These changes wait to sync."
            : failed.length > 0
              ? "Some changes could not sync."
              : "Everything on this phone has synced.";

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-2.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            Changes on this phone
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[60dvh] space-y-6 overflow-y-auto px-5 py-5 quiet-scroll">
          <p role="status" className="text-[14.5px] text-ink-soft">
            {status}
          </p>

          {failed.length > 0 && (
            <section>
              <h3 className={`${HEADING} text-danger`}>Could not sync</h3>
              <ul className="divide-y divide-line">
                {failed.map((op) => (
                  <li key={op.seq} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] text-ink">{describeOp(op, name)}</p>
                      {op.error && <p className="truncate text-[13px] text-muted">{op.error}</p>}
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button size="sm" variant="secondary" disabled={!online} onClick={() => void offlineStore.retry(op.seq)}>
                        Retry
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void offlineStore.discard(op.seq)}>
                        Discard
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {waiting.length > 0 && (
            <section>
              <h3 className={`${HEADING} text-muted`}>Waiting</h3>
              <ul className="divide-y divide-line">
                {waiting.map((op) => (
                  <li key={op.seq} className="truncate py-2.5 text-[15px] text-ink">
                    {describeOp(op, name)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          {state === "signedOut" ? (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onSignIn();
              }}
            >
              Sign in again to sync
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={!online || waiting.length === 0}
              onClick={() => void offlineStore.syncNow()}
            >
              Sync now
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
```

Create `src/components/sync/SignOutDialog.tsx`:

```tsx
"use client";

import { useId } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { waitingMessage } from "@/lib/offline/describe";

/** Asked before a sign-out would leave changes behind on this phone. */
export function SignOutDialog({
  open,
  count,
  busy,
  onClose,
  onSyncFirst,
  onSignOutAnyway,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onSyncFirst: () => void;
  onSignOutAnyway: () => void;
}) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="px-5 pb-2 pt-5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {waitingMessage(count)}
          </h2>
          <p className="mt-1 text-[14.5px] text-ink-soft">
            Sign out anyway keeps them on this phone. They sync the next time you sign in here.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-3">
          <Button variant="secondary" onClick={onSignOutAnyway}>
            Sign out anyway
          </Button>
          <Button variant="primary" disabled={busy} onClick={onSyncFirst}>
            {busy ? "Syncing…" : "Sync first"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
```

- [ ] **Step 4: Put them in the app**

`src/components/calendar/CalendarHeader.tsx`: add the prop `syncBadge?: React.ReactNode` (doc comment: `/** The sync badge; renders nothing while everything has synced. */`). On the phone, render `{syncBadge}` as the last child of the `flex h-14` row (after the conditional block), so it sits right of Today. On the desktop, render it first in the top row's right-hand group, before `<SettingsMenu />`.

`src/components/HabitTracker.tsx`:

```tsx
import { SignOutDialog } from "@/components/sync/SignOutDialog";
import { SyncBadge } from "@/components/sync/SyncBadge";
import { SyncSheet } from "@/components/sync/SyncSheet";
import { useSync } from "@/lib/hooks/useSync";
import { useSyncStatus } from "@/lib/offline/syncStatus";
// and `offlineStore` next to `store` in the "@/lib/data" import
```

After `const data = useHabitData(user.id, onError);`:

```tsx
  useSync(user.id, data.habits);
  const [syncOpen, setSyncOpen] = useState(false);
  const [signOutAsk, setSignOutAsk] = useState(false);
  const [syncingFirst, setSyncingFirst] = useState(false);
  const unsynced = useSyncStatus((s) => s.ops.length);
```

Replace `handleSignOut` with:

```tsx
  const signOut = async () => {
    try {
      await store.signOut();
      onSignedOut();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not sign out.", "error");
    }
  };

  // Changes that never reached the server: ask before a sign-out leaves them behind.
  const handleSignOut = async () => {
    if (useSyncStatus.getState().ops.length > 0) {
      setSignOutAsk(true);
      return;
    }
    await signOut();
  };

  const syncFirst = async () => {
    setSyncingFirst(true);
    try {
      await offlineStore.syncNow();
    } finally {
      setSyncingFirst(false);
    }
    if (useSyncStatus.getState().ops.length === 0) {
      setSignOutAsk(false);
      await signOut();
    } else {
      notify("Some changes could not sync yet. They stay on this phone.", "error");
    }
  };
```

Pass `syncBadge={<SyncBadge phone={isPhone} onOpen={() => setSyncOpen(true)} />}` to `CalendarHeader`. Change the comment above `const online = useOnline();` to `// Logging saves on this phone offline; say so while the network is gone.` and the banner text to `{"Offline — changes save on this phone and sync when you're back online."}`. Render, next to the other sheets near the end of the component:

```tsx
      <SyncSheet open={syncOpen} onClose={() => setSyncOpen(false)} habits={data.habits} onSignIn={onSignedOut} />
      <SignOutDialog
        open={signOutAsk}
        count={unsynced}
        busy={syncingFirst}
        onClose={() => setSignOutAsk(false)}
        onSyncFirst={() => void syncFirst()}
        onSignOutAnyway={() => {
          setSignOutAsk(false);
          void signOut();
        }}
      />
```

`src/components/habits/HabitManager.tsx`: add `const online = useOnline();`. In the scrolling body `<div>`, put first:

```tsx
          {!online && (
            <p role="status" className="mb-4 rounded-sm bg-sunken px-3 py-2 text-[13.5px] text-ink-soft">
              Needs a connection. Habit changes work again when you're back online.
            </p>
          )}
```

and wrap everything else in that body (the add-habit `<form>` and the habit list) in `<fieldset disabled={!online} className="m-0 min-w-0 border-0 p-0">…</fieldset>`. A disabled fieldset disables every button and input inside it, the image pickers included. The header's close button and the footer's Done stay outside it.

`src/components/lifts/LiftsView.tsx`: add `const online = useOnline();`. On the rename button, add `disabled={!online}`, set `title={online ? "Rename" : "Needs a connection"}`, and add `disabled:cursor-not-allowed disabled:opacity-45` to its classes.

- [ ] **Step 5: Check everything**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean.

Smoke check in demo mode on port 3300 (same setup as Task 6, Step 5): offline, tick a habit → the badge shows ☁ 1; tap it → the sheet lists "<habit> · <day> — tick"; online → the badge goes away; Manage habits offline → the notice shows and the controls are disabled. Take a phone screenshot (390 × 844) of the header with the badge and of the sheet, and look at them. Stop the server by PID.

- [ ] **Step 6: Commit**

```bash
git add src/lib/dates.ts src/lib/dates.test.ts src/lib/offline/describe.ts src/lib/offline/describe.test.ts src/lib/offline/syncStatus.ts src/lib/hooks/useSync.ts src/components/sync src/components/ui/icons.tsx src/components/calendar/CalendarHeader.tsx src/components/HabitTracker.tsx src/components/habits/HabitManager.tsx src/components/lifts/LiftsView.tsx
git commit -m "Show what waits to sync, and guard setup and sign-out offline

<Co-Authored-By line from the dispatch>"
```

---
### Task 8: Piece-2 carry-overs

Four small fixes left from piece 2, each with a test. (The fifth carry-over, the browser check of the install-time precache, is in Task 9.)

**Files:**
- Create: `src/lib/pwa/swHarness.ts` (test support), test `src/lib/pwa/swBehaviour.test.ts`
- Modify: `src/lib/pwa/swSource.ts` (`networkOrShell`)
- Modify: `src/lib/pwa/updates.ts`, `src/lib/pwa/updates.test.ts`
- Modify: `src/components/pwa/ServiceWorkerSetup.tsx`

**Interfaces:**
- Consumes: `swScript` from `./swSource`.
- Produces: `ORIGIN`, `loadWorker(network: (request: WorkerRequest) => Promise<Response>, version?: string)` → `{ navigate(path?: string): { answer: Promise<Response>; background: Promise<unknown> }; install(): Promise<void>; savedShell(): Promise<Response | undefined> }`, `type WorkerRequest = { url: string; method: string; mode: string }`.

- [ ] **Step 1: The worker harness**

Create `src/lib/pwa/swHarness.ts`:

```ts
import { swScript } from "./swSource";

/**
 * Runs the service worker source in Node with fake caches and a fake
 * network, so its fetch rules get unit tests. Test support only: the app
 * never imports this.
 */

export const ORIGIN = "https://app.test";

export type WorkerRequest = { url: string; method: string; mode: string };
type Listener = (event: Record<string, unknown>) => void;

const href = (input: unknown) =>
  new URL(typeof input === "string" ? input : input instanceof URL ? input.href : (input as { url: string }).url, ORIGIN).href;
const withoutSearch = (url: string) => url.split("?")[0];

/** Node's Request refuses relative URLs and navigate mode; the worker needs both. */
class WorkerRequestShim implements WorkerRequest {
  url: string;
  method: string;
  mode: string;
  constructor(input: unknown, init: { method?: string; mode?: string } = {}) {
    this.url = href(input);
    this.method = init.method ?? "GET";
    this.mode = init.mode ?? "cors";
  }
}

export function loadWorker(network: (request: WorkerRequest) => Promise<Response>, version = "test") {
  const listeners = new Map<string, Listener[]>();
  const stores = new Map<string, Map<string, Response>>();

  const caches = {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        async match(request: unknown, options?: { ignoreSearch?: boolean }) {
          const key = href(request);
          const hit = options?.ignoreSearch
            ? [...store].find(([k]) => withoutSearch(k) === withoutSearch(key))?.[1]
            : store.get(key);
          return hit?.clone();
        },
        async put(request: unknown, response: Response) {
          store.set(href(request), response.clone());
        },
        async addAll(requests: unknown[]) {
          for (const request of requests) {
            const response = await network(new WorkerRequestShim(request));
            if (!response.ok) throw new TypeError(`addAll: HTTP ${response.status}`);
            store.set(href(request), response);
          }
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    skipWaiting() {},
    clients: { claim: async () => {} },
  };

  const workerFetch = (input: unknown) =>
    network(typeof input === "string" || input instanceof URL ? new WorkerRequestShim(input) : (input as WorkerRequest));

  // The worker's own globals. Response, URL and the timers come from Node.
  new Function("self", "caches", "fetch", "Request", swScript(version))(self, caches, workerFetch, WorkerRequestShim);

  function dispatch(type: string, extra: Record<string, unknown>) {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | null = null;
    const event = {
      ...extra,
      waitUntil: (work: Promise<unknown>) => void waits.push(work),
      respondWith: (response: Response | Promise<Response>) => void (answer = Promise.resolve(response)),
    };
    for (const listener of listeners.get(type) ?? []) listener(event);
    return { answer, background: Promise.allSettled(waits) };
  }

  return {
    /** A page navigation: the worker's answer, and its background work (saving the page). */
    navigate(path = "/") {
      const { answer, background } = dispatch("fetch", { request: new WorkerRequestShim(path, { mode: "navigate" }) });
      return { answer: answer ?? Promise.reject(new Error("The worker did not answer.")), background };
    },
    async install() {
      await dispatch("install", {}).background;
    },
    /** The page the worker keeps for offline launches, if any. */
    async savedShell() {
      const pages = [...stores].find(([name]) => name.startsWith("hj-pages-"))?.[1];
      return pages?.get(href("/"))?.clone();
    },
  };
}
```

- [ ] **Step 2: The worker's navigation rules, test first**

Create `src/lib/pwa/swBehaviour.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWorker, type WorkerRequest } from "./swHarness";

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });

let reply: (request: WorkerRequest) => Promise<Response>;
let worker: ReturnType<typeof loadWorker>;

beforeEach(() => {
  worker = loadWorker((request) => reply(request));
});
afterEach(() => vi.useRealTimers());

/** One online launch, so the worker has a saved page. */
async function saveShell(body = "<p>v1</p>") {
  reply = async () => html(body);
  const first = worker.navigate("/");
  await first.answer;
  await first.background;
}

describe("navigations", () => {
  it("answer from the network and save the page for offline launches", async () => {
    await saveShell("<p>v1</p>");
    expect(await (await worker.savedShell())?.text()).toBe("<p>v1</p>");
  });

  it("open the saved page when the server answers with an error", async () => {
    await saveShell();
    reply = async () => html("<p>down</p>", 503);
    const { answer } = worker.navigate("/");
    const response = await answer;
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>v1</p>");
  });

  it("pass a server error through when no page is saved", async () => {
    reply = async () => html("<p>down</p>", 503);
    expect((await worker.navigate("/").answer).status).toBe(503);
  });

  it("never save an error page or a page that is not HTML", async () => {
    reply = async () => html("<p>down</p>", 503);
    await worker.navigate("/").background;
    reply = async () => new Response("{}", { headers: { "content-type": "application/json" } });
    await worker.navigate("/").background;
    expect(await worker.savedShell()).toBeUndefined();
  });

  it("open the saved page when the network fails, and an error without one", async () => {
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    expect((await worker.navigate("/").answer).type).toBe("error");
    await saveShell();
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await (await worker.navigate("/").answer).text()).toBe("<p>v1</p>");
  });

  it("open the saved page after 3 s on a weak signal", async () => {
    await saveShell();
    vi.useFakeTimers();
    reply = () => new Promise(() => {});
    const { answer } = worker.navigate("/");
    await vi.advanceTimersByTimeAsync(3000);
    expect(await (await answer).text()).toBe("<p>v1</p>");
  });
});
```

Run: `npx vitest run src/lib/pwa/swBehaviour.test.ts`
Expected: "open the saved page when the server answers with an error" FAILS (status 503); the others PASS. If another test fails, the harness is wrong: fix the harness, never the worker, until only that one fails.

- [ ] **Step 3: The 5xx fallback**

In `src/lib/pwa/swSource.ts`, in `networkOrShell`, replace `if (first) return first;` with:

```js
    // A server error is no better than no answer: open the saved page when there is one.
    if (first && first.status >= 500) return (await savedShell()) || first;
    if (first) return first;
```

Run the test file again → PASS. Run `npx vitest run src/lib/pwa/swSource.test.ts` → still PASS (the script still parses).

- [ ] **Step 4: A tap on a redundant worker reloads**

Add to `describe("applyUpdate")` in `src/lib/pwa/updates.test.ts`:

```ts
  it("reloads at once when the waiting worker turned redundant", () => {
    const worker = new FakeWorker();
    worker.state = "redundant";
    const reload = vi.fn();
    applyUpdate(worker, new EventTarget(), reload);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });
```

Run `npx vitest run src/lib/pwa/updates.test.ts` → FAIL. In `applyUpdate` (`src/lib/pwa/updates.ts`), after the `activating`/`activated` early return, add:

```ts
  // A redundant worker can never take over: a newer one replaced it, or the
  // browser dropped it. A plain reload opens whatever version is current.
  if (worker.state === "redundant") {
    reload();
    return;
  }
```

Run → PASS.

- [ ] **Step 5: The development unregister promises**

In `src/components/pwa/ServiceWorkerSetup.tsx`, replace the development branch's chain with:

```ts
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registered) => registered.unregister())))
        .catch(() => {});
```

so a rejected `unregister()` no longer leaves an unhandled rejection in the console.

- [ ] **Step 6: Check everything and commit**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean.

```bash
git add src/lib/pwa/swHarness.ts src/lib/pwa/swBehaviour.test.ts src/lib/pwa/swSource.ts src/lib/pwa/updates.ts src/lib/pwa/updates.test.ts src/components/pwa/ServiceWorkerSetup.tsx
git commit -m "Open the saved page on a server error, and test the worker's rules

<Co-Authored-By line from the dispatch>"
```

---

### Task 9: The offline walk, the precache check and the README

The whole feature in a real browser, in demo mode, against a production build. Fix what the walk finds (each fix with a unit test where the cause is in `src/lib`), then document the feature.

**Files:**
- Create (outside the repo): `/tmp/claude-1000/hj-walk/offline/walk-offline.mjs`, `/tmp/claude-1000/hj-walk/offline/check-precache.mjs`, and copies of the piece-1/2 walks
- Modify: `README.md`
- Modify: any `src/` file a walk failure points at (with a test)

**Interfaces:**
- Consumes: the whole branch. Copy UI strings from the Global Constraints when you assert them.
- Produces: the walk report in the dispatch's report file.

- [ ] **Step 1: Set up**

1. `mkdir -p /tmp/claude-1000/hj-walk/offline`. `playwright-core` is installed in `/tmp/claude-1000/hj-walk/`, so scripts in `offline/` resolve it from the parent folder. Use the system Chrome: `executablePath: "/usr/bin/google-chrome"`, headless.
2. Copy the piece-1/2 helpers and walks you need (`mobile-lib.mjs`, `walk-phone.mjs`, `walk-desktop.mjs`, and the piece-2 install/update walks) into `offline/`. In the copies, set BASE to `http://localhost:3300` and the screenshot folder to the dispatch's workspace `shots/`. Never edit the originals.
3. Build and serve in demo mode — `NEXT_PUBLIC_*` values are baked in at build time, so both commands need them empty:

```bash
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm start -- -p 3300   # in the background
```

A production build hides "Load demo data". Make the demo journal in a dev server first (`npm run dev -- -p 3301`, sign up, Load demo data), save its `localStorage` with Playwright's `context.storageState()`, stop that server, and load that state into each production context. Stop every server you start: find its PID with `ss -ltnp | grep :PORT` and kill that PID. Never use `pkill -f "next dev"`.

- [ ] **Step 2: Write and run `walk-offline.mjs`**

Run each check at 390 × 844 (touch, phone layout) and the core ones (1, 4, 5) again at 1280 × 800. Use `context.setOffline(true|false)` for the network. The demo store's rows live in `localStorage["habit-journal/v1"]` (`entries`: `{ habit_id, date, updated_at, … }`); a check that plays "another device" edits that row with `page.evaluate`. Each check prints `PASS`/`FAIL` with what it measured.

1. **Offline tick survives a reload.** Offline → tap a plain habit on Today → the banner reads exactly `Offline — changes save on this phone and sync when you're back online.` → the badge's label says 1 change waits → reload the page (still offline) → the tick is on screen → online → within 5 s the badge is gone and `localStorage["habit-journal/v1"]` holds the entry.
2. **Offline photo.** Offline → open an entry, add a photo (`setInputFiles` with a small JPEG) → save → the photo shows → online → the badge clears → the entry in the demo store names the photo path, and the demo photo store (`habit-journal-photos` IndexedDB) has it.
3. **Offline workout with a new exercise.** Offline → log a set for a new exercise name in the Gym entry → online → the demo store has one exercise with that name, and the entry's workout names that exercise's id.
4. **Conflict, newer elsewhere.** Online, note the Gym row's `updated_at` for today. Offline → change the amount/tick → write the demo store's row with new content and `updated_at` = now + 1 s (after the edit) → online → the toast reads `Gym · <Mon D>: kept a newer change from another device.` and the screen shows the other device's content.
5. **Conflict, older elsewhere.** As 4, but the other device's `updated_at` = the edit time − 60 s (different from the original) → online → no toast, and the demo store holds the phone's edit.
6. **Setup offline.** Offline → open Manage habits → `Needs a connection` shows and every input and button in the body is disabled → on Lifts, the rename button is disabled.
7. **Sign-out guard.** Offline → tick → sign out → the dialog reads `1 change hasn't synced yet.` → **Sign out anyway** → the sign-in form shows → sign in again (online) → the change syncs. Then: offline → tick → sign out → **Sync first** while offline → the dialog stays and a toast says the changes could not sync → online → **Sync first** → signed out.
8. **Cold start offline.** With the journal loaded once online, close the page; offline, open a new page at `/` → the journal (not "You're offline") shows today's rows.
9. **No horizontal scroll.** In every state above, `document.documentElement.scrollWidth <= innerWidth`.

Take screenshots of: the header with the badge (☁ 1), the sync sheet with one waiting and one failed change (make one fail by writing a bad row, or skip the failed half and say so), Manage habits offline, the sign-out dialog — at 390 × 844, light and dark theme. Look at each one.

- [ ] **Step 3: The install-time precache check (piece 2's N2)**

`check-precache.mjs`, against the production server: a fresh context (no storage) → open `/` online → wait until `navigator.serviceWorker.ready` and `caches.keys()` lists `hj-pages-…` and `hj-static-…` → without any second online navigation, `context.setOffline(true)` → open a **new** page at `/` → the app's HTML loads (title "Habit Journal", the sign-in form or the journal renders) and no Next chunk request fails (`page.on("requestfailed")` sees none under `/_next/static/`).

- [ ] **Step 4: The earlier walks still pass**

Run your copies of the piece-1 phone walk at 390 × 844 and 412 × 915, the desktop walk at 1280, and the piece-2 install and update walks. Every line must pass. If a walk's old expectation conflicts with this piece's spec (for example the banner text), change the walk copy to the spec and say so in the report.

- [ ] **Step 5: Fix what failed**

For each failure: find the cause (read the code, log, reproduce), write a failing unit test when the cause is in `src/lib`, fix it, rerun the walk item. Commit each fix on its own, in the repo's style.

- [ ] **Step 6: The README**

Add a section after the PWA section of `README.md`:

```md
### Offline logging

Logging works with no network: ticks, amounts, notes, workouts (with new exercises) and entry photos save on the phone at once and sync when the network comes back. The phone keeps a copy of your journal in IndexedDB, so the app also opens offline.

- **Sync badge.** ☁ N in the header counts the changes waiting to sync; a spinner shows while they send; "!" means one could not sync or the session ended. Tap it for the list, Retry/Discard, and Sync now.
- **Conflicts.** The newest edit wins per habit and day. Before it writes, the phone reads the server's row; if another device wrote it after your edit, the phone keeps that row and says so.
- **Setup needs a connection.** Adding, renaming, recolouring, reordering or deleting habits and subtasks, and renaming exercises, wait for the network.
- **Signing out** with changes waiting asks first. "Sign out anyway" keeps them on this phone for your next sign-in here; the journal copy is deleted.

Code: `src/lib/offline/` (`ops.ts` the outbox rules, `idb.ts` the storage, `sync.ts` the engine, `offlineStore.ts` the store the app uses). Design: `docs/superpowers/specs/2026-12-18-offline-sync-design.md`.
```

If the README has no PWA section, put it after the section that describes the phone layout.

- [ ] **Step 7: Final checks and commit**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean. Stop every server.

```bash
git add README.md
git commit -m "Document offline logging and the sync badge

<Co-Authored-By line from the dispatch>"
```

The report lists every walk item with PASS/FAIL and the measured values, the precache check, the earlier walks' result lines, the screenshots, and each fix commit with its cause.
