/**
 * Workout maths for the exercise log: history, records and summaries, plus
 * the draft the entry dialog edits.
 *
 * Every set lives inside an entry's `workout` blocks, so the history of one
 * exercise is a walk over all entries — any habit, any split. Pure functions
 * over plain data; nothing here touches a store.
 */
import { MAX_WEIGHT, normalizeSet } from "@/lib/data/normalize";
import type {
  Exercise,
  Habit,
  HabitEntry,
  Subtask,
  WorkoutBlock,
  WorkoutSet,
} from "@/lib/data/types";
import { formatShortDate, type ISODate } from "@/lib/dates";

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
 * The latest day before `before` on which this habit had exercises in this
 * split, with sets or not — what a new session of the split copies its exercise list from.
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
    const blocks = entry.workout.filter((b) => b.subtask_id === subtaskId);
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
    const listed = entry.workout.filter((b) => b.subtask_id === group.id);
    if (listed.length === 0) continue;
    const blocks = listed.filter((b) => b.sets.length > 0);
    const count = (n: number) => `${n} ${n === 1 ? "exercise" : "exercises"}`;
    if (blocks.length === 0) {
      lines.push(`${group.label} · ${count(listed.length)} · no sets logged`);
      continue;
    }
    const volume = blocks.reduce((sum, b) => sum + sessionStats(b.sets).volume, 0);
    const records = blocks.reduce(
      (sum, b) =>
        sum + markPRs(b.sets, priorBest(allEntries, b.exercise_id, entry.date)).filter(Boolean).length,
      0,
    );
    const parts = [group.label, count(blocks.length)];
    if (volume > 0) parts.push(`${formatKg(volume)} kg`);
    if (records > 0) parts.push(`★ ${records} ${records === 1 ? "PR" : "PRs"}`);
    if (listed.length > blocks.length) parts.push(`${listed.length - blocks.length} with no sets`);
    lines.push(parts.join(" · "));
  }
  return lines;
}

// --- draft (entry dialog) ---------------------------------------------------

/**
 * A set as the entry dialog edits it. Inputs hold strings so a half-typed
 * "62." survives a render. An unconfirmed set shows last session's values as
 * placeholders (`hint`) and is never saved.
 */
export type DraftSet = { weight: string; reps: string; confirmed: boolean; hint: WorkoutSet | null };
export type DraftBlock = { key: string; subtaskId: string | null; exerciseId: string; sets: DraftSet[] };

const emptySet = (hint: WorkoutSet | null): DraftSet => ({ weight: "", reps: "", confirmed: false, hint });

/** Reads "62,5" from a comma keyboard as 62.5. */
const toNumber = (text: string) => Number(text.trim().replace(",", "."));

/**
 * Saved blocks as the dialog opens them: every set already confirmed. One
 * saved with no sets opens as a newly added exercise does, with rows to fill.
 */
export function draftFromBlocks(blocks: WorkoutBlock[], entries: HabitEntry[] = [], date: ISODate = ""): DraftBlock[] {
  return blocks.map((block) =>
    block.sets.length === 0
      ? newBlock(block.exercise_id, block.subtask_id, previousSession(entries, block.exercise_id, date))
      : {
          key: crypto.randomUUID(),
          subtaskId: block.subtask_id,
          exerciseId: block.exercise_id,
          sets: block.sets.map((set) => ({
            weight: set.weight === null ? "" : String(set.weight),
            reps: String(set.reps),
            confirmed: true,
            hint: null,
          })),
        },
  );
}

/**
 * Last session's blocks as a fresh start: same exercises and set count, values
 * as placeholders. One with no sets then takes them from its own last sets.
 */
export function draftFromPrevious(
  blocks: WorkoutBlock[],
  subtaskId: string | null,
  entries: HabitEntry[] = [],
  date: ISODate = "",
): DraftBlock[] {
  return blocks.map((block) =>
    block.sets.length === 0
      ? newBlock(block.exercise_id, subtaskId, previousSession(entries, block.exercise_id, date))
      : {
          key: crypto.randomUUID(),
          subtaskId,
          exerciseId: block.exercise_id,
          sets: block.sets.map((set) => emptySet(set)),
        },
  );
}

