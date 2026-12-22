"use client";

import { useMemo, useRef, useState } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { QuickItems } from "@/components/items/QuickItems";
import { InstallBanner } from "@/components/pwa/InstallBanner";
import { CheckIcon, ChevronRightIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatWeekRange, today, weekStart, weekdayShort, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useSwipe } from "@/lib/hooks/useSwipe";
import { usesList } from "@/lib/items";
import type { QuickChange } from "@/lib/quick";
import {
  dayProgressFor,
  dayTotal,
  firstDayTicked,
  formatAmount,
  habitSubtitle,
  isActiveOn,
  isDue,
  isOffDay,
  isWeekly,
  weekProgress,
} from "@/lib/schedule";

type QuickHandler = (habit: Habit, date: ISODate, change: QuickChange) => void;
type OpenHandler = (habitId: string, date: ISODate, focus?: string) => void;

const HEADING = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";
const CARD =
  "cursor-pointer rounded-sm border border-line bg-surface px-3.5 py-3 transition-colors duration-150 hover:border-line-strong";

/** A tap on the card itself opens the entry; a tap on one of its controls doesn't. */
function openFromCard(event: React.MouseEvent, open: () => void) {
  if ((event.target as HTMLElement).closest("button, input")) return;
  open();
}

/** The amount row swallows taps near its controls, so a near-miss doesn't open the entry. */
function keepTap(event: React.MouseEvent) {
  event.stopPropagation();
}

/**
 * One day as a checklist: what is due, what this week still needs, and the
 * weekday habits that are off. Every control saves straight away.
 */
