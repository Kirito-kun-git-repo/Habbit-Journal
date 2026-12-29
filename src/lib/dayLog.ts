import { habitColor } from "./colors";
import type { Habit, HabitEntry, Subtask } from "./data/types";
import { addDays, daysBetween, type ISODate } from "./dates";
import { dayProgressFor, didAnything, isActiveOn, isWeekly } from "./schedule";

/** One habit that was logged on a day. `fraction` is how much of its day got done, above 0. */
export type DayBlock = { habitId: string; color: string; fraction: number };
/** A day of the Grid's chart: a block for each habit logged, out of `of` habits that existed. */
export type DayLog = { blocks: DayBlock[]; of: number };

/**
 * Every habit that was logged on a day, in the order of the Grid's rows.
 *
 * A weekly habit has no day target: its week is what gets scored. A day on
 * which it was logged is a whole block, so a gym day shows as a gym day. Other
 * habits fill their block by how much of the day got done.
 */
export function dayLog(
  habits: Habit[],
  date: ISODate,
  entryMap: Record<string, Record<ISODate, HabitEntry>>,
  subtasksByHabit: Record<string, Subtask[]>,
): DayLog {
  const active = habits.filter((habit) => isActiveOn(habit, date));
  const blocks: DayBlock[] = [];
  for (const habit of active) {
    const entry = entryMap[habit.id]?.[date];
    const subtasks = subtasksByHabit[habit.id] ?? [];
    const fraction = isWeekly(habit)
      ? Number(didAnything(habit, entry, subtasks))
      : dayProgressFor(habit, entry, subtasks).fraction;
    if (fraction > 0) blocks.push({ habitId: habit.id, color: habitColor(habit.color), fraction });
  }
  return { blocks, of: active.length };
}

/** The share of habits logged on each day up to today, in the order of `days`. */
export function logFractions(days: ISODate[], logs: Record<ISODate, DayLog>, todayISO: ISODate): number[] {
  return days
    .filter((date) => date <= todayISO && (logs[date]?.of ?? 0) > 0)
    .map((date) => logs[date].blocks.length / logs[date].of);
}

/**
 * Days in a row with anything logged, up to today. Today is not a miss until
 * it is over: with nothing logged yet, the run that ended yesterday still stands.
 */
export function logStreak(days: Set<ISODate>, todayISO: ISODate): number {
  let day = days.has(todayISO) ? todayISO : addDays(todayISO, -1);
  let run = 0;
  while (days.has(day)) {
    run += 1;
    day = addDays(day, -1);
  }
  return run;
}

/**
 * The journal so far, for the account card: habits that are active today, days
 * with anything logged, and logs in the 7 days that end today.
 */
export function journalStats(
  habits: Habit[],
  entries: HabitEntry[],
  subtasksByHabit: Record<string, Subtask[]>,
  todayISO: ISODate,
): { habits: number; daysLogged: number; lastWeek: number; today: number; streak: number } {
  const byId = new Map(habits.map((habit) => [habit.id, habit]));
  const days = new Set<ISODate>();
  let lastWeek = 0;
  let today = 0;
  for (const entry of entries) {
    const habit = byId.get(entry.habit_id);
    if (!habit || !didAnything(habit, entry, subtasksByHabit[habit.id] ?? [])) continue;
    days.add(entry.date);
    if (entry.date === todayISO) today += 1;
    if (entry.date <= todayISO && daysBetween(entry.date, todayISO) < 7) lastWeek += 1;
  }
  return {
    habits: habits.filter((habit) => isActiveOn(habit, todayISO)).length,
    daysLogged: days.size,
    lastWeek,
    today,
    streak: logStreak(days, todayISO),
  };
}

const MAX_UNIT = 16;
const MIN_UNIT = 3;

/**
 * The height of one block with its gap, in px, so that `rows` blocks fit in
 * `space`. Blocks get thinner as habits are added; the chart keeps its height.
 */
export function blockUnit(space: number, rows: number): { unit: number; gap: number } {
  const unit = Math.max(MIN_UNIT, Math.min(MAX_UNIT, space / Math.max(rows, 1)));
  return { unit, gap: unit >= 9 ? 3 : 1 };
}

/** A smooth path through the points: each segment leaves and arrives level. */
export function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  const r = (n: number) => Math.round(n * 100) / 100;
  let d = `M${r(points[0][0])},${r(points[0][1])}`;
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mid = r((x0 + x1) / 2);
    d += ` C${mid},${r(y0)} ${mid},${r(y1)} ${r(x1)},${r(y1)}`;
  }
  return d;
}
