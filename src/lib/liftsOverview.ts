import type { HabitEntry, WorkoutSet } from "./data/types";
import { addDays, weekStart, type ISODate } from "./dates";
import { formatKg, liftPoints } from "./workout";

/** One Monday–Sunday week of lifting: kilograms moved and days trained. */
export type WeekVolume = { week: ISODate; volume: number; sessions: number };

/**
 * The last `weeks` weeks, oldest first, the week of `todayISO` last. Volume
 * counts weighted sets only. A session is a habit's day with a set logged.
 */
export function weekVolumes(entries: HabitEntry[], todayISO: ISODate, weeks = 6): WeekVolume[] {
  const thisWeek = weekStart(todayISO);
  const out: WeekVolume[] = Array.from({ length: weeks }, (_, i) => ({
    week: addDays(thisWeek, (i - weeks + 1) * 7),
    volume: 0,
    sessions: 0,
  }));
  const byWeek = new Map(out.map((week) => [week.week, week]));
  for (const entry of entries) {
    const sets = entry.workout.flatMap((block) => block.sets);
    if (sets.length === 0) continue;
    const week = byWeek.get(weekStart(entry.date));
    if (!week) continue;
    week.sessions += 1;
    week.volume += sets.reduce((sum, set) => sum + (set.weight ?? 0) * set.reps, 0);
  }
  return out;
}

/** This week against the week before, in percent. Null when the week before has no volume. */
export function weekChange(weeks: WeekVolume[]): number | null {
  const now = weeks[weeks.length - 1];
  const before = weeks[weeks.length - 2];
  if (!now || !before || before.volume <= 0) return null;
  return Math.round(((now.volume - before.volume) / before.volume) * 100);
}

/** An exercise's top set per session, for a small trend line, and how far it moved. */
export type LiftTrend = { tops: number[]; delta: number; unit: "kg" | "reps" };

/**
 * The trend since `since`. Once an exercise has weighted sessions, its
 * bodyweight-only sessions are left out: kg and reps cannot share a line.
 */
export function liftTrend(entries: HabitEntry[], exerciseId: string, since: ISODate | null): LiftTrend {
  const points = liftPoints(entries, exerciseId, since);
  const weighted = points.some((p) => !p.bodyweight);
  const tops = (weighted ? points.filter((p) => !p.bodyweight) : points).map((p) => p.top);
  return {
    tops,
    delta: tops.length > 1 ? tops[tops.length - 1] - tops[0] : 0,
    unit: weighted ? "kg" : "reps",
  };
}

/** "+5 kg", "−2 reps", or null when the trend did not move. */
export function formatDelta(trend: LiftTrend): string | null {
  if (trend.delta === 0) return null;
  return `${trend.delta > 0 ? "+" : "−"}${formatKg(Math.abs(trend.delta))} ${trend.unit}`;
}

/** One set as a chip reads it: "57.5×6", "BW×12". */
export function setLabel(set: WorkoutSet): string {
  return `${set.weight === null ? "BW" : formatKg(set.weight)}×${set.reps}`;
}
