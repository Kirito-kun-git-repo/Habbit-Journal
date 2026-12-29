/**
 * When a habit is due, and how a day or a week of it is scored.
 *
 * Daily and weekday habits score a day. Weekly habits score a Monday–Sunday
 * week. Week maths runs on ISO strings and `weekStart()`, never on Date
 * arithmetic across time zones, so no offset can move a day into the wrong week.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`: that barrel pulls in
 * the Supabase client, and this file has to load in unit tests.
 */
import type { EntryDraft, Habit, HabitEntry, HabitSettings, Subtask } from "@/lib/data/types";
import { habitColor } from "@/lib/colors";
import { WEEKDAY_LABELS, addDays, fromISODate, weekDays, weekStart, type ISODate } from "@/lib/dates";
import { dayProgress, derivedCompleted, type DayProgress } from "@/lib/progress";
import { bestStreak, currentStreak, longestRun } from "@/lib/stats";

export type EntryLookup = (date: ISODate) => HabitEntry | undefined;

/** 0 = Monday … 6 = Sunday — the numbering `weekStart()` uses. */
export function weekdayIndex(date: ISODate): number {
  return (fromISODate(date).getDay() + 6) % 7;
}

export function isWeekly(habit: Habit): boolean {
  return habit.schedule === "weekly";
}

/**
 * Whether the habit exists on this day. `archived_on` is its first inactive
 * day. A copy saved on the phone before archives existed has no such field, so
 * this tests for a value, not for null.
 */
export function isActiveOn(habit: Habit, date: ISODate): boolean {
  return !habit.archived_on || date < habit.archived_on;
}

/** The archive date to store: a day that already has a log stays, so the log does not vanish. */
export function archiveDate(todayISO: ISODate, loggedToday: boolean): ISODate {
  return loggedToday ? addDays(todayISO, 1) : todayISO;
}

/** Whether the schedule names this day, archived or not. */
function isScheduled(habit: Habit, date: ISODate): boolean {
  if (habit.schedule === "daily") return true;
  if (habit.schedule === "weekdays") return habit.weekdays.includes(weekdayIndex(date));
  return false;
}

/**
 * Whether this day is scored for the habit. A weekly habit is never due on one
 * particular day — its week is what gets scored.
 */
export function isDue(habit: Habit, date: ISODate): boolean {
  return isActiveOn(habit, date) && isScheduled(habit, date);
}

/** A weekday habit on a day it isn't scheduled for. It can still be logged. */
export function isOffDay(habit: Habit, date: ISODate): boolean {
  return habit.schedule === "weekdays" && isActiveOn(habit, date) && !isScheduled(habit, date);
}

/** Ticked subtasks that still exist, in subtask order. */
function tickedSubtasks(entry: HabitEntry | undefined, subtasks: Subtask[]): Subtask[] {
  const ticked = new Set(entry?.completed_subtasks ?? []);
  return subtasks.filter((subtask) => ticked.has(subtask.id));
}

/**
 * One day of a habit. An amount habit scores its number against the per-day
 * target and ignores subtasks; every other habit scores as it always has.
 */
export function dayProgressFor(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): DayProgress {
  if (habit.tracking !== "amount") return dayProgress(entry, subtasks);
  const done = loggedAmount(entry);
  const total = habit.target ?? 1;
  return { fraction: Math.min(done / total, 1), done, total, complete: done >= total };
}

/**
 * What a day adds to an amount habit. A day ticked while the habit was still a
 * tick habit has no number: it counts as 1, so a change to "a number" loses no day.
 * A save from the amount editor always stores a number, or takes the tick away.
 */
export function loggedAmount(entry: Pick<HabitEntry, "amount" | "completed"> | undefined): number {
  if (!entry) return 0;
  return entry.amount ?? (entry.completed ? 1 : 0);
}

/** Whether anything that counts toward the habit was logged that day. */
export function didAnything(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): boolean {
  if (!entry) return false;
  if (habit.tracking === "amount") return loggedAmount(entry) > 0;
  if (subtasks.length > 0) return tickedSubtasks(entry, subtasks).length > 0;
  return entry.completed;
}

/**
 * The Monday–Sunday week starting `weekStartISO`: the amounts summed against
 * the weekly target, or the distinct subtasks ticked across the week, or the
 * days completed against a times-per-week target.
 */
