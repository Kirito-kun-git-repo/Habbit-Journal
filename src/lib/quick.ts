import type { EntryDraft, Habit, HabitEntry, HabitItem, Subtask } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
import { UNNAMED, changeItem, changeUnnamed, countText, itemName, unnamedAmount } from "@/lib/items";
import { formatAmount, storedCompleted } from "@/lib/schedule";

/** What one tap in the Today view or the grid asks for. */
export type QuickChange =
  | { kind: "toggle" }
  | { kind: "subtask"; id: string }
  | { kind: "amount"; value: number }
  /** One more or one less of a book or topic; null is the part with no name. A step, not a total, so fast taps add up. */
  | { kind: "item"; id: string | null; delta: 1 | -1 };

export function emptyDraft(habitId: string, date: ISODate): EntryDraft {
  return {
    habit_id: habitId,
    date,
    completed: false,
    completed_subtasks: [],
    note: null,
    photo_paths: [],
    subtask_photos: {},
    amount: null,
    workout: [],
    items: [],
    parts: [],
  };
}

/** The saved entry as a draft — only the columns an upsert writes, arrays copied. */
export function draftFromEntry(entry: HabitEntry): EntryDraft {
  return {
    habit_id: entry.habit_id,
    date: entry.date,
    completed: entry.completed,
    completed_subtasks: [...entry.completed_subtasks],
    note: entry.note,
    photo_paths: [...entry.photo_paths],
    subtask_photos: { ...entry.subtask_photos },
    amount: entry.amount,
    workout: entry.workout,
    items: entry.items,
    parts: entry.parts,
  };
}

/**
 * Nothing in the draft is worth a row. Ticks left over from a deleted subtask
 * don't count, but every photo does — even one filed under a deleted subtask —
 * because deleting the entry deletes every photo it points at.
 */
export function isEmptyDraft(draft: EntryDraft, subtasks: Subtask[]): boolean {
  const live = new Set(subtasks.map((s) => s.id));
  return (
    !draft.completed &&
    !draft.completed_subtasks.some((id) => live.has(id)) &&
    !((draft.amount ?? 0) > 0) &&
    draft.workout.length === 0 &&
    draft.items.length === 0 &&
    // An op queued by an older build has no parts.
    (draft.parts ?? []).length === 0 &&
    !draft.note?.trim() &&
    draft.photo_paths.length === 0 &&
    Object.keys(draft.subtask_photos).length === 0
  );
}

/**
 * The entry one tap leaves behind, or `null` when the tap emptied it and the
 * row should go. On a workout habit, an untick takes the tick away, and the
 * logged sets of that split with it (Undo brings both back); the note, photos
 * and amount stay. A row is only deleted once nothing at all is left, so no
 * grey "logged, not completed" dot is left behind in the grid.
 */
export function applyQuick(
  habit: Habit,
  date: ISODate,
  entry: HabitEntry | undefined,
  subtasks: Subtask[],
  change: QuickChange,
): EntryDraft | null {
  const next = entry ? draftFromEntry(entry) : emptyDraft(habit.id, date);

  if (change.kind === "toggle") {
    next.completed = !next.completed;
    // A workout habit without splits has one group; unticking it drops its sets.
    if (!next.completed && habit.tracking === "workout" && subtasks.length === 0) {
      next.workout = next.workout.filter((block) => block.subtask_id !== null);
    }
  } else if (change.kind === "subtask") {
    if (next.completed_subtasks.includes(change.id)) {
      next.completed_subtasks = next.completed_subtasks.filter((id) => id !== change.id);
      // The dialog drops an unticked split's sets on save; a quick untick agrees.
      // A habit switched away from Workout keeps its sets, as the dialog does.
      if (habit.tracking === "workout") {
        next.workout = next.workout.filter((block) => block.subtask_id !== change.id);
      }
    } else {
      next.completed_subtasks = [...next.completed_subtasks, change.id];
    }
  } else if (change.kind === "item") {
    Object.assign(
      next,
      change.id === null ? changeUnnamed(next, change.delta) : changeItem(next, change.id, change.delta),
    );
  } else {
    next.amount = change.value > 0 ? change.value : null;
    // Nothing logged means nothing to name.
    if (next.amount === null) next.items = [];
  }

  next.completed = storedCompleted(habit, next, subtasks);
  return isEmptyDraft(next, subtasks) ? null : next;
}

/** Toast text for a quick change: "Read done", "Gym · Legs unticked", "DSA · 5 questions". */
export function describeQuick(
  habit: Habit,
  previous: HabitEntry | undefined,
  subtasks: Subtask[],
  change: QuickChange,
  items: HabitItem[] = [],
): string {
  if (change.kind === "toggle") {
    return `${habit.name} ${previous?.completed ? "unticked" : "done"}`;
  }
  if (change.kind === "subtask") {
    const name = subtasks.find((s) => s.id === change.id)?.name ?? "Subtask";
    const wasTicked = previous?.completed_subtasks.includes(change.id) ?? false;
    return `${habit.name} · ${name} ${wasTicked ? "unticked" : "done"}`;
  }
  if (change.kind === "item") {
    const day = { amount: previous?.amount ?? null, items: previous?.items ?? [] };
    const name = change.id === null ? UNNAMED : itemName(items, change.id);
    const after = change.id === null ? changeUnnamed(day, change.delta) : changeItem(day, change.id, change.delta);
    const count =
      change.id === null ? unnamedAmount(after) : (after.items.find((item) => item.item_id === change.id)?.count ?? 0);
    return `${habit.name} · ${name} · ${count > 0 ? countText(count, habit.unit) : "cleared"}`;
  }
  if (change.value <= 0) return `${habit.name} · cleared`;
  return `${habit.name} · ${formatAmount(change.value)}${habit.unit ? ` ${habit.unit}` : ""}`;
}
