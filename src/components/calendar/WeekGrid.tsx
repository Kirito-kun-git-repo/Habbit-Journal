"use client";

import { useCallback, useMemo, useState } from "react";
import { HabitBadge } from "@/components/habits/HabitBadge";
import type { Habit, Subtask } from "@/lib/data";
import { dayOfMonth, isWeekend, today, weekPage, weekdayShort, type ISODate } from "@/lib/dates";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { useSwipe } from "@/lib/hooks/useSwipe";
import type { QuickChange } from "@/lib/quick";
import {
  dayTotal,
  formatAmount,
  habitSubtitle,
  isOffDay,
  isWeekly,
  weekProgress,
  type DayTotal,
} from "@/lib/schedule";
import { DayTotalChart } from "./DayTotalChart";
import { HabitCell } from "./HabitCell";
import { QuickSheet } from "./QuickSheet";

/** A narrow habit column, then seven day columns sharing the rest of the screen. */
const COLUMNS = "100px repeat(7, minmax(0, 1fr))";
const CHART_HEIGHT = 120;
/** A 100% day puts the line's point on the chart's top edge; this keeps its dot and stroke whole. */
const CHART_TOP_PAD = 5;

// The cells are buttons and fill the page, so a week swipe may start on one.
// A drag never ticks a cell: the browser sends no click once a finger moves,
// and HabitCell drops its long-press timer.
const SWIPE_FROM_CELLS = "input, textarea, select, [data-no-swipe]";

/**
 * The phone's Grid: one Monday–Sunday week that fills the screen. Swipe, or
 * use the header arrows, for another week. A tap ticks a plain habit or opens
 * the quick sheet for one with splits or an amount; a long-press opens the
 * full entry.
 */
