"use client";

import { useMemo } from "react";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import {
  addDays,
  dayOfMonth,
  formatMonth,
  formatShortDate,
  today,
  weekStart,
  type ISODate,
} from "@/lib/dates";
import {
  dayProgressFor,
  formatAmount,
  isActiveOn,
  isOffDay,
  monthPercent,
  streaks,
  weekProgress,
  weekdaysLabel,
} from "@/lib/schedule";

/** "weekly · 4 subtasks", "Mon · Wed · Fri", "weekly · 15 questions". */
function habitDetail(habit: Habit, subtaskCount: number): string | null {
  const when =
    habit.schedule === "weekly"
      ? "weekly"
      : habit.schedule === "weekdays"
        ? weekdaysLabel(habit.weekdays)
        : null;
  const what =
    habit.tracking === "amount"
      ? habit.target !== null
        ? [formatAmount(habit.target), habit.unit].filter(Boolean).join(" ")
        : null
      : subtaskCount > 0
        ? `${subtaskCount} subtasks`
        : null;
  return [when, what].filter(Boolean).join(" · ") || null;
}

/** Strip fill: solid when done, a rising bar when part-done. */
function fillStyle(fraction: number, color: string): React.CSSProperties | undefined {
  const pct = Math.round(fraction * 100);
  if (fraction >= 1) return { backgroundColor: color };
  if (fraction > 0) {
    return { background: `linear-gradient(to top, ${color} ${pct}%, var(--color-line) ${pct}%)` };
  }
  return undefined;
}

export function ConsistencyView({
  habits,
  monthDaysISO,
  entries,
  subtasksByHabit,
  year,
  month,
}: {
  habits: Habit[];
  monthDaysISO: ISODate[];
  entries: HabitEntry[];
  subtasksByHabit: Record<string, Subtask[]>;
  year: number;
  month: number;
}) {
  const todayISO = today();

  const entriesByHabit = useMemo(() => {
    const map = new Map<string, Map<ISODate, HabitEntry>>();
    for (const entry of entries) {
      const inner = map.get(entry.habit_id) ?? new Map<ISODate, HabitEntry>();
      inner.set(entry.date, entry);
      map.set(entry.habit_id, inner);
    }
    return map;
  }, [entries]);

  // The month cut at Monday boundaries: one strip segment per week for weekly
  // habits, sized by how many of its days fall in this month.
  const monthWeeks = useMemo(() => {
    const weeks: { start: ISODate; days: number }[] = [];
    for (const date of monthDaysISO) {
      const start = weekStart(date);
      const last = weeks[weeks.length - 1];
      if (last && last.start === start) last.days += 1;
      else weeks.push({ start, days: 1 });
    }
    return weeks;
  }, [monthDaysISO]);

  // Activity only ever ends, so a habit gone by the 1st has no day in this month.
  const rows = habits.filter((habit) => isActiveOn(habit, monthDaysISO[0]));
  const anySubtasks = rows.some(
    (h) => h.tracking !== "amount" && (subtasksByHabit[h.id] ?? []).length > 0,
  );
  const anyWeekly = rows.some((h) => h.schedule === "weekly");

  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-6 sm:px-6 sm:py-8">
      <p className="pb-5 text-[14px] leading-relaxed text-muted">
        Completion is measured against the scheduled days elapsed in {formatMonth(year, month)}.
        Streaks look at your whole history.
        {anySubtasks && " A part-finished day earns its fraction; a streak needs the whole day."}
        {anyWeekly &&
          " Weekly habits score each Monday–Sunday week, and a week that runs into the next month counts in both."}
      </p>

      <ul className="divide-y divide-line border-y border-line">
        {rows.map((habit) => {
          const color = habitColor(habit.color);
          const subtasks = subtasksByHabit[habit.id] ?? [];
          const byDate = entriesByHabit.get(habit.id) ?? new Map<ISODate, HabitEntry>();
          const lookup = (date: ISODate) => byDate.get(date);

          const percent = monthPercent(habit, monthDaysISO, lookup, subtasks, todayISO);
          const percentText = percent === null ? "–" : `${percent}%`;
          const streak = streaks(habit, lookup, [...byDate.keys()], subtasks, todayISO);
          const detail = habitDetail(habit, subtasks.length);

          return (
            <li key={habit.id} className="py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="flex items-center gap-2 text-[15.5px] font-medium text-ink">
                  <HabitBadge imagePath={habit.image_path} color={color} size={20} />
                  {habit.name}
                  {detail && (
                    <span className="text-[13px] font-normal text-muted">{detail}</span>
                  )}
                </h3>
                <p className="tabular text-[14px] text-muted">
                  <span className="font-semibold text-ink">{percentText}</span>
                  <span className="px-2 text-line-strong">·</span>
                  {streak.current === null ? (
                    "Archived"
                  ) : (
                    <>
                      {streak.current} {streak.unit} streak
                    </>
                  )}
                  <span className="px-2 text-line-strong">·</span>
                  best {streak.best}
                </p>
              </div>

              <div
                className="mt-3 flex gap-[3px]"
                role="img"
                aria-label={`${habit.name}: ${
                  percent === null ? "nothing to score" : `${percent}% complete`
                } in ${formatMonth(year, month)}`}
              >
                {habit.schedule === "weekly"
                  ? monthWeeks.map(({ start, days }) => {
                      const started = start <= todayISO;
                      const week = weekProgress(habit, start, lookup, subtasks);
                      // Past the archive, or cut short by it: empty space, not a miss.
                      if (!isActiveOn(habit, addDays(start, 6)) && !week.complete) {
                        return (
                          <span
                            key={start}
                            title={`Week of ${formatShortDate(start)} — archived`}
                            className="h-6"
                            style={{ flex: days }}
                          />
                        );
                      }
                      return (
                        <span
                          key={start}
                          title={`Week of ${formatShortDate(start)} — ${
                            !started
                              ? "upcoming"
                              : week.complete
                                ? "complete"
                                : `${formatAmount(week.done)}/${formatAmount(week.total)}`
                          }`}
                          className={`h-6 rounded-[2px] ${
                            !started
                              ? "border border-dashed border-line-strong/60"
                              : week.fraction === 0
                                ? "bg-line"
                                : ""
                          }`}
                          style={{ flex: days, ...(started ? fillStyle(week.fraction, color) : undefined) }}
                        />
                      );
                    })
                  : monthDaysISO.map((date) => {
                      if (!isActiveOn(habit, date)) {
                        return (
                          <span key={date} title={`${dayOfMonth(date)} — archived`} className="h-6 flex-1" />
                        );
                      }
                      const { fraction } = dayProgressFor(habit, byDate.get(date), subtasks);
                      const isFuture = date > todayISO;
                      const off = isOffDay(habit, date);
                      const pct = Math.round(fraction * 100);
                      return (
                        <span
                          key={date}
                          title={`${dayOfMonth(date)} — ${
                            fraction >= 1
                              ? "completed"
                              : fraction > 0
                                ? `${pct}%`
                                : off
                                  ? "not scheduled"
                                  : isFuture
                                    ? "upcoming"
                                    : "missed"
                          }`}
                          className={`h-6 flex-1 rounded-[2px] ${
                            fraction === 0 && off
                              ? "habit-offday bg-sunken"
                              : fraction === 0 && isFuture
                                ? "border border-dashed border-line-strong/60"
                                : fraction === 0
                                  ? "bg-line"
                                  : ""
                          }`}
                          style={fillStyle(fraction, color)}
                        />
                      );
                    })}
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && (
        <p className="py-8 text-center text-[14.5px] text-muted">No active habits this month.</p>
      )}
    </div>
  );
}
