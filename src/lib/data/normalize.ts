import {
  DEFAULT_SETTINGS,
  type EntryItem,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type Schedule,
  type SubtaskPhotos,
  type Tracking,
  type WorkoutBlock,
  type WorkoutSet,
  type EntryPart,
} from "./types";

export const MAX_REPS = 999;
export const MAX_WEIGHT = 1000;

const SCHEDULES: readonly Schedule[] = ["daily", "weekly", "weekdays"];
const TRACKING: readonly Tracking[] = ["check", "amount", "workout"];

/** A finite number, or null. Numeric strings count: forms and JSON both hand those over. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** The longest description the database takes. */
export const DESCRIPTION_MAX = 500;

/** A description as it is stored: trimmed, cut to the limit, null when empty. */
export function cleanDescription(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, DESCRIPTION_MAX).trim();
  return text ? text : null;
}

/**
 * Habits written before schedules existed carry none of these settings —
 * old localStorage rows, or a database read before migration 0006 ran. They
 * come out as daily tick habits, which is exactly how they behaved.
 */
export function normalizeHabit(
  row: Omit<Habit, keyof HabitSettings | "archived_on" | "description"> &
    Partial<HabitSettings> & { archived_on?: unknown; description?: unknown },
): Habit {
  const schedule = SCHEDULES.includes(row.schedule as Schedule)
    ? (row.schedule as Schedule)
    : DEFAULT_SETTINGS.schedule;
  const tracking = TRACKING.includes(row.tracking as Tracking)
    ? (row.tracking as Tracking)
    : DEFAULT_SETTINGS.tracking;
  const weekdays = Array.isArray(row.weekdays)
    ? [...new Set(row.weekdays.map(toNumber))]
        .filter((day): day is number => day !== null && Number.isInteger(day) && day >= 0 && day <= 6)
        .sort((a, b) => a - b)
    : [];
  const target = toNumber(row.target);
  const unit = typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : null;

  return {
    ...row,
    schedule,
    weekdays,
    tracking,
    target: target !== null && target > 0 ? target : null,
    unit,
    has_list: row.has_list === true,
    // Missing before migration 0011.
    has_parts: row.has_parts === true,
    // Missing before migration 0010, and in rows saved before descriptions existed.
    description: cleanDescription(row.description),
    // Missing before migration 0007, and in rows saved before archives existed.
    archived_on:
      typeof row.archived_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.archived_on)
        ? row.archived_on
        : null,
  };
}

/** One set as stored, or null when it breaks the limits. An empty weight is bodyweight. */
export function normalizeSet(raw: unknown): WorkoutSet | null {
  if (!raw || typeof raw !== "object") return null;
  const { weight, reps } = raw as { weight?: unknown; reps?: unknown };

  const count = toNumber(reps);
  if (count === null || !Number.isInteger(count) || count < 1 || count > MAX_REPS) return null;

  if (weight === null || weight === undefined || weight === "") return { weight: null, reps: count };
  const kg = toNumber(weight);
  if (kg === null || kg < 0 || kg > MAX_WEIGHT) return null;
  return { weight: kg, reps: count };
}

/** Blocks with their bad sets dropped. One with no sets stays, as an exercise of the day; one with no exercise goes. */
export function normalizeWorkout(raw: unknown): WorkoutBlock[] {
  if (!Array.isArray(raw)) return [];
  const blocks: WorkoutBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { subtask_id, exercise_id, sets } = item as Record<string, unknown>;
    if (typeof exercise_id !== "string" || !exercise_id) continue;
    if (!Array.isArray(sets)) continue;
    const clean = sets.map(normalizeSet).filter((set): set is WorkoutSet => set !== null);
    blocks.push({
      subtask_id: typeof subtask_id === "string" && subtask_id ? subtask_id : null,
      exercise_id,
      sets: clean,
    });
  }
  return blocks;
}