export function weekProgress(
  habit: Habit,
  weekStartISO: ISODate,
  lookup: EntryLookup,
  subtasks: Subtask[],
): DayProgress {
  // An entry can sit past the archive date, synced late from another phone. It scores nothing.
  const days = weekDays(weekStartISO).filter((date) => isActiveOn(habit, date));
  let done: number;
  let total: number;

  if (habit.tracking === "amount") {
    // Rounded to the 2 dp formatAmount shows, so 0.6 + 0.7 + 0.7 is 2, not 1.9999999999999998.
    done = Math.round(days.reduce((sum, date) => sum + loggedAmount(lookup(date)), 0) * 100) / 100;
    total = habit.target ?? 1;
  } else if (subtasks.length > 0) {
    // Distinct subtasks: Chest on Monday and again on Thursday is still one.
    const seen = new Set<string>();
    for (const date of days) {
      for (const subtask of tickedSubtasks(lookup(date), subtasks)) seen.add(subtask.id);
    }
    done = seen.size;
    total = subtasks.length;
  } else {
    done = days.filter((date) => lookup(date)?.completed).length;
    total = habit.target ?? 1;
  }

  return { fraction: total > 0 ? Math.min(done / total, 1) : 0, done, total, complete: done >= total };
}

/** The first day of the week the subtask was ticked, or null. */
export function firstDayTicked(weekStartISO: ISODate, lookup: EntryLookup, subtaskId: string): ISODate | null {
  return weekDays(weekStartISO).find((date) => lookup(date)?.completed_subtasks.includes(subtaskId)) ?? null;
}

/**
 * What the Grid shows for weekly habits, keyed by habit id: this week's
 * progress, for the line under the name, and the result of every week that
 * has started, keyed by its Sunday in `days`, for the pill on that cell. Each
 * week is scored whole, even when its first days are not in `days`.
 */
export function gridWeeks(
  habits: Habit[],
  days: ISODate[],
  entryMap: Record<string, Record<ISODate, HabitEntry>>,
  subtasksByHabit: Record<string, Subtask[]>,
  todayISO: ISODate,
): { thisWeek: Record<string, DayProgress>; pills: Record<string, Record<ISODate, DayProgress>> } {
  const thisWeek: Record<string, DayProgress> = {};
  const pills: Record<string, Record<ISODate, DayProgress>> = {};
  for (const habit of habits) {
    if (!isWeekly(habit)) continue;
    const subtasks = subtasksByHabit[habit.id] ?? [];
    const lookup = (date: ISODate) => entryMap[habit.id]?.[date];
    thisWeek[habit.id] = weekProgress(habit, weekStart(todayISO), lookup, subtasks);
    const byDate: Record<ISODate, DayProgress> = {};
    for (const date of days) {
      const monday = weekStart(date);
      if (weekdayIndex(date) === 6 && monday <= todayISO && isActiveOn(habit, date)) {
        byDate[date] = weekProgress(habit, monday, lookup, subtasks);
      }
    }
    pills[habit.id] = byDate;
  }
  return { thisWeek, pills };
}

export type CellState = {
  /** Fill, 0–1. Weekly rows fill fully on any day something was done. */
  fraction: number;
  complete: boolean;
  /** Text to print instead of a check: an amount, split initials, or "2/3". */
  label: string | null;
  kind: "check" | "label" | "logged" | "empty";
};

/**
 * What one grid cell shows. A weekly habit's day is never "missed": it is
 * either a day something was done (full fill and a mark) or an empty day.
 */
export function cellState(habit: Habit, entry: HabitEntry | undefined, subtasks: Subtask[]): CellState {
  const weekly = isWeekly(habit);
  const progress = dayProgressFor(habit, entry, subtasks);
  const did = didAnything(habit, entry, subtasks);
  const fraction = weekly ? (did ? 1 : 0) : progress.fraction;
  const complete = weekly ? did : progress.complete;

  let label: string | null = null;
  if (habit.tracking === "amount") {
    const amount = entry?.amount ?? 0;
    label = amount > 0 ? formatAmount(amount) : null;
  } else if (weekly && subtasks.length > 0) {
    const initials = tickedSubtasks(entry, subtasks)
      .map((subtask) => subtask.name.trim().charAt(0).toUpperCase())
      .join("");
    label = initials || null;
  } else if (!complete && progress.total > 0 && progress.done > 0) {
    label = `${progress.done}/${progress.total}`;
  }

  const kind = label ? "label" : complete ? "check" : entry ? "logged" : "empty";
  return { fraction, complete, label, kind };
}

/**
 * The `completed` flag a save should store. A weekly day is "completed" when
 * something was done on it; the week itself is scored by `weekProgress`.
 */
export function storedCompleted(
  habit: Habit,
  draft: Pick<EntryDraft, "completed" | "completed_subtasks" | "amount">,
  subtasks: Subtask[],
): boolean {
  if (habit.tracking === "amount") {
    const amount = draft.amount ?? 0;
    return isWeekly(habit) ? amount > 0 : amount >= (habit.target ?? 1);
  }
  if (isWeekly(habit) && subtasks.length > 0) {
    const live = new Set(subtasks.map((subtask) => subtask.id));
    return draft.completed_subtasks.some((id) => live.has(id));
  }
  return derivedCompleted(draft.completed_subtasks, subtasks, draft.completed);
}

