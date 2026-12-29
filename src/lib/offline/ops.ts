import { entryPhotoPaths, normalizeEntry, normalizeItems, partPhotos } from "@/lib/data/normalize";
import type { EntryDraft, EntryItem, Exercise, Habit, HabitEntry, HabitItem, Subtask } from "@/lib/data/types";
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
  /**
   * Set when the entry came here from another day. If this write cannot land,
   * the entry goes back to `from`. `at` is when it moved, by the phone clock.
   */
  moved?: { from: ISODate; at: string };
};

export type EntryDeleteOp = OpBase & {
  type: "entry.delete";
  key: string;
  habitId: string;
  date: ISODate;
  editedAt: string;
  baseStamp: string | null;
  /** The day the entry moved to. This delete waits until that day's write has landed. */
  movedTo?: ISODate;
};

export type ExerciseCreateOp = OpBase & { type: "exercise.create"; id: string; name: string };
/** A book or topic typed while logging: it goes to the server before the entry that names it. */
export type ItemCreateOp = OpBase & { type: "item.create"; id: string; habitId: string; name: string };
export type PhotoUploadOp = OpBase & { type: "photo.upload"; path: string; contentType: string };
export type PhotoRemoveOp = OpBase & { type: "photo.remove"; path: string };

export type EntryOp = EntryPutOp | EntryDeleteOp;
export type Op = EntryOp | ExerciseCreateOp | ItemCreateOp | PhotoUploadOp | PhotoRemoveOp;
/** An op as the outbox holds it: `seq` is its place in the queue. */
export type StoredOp = Op & { seq: number };

/** The server's rows for one user, as last read. Pending ops never go in here. */
export type Snapshot = {
  userId: string;
  habits: Habit[];
  subtasks: Subtask[];
  exercises: Exercise[];
  items: HabitItem[];
  entries: HabitEntry[];
  /** An exercise made on this phone that the server already had: phone id → server id. */
  exerciseAliases: Record<string, string>;
  /** The same for list items. */
  itemAliases: Record<string, string>;
  savedAt: string;
};

/** What the screens show: the snapshot with the pending ops over it. */
export type View = Pick<Snapshot, "habits" | "subtasks" | "exercises" | "items" | "entries">;

/** How the outbox changes: ops to delete by seq, and ops to append. */
export type OutboxChange = { remove: number[]; add: Op[] };

export type Decision = "send" | "already" | "keepServer";

export const entryKey = (habitId: string, date: ISODate) => `${habitId}|${date}`;

export function isEntryOp(op: Op): op is EntryOp {
  return op.type === "entry.put" || op.type === "entry.delete";
}

/**
 * The habit and day an entry photo belongs to, read from its path
 * (userId/habitId/YYYY-MM-DD-uuid.ext). Null for habit and subtask icons and covers.
 */
export function photoKey(path: string): string | null {
  const [, folder, file] = path.split("/");
  const date = file?.slice(0, 10) ?? "";
  if (!folder || folder === "habits" || folder === "subtasks" || folder === "items" || folder === "profile") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || file[10] !== "-") return null;
  return entryKey(folder, date);
}