/** A newly added exercise: one hinted row per set of its last session, or one empty row. */
export function newBlock(exerciseId: string, subtaskId: string | null, previous: Session | null): DraftBlock {
  return {
    key: crypto.randomUUID(),
    subtaskId,
    exerciseId,
    sets: previous ? previous.sets.map((set) => emptySet(set)) : [emptySet(null)],
  };
}

/** Logs a row, filling each empty field with last time's value. A row already logged stays as it is. */
export function confirmSet(set: DraftSet): DraftSet {
  const { hint } = set;
  return {
    ...set,
    confirmed: true,
    weight:
      set.weight.trim() === "" && hint && hint.weight !== null ? String(hint.weight) : set.weight,
    reps: set.reps.trim() === "" && hint ? String(hint.reps) : set.reps,
  };
}

/**
 * Typing into a row logs it too. The other empty field takes the hint, then
 * the hint goes, so a field the user clears stays clear — a cleared weight is
 * a bodyweight set.
 */
export function editSet(set: DraftSet, field: "weight" | "reps", value: string): DraftSet {
  const filled = confirmSet(set);
  return field === "weight"
    ? { ...filled, weight: value, hint: null }
    : { ...filled, reps: value, hint: null };
}

/**
 * − / + beside the weight: step from what the row shows (typed, else hinted,
 * else 0), within 0–1000 kg. − on a bodyweight row does nothing: a blank weight
 * is not 0 kg, and stepping down must not turn it into a weighted set.
 */
export function stepWeight(set: DraftSet, delta: number): DraftSet {
  const weight = confirmSet(set).weight;
  if (weight.trim() === "" && delta < 0) return set;
  const shown = toNumber(weight || "0");
  const base = Number.isFinite(shown) ? shown : 0;
  const next = Math.min(MAX_WEIGHT, Math.max(0, Math.round((base + delta) * 100) / 100));
  return editSet(set, "weight", String(next));
}

/** Whether a row still waits as a grey copy of an earlier set. */
export function isHinted(set: DraftSet): boolean {
  return !set.confirmed && set.hint !== null;
}

/** "Same as last time": logs every row that still shows last session's numbers. Typed rows stay as they are. */
export function confirmHinted(block: DraftBlock): DraftBlock {
  return { ...block, sets: block.sets.map((set) => (isHinted(set) ? confirmSet(set) : set)) };
}

/** "+ set": a new row hinting the row above — its logged value, else its own hint. */
export function addSet(block: DraftBlock): DraftBlock {
  const last = block.sets[block.sets.length - 1];
  const hint = last ? (draftSetValue(last) ?? last.hint) : null;
  return { ...block, sets: [...block.sets, emptySet(hint)] };
}

/** The set a row stores, or null when it is unconfirmed or out of range. */
export function draftSetValue(set: DraftSet): WorkoutSet | null {
  if (!set.confirmed) return null;
  const filled = confirmSet(set);
  const weight = filled.weight.trim();
  return normalizeSet({
    weight: weight === "" ? null : toNumber(weight),
    reps: toNumber(filled.reps),
  });
}

/** Every exercise, with its confirmed, valid sets only. One left with none keeps its place in the list. */
export function blocksFromDraft(draft: DraftBlock[]): WorkoutBlock[] {
  return draft.map((block) => ({
    subtask_id: block.subtaskId,
    exercise_id: block.exerciseId,
    sets: block.sets.map((set) => draftSetValue(set)).filter((set): set is WorkoutSet => set !== null),
  }));
}

/** Rows the user logged that a save would drop, such as a weight with no reps, in the groups shown. */
export function countLostSets(draft: DraftBlock[], groups: (string | null)[]): number {
  return draft
    .filter((block) => groups.includes(block.subtaskId))
    .flatMap((block) => block.sets)
    .filter((set) => set.confirmed && draftSetValue(set) === null).length;
}