/** 15 → "15", 2.5 → "2.5", 1/3 → "0.33". */
export function formatAmount(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** [0, 2, 4] → "Mon · Wed · Fri". */
export function weekdaysLabel(days: number[]): string {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_LABELS[day])
    .join(" · ");
}

/**
 * The line under a habit's name: this week's progress for a weekly habit
 * ("2/4 this week", "12/15 questions"), the days of a weekday habit, or a
 * daily amount's target ("20 pages a day").
 */
export function habitSubtitle(habit: Habit, week: DayProgress | null): string | null {
  if (isWeekly(habit) && week) {
    const what = habit.tracking === "amount" ? habit.unit : "this week";
    return [`${formatAmount(week.done)}/${formatAmount(week.total)}`, what].filter(Boolean).join(" ");
  }
  if (habit.schedule === "weekdays") return weekdaysLabel(habit.weekdays);
  if (habit.schedule === "daily" && habit.tracking === "amount" && habit.target !== null) {
    return [formatAmount(habit.target), habit.unit, "a day"].filter(Boolean).join(" ");
  }
  return null;
}

// --- totals across habits, and over time ---------------------------------------

export type DaySegment = { habitId: string; color: string; share: number };
export type DayTotal = { fraction: number; done: number; due: number; segments: DaySegment[] };

/**
 * How much of one day got done, over the habits due that day. Each due habit
 * owns 1/due of the bar, scaled by its own fraction, so the stack height is the
 * day's completion and each band shows who earned it. Weekly habits are never
 * due on a day, so they never appear here. The Today view uses this.
 */
export function dayTotal(
  habits: Habit[],
  date: ISODate,
  entryMap: Record<string, Record<ISODate, HabitEntry>>,
  subtasksByHabit: Record<string, Subtask[]>,
): DayTotal {
  const due = habits.filter((habit) => isDue(habit, date));
  if (due.length === 0) return { fraction: 0, done: 0, due: 0, segments: [] };

  const share = 1 / due.length;
  let sum = 0;
  let done = 0;
  const segments: DaySegment[] = [];
  for (const habit of due) {
    const progress = dayProgressFor(habit, entryMap[habit.id]?.[date], subtasksByHabit[habit.id] ?? []);
    sum += progress.fraction;
    if (progress.complete) done += 1;
    if (progress.fraction > 0) {
      segments.push({ habitId: habit.id, color: habitColor(habit.color), share: progress.fraction * share });
    }
  }
  return { fraction: sum / due.length, done, due: due.length, segments };
}

/**
 * A habit's month as a 0–100 integer.
 *
 * Daily and weekday habits average their day fractions over the scheduled days
 * so far. Weekly habits average their week fractions over the weeks that touch
 * the month, so a week across two months counts in both. The current week only
 * counts once it is complete: on a Tuesday it can't be a bad week yet.
 * A week cut short by an archive follows the same rule. Null means an archived
 * habit has nothing to score this month, which is not the same as 0%.
 */
export function monthPercent(
  habit: Habit,
  monthDaysISO: ISODate[],
  lookup: EntryLookup,
  subtasks: Subtask[],
  todayISO: ISODate,
): number | null {
  let fractions: number[];
  if (isWeekly(habit)) {
    const weeks = [...new Set(monthDaysISO.map(weekStart))].filter(
      (week) => week <= todayISO && isActiveOn(habit, week),
    );
    fractions = weeks
      .map((week) => ({ week, progress: weekProgress(habit, week, lookup, subtasks) }))
      .filter(({ week, progress }) => {
        const sunday = addDays(week, 6);
        return progress.complete || (sunday < todayISO && isActiveOn(habit, sunday));
      })
      .map(({ progress }) => progress.fraction);
  } else {
    fractions = monthDaysISO
      .filter((date) => date <= todayISO && isDue(habit, date))
      .map((date) => dayProgressFor(habit, lookup(date), subtasks).fraction);
  }
  if (fractions.length === 0) return habit.archived_on ? null : 0;
  return Math.round((fractions.reduce((sum, f) => sum + f, 0) / fractions.length) * 100);
}

/** The nearest scheduled day before (-1) or after (1) `date`. Needs at least one weekday. */
function stepScheduled(habit: Habit, date: ISODate, direction: -1 | 1): ISODate {
  let cursor = addDays(date, direction);
  // The schedule alone: past an archive date no day is due, and this would never end.
  while (!isScheduled(habit, cursor)) cursor = addDays(cursor, direction);
  return cursor;
}

/**
 * Current and best runs: of complete days (daily), of complete scheduled days
 * (weekdays — off-day logs neither count nor break), or of complete weeks
 * (weekly). The present never breaks a run: an unfinished scheduled today is
 * skipped, and so is an unfinished current week.
 */