/** Every photo a draft names. */
export function draftPaths(draft: EntryDraft): string[] {
  // An op queued by an older build has no parts.
  return [...draft.photo_paths, ...Object.values(draft.subtask_photos), ...partPhotos(draft.parts)];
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
  const items = [...snapshot.items];
  for (const op of [...ops].sort((a, b) => a.seq - b.seq)) {
    if (op.type === "entry.put") {
      entries.set(op.key, entryFromDraft(op.draft, entries.get(op.key), op.userId, op.editedAt));
    } else if (op.type === "entry.delete") {
      entries.delete(op.key);
    } else if (op.type === "exercise.create" && !exercises.some((e) => e.id === op.id)) {
      exercises.push({ id: op.id, user_id: op.userId, name: op.name, created_at: op.createdAt, updated_at: op.createdAt });
    } else if (op.type === "item.create" && !items.some((i) => i.id === op.id)) {
      items.push({
        id: op.id,
        habit_id: op.habitId,
        user_id: op.userId,
        name: op.name,
        finished_on: null,
        image_path: null,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      });
    }
  }
  return {
    habits: snapshot.habits,
    subtasks: snapshot.subtasks,
    exercises: exercises.sort((a, b) => a.name.localeCompare(b.name)),
    items,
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
  const merged: EntryOp = { ...next, baseStamp: previous.baseStamp };
  // An edit of a day whose entry has just moved there is still that move.
  if (merged.type === "entry.put" && previous.type === "entry.put") merged.moved ??= previous.moved;
  return { remove: [previous.seq], add: [merged] };
}

/**
 * Moves an entry: a put for the new day, then a delete of the old day that
 * waits for it. Photo paths stay as they are, also when they hold the old date.
 * A move of an entry whose last move is still waiting starts from the first
 * day, so the server keeps that day's row until the final one lands.
 */
export function moveOps(
  queue: StoredOp[],
  put: EntryPutOp,
  del: EntryDeleteOp,
  inFlight: number | null,
): OutboxChange & { put: StoredOp[] } {
  const waiting = queue.find(
    (op): op is StoredOp & EntryPutOp => op.type === "entry.put" && op.key === del.key && !!op.moved && op.seq !== inFlight,
  );
  const first = waiting?.moved?.from ?? del.date;
  const to = put.draft.date;
  // Back on the day it started from: no longer a move.
  const moved = first === to ? undefined : { from: first, at: put.editedAt };
  const a = mergeEntryOp(queue, { ...put, moved }, inFlight);
  const b = mergeEntryOp(queue, { ...del, movedTo: to }, inFlight);
  return {
    // A failed write of the last move would only bring the entry back there.
    remove: [...new Set([...a.remove, ...b.remove, ...(waiting ? [waiting.seq] : [])])],
    add: [...a.add, ...b.add],
    put: waiting && moved ? queue.filter((op) => isMoveDelete(op, waiting)).map((op) => ({ ...op, movedTo: to }) as StoredOp) : [],
  };
}

/** Whether `op` is the delete of the day that `put` moved its entry from. */
export function isMoveDelete(op: StoredOp, put: EntryPutOp): op is StoredOp & EntryDeleteOp {
  return (
    op.type === "entry.delete" &&
    op.habitId === put.draft.habit_id &&
    op.date === put.moved?.from &&
    op.movedTo === put.draft.date
  );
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

/** A day's items under the server's ids. Two that turn out to be the same become one, with the counts added. */
export function withServerItems(items: EntryItem[], aliases: Record<string, string>): EntryItem[] {
  return normalizeItems(items.map((item) => ({ ...item, item_id: aliases[item.item_id] ?? item.item_id })));
}

/** The server already had this item under another id: point queued entries at it. */
export function rewriteItemId(queue: StoredOp[], from: string, to: string): StoredOp[] {
  return queue.flatMap((op): StoredOp[] => {
    // An op queued by an older build has no items.
    if (op.type !== "entry.put" || !op.draft.items?.some((item) => item.item_id === from)) return [];
    return [{ ...op, draft: { ...op.draft, items: withServerItems(op.draft.items, { [from]: to }) } }];
  });
}

/** A discarded name never reaches the server: waiting and failed entries let it go. Their amount stays. */
export function withoutItem(queue: StoredOp[], id: string): StoredOp[] {
  return queue.flatMap((op): StoredOp[] => {
    if (op.type !== "entry.put" || !op.draft.items?.some((item) => item.item_id === id)) return [];
    return [{ ...op, draft: { ...op.draft, items: op.draft.items.filter((item) => item.item_id !== id) } }];
  });
}

const CONTENT = ["completed", "completed_subtasks", "note", "photo_paths", "subtask_photos", "amount", "workout", "items", "parts"] as const;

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
  // A move goes to an empty day only. This row was there first.
  if (op.type === "entry.put" && op.moved && stampMs(server.updated_at) < stampMs(op.moved.at)) return "keepServer";
  return stampMs(server.updated_at) > stampMs(op.editedAt) ? "keepServer" : "send";
}

/** Photos a dropped edit named that neither the kept row nor the row it started from name. */
export function orphanedPhotos(draft: EntryDraft, kept: HabitEntry | null, before: HabitEntry | undefined): string[] {
  const keep = new Set([...(kept ? entryPhotoPaths(kept) : []), ...(before ? entryPhotoPaths(before) : [])]);
  return draftPaths(draft).filter((path) => !keep.has(path));
}