/** The groups the log shows: ticked splits in the habit's order, or one group for a habit without splits. */
export function workoutGroups(subtasks: Subtask[], doneSubtasks: string[]): (string | null)[] {
  if (subtasks.length === 0) return [null];
  return subtasks.filter((s) => doneSubtasks.includes(s.id)).map((s) => s.id);
}

/** Whether a saved block belongs in the dialog: a live split, or the one group of a habit without splits. */
export function isShownBlock(block: WorkoutBlock, subtasks: Subtask[]): boolean {
  return block.subtask_id === null
    ? subtasks.length === 0
    : subtasks.some((s) => s.id === block.subtask_id);
}

/**
 * Copy the last session into each group that has nothing in the draft yet.
 * `copiedFrom` is keyed by split id, or "day" for a habit without splits.
 */
export function prefillGroups(
  draft: DraftBlock[],
  groups: (string | null)[],
  entries: HabitEntry[],
  habitId: string,
  date: ISODate,
): { draft: DraftBlock[]; copiedFrom: Record<string, ISODate> } {
  let next = draft;
  const copiedFrom: Record<string, ISODate> = {};
  for (const group of groups) {
    if (next.some((block) => block.subtaskId === group)) continue;
    const last = lastSession(entries, habitId, group, date);
    if (!last) continue;
    next = [...next, ...draftFromPrevious(last.blocks, group, entries, date)];
    copiedFrom[group ?? "day"] = last.date;
  }
  return { draft: next, copiedFrom };
}

/**
 * What a workout entry stores on save: the visible groups' confirmed sets,
 * plus saved blocks of splits that no longer exist — hidden, but kept so lift
 * history survives a deleted split. Blocks of a split the user unticked go.
 */
export function workoutForSave(
  saved: WorkoutBlock[],
  draft: DraftBlock[],
  groups: (string | null)[],
  subtasks: Subtask[],
): WorkoutBlock[] {
  const visible = draft.filter((block) => groups.includes(block.subtaskId));
  const hidden = saved.filter((block) => !isShownBlock(block, subtasks));
  return [...blocksFromDraft(visible), ...hidden];
}

// --- Lifts view ---------------------------------------------------------------

export type LiftPoint = { date: ISODate; top: number; volume: number; bodyweight: boolean };

/**
 * One chart point per session date, oldest first. Two blocks of the same
 * exercise on one day (two splits, or two habits) are one session here. A day
 * with any weighted set charts kilograms. A bodyweight-only day charts reps.
 */
export function liftPoints(
  entries: HabitEntry[],
  exerciseId: string,
  since: ISODate | null,
): LiftPoint[] {
  const byDate = new Map<ISODate, WorkoutSet[]>();
  for (const session of exerciseHistory(entries, exerciseId)) {
    if (since !== null && session.date < since) continue;
    byDate.set(session.date, [...(byDate.get(session.date) ?? []), ...session.sets]);
  }
  return [...byDate].map(([date, sets]) => {
    const stats = sessionStats(sets);
    return stats.topWeight !== null
      ? { date, top: stats.topWeight, volume: stats.volume, bodyweight: false }
      : { date, top: stats.topReps, volume: stats.totalReps, bodyweight: true };
  });
}

export type PersonalBest = {
  exerciseId: string;
  weight: number | null;
  bodyweightReps: number | null;
  /** The first date the record was reached. A later tie doesn't move it. */
  date: ISODate;
};

/** Every exercise with history, sorted by name, with its all-time best. */
export function personalBests(entries: HabitEntry[], exercises: Exercise[]): PersonalBest[] {
  const bests: PersonalBest[] = [];
  for (const exercise of [...exercises].sort((a, b) => a.name.localeCompare(b.name))) {
    const history = exerciseHistory(entries, exercise.id);
    if (history.length === 0) continue;
    const best = bestOf(history.flatMap((session) => session.sets));
    const reached = history.find((session) =>
      session.sets.some((set) =>
        best.weight !== null
          ? set.weight === best.weight
          : set.weight === null && set.reps === best.bodyweightReps,
      ),
    );
    bests.push({
      exerciseId: exercise.id,
      weight: best.weight,
      bodyweightReps: best.bodyweightReps,
      date: (reached ?? history[0]).date,
    });
  }
  return bests;
}

