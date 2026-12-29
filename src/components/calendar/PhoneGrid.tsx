"use client";

import { forwardRef, useCallback, useMemo, useState } from "react";
import { useItems } from "@/components/items/ItemsContext";
import type { Exercise, Habit, Subtask } from "@/lib/data";
import { addDays, dayOfMonth, isWeekend, today, weekdayShort, weekStart, type ISODate } from "@/lib/dates";
import { dayLog, type DayLog } from "@/lib/dayLog";
import { PHONE_DAYS } from "@/lib/dayStrip";
import { useDayScroller, type GridApi } from "@/lib/hooks/useDayScroller";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { haptic } from "@/lib/haptics";
import { useMoveEntry } from "@/lib/hooks/useMoveEntry";
import { dayCover, itemNames } from "@/lib/items";
import { canMoveTo, moveMark } from "@/lib/moves";
import { opensPeek } from "@/lib/peek";
import { PHONE_NAME_FADE, useSettings } from "@/lib/store/settings";
import type { QuickChange } from "@/lib/quick";
import {
  formatAmount,
  gridWeeks,
  habitSubtitle,
  isActiveOn,
  isOffDay,
} from "@/lib/schedule";
import { CellDialog } from "./CellDialog";
import { HabitCard } from "./HabitCard";
import { NameCell } from "./NameCell";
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
/** The dock's height for each chart style. "bands" needs room for its line band. */
const CHART_HEIGHT = { overlay: 112, bands: 132 } as const;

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

  // Every habit logged on each day, weekly habits too: the chart's blocks.
  const logs = useMemo(() => {
    const byDate: Record<ISODate, DayLog> = {};
    for (const date of days) byDate[date] = dayLog(habits, date, entryMap, subtasksByHabit);
    return byDate;
  }, [days, habits, entryMap, subtasksByHabit]);
  const chartStyle = useSettings((s) => s.chartStyle);
  const nameFade = useSettings((s) => s.nameFade) ?? PHONE_NAME_FADE;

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
          className="relative grid min-h-full w-max"
          style={{
            gridTemplateColumns: `${HABIT_COL}px repeat(${days.length}, ${DAY_COL})`,
            // The 1fr row holds the chart on the bottom edge when the habits are few.
            // repeat(0, …) is not valid CSS and would drop the whole line.
            gridTemplateRows: `auto ${rows.length > 0 ? `repeat(${rows.length}, auto) ` : ""}1fr auto`,
          }}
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
                fade={nameFade}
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

          {/* Spacer row: it takes the room that is left over a short list of habits. */}
          <div className="sticky left-0 z-10 border-r border-line bg-surface" />
          <div style={{ gridColumn: `span ${days.length}` }} />

          {/* The chart: docked on the bottom edge of the scroller at a fixed
              height. The habit rows scroll behind it. */}
          <div
            data-chart-dock
            className="sticky bottom-0 left-0 z-40 flex flex-col justify-center border-r border-t border-line bg-surface px-2.5 shadow-[0_-8px_18px_-10px_rgba(0,0,0,0.28)]"
            style={{ height: CHART_HEIGHT[chartStyle] }}
          >
            <ChartSummary logs={logs} todayISO={todayISO} />
          </div>
          <div
            className="sticky bottom-0 z-30 overflow-hidden border-t border-line bg-surface shadow-[0_-8px_18px_-10px_rgba(0,0,0,0.28)]"
            style={{ gridColumn: `span ${days.length}` }}
          >
            <DayTotalChart
              days={days}
              logs={logs}
              todayISO={todayISO}
              height={CHART_HEIGHT[chartStyle] - 1}
              style={chartStyle}
            />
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
 * The chart's own first cell: how many habits are logged today, and the sum
 * for the 7 days that end today. The strip holds many more days than the
 * screen shows, so the sum is not of the days in view.
 */
function ChartSummary({ logs, todayISO }: { logs: Record<ISODate, DayLog>; todayISO: ISODate }) {
  const now = logs[todayISO];
  let sum = 0;
  for (let back = 0; back < 7; back += 1) sum += logs[addDays(todayISO, -back)]?.blocks.length ?? 0;
  return (
    <>
      <p className="tabular text-[20px] font-extrabold leading-tight tracking-[-0.03em] text-ink">
        {now ? `${now.blocks.length} of ${now.of}` : "–"}
      </p>
      <p className="text-[11px] font-medium leading-tight text-muted">logged today</p>
      <p className="tabular mt-1.5 text-[11px] font-bold leading-tight text-ink-soft">{sum} in the last 7 days</p>
    </>
  );
}
