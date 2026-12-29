/**
 * The numbers on a habit's card: since when, how consistent, the streak, and
 * the last three weeks. Pure functions over plain data.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`, as in schedule.ts.
 */
import type { Habit, HabitEntry, Subtask } from "@/lib/data/types";
import { addDays, compareDates, dateRange, weekStart, type ISODate } from "@/lib/dates";
import { didAnything, isActiveOn, isDue, isWeekly, weekProgress } from "@/lib/schedule";

/** "done": something was logged. "none": nothing was. "out": after today, or before the habit existed. */
export type CardDay = { date: ISODate; state: "done" | "none" | "out"; today: boolean };

export type HabitStats = {
  /** The day the habit was created. */
  since: ISODate;
  /** 0–100, or null before the first entry. Days done of days due; for a weekly habit, the average week. */
  percent: number | null;
  /** The current and the longest streak, in `unit`s. */
  streak: number;
  best: number;
  unit: "day" | "week";
  /** Days with something logged. */
  total: number;
  /** 21 days: the two weeks before this one, then this week, Monday first. */
  days: CardDay[];
};

/** The length of the run that ends at the last item, and of the longest run, in a list of hit-or-miss. */
function runs(hits: boolean[]): { last: number; best: number } {
  let best = 0;
  let run = 0;
  for (const hit of hits) {
    run = hit ? run + 1 : 0;
    if (run > best) best = run;
  }
  return { last: run, best };
}

export function habitStats(
  habit: Habit,
  entries: Record<ISODate, HabitEntry> | undefined,
  subtasks: Subtask[],
  todayISO: ISODate,
): HabitStats {
  const lookup = (date: ISODate) => (isActiveOn(habit, date) ? entries?.[date] : undefined);
  const did = (date: ISODate) => didAnything(habit, lookup(date), subtasks);
  const doneDates = Object.keys(entries ?? {})
    .filter((date) => compareDates(date, todayISO) <= 0 && did(date))
    .sort(compareDates);
  const first = doneDates[0];
  const created = habit.created_at.slice(0, 10);
  // An entry can be older than the habit's row: a day filled in for the past.
  const since = first && compareDates(first, created) < 0 ? first : created;

  let percent: number | null = null;
  let streak = 0;
  let best = 0;
  const unit = isWeekly(habit) ? "week" : "day";

  if (first && unit === "week") {
    const thisWeek = weekStart(todayISO);
    const weeks: { fraction: number; complete: boolean }[] = [];
    for (let start = weekStart(first); compareDates(start, thisWeek) <= 0; start = addDays(start, 7)) {
      weeks.push(weekProgress(habit, start, lookup, subtasks));
    }
    // A week still open counts only when it is the whole history, or already met.
    const current = weeks[weeks.length - 1];
    const scored = weeks.length > 1 && !current.complete ? weeks.slice(0, -1) : weeks;
    percent = Math.round((scored.reduce((sum, week) => sum + week.fraction, 0) / scored.length) * 100);
    ({ last: streak, best } = runs(scored.map((week) => week.complete)));
  } else if (first) {
    // Today is not a miss until it is over.
    const due = dateRange(first, todayISO).filter(
      (date) => isActiveOn(habit, date) && isDue(habit, date) && (date !== todayISO || did(date)),
    );
    const hits = due.map(did);
    percent = due.length > 0 ? Math.round((hits.filter(Boolean).length / due.length) * 100) : null;
    ({ last: streak, best } = runs(hits));
  }

  const from = addDays(weekStart(todayISO), -14);
  const days = dateRange(from, addDays(from, 20)).map((date): CardDay => {
    const out = compareDates(date, todayISO) > 0 || compareDates(date, since) < 0 || !isActiveOn(habit, date);
    return { date, state: out ? "out" : did(date) ? "done" : "none", today: date === todayISO };
  });

  return { since, percent, streak, best, unit, total: doneDates.length, days };
}