/** A best as the Lifts view prints it: "102.5 kg", or "15 reps" for bodyweight. */
export function formatBest(best: Best): string {
  return best.weight !== null ? `${formatKg(best.weight)} kg` : `${best.bodyweightReps ?? 0} reps`;
}

/** "Dec 14", or "Dec 14, 2025" for another year. */
export function formatSessionDate(date: ISODate, todayISO: ISODate): string {
  return date.slice(0, 4) === todayISO.slice(0, 4)
    ? formatShortDate(date)
    : `${formatShortDate(date)}, ${date.slice(0, 4)}`;
}

/** What the Lifts view calls a split: its own name, else its habit's. */
export function splitName(
  habits: Habit[],
  subtasksByHabit: Record<string, Subtask[]>,
  habitId: string,
  subtaskId: string | null,
): string {
  const split = subtasksByHabit[habitId]?.find((s) => s.id === subtaskId);
  return split?.name ?? habits.find((h) => h.id === habitId)?.name ?? "Other";
}

export type LiftItem = { exercise: Exercise; best: PersonalBest; last: Session };
export type LiftGroup = {
  /** `habitId|subtaskId`, with an empty subtask part for a habit-level group. */
  key: string;
  label: string;
  items: LiftItem[];
};

/**
 * The Lifts list: exercises with history, grouped under the split each was
 * last logged in. Groups follow habit order, then split order. Exercises whose
 * split has since been deleted fall into a group named after the habit, after
 * its live splits. Items sort by name.
 */
export function liftGroups(
  entries: HabitEntry[],
  exercises: Exercise[],
  habits: Habit[],
  subtasksByHabit: Record<string, Subtask[]>,
): LiftGroup[] {
  type RankedGroup = LiftGroup & { habitRank: number; splitRank: number };
  const bests = new Map(personalBests(entries, exercises).map((best) => [best.exerciseId, best]));
  const groups = new Map<string, RankedGroup>();

  for (const exercise of exercises) {
    const best = bests.get(exercise.id);
    if (!best) continue;
    const history = exerciseHistory(entries, exercise.id);
    const last = history[history.length - 1];
    const splits = subtasksByHabit[last.habitId] ?? [];
    const splitIndex = splits.findIndex((s) => s.id === last.subtaskId);
    const habitIndex = habits.findIndex((h) => h.id === last.habitId);
    const key = `${last.habitId}|${splitIndex >= 0 ? last.subtaskId : ""}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: splitName(habits, subtasksByHabit, last.habitId, last.subtaskId),
        items: [],
        habitRank: habitIndex >= 0 ? habitIndex : habits.length,
        splitRank: splitIndex >= 0 ? splitIndex : splits.length,
      };
      groups.set(key, group);
    }
    group.items.push({ exercise, best, last });
  }

  return [...groups.values()]
    .sort((a, b) => a.habitRank - b.habitRank || a.splitRank - b.splitRank)
    .map(({ key, label, items }) => ({
      key,
      label,
      items: items.sort((a, b) => a.exercise.name.localeCompare(b.exercise.name)),
    }));
}

/** How many days name an exercise, and the latest of them. */
export type ExerciseUsage = { days: number; last: ISODate };

/** Exercise id → its days. Hidden blocks count too: their sets still need the name. */
export function exerciseUsage(entries: Iterable<HabitEntry>): Map<string, ExerciseUsage> {
  const usage = new Map<string, ExerciseUsage>();
  for (const entry of entries) {
    for (const id of new Set(entry.workout.map((block) => block.exercise_id))) {
      const seen = usage.get(id);
      usage.set(id, {
        days: (seen?.days ?? 0) + 1,
        last: seen && seen.last > entry.date ? seen.last : entry.date,
      });
    }
  }
  return usage;
}