/** Items with bad counts dropped. An item named twice becomes one, with the counts added. */
export function normalizeItems(raw: unknown): EntryItem[] {
  if (!Array.isArray(raw)) return [];
  const counts = new Map<string, number>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { item_id, count } = item as Record<string, unknown>;
    const n = toNumber(count);
    if (typeof item_id !== "string" || !item_id || n === null || n <= 0) continue;
    counts.set(item_id, Math.round(((counts.get(item_id) ?? 0) + n) * 100) / 100);
  }
  // A count below 0.005 rounds to nothing.
  return [...counts].filter(([, count]) => count > 0).map(([item_id, count]) => ({ item_id, count }));
}

/** The counts cut down until their sum fits the amount, from the last item first. */
function fitItems(items: EntryItem[], amount: number | null): EntryItem[] {
  let left = amount ?? 0;
  return items.flatMap(({ item_id, count }) => {
    const kept = Math.round(Math.min(count, left) * 100) / 100;
    if (kept <= 0) return [];
    left = Math.round((left - kept) * 100) / 100;
    return [{ item_id, count: kept }];
  });
}

export const PART_TITLE_MAX = 120;
export const PART_NOTE_MAX = 2000;
export const PARTS_MAX = 50;

/** The cards of a day as they may be stored: bad shapes dropped, text cut to its limit. */
export function normalizeParts(value: unknown): EntryPart[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const parts: EntryPart[] = [];
  for (const part of value) {
    if (!part || typeof part !== "object") continue;
    const { id, title, photo_path, note } = part as Record<string, unknown>;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    parts.push({
      id,
      title: typeof title === "string" ? title.slice(0, PART_TITLE_MAX) : "",
      photo_path: typeof photo_path === "string" && photo_path ? photo_path : null,
      note: typeof note === "string" ? note.slice(0, PART_NOTE_MAX) : "",
    });
    if (parts.length === PARTS_MAX) break;
  }
  return parts;
}

/** An entry row as either store might hand it over, old shapes included. */
type StoredEntry = Omit<HabitEntry, "amount" | "workout" | "items" | "parts"> & {
  parts?: unknown;
  amount?: unknown;
  workout?: unknown;
  items?: unknown;
  /** Rows from before the photo gallery. */
  photo_path?: string | null;
};

/**
 * Rows written before the photo gallery existed carry a single `photo_path`,
 * and rows written before amounts and workouts carry neither field. A browser
 * that has been offline since then still holds them in localStorage. Both
 * stores pass every entry through here, so the rest of the app only ever sees
 * the current shape.
 */
export function normalizeEntry(row: StoredEntry): HabitEntry {
  const paths = Array.isArray(row.photo_paths)
    ? row.photo_paths.filter(Boolean)
    : row.photo_path
      ? [row.photo_path]
      : [];
  const subtaskPhotos: SubtaskPhotos =
    row.subtask_photos && typeof row.subtask_photos === "object" ? row.subtask_photos : {};
  const parsed = toNumber(row.amount);
  const amount = parsed !== null && parsed >= 0 ? parsed : null;

  const next = {
    ...row,
    photo_paths: paths,
    subtask_photos: subtaskPhotos,
    amount,
    workout: normalizeWorkout(row.workout),
    // The amount is the score. A day can be lowered while the list is off, or from a tab with the old code.
    items: fitItems(normalizeItems(row.items), amount),
    // Missing before migration 0011, and in rows saved before cards existed.
    parts: normalizeParts(row.parts),
  };
  delete next.photo_path;
  return next;
}

/** Every stored object an entry references — what has to go when it is deleted. */
export function entryPhotoPaths(entry: HabitEntry): string[] {
  return [...entry.photo_paths, ...Object.values(entry.subtask_photos ?? {}), ...partPhotos(entry.parts)];
}

/** The photos of a day's cards, in card order. */
export function partPhotos(parts: EntryPart[] | undefined): string[] {
  return (parts ?? []).flatMap((part) => (part.photo_path ? [part.photo_path] : []));
}

/** Case and outer spaces ignored: "  Bench Press " and "bench press" clash. List items use it too. */
export function exerciseKey(name: string): string {
  return name.trim().toLowerCase();
}