function runs(
  habit: Habit,
  lookup: EntryLookup,
  entryDates: ISODate[],
  subtasks: Subtask[],
  todayISO: ISODate,
): { current: number; best: number; unit: "day" | "week" } {
  if (isWeekly(habit)) {
    if (entryDates.length === 0) return { current: 0, best: 0, unit: "week" };
    const first = weekStart(entryDates.reduce((min, date) => (date < min ? date : min)));
    const thisWeek = weekStart(todayISO);
    const complete = new Set<ISODate>();
    for (let week = first; week <= thisWeek; week = addDays(week, 7)) {
      if (weekProgress(habit, week, lookup, subtasks).complete) complete.add(week);
    }
    let cursor = complete.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
    let current = 0;
    while (complete.has(cursor)) {
      current += 1;
      cursor = addDays(cursor, -7);
    }
    const best = longestRun([...complete].sort(), (week) => addDays(week, 7));
    return { current, best, unit: "week" };
  }

  const complete = new Set(
    entryDates.filter((date) => isDue(habit, date) && dayProgressFor(habit, lookup(date), subtasks).complete),
  );
  if (habit.schedule === "daily") {
    return { current: currentStreak(complete, todayISO), best: bestStreak(complete), unit: "day" };
  }
  if (habit.weekdays.length === 0 || complete.size === 0) return { current: 0, best: 0, unit: "day" };

  let cursor = isDue(habit, todayISO) ? todayISO : stepScheduled(habit, todayISO, -1);
  if (cursor === todayISO && !complete.has(cursor)) cursor = stepScheduled(habit, cursor, -1);
  let current = 0;
  while (complete.has(cursor)) {
    current += 1;
    cursor = stepScheduled(habit, cursor, -1);
  }
  const best = longestRun([...complete].sort(), (date) => stepScheduled(habit, date, 1));
  return { current, best, unit: "day" };
}

/** A habit's runs. An archived habit has ended, so it keeps its best run and has no current one. */
export function streaks(
  habit: Habit,
  lookup: EntryLookup,
  entryDates: ISODate[],
  subtasks: Subtask[],
  todayISO: ISODate,
): { current: number | null; best: number; unit: "day" | "week" } {
  const result = runs(habit, lookup, entryDates, subtasks, todayISO);
  return habit.archived_on ? { ...result, current: null } : result;
}

// --- the settings form ------------------------------------------------------------

/** What the target input is called for these settings, or null when they have no target. */
export function targetLabel(settings: HabitSettings, hasSubtasks: boolean): string | null {
  const weekly = settings.schedule === "weekly";
  const amount = settings.tracking === "amount";
  // A weekly habit with subtasks is done once each subtask has a tick.
  if (weekly && !amount && hasSubtasks) return null;
  if (weekly && amount) return "Total per week";
  if (weekly) return "Times per week";
  if (amount) return "Target per day (optional)";
  return null;
}

/** Why these settings can't be saved, worded for the form, or null when they can. */
export function settingsProblem(settings: HabitSettings, hasSubtasks: boolean): string | null {
  if (settings.schedule === "weekdays" && settings.weekdays.length === 0) return "Pick at least one day.";
  if (settings.tracking === "amount") {
    // A week's total is scored against its target, so it can't go without one.
    if (settings.schedule === "weekly" && !(settings.target !== null && settings.target > 0)) {
      return "Set a target above 0.";
    }
    // A day's amount may go without a target: then any number counts.
    if (settings.target !== null && !(settings.target > 0)) {
      return "Set the target above 0, or leave it empty.";
    }
  }
  if (settings.schedule === "weekly" && settings.tracking !== "amount" && !hasSubtasks) {
    const times = settings.target;
    if (times === null || !Number.isInteger(times) || times < 1 || times > 7) {
      return "Times per week must be 1 to 7.";
    }
  }
  if ((settings.unit ?? "").trim().length > 24) return "Keep the unit to 24 characters.";
  return null;
}

/** The settings as they should be stored: nothing kept that these settings don't use. */
export function cleanSettings(settings: HabitSettings, hasSubtasks: boolean): HabitSettings {
  const unit = settings.unit?.trim();
  return {
    schedule: settings.schedule,
    weekdays:
      settings.schedule === "weekdays" ? [...new Set(settings.weekdays)].sort((a, b) => a - b) : [],
    tracking: settings.tracking,
    target: targetLabel(settings, hasSubtasks) !== null ? settings.target : null,
    unit: settings.tracking === "amount" && unit ? unit : null,
    // Cards are their own record of what was counted: a habit has a list or cards, not both.
    has_list: settings.tracking === "amount" && settings.has_list && !settings.has_parts,
    has_parts: settings.tracking === "amount" && settings.has_parts,
  };
}
