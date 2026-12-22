"use client";

import { useMemo } from "react";
import { useItems } from "@/components/items/ItemsContext";
import {
  JournalCard,
  hasContent,
  showsCard,
  toJournalEntry,
  type JournalEntry,
} from "@/components/journal/JournalView";
import { CheckIcon } from "@/components/ui/icons";
import type { Habit, Subtask } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { formatLongDate, today, weekDays, weekdayShort, dayOfMonth, type ISODate } from "@/lib/dates";
import { canLogOn } from "@/lib/moves";
import { workoutSummary } from "@/lib/workout";
import { cellState, formatAmount, isActiveOn, isOffDay, isWeekly, weekProgress } from "@/lib/schedule";

// A 390 px phone: a 96 px habit column, seven day columns of about 32 px,
// and a 42 px week column. Nothing scrolls sideways.
const PHONE_COLUMNS = "96px repeat(7, minmax(0, 1fr)) 42px";

/** One line holds "15/15" in the 42 px week column; anything longer stacks. */
const stackWeek = (week: { done: number; total: number }) =>
  `${formatAmount(week.done)}/${formatAmount(week.total)}`.length > 5;

export function WeeklyView({
  habits,
  weekStartISO,
  entryMap,
  subtasksByHabit,
  onOpenCell,
}: {
  habits: Habit[];
  weekStartISO: ISODate;
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenCell: (habitId: string, date: ISODate) => void;
}) {
  const days = useMemo(() => weekDays(weekStartISO), [weekStartISO]);
  const todayISO = today();
  const { itemsByHabit } = useItems();
  const isPhone = useIsPhone();
  // Activity only ever ends, so a habit gone by Monday has no day in this week.
  const rows = habits.filter((habit) => isActiveOn(habit, weekStartISO));

  const highlights = useMemo(() => {
    // Records compare against every loaded entry, not just this week's.
    const allEntries = Object.values(entryMap).flatMap((byDate) => Object.values(byDate));
    const rows: { date: ISODate; entries: JournalEntry[] }[] = [];
    for (const date of days) {
      const dayEntries: JournalEntry[] = [];
      for (const habit of habits) {
        if (!isActiveOn(habit, date)) continue;
        const entry = entryMap[habit.id]?.[date];
        if (entry && hasContent(entry)) {
          const item = {
            ...toJournalEntry(entry, habit, itemsByHabit[habit.id]),
            workoutLines: workoutSummary(entry, subtasksByHabit[habit.id] ?? [], allEntries),
          };
          if (showsCard(item)) dayEntries.push(item);
        }
      }
      if (dayEntries.length > 0) rows.push({ date, entries: dayEntries });
    }
    return rows;
  }, [days, entryMap, habits, itemsByHabit, subtasksByHabit]);

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="overflow-x-auto quiet-scroll">
        <div
          className={`grid overflow-hidden rounded-sm border border-line bg-surface ${
            isPhone ? "" : "min-w-[660px]"
          }`}
          style={{
            gridTemplateColumns: isPhone
              ? PHONE_COLUMNS
              : "minmax(172px, 1.3fr) repeat(7, minmax(54px, 1fr)) minmax(64px, 0.9fr)",
          }}
        >
          <div
            className={`border-b border-r border-line py-2.5 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted ${
              isPhone ? "px-2" : "px-4"
            }`}
          >
            Habit
          </div>
          {days.map((date) => (
            <div
              key={date}
              className={`flex flex-col items-center justify-center border-b border-r border-line py-2 ${
                date === todayISO ? "bg-accent-tint" : ""
              }`}
            >
              <span className="text-[11px] uppercase tracking-[0.06em] text-muted">
                {weekdayShort(date)}
              </span>
              <span
                className={`tabular text-[14px] ${
                  date === todayISO ? "font-semibold text-accent-strong" : "text-ink-soft"
                }`}
              >
                {dayOfMonth(date)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-center border-b border-line py-2 text-[11px] uppercase tracking-[0.06em] text-muted">
            Week
          </div>

          {rows.map((habit) => {
            const color = habitColor(habit.color);
            const subtasks = subtasksByHabit[habit.id] ?? [];
            const weekly = isWeekly(habit);
            // Weekly habits are scored here, in the last column; their days only
            // show what was done, never a miss.
            const week = weekly
              ? weekProgress(habit, weekStartISO, (date) => entryMap[habit.id]?.[date], subtasks)
              : null;
            // The archive cut this week short before it was finished: no result.
            const cutShort = week !== null && !week.complete && !isActiveOn(habit, days[6]);

            return (
              <div key={habit.id} className="contents">
                <div
                  className={`flex items-center border-b border-r border-line py-2 ${
                    isPhone ? "gap-1.5 px-2" : "gap-2 px-4"
                  }`}
                >
                  <HabitBadge imagePath={habit.image_path} color={habit.color} size={20} />
                  <span
                    className={`truncate font-medium text-ink ${isPhone ? "text-[13px]" : "text-[14.5px]"}`}
                  >
                    {habit.name}
                  </span>
                </div>
                {days.map((date) => {
                  if (!isActiveOn(habit, date)) {
                    return (
                      <div
                        key={date}
                        aria-label={`${habit.name}, ${formatLongDate(date)}. Archived.`}
                        role="img"
                        className="h-12 border-b border-r border-line bg-page"
                      />
                    );
                  }
                  const entry = entryMap[habit.id]?.[date];
                  const cell = cellState(habit, entry, subtasks);
                  // Nothing can be logged on a day that hasn't come.
                  const locked = !entry && !canLogOn(date, todayISO);
                  const off = isOffDay(habit, date);
                  const pct = Math.round(cell.fraction * 100);
                  const logged =
                    cell.label && habit.tracking === "amount"
                      ? [cell.label, habit.unit].filter(Boolean).join(" ")
                      : cell.label;
                  const state = locked
                    ? "Not yet"
                    : logged
                    ? `${logged} logged`
                    : cell.complete
                      ? "Completed"
                      : entry
                        ? "Logged, not completed"
                        : weekly
                          ? "Nothing logged"
                          : "Not completed";
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => onOpenCell(habit.id, date)}
                      disabled={locked}
                      aria-label={`${habit.name}, ${formatLongDate(date)}. ${state}${
                        off ? ", not a scheduled day" : ""
                      }.`}
                      aria-pressed={cell.complete}
                      className={`relative flex h-12 items-center justify-center border-b border-r border-line transition-colors duration-150 ${
                        locked ? "opacity-45" : "hover:bg-sunken"
                      } ${
                        off ? "habit-offday" : ""
                      }`}
                      style={
                        cell.fraction >= 1
                          ? { backgroundColor: `color-mix(in srgb, ${color} 26%, var(--color-surface))` }
                          : cell.fraction > 0
                            ? {
                                background: `linear-gradient(to top, color-mix(in srgb, ${color} 26%, var(--color-surface)) ${pct}%, color-mix(in srgb, ${color} 9%, var(--color-surface)) ${pct}%)`,
                              }
                            : undefined
                      }
                    >
                      {cell.kind === "check" ? (
                        <CheckIcon className="h-[18px] w-[18px]" style={{ color }} />
                      ) : cell.kind === "label" ? (
                        <span
                          className={`tabular font-semibold ${
                            // A 32 px column holds four digits at 11 px; five need a smaller step.
                            !isPhone
                              ? "text-[12.5px]"
                              : (cell.label?.length ?? 0) > 4
                                ? "text-[9.5px] tracking-tight"
                                : "text-[11px]"
                          }`}
                          style={{ color }}
                        >
                          {cell.label}
                        </span>
                      ) : cell.kind === "empty" && (weekly || off) ? null : (
                        <span
                          className="h-[7px] w-[7px] rounded-full bg-line-strong/70"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                <div
                  className={`flex h-12 items-center justify-center gap-1 border-b border-line ${
                    isPhone ? "px-0.5" : "px-2"
                  }`}
                  title={
                    cutShort
                      ? "Archived this week"
                      : week
                        ? week.complete
                          ? "Week complete"
                          : `${formatAmount(week.done)} of ${formatAmount(week.total)} this week`
                        : undefined
                  }
                >
                  {cutShort && <span className="text-[13px] text-muted">–</span>}
                  {week && !cutShort && (
                    <>
                      {isPhone && stackWeek(week) ? (
                        // "120/300" is wider than the 42 px column: done over total, like a fraction.
                        <span
                          className="tabular flex flex-col items-center text-[11px] font-semibold leading-[1.15]"
                          style={{ color }}
                        >
                          <span>{formatAmount(week.done)}</span>
                          <span className="border-t border-current">{formatAmount(week.total)}</span>
                        </span>
                      ) : (
                        <span
                          className={`tabular font-semibold ${isPhone ? "text-[12px]" : "text-[13px]"}`}
                          style={{ color }}
                        >
                          {formatAmount(week.done)}/{formatAmount(week.total)}
                        </span>
                      )}
                      {/* 42 px holds "15/15" but not the tick beside it; done ≥ total says it. */}
                      {week.complete && !isPhone && (
                        <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {rows.length === 0 && (
            <p className="col-span-full px-4 py-6 text-center text-[14.5px] text-muted">
              No active habits this week.
            </p>
          )}
        </div>
      </div>

      <section className="mt-9">
        <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          This week
        </h3>
        {highlights.length === 0 ? (
          <p className="mt-3 rounded-sm border border-dashed border-line-strong px-5 py-8 text-center text-[15px] text-muted">
            No photos or notes this week yet.
          </p>
        ) : (
          <ol className="mt-4 space-y-7">
            {highlights.map(({ date, entries }) => (
              <li key={date}>
                <h4 className="pb-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  {formatLongDate(date)}
                </h4>
                <ul className="grid gap-3 border-l border-line pl-4 sm:grid-cols-2">
                  {entries.map((entry) => (
                    <li key={entry.id}>
                      <JournalCard entry={entry} onOpen={onOpenCell} compact />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export { hasContent };
