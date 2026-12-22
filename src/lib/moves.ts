import type { Habit } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
import { isActiveOn } from "@/lib/schedule";

/** Whether a new entry can go on `date`: not on a day that hasn't come yet. */
export function canLogOn(date: ISODate, todayISO: ISODate): boolean {
  return date <= todayISO;
}

/**
 * Whether an entry dragged along its habit's row can land on `date`: an empty
 * day, today or earlier, on which the habit was active.
 */
export function canMoveTo(habit: Habit, date: ISODate, todayISO: ISODate, filled: boolean): boolean {
  return !filled && canLogOn(date, todayISO) && isActiveOn(habit, date);
}

/** How a cell in the row of a dragged entry looks. */
export type MoveMark = "source" | "open" | "over";

export function moveMark(
  drag: { from: ISODate; over: ISODate | null },
  habit: Habit,
  date: ISODate,
  todayISO: ISODate,
  filled: boolean,
): MoveMark | undefined {
  if (date === drag.from) return "source";
  if (!canMoveTo(habit, date, todayISO, filled)) return undefined;
  return date === drag.over ? "over" : "open";
}
