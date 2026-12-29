"use client";

import { forwardRef, useCallback, useMemo, useState } from "react";
import { useItems } from "@/components/items/ItemsContext";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import type { Exercise, Habit, Subtask } from "@/lib/data";
import { dayOfMonth, isWeekend, today, weekdayShort, weekStart, type ISODate } from "@/lib/dates";
import { PHONE_DAYS } from "@/lib/dayStrip";
import { useDayScroller, type GridApi } from "@/lib/hooks/useDayScroller";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { haptic } from "@/lib/haptics";
import { useMoveEntry } from "@/lib/hooks/useMoveEntry";
import { dayCover, itemNames } from "@/lib/items";
import { canMoveTo, moveMark } from "@/lib/moves";
import { habitColor } from "@/lib/colors";
import { opensPeek } from "@/lib/peek";
import type { QuickChange } from "@/lib/quick";
import {
  dayTotal,
  formatAmount,
  gridWeeks,
  habitSubtitle,
  isActiveOn,
  isOffDay,
  type DayTotal,
} from "@/lib/schedule";
import { inkOn } from "@/lib/todayTiles";
import { CellDialog } from "./CellDialog";
import { HabitCard } from "./HabitCard";
import { DayTotalChart } from "./DayTotalChart";
import { BlankCell, HabitCell } from "./HabitCell";
import { MoveLabel } from "./MoveLabel";

/** A narrow habit column: picture, name and a short second line. */
const HABIT_COL = 100;
/**
 * Seven day columns share the scroller's width beside the habit column. The
 * scroller is a size container, so `100cqw` is its width and the sum holds at
 * any phone width.
 */
const DAY_COL = `calc((100cqw - ${HABIT_COL}px) / ${PHONE_DAYS})`;
/** About a seventh of a 390 px phone, for the moment before a day column is laid out. */
const FALLBACK_COL = 41;
const CHART_HEIGHT = 120;
/** A 100% day puts the line's point on the chart's top edge; this keeps its dot and stroke whole. */
const CHART_TOP_PAD = 5;

type Props = {
  habits: Habit[];
  days: ISODate[];
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  /** Their names, for the workout a day dialog lists. */
  exercises: Exercise[];
  onOpenCell: (habitId: string, date: ISODate) => void;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  /** A filled cell was dragged to an empty day of its row. */
  onMoveEntry: (habitId: string, from: ISODate, to: ISODate) => void;
  /** Leftmost visible day, so the header can name the seven days on screen. */
  onVisibleDateChange: (date: ISODate) => void;
  onNeedMore: (edge: "start" | "end") => void;
  /** Saves the description typed on a habit's card. */
  onDescribe: (id: string, description: string | null) => void;
  /** Opens Manage habits, from a habit's card. */
  onManage: () => void;
};

/**
 * The phone's Grid: one long strip of days under a fixed habit column, seven
 * days to a screen. It scrolls sideways with the finger's momentum, and when
 * it comes to rest it snaps so a whole day sits against the habit column. A
 * tap ticks a plain habit, or opens the day dialog for one with splits or an
 * amount and for any day with a photo or a note; a long-press opens the full
 * entry. A swipe only scrolls: the browser
 * sends no click once a finger pans, and the long-press timer stops. A filled
 * cell comes loose after the long-press: a drag from there moves its entry.
 */