export function WeekGrid({
  habits,
  weekStartISO,
  entryMap,
  subtasksByHabit,
  onOpenCell,
  onQuick,
  onStepWeek,
}: {
  habits: Habit[];
  weekStartISO: ISODate;
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenCell: (habitId: string, date: ISODate) => void;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  /** Swipe left for the next week (1), right for the previous one (-1). */
  onStepWeek: (delta: -1 | 1) => void;
}) {
  const todayISO = today();
  const { start, days } = useMemo(() => weekPage(weekStartISO), [weekStartISO]);

  const [quick, setQuick] = useState<{ habitId: string; date: ISODate } | null>(null);
  const closeQuick = useCallback(() => setQuick(null), []);
  // Left shows the next week, as on the Today list. Off while the sheet is up.
  const swipe = useSwipe(
    (direction) => onStepWeek(direction === "left" ? 1 : -1),
    quick === null,
    SWIPE_FROM_CELLS,
  );

  // A plain tick habit toggles in place; anything with more to say opens the sheet.
  const onActivate = useCallback(
    (habit: Habit, date: ISODate) => {
      const plain = habit.tracking === "check" && (subtasksByHabit[habit.id] ?? []).length === 0;
      if (plain) onQuick(habit, date, { kind: "toggle" });
      else setQuick({ habitId: habit.id, date });
    },
    [onQuick, subtasksByHabit],
  );

  // A weekly habit shows this week's tally ("2/4", "9/15"); the rest keep their usual line.
  const subtitles = useMemo(() => {
    const lines: Record<string, string | null> = {};
    for (const habit of habits) {
      if (!isWeekly(habit)) {
        lines[habit.id] = habitSubtitle(habit, null);
        continue;
      }
      const lookup = (date: ISODate) => entryMap[habit.id]?.[date];
      const week = weekProgress(habit, start, lookup, subtasksByHabit[habit.id] ?? []);
      lines[habit.id] = `${formatAmount(week.done)}/${formatAmount(week.total)}`;
    }
    return lines;
  }, [habits, start, entryMap, subtasksByHabit]);

  const totals = useMemo(() => {
    const byDate: Record<ISODate, DayTotal> = {};
    for (const date of days) byDate[date] = dayTotal(habits, date, entryMap, subtasksByHabit);
    return byDate;
  }, [days, habits, entryMap, subtasksByHabit]);

  const quickHabit = quick ? habits.find((h) => h.id === quick.habitId) : undefined;

  return (
    <>
      <div
        {...swipe}
        className="h-full overflow-y-auto overflow-x-hidden quiet-scroll [touch-action:pan-y_pinch-zoom]"
      >
        <div
          role="grid"
          aria-label="Habit week"
          className="grid"
          style={{ gridTemplateColumns: COLUMNS }}
        >
          {/* day header row */}
          <div className="sticky top-0 z-20 border-b border-r border-line bg-page" />
          {days.map((date) => {
            const isToday = date === todayISO;
            return (
              <div
                key={date}
                role="columnheader"
                className={`sticky top-0 z-10 flex flex-col items-center justify-center border-b border-r border-line py-1.5 ${
                  isToday ? "bg-accent text-white" : "bg-page"
                }`}
              >
                <span
                  className={`text-[10.5px] uppercase tracking-[0.06em] ${
                    isToday ? "text-white/85" : "text-muted"
                  }`}
                >
                  {weekdayShort(date)}
                </span>
                <span
                  className={`tabular text-[13.5px] ${
                    isToday ? "font-bold text-white" : "font-medium text-ink-soft"
                  }`}
                >
                  {dayOfMonth(date)}
                </span>
              </div>
            );
          })}

          {/* habit rows */}
          {habits.map((habit) => (
            <div key={habit.id} className="contents">
              <div className="flex min-w-0 items-center gap-1.5 border-b border-r border-line bg-surface px-2">
                <HabitBadge imagePath={habit.image_path} color={habit.color} size={28} />
                <span className="min-w-0">
                  <span
                    className="block truncate text-[13px] font-medium leading-tight text-ink"
                    title={habit.name}
                  >
                    {habit.name}
                  </span>
                  {subtitles[habit.id] && (
                    <span className="tabular block truncate text-[11.5px] leading-tight text-muted">
                      {subtitles[habit.id]}
                    </span>
                  )}
                </span>
              </div>
              {days.map((date) => (
                <HabitCell
                  key={date}
                  habit={habit}
                  subtasks={subtasksByHabit[habit.id] ?? []}
                  date={date}
                  entry={entryMap[habit.id]?.[date]}
                  mode="compact"
                  isToday={date === todayISO}
                  isFuture={date > todayISO}
                  isWeekend={isWeekend(date)}
                  offDay={isOffDay(habit, date)}
                  weekResult={null}
                  onOpen={onOpenCell}
                  onActivate={onActivate}
                  showCorner={false}
                />
              ))}
            </div>
          ))}

          {/* daily total for the seven days, at a fixed height */}
          <div
            className="flex items-end border-r border-line bg-surface px-2 pb-2.5"
            style={{ height: CHART_HEIGHT + CHART_TOP_PAD }}
          >
            <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-muted">
              Day total
            </p>
          </div>
          <div
            className="overflow-hidden bg-surface"
            style={{ gridColumn: "span 7", paddingTop: CHART_TOP_PAD }}
          >
            <DayTotalChart days={days} totals={totals} todayISO={todayISO} height={CHART_HEIGHT} />
          </div>
        </div>
      </div>

      {/* Outside the swipe area, so a drag inside the sheet never turns the page. */}
      {quick && quickHabit && (
        <QuickSheet
          key={`${quick.habitId}|${quick.date}`}
          habit={quickHabit}
          date={quick.date}
          entry={entryMap[quick.habitId]?.[quick.date]}
          subtasks={subtasksByHabit[quick.habitId] ?? []}
          onQuick={onQuick}
          onOpen={onOpenCell}
          onClose={closeQuick}
        />
      )}
    </>
  );
}
