/**
 * What the phone Grid's day dialog shows: the day's pictures, a one-line
 * summary, and the workout as it was logged. Pure functions over plain data.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`, as in schedule.ts.
 */
import { entryPhotoPaths } from "@/lib/data/normalize";
import type { Exercise, Habit, HabitEntry, HabitItem, Subtask, WorkoutSet } from "@/lib/data/types";
import { countText, itemNames, usesList } from "@/lib/items";

/**
 * A picture at least this much taller than wide fills the dialog, with the
 * details on a panel over it. A wider one would leave the panel no room, so it
 * sits above the details.
 */
export const TALL_RATIO = 1.3;

/**
 * Whether a tap on the cell opens the dialog. A plain tick habit ticks in
 * place, until its day has a photo or a note: then the tap is to look at them.
 */
export function opensPeek(habit: Habit, entry: HabitEntry | undefined, subtaskCount: number): boolean {
  const plain = habit.tracking === "check" && subtaskCount === 0;
  if (!plain) return true;
  return Boolean(entry && (entryPhotoPaths(entry).length > 0 || entry.note?.trim()));
}

/** The day's own photos, or the cover of its book when it has none: what the grid cell draws first. */
export function peekPictures(entry: HabitEntry | undefined, cover?: string): string[] {
  const photos = entry ? entryPhotoPaths(entry) : [];
  return photos.length > 0 || !cover ? photos : [cover];
}

export type PeekExercise = { name: string; sets: WorkoutSet[] };
/** `label` is null for a habit with no splits. */
export type PeekGroup = { label: string | null; exercises: PeekExercise[] };

/**
 * The day's workout by split, in the habit's order. Blocks of a deleted split
 * are left out, as the entry dialog hides them. An exercise with no logged set
 * stays in its place.
 */
export function peekWorkout(entry: HabitEntry | undefined, subtasks: Subtask[], exercises: Exercise[]): PeekGroup[] {
  if (!entry || entry.workout.length === 0) return [];
  const names = new Map(exercises.map((exercise) => [exercise.id, exercise.name]));
  const splits: { id: string | null; label: string | null }[] = [
    ...subtasks.map((subtask) => ({ id: subtask.id as string | null, label: subtask.name as string | null })),
    { id: null, label: subtasks.length > 0 ? "Workout" : null },
  ];
  const groups: PeekGroup[] = [];
  for (const split of splits) {
    const blocks = entry.workout.filter((block) => block.subtask_id === split.id);
    if (blocks.length === 0) continue;
    groups.push({
      label: split.label,
      exercises: blocks.map((block) => ({
        name: names.get(block.exercise_id) ?? "Unknown exercise",
        sets: block.sets,
      })),
    });
  }
  return groups;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The day in one line, for the folded dialog: "Bench · 3 exercises · 10 sets",
 * "2 chapters · Atomic Habits", "Done · note".
 */
export function peekSummary(
  habit: Habit,
  entry: HabitEntry | undefined,
  subtasks: Subtask[],
  items: HabitItem[] = [],
  exercises: Exercise[] = [],
): string {
  if (!entry) return "Nothing logged";
  const parts: string[] = [];

  if (habit.tracking === "amount") {
    const amount = entry.amount ?? 0;
    if (amount > 0) parts.push(countText(amount, habit.unit));
    const names = itemNames(habit, entry, items);
    if (usesList(habit) && names) parts.push(names);
  } else {
    const ticked = subtasks.filter((subtask) => entry.completed_subtasks.includes(subtask.id));
    if (ticked.length > 0) parts.push(ticked.map((subtask) => subtask.name).join(", "));
    else if (entry.completed) parts.push("Done");

    const logged = peekWorkout(entry, subtasks, exercises).flatMap((group) => group.exercises);
    if (logged.length > 0) {
      parts.push(plural(logged.length, "exercise"));
      const sets = logged.reduce((sum, exercise) => sum + exercise.sets.length, 0);
      if (sets > 0) parts.push(plural(sets, "set"));
    }
  }

  if (entry.note?.trim()) parts.push("note");
  return parts.length > 0 ? parts.join(" · ") : "Not done";
}