export const PhoneGrid = forwardRef<GridApi, Props>(function PhoneGrid(
  { habits, days, entryMap, subtasksByHabit, exercises, onOpenCell, onQuick, onMoveEntry, onVisibleDateChange, onNeedMore, onDescribe, onManage },
  apiRef,
) {
  const todayISO = today();
  const { itemsByHabit } = useItems();
  // As on the desktop, a row shows while the leftmost day is active. Here rows
  // change only at rest: a change of layout in the middle of a snap could
  // disturb it. The strip opens on this week's Monday.
  const [restDay, setRestDay] = useState<ISODate>(() => weekStart(todayISO));
  const rows = useMemo(() => habits.filter((habit) => isActiveOn(habit, restDay)), [habits, restDay]);
  const scroller = useDayScroller({
    apiRef,
    days,
    fallbackWidth: FALLBACK_COL,
    snaps: true,
    onVisibleDateChange,
    onNeedMore,
    onRest: setRestDay,
  });

  const [quick, setQuick] = useState<{ habitId: string; date: ISODate; origin: { x: number; y: number } } | null>(
    null,
  );
  const closeQuick = useCallback(() => setQuick(null), []);
  // The habit whose own card is open, from a tap on its name.
  const [card, setCard] = useState<{ habitId: string; origin: { x: number; y: number } } | null>(null);
  const closeCard = useCallback(() => setCard(null), []);
  const cardHabit = card ? habits.find((h) => h.id === card.habitId) : undefined;

  // A plain tick habit toggles in place; anything with more to say, or a photo
  // or a note to show, opens the dialog.
  const onActivate = useCallback(
    (habit: Habit, date: ISODate, anchor: DOMRect) => {
      const opens = opensPeek(habit, entryMap[habit.id]?.[date], (subtasksByHabit[habit.id] ?? []).length);
      if (!opens) return onQuick(habit, date, { kind: "toggle" });
      // A touch back for the tap; the dialog grows out of the middle of the cell.
      haptic("open");
      setQuick({ habitId: habit.id, date, origin: { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2 } });
    },
    [entryMap, onQuick, subtasksByHabit],
  );

  // --- drag an entry to another day -----------------------------------------
  const canDrop = useCallback(
    (habitId: string, date: ISODate) => {
      const habit = habits.find((h) => h.id === habitId);
      return !!habit && canMoveTo(habit, date, todayISO, Boolean(entryMap[habitId]?.[date]));
    },
    [entryMap, habits, todayISO],
  );
  const move = useMoveEntry({ scroller, canDrop, onMove: onMoveEntry, onOpen: onOpenCell });
  const moving = move.drag;

  // Weekly habits are scored by the week, as on the desktop Grid: a pill on the
  // Sunday of every week that has started, and this week's tally under the
  // name, in short ("2/4", "9/15"). The rest keep their usual line.
  const weekInfo = useMemo(() => {
    const weeks = gridWeeks(habits, days, entryMap, subtasksByHabit, todayISO);
    const subtitles: Record<string, string | null> = {};
    for (const habit of habits) {
      const week = weeks.thisWeek[habit.id];
      subtitles[habit.id] = habit.archived_on
        ? "Archived"
        : week
          ? `${formatAmount(week.done)}/${formatAmount(week.total)}`
          : habitSubtitle(habit, null);
    }
    return { pills: weeks.pills, subtitles };
  }, [days, habits, entryMap, subtasksByHabit, todayISO]);

  const totals = useMemo(() => {
    const byDate: Record<ISODate, DayTotal> = {};
    for (const date of days) byDate[date] = dayTotal(habits, date, entryMap, subtasksByHabit);
    return byDate;
  }, [days, habits, entryMap, subtasksByHabit]);

  const quickHabit = quick ? rows.find((h) => h.id === quick.habitId) : undefined;

  return (
    <>
      {/* Snaps sideways only, so a vertical scroll stops wherever it stops.
          The padding makes a snapped day land just right of the habit column. */}
      <div
        ref={scroller}
        onClickCapture={move.onClickCapture}
        className="@container h-full snap-x snap-mandatory overflow-auto overscroll-x-contain quiet-scroll [touch-action:pan-x_pan-y_pinch-zoom]"
        style={{ scrollPaddingLeft: HABIT_COL }}
      >
        <div
          role="grid"
          aria-label="Habit calendar"
          // As wide as all the days, so the sticky habit column has room to stay put.
          className="relative grid w-max"
          style={{ gridTemplateColumns: `${HABIT_COL}px repeat(${days.length}, ${DAY_COL})` }}
        >
          {/* Snap marks: one per day, as tall as the grid. Chrome stops snapping
              to the sticky day row once the rows scroll up past its unstuck
              place; a mark that runs the full height is always on screen. Out
              of the grid's flow, so the cells place as before. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 grid"
            style={{ left: HABIT_COL, gridTemplateColumns: `repeat(${days.length}, ${DAY_COL})` }}
          >
            {days.map((date) => (
              <div key={date} className="snap-start" />
            ))}
          </div>

          {/* day header row */}
          <div
            data-habitcol
            className="sticky left-0 top-0 z-30 border-b border-r border-line bg-page"
          />
          {days.map((date) => {
            const isToday = date === todayISO;
            return (
              <div
                key={date}
                role="columnheader"
                data-daycol
                data-date={date}
                className={`sticky top-0 z-20 flex flex-col items-center justify-center border-b border-r border-line py-1.5 ${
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
          {rows.map((habit) => (
            <div key={habit.id} className="contents">
              <NameCell
                habit={habit}
                subtitle={weekInfo.subtitles[habit.id]}
                onOpen={(anchor) => {
                  haptic("open");
                  setCard({
                    habitId: habit.id,
                    origin: { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2 },
                  });
                }}
              />
              {days.map((date) =>
                isActiveOn(habit, date) ? (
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
                    itemNames={itemNames(habit, entryMap[habit.id]?.[date], itemsByHabit[habit.id])}
                    cover={dayCover(habit, entryMap[habit.id]?.[date], itemsByHabit[habit.id])}
                    weekResult={weekInfo.pills[habit.id]?.[date] ?? null}
                    onOpen={onOpenCell}
                    onActivate={onActivate}
                    move={
                      moving?.habitId === habit.id
                        ? moveMark(moving, habit, date, todayISO, Boolean(entryMap[habit.id]?.[date]))
                        : undefined
                    }
                    showCorner={false}
                    showPhoto
                  />
                ) : (
                  <BlankCell key={date} habit={habit} date={date} isToday={date === todayISO} />
                ),
              )}
            </div>
          ))}

          {/* daily total under every day, at a fixed height */}
          <div
            className="sticky left-0 z-10 flex items-end border-r border-line bg-surface px-2 pb-2.5"
            style={{ height: CHART_HEIGHT + CHART_TOP_PAD }}
          >
            <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-muted">
              Day total
            </p>
          </div>
          <div
            className="overflow-hidden bg-surface"
            style={{ gridColumn: `span ${days.length}`, paddingTop: CHART_TOP_PAD }}
          >
            <DayTotalChart days={days} totals={totals} todayISO={todayISO} height={CHART_HEIGHT} />
          </div>
        </div>
      </div>

      {moving && <MoveLabel drag={moving} labelRef={move.label} />}

      {card && cardHabit && (
        <HabitCard
          key={card.habitId}
          habit={cardHabit}
          entries={entryMap[card.habitId]}
          subtasks={subtasksByHabit[card.habitId] ?? []}
          todayISO={todayISO}
          origin={card.origin}
          onDescribe={onDescribe}
          onLog={() => onOpenCell(card.habitId, todayISO)}
          onManage={onManage}
          onClose={closeCard}
        />
      )}

      {/* Outside the scroller, so a drag inside the dialog never moves the days. */}
      {quick && quickHabit && (
        <CellDialog
          key={`${quick.habitId}|${quick.date}`}
          habit={quickHabit}
          date={quick.date}
          entry={entryMap[quick.habitId]?.[quick.date]}
          subtasks={subtasksByHabit[quick.habitId] ?? []}
          exercises={exercises}
          origin={quick.origin}
          onQuick={onQuick}
          onOpen={onOpenCell}
          onClose={closeQuick}
        />
      )}
    </>
  );
});

/**
 * The first cell of a row: the habit's picture over the whole cell, fading down
 * into the habit's colour, with the name on that colour. A tap opens the habit's card.
 */
function NameCell({
  habit,
  subtitle,
  onOpen,
}: {
  habit: Habit;
  subtitle: string | null | undefined;
  onOpen: (anchor: DOMRect) => void;
}) {
  const color = habitColor(habit.color);
  const ink = inkOn(color);
  return (
    <button
      type="button"
      // A sticky cell that takes focus the usual way drags the day strip sideways with it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        onOpen(event.currentTarget.getBoundingClientRect());
      }}
      aria-label={`About ${habit.name}`}
      aria-haspopup="dialog"
      title={habit.name}
      className="sticky left-0 z-10 flex min-w-0 items-end overflow-hidden border-b border-r border-line text-left transition-[filter] duration-150 active:brightness-90"
      style={{ backgroundColor: color, color: ink }}
    >
      {habit.image_path ? (
        <>
          <EntryPhoto
            path={habit.image_path}
            alt=""
            lazy
            className="absolute inset-x-0 top-0 h-[calc(100%-20px)] w-full"
            fallback={<span />}
          />
          <span
            className="absolute inset-0"
            style={{
              background: `linear-gradient(180deg, transparent 18%, color-mix(in srgb, ${color} 55%, transparent) 52%, ${color} 76%)`,
            }}
          />
        </>
      ) : (
        <>
          <span
            className="absolute inset-0"
            style={{
              background: `linear-gradient(180deg, color-mix(in srgb, ${color} 18%, var(--color-surface)) 20%, ${color} 78%)`,
            }}
          />
          <span
            className="absolute -right-1 -top-3 text-[58px] font-extrabold leading-none"
            style={{ color: `color-mix(in srgb, ${color} 45%, transparent)` }}
            aria-hidden="true"
          >
            {habit.name.trim().charAt(0).toUpperCase()}
          </span>
        </>
      )}
      <span className="relative min-w-0 flex-1 px-2 pb-[7px]">
        <span className="block truncate text-[13px] font-bold leading-tight">{habit.name}</span>
        {subtitle && (
          <span className="tabular block truncate text-[11px] font-medium leading-tight opacity-90">{subtitle}</span>
        )}
      </span>
    </button>
  );
}
