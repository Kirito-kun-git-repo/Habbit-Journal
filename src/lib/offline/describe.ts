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
      if (op.moved) {
        return `${habitName(draft.habit_id)} · ${formatMonthDay(draft.date)} — moved from ${formatMonthDay(op.moved.from)}`;
      }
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
      return `${habitName(op.habitId)} · ${formatMonthDay(op.date)} — ${
        op.movedTo ? `moved to ${formatMonthDay(op.movedTo)}` : "cleared"
      }`;
    case "exercise.create":
      return `New exercise · ${op.name}`;
    case "item.create":
      return `New list item · ${op.name}`;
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
  if (op.type === "entry.put" && op.moved) {
    return `${habitName(habitId)} · ${formatMonthDay(date)} already has an entry from another device. Yours went back to ${formatMonthDay(op.moved.from)}.`;
  }
  return `${habitName(habitId)} · ${formatMonthDay(date)}: kept a newer change from another device.`;
}

export function habitDeletedMessage(op: EntryOp, habitName: HabitName): string {
  const { habitId, date } = dayOf(op.key);
  return `${habitName(habitId)} was deleted on another device. Its ${formatMonthDay(date)} change was dropped.`;
}

export function waitingMessage(count: number): string {
  return count === 1 ? "1 change hasn't synced yet." : `${count} changes haven't synced yet.`;
}