export function TodayView({
  habits,
  dateISO,
  entryMap,
  subtasksByHabit,
  onQuick,
  onOpen,
  onStepDay,
}: {
  habits: Habit[];
  dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
  /** One day back (-1) or forward (1). A sideways swipe on phones calls it. */
  onStepDay: (delta: -1 | 1) => void;
}) {
  const [showOff, setShowOff] = useState(false);
  const isToday = dateISO === today();
  // On phones a quick sideways swipe on the list moves one day: left to the next.
  const isPhone = useIsPhone();
  const swipe = useSwipe((direction) => onStepDay(direction === "left" ? 1 : -1), isPhone);

  const { due, weekly, off } = useMemo(() => {
    const groups = { due: [] as Habit[], weekly: [] as Habit[], off: [] as Habit[] };
    for (const habit of habits) {
      if (!isActiveOn(habit, dateISO)) continue;
      if (isWeekly(habit)) groups.weekly.push(habit);
      else if (isDue(habit, dateISO)) groups.due.push(habit);
      else if (isOffDay(habit, dateISO)) groups.off.push(habit);
    }
    return groups;
  }, [habits, dateISO]);

  // The same number the day-total chart draws for this day.
  const total = useMemo(
    () => dayTotal(habits, dateISO, entryMap, subtasksByHabit),
    [habits, dateISO, entryMap, subtasksByHabit],
  );

  const dayCard = (habit: Habit, offDay: boolean) => (
    <DayCard
      key={habit.id}
      habit={habit}
      dateISO={dateISO}
      entry={entryMap[habit.id]?.[dateISO]}
      subtasks={subtasksByHabit[habit.id] ?? []}
      offDay={offDay}
      onQuick={onQuick}
      onOpen={onOpen}
    />
  );

  return (
    <div
      {...swipe}
      className="mx-auto w-full max-w-2xl px-4 py-6 max-md:min-h-full max-md:[touch-action:pan-y_pinch-zoom] sm:px-6 sm:py-8"
    >
      <section>
        <div className="flex items-baseline justify-between gap-4 pb-3">
          <h3 tabIndex={-1} className={`${HEADING} outline-none`}>
            {isToday ? "Due today" : "Due this day"}
          </h3>
          <p className="tabular text-[14px] text-muted">
            {total.due === 0 ? (
              "Nothing due"
            ) : (
              <>
                {isToday ? "Today" : "Day"}{" "}
                <span className="font-semibold text-ink">
                  {total.done}/{total.due}
                </span>{" "}
                · {Math.round(total.fraction * 100)}%
              </>
            )}
          </p>
        </div>
        {due.length === 0 ? (
          <p className="rounded-sm border border-dashed border-line-strong px-5 py-6 text-center text-[14.5px] text-muted">
            Nothing is due {isToday ? "today" : "on this day"}.
          </p>
        ) : (
          <ul className="space-y-2.5">{due.map((habit) => dayCard(habit, false))}</ul>
        )}
      </section>

      {weekly.length > 0 && (
        <section className="mt-8">
          <div className="flex items-baseline justify-between gap-4 pb-3">
            <h3 className={HEADING}>This week</h3>
            <p className="text-[13px] text-muted">{formatWeekRange(weekStart(dateISO))}</p>
          </div>
          <ul className="space-y-2.5">
            {weekly.map((habit) => (
              <WeekCard
                key={habit.id}
                habit={habit}
                dateISO={dateISO}
                isToday={isToday}
                entries={entryMap[habit.id]}
                subtasks={subtasksByHabit[habit.id] ?? []}
                onQuick={onQuick}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      )}

      {off.length > 0 && (
        <section className="mt-8">
          <button
            type="button"
            aria-expanded={showOff}
            onClick={() => setShowOff((value) => !value)}
            className={`flex items-center gap-1 transition-colors duration-150 hover:text-ink max-md:min-h-11 ${HEADING}`}
          >
            {isToday ? "Not today" : "Not this day"} ({off.length})
            <ChevronRightIcon
              className={`h-[14px] w-[14px] transition-transform duration-150 ${showOff ? "rotate-90" : ""}`}
            />
          </button>
          {showOff && (
            <ul className="mt-3 space-y-2.5">{off.map((habit) => dayCard(habit, true))}</ul>
          )}
        </section>
      )}
      <InstallBanner />
    </div>
  );
}

/** A daily or weekday habit on the selected day. */
function DayCard({
  habit,
  dateISO,
  entry,
  subtasks,
  offDay,
  onQuick,
  onOpen,
}: {
  habit: Habit;
  dateISO: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  /** A weekday habit on a day it isn't scheduled for: still loggable, shown quieter. */
  offDay: boolean;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const color = habitColor(habit.color);
  const flushAmount = useRef<(() => void) | null>(null);
  // Save a pending quick amount first, so the entry opens with it.
  const open = (focus?: string) => {
    flushAmount.current?.();
    onOpen(habit.id, dateISO, focus);
  };
  const progress = dayProgressFor(habit, entry, subtasks);
  const amount = habit.tracking === "amount";
  const chips = !amount && subtasks.length > 0;
  const subtitle = habitSubtitle(habit, null);
  const ring = <TickRing fraction={progress.fraction} complete={progress.complete} color={color} />;

  return (
    <li
      onClick={(event) => openFromCard(event, () => open())}
      className={`${CARD} ${offDay ? "opacity-70" : ""}`}
    >
      <div className="flex items-center gap-3">
        {amount || chips ? (
          ring
        ) : (
          <button
            type="button"
            role="checkbox"
            aria-checked={progress.complete}
            aria-label={`${habit.name} done`}
            onClick={() => onQuick(habit, dateISO, { kind: "toggle" })}
            className="shrink-0 rounded-full"
          >
            {ring}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => open()}
            className="block max-w-full truncate text-left text-[15px] font-medium text-ink hover:underline"
          >
            {habit.name}
          </button>
          {subtitle && <p className="truncate text-[13px] text-muted">{subtitle}</p>}
        </div>
      </div>

      {amount && (
        <div className="mt-2.5 pl-14" onClick={keepTap} data-no-swipe>
          {usesList(habit) ? (
            <QuickItems habit={habit} date={dateISO} entry={entry} onQuick={onQuick} />
          ) : (
            <QuickAmount
              key={dateISO}
              habit={habit}
              date={dateISO}
              entry={entry}
              unit={amountUnit(habit)}
              onQuick={onQuick}
              flushRef={flushAmount}
            />
          )}
        </div>
      )}
      {chips && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-14" data-no-swipe>
          {subtasks.map((subtask) => (
            <QuickChip
              key={subtask.id}
              label={subtask.name}
              done={entry?.completed_subtasks.includes(subtask.id) ?? false}
              color={color}
              onToggle={() => onQuick(habit, dateISO, { kind: "subtask", id: subtask.id })}
            />
          ))}
        </div>
      )}
      <LogLinks habit={habit} entry={entry} subtasks={subtasks} onOpen={open} />
    </li>
  );
}

/** A weekly habit: the week's progress, and what the selected day added to it. */
function WeekCard({
  habit,
  dateISO,
  isToday,
  entries,
  subtasks,
  onQuick,
  onOpen,
}: {
  habit: Habit;
  dateISO: ISODate;
  isToday: boolean;
  entries: Record<ISODate, HabitEntry> | undefined;
  subtasks: Subtask[];
  onQuick: QuickHandler;
  onOpen: OpenHandler;
}) {
  const color = habitColor(habit.color);
  const flushAmount = useRef<(() => void) | null>(null);
  // Save a pending quick amount first, so the entry opens with it.
  const open = (focus?: string) => {
    flushAmount.current?.();
    onOpen(habit.id, dateISO, focus);
  };
  const start = weekStart(dateISO);
  const lookup = (date: ISODate) => (isActiveOn(habit, date) ? entries?.[date] : undefined);
  const week = weekProgress(habit, start, lookup, subtasks);
  const entry = entries?.[dateISO];
  const amount = habit.tracking === "amount";
  const pct = Math.round(week.fraction * 100);
  const dayWord = isToday ? "today" : weekdayShort(dateISO);

  return (
    <li onClick={(event) => openFromCard(event, () => open())} className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <button
          type="button"
          onClick={() => open()}
          className="min-w-0 truncate text-left text-[15px] font-medium text-ink hover:underline"
        >
          {habit.name}
        </button>
        <p className="tabular flex shrink-0 items-center gap-1 text-[13.5px] text-muted">
          {week.complete && <CheckIcon className="h-[15px] w-[15px]" style={{ color }} />}
          <span className="font-semibold" style={{ color }}>
            {formatAmount(week.done)}/{formatAmount(week.total)}
          </span>
          {amount && habit.unit && <span>{habit.unit}</span>}
        </p>
      </div>

      <div
        className="mt-2 h-1 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, var(--color-surface))` }}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${habit.name} this week`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5" data-no-swipe>
        {usesList(habit) ? (
          <div className="w-full" onClick={keepTap}>
            <QuickItems habit={habit} date={dateISO} entry={entry} onQuick={onQuick} />
          </div>
        ) : amount ? (
          <div onClick={keepTap}>
            <QuickAmount
              key={dateISO}
              habit={habit}
              date={dateISO}
              entry={entry}
              unit={`${habit.unit ?? ""} ${dayWord}`.trim()}
              onQuick={onQuick}
              flushRef={flushAmount}
            />
          </div>
        ) : subtasks.length > 0 ? (
          subtasks.map((subtask) => {
            const mine = entry?.completed_subtasks.includes(subtask.id) ?? false;
            // Ticked earlier (or later) this week: done, and the chip says when.
            const other = mine ? null : firstDayTicked(start, lookup, subtask.id);
            return (
              <QuickChip
                key={subtask.id}
                label={other ? `${subtask.name} · ${weekdayShort(other)}` : subtask.name}
                done={mine}
                soft={other !== null}
                color={color}
                onToggle={() => onQuick(habit, dateISO, { kind: "subtask", id: subtask.id })}
              />
            );
          })
        ) : (
          <QuickChip
            label={`Done ${dayWord}`}
            done={entry?.completed ?? false}
            color={color}
            onToggle={() => onQuick(habit, dateISO, { kind: "toggle" })}
          />
        )}
      </div>
      <LogLinks habit={habit} entry={entry} subtasks={subtasks} onOpen={open} />
    </li>
  );
}

/** "Log exercises ›" for each split of a workout habit ticked on the selected day. */
function LogLinks({
  habit,
  entry,
  subtasks,
  onOpen,
}: {
  habit: Habit;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  onOpen: (focus: string) => void;
}) {
  if (habit.tracking !== "workout" || !entry) return null;
  const ticked = subtasks.filter((s) => entry.completed_subtasks.includes(s.id));
  const links =
    subtasks.length === 0
      ? entry.completed
        ? [{ focus: "day", label: "Log exercises" }]
        : []
      : ticked.map((s) => ({
          focus: s.id,
          label: ticked.length === 1 ? "Log exercises" : `Log ${s.name}`,
        }));
  if (links.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap justify-end gap-x-4 gap-y-1" data-no-swipe>
      {links.map((link) => (
        <button
          key={link.focus}
          type="button"
          onClick={() => onOpen(link.focus)}
          className="inline-flex items-center gap-0.5 text-[13.5px] font-medium text-accent-strong hover:underline max-md:min-h-11 max-md:px-1"
        >
          {link.label}
          <ChevronRightIcon className="h-[14px] w-[14px]" />
        </button>
      ))}
    </div>
  );
}

/** 44px status ring: solid when complete, a pie slice when part-done. */
function TickRing({
  fraction,
  complete,
  color,
}: {
  fraction: number;
  complete: boolean;
  color: string;
}) {
  const pct = Math.round(fraction * 100);
  return (
    <span
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150"
      style={
        complete
          ? { borderColor: color, backgroundColor: color, color: "#fff" }
          : {
              borderColor: pct > 0 ? color : "var(--color-line-strong)",
              background:
                pct > 0
                  ? `conic-gradient(color-mix(in srgb, ${color} 32%, var(--color-surface)) ${pct}%, var(--color-surface) ${pct}%)`
                  : "var(--color-surface)",
            }
      }
      aria-hidden="true"
    >
      {complete && <CheckIcon className="anim-mark h-[20px] w-[20px]" />}
    </span>
  );
}
