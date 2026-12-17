/**
 * Workout maths for the exercise log: history, records and summaries, plus
 * the draft the entry dialog edits.
 *
 * Every set lives inside an entry's `workout` blocks, so the history of one
 * exercise is a walk over all entries — any habit, any split. Pure functions
 * over plain data; nothing here touches a store.
 */
import type { HabitEntry, Subtask, WorkoutBlock, WorkoutSet } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";

/** One exercise's sets on one day, with where they were logged. */
export type Session = { date: ISODate; habitId: string; subtaskId: string | null; sets: WorkoutSet[] };

/** The heaviest weight, and the most reps in a bodyweight set; null when there is none of that kind. */
export type Best = { weight: number | null; bodyweightReps: number | null };

/** Every logged block of one exercise, oldest first, across habits and splits. */
export function exerciseHistory(entries: HabitEntry[], exerciseId: string): Session[] {
  const sessions: Session[] = [];
  for (const entry of entries) {
    for (const block of entry.workout) {
      if (block.exercise_id !== exerciseId || block.sets.length === 0) continue;
      sessions.push({
        date: entry.date,
        habitId: entry.habit_id,
        subtaskId: block.subtask_id,
        sets: block.sets,
      });
    }
  }
  return sessions.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The latest day before `before` on which this habit logged sets for this
 * split — what a new session of the split copies its exercise list from.
 */
export function lastSession(
  entries: HabitEntry[],
  habitId: string,
  subtaskId: string | null,
  before: ISODate,
): { date: ISODate; blocks: WorkoutBlock[] } | null {
  let latest: { date: ISODate; blocks: WorkoutBlock[] } | null = null;
  for (const entry of entries) {
    if (entry.habit_id !== habitId || entry.date >= before) continue;
    if (latest && entry.date <= latest.date) continue;
    const blocks = entry.workout.filter((b) => b.subtask_id === subtaskId && b.sets.length > 0);
    if (blocks.length > 0) latest = { date: entry.date, blocks };
  }
  return latest;
}

/** The most recent earlier session of an exercise, in any split — the "Last time" line. */
export function previousSession(entries: HabitEntry[], exerciseId: string, before: ISODate): Session | null {
  const earlier = exerciseHistory(entries, exerciseId).filter((s) => s.date < before);
  return earlier.length > 0 ? earlier[earlier.length - 1] : null;
}

export function bestOf(sets: WorkoutSet[]): Best {
  let weight: number | null = null;
  let bodyweightReps: number | null = null;
  for (const set of sets) {
    if (set.weight === null) bodyweightReps = Math.max(bodyweightReps ?? 0, set.reps);
    else weight = Math.max(weight ?? 0, set.weight);
  }
  return { weight, bodyweightReps };
}

/** The best reached on any date before `before`; null when the exercise has no earlier date. */
export function priorBest(entries: HabitEntry[], exerciseId: string, before: ISODate): Best | null {
  const earlier = exerciseHistory(entries, exerciseId).filter((s) => s.date < before);
  return earlier.length > 0 ? bestOf(earlier.flatMap((s) => s.sets)) : null;
}

/**
 * Which of today's sets are records. A set has to beat the prior best and
 * every earlier set today, so a tie is not a record. Weighted sets compare
 * weight, bodyweight sets compare reps. With no earlier date there is nothing
 * to beat: a first session marks nothing.
 */
export function markPRs(sets: WorkoutSet[], prior: Best | null): boolean[] {
  if (!prior) return sets.map(() => false);
  let topWeight = prior.weight;
  let topReps = prior.bodyweightReps;
  return sets.map((set) => {
    if (set.weight === null) {
      const record = prior.bodyweightReps !== null && topReps !== null && set.reps > topReps;
      topReps = Math.max(topReps ?? 0, set.reps);
      return record;
    }
    const record = prior.weight !== null && topWeight !== null && set.weight > topWeight;
    topWeight = Math.max(topWeight ?? 0, set.weight);
    return record;
  });
}

/** Volume counts weighted sets only; a bodyweight-only session reads by its reps. */
export function sessionStats(sets: WorkoutSet[]): {
  topWeight: number | null;
  volume: number;
  topReps: number;
  totalReps: number;
} {
  return {
    topWeight: bestOf(sets).weight,
    volume: sets.reduce((sum, set) => sum + (set.weight ?? 0) * set.reps, 0),
    topReps: sets.reduce((max, set) => Math.max(max, set.reps), 0),
    totalReps: sets.reduce((sum, set) => sum + set.reps, 0),
  };
}

/** "1,540" — a thousands comma and at most one decimal. */
export function formatKg(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** "60×10 · 62.5×8 · BW×12" */
export function formatSets(sets: WorkoutSet[]): string {
  return sets
    .map((set) => `${set.weight === null ? "BW" : formatKg(set.weight)}×${set.reps}`)
    .join(" · ");
}

/**
 * One line per split in an entry's workout, for Journal and Weekly cards:
 * "Chest · 4 exercises · 1,540 kg · ★ 1 PR". Splits follow the habit's order
 * and blocks without a split read "Workout". Blocks of a deleted split are
 * left out, as the entry dialog hides them.
 */
export function workoutSummary(
  entry: HabitEntry,
  subtasks: Subtask[],
  allEntries: HabitEntry[],
): string[] {
  const groups: { id: string | null; label: string }[] = [
    ...subtasks.map((s) => ({ id: s.id, label: s.name })),
    { id: null, label: "Workout" },
  ];
  const lines: string[] = [];
  for (const group of groups) {
    const blocks = entry.workout.filter((b) => b.subtask_id === group.id && b.sets.length > 0);
    if (blocks.length === 0) continue;
    const volume = blocks.reduce((sum, b) => sum + sessionStats(b.sets).volume, 0);
    const records = blocks.reduce(
      (sum, b) =>
        sum + markPRs(b.sets, priorBest(allEntries, b.exercise_id, entry.date)).filter(Boolean).length,
      0,
    );
    const parts = [group.label, `${blocks.length} ${blocks.length === 1 ? "exercise" : "exercises"}`];
    if (volume > 0) parts.push(`${formatKg(volume)} kg`);
    if (records > 0) parts.push(`★ ${records} ${records === 1 ? "PR" : "PRs"}`);
    lines.push(parts.join(" · "));
  }
  return lines;
}
