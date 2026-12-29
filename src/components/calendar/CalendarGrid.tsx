"use client";

import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Habit, Subtask } from "@/lib/data";
import { useItems } from "@/components/items/ItemsContext";
import { useDayScroller, type GridApi } from "@/lib/hooks/useDayScroller";
import type { EntryMap } from "@/lib/hooks/useHabitData";
import { useMoveEntry } from "@/lib/hooks/useMoveEntry";
import { dayCover, itemNames } from "@/lib/items";
import { canMoveTo, moveMark } from "@/lib/moves";
import type { QuickChange } from "@/lib/quick";
import { MoveLabel } from "./MoveLabel";
import { QuickPopover } from "./QuickPopover";
import {
  dayOfMonth,
  formatMonthShort,
  isWeekend,
  monthKey,
  today,
  weekdayShort,
  type ISODate,
} from "@/lib/dates";
import {
  dayTotal,
  dueFractions,
  gridWeeks,
  habitSubtitle,
  isActiveOn,
  isOffDay,
  type DayTotal,
} from "@/lib/schedule";
import {
  DayTotalChart,
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  TrendBadge,
  consistencyTrend,
} from "./DayTotalChart";
import { useSettings } from "@/lib/store/settings";
import { HabitCard } from "./HabitCard";
import { BlankCell, HabitCell, type GridMode } from "./HabitCell";
import { NameCell } from "./NameCell";

// Detailed cells need room for a thumbnail and a few lines of note; compact
// cells only need to be comfortably clickable.
const DAY_COL: Record<GridMode, number> = { compact: 38, detailed: 148 };

// The habit thumbnail: big enough to read as the photo you uploaded.
type Props = {
  habits: Habit[];
  days: ISODate[];
  entryMap: EntryMap;
  subtasksByHabit: Record<string, Subtask[]>;
  mode: GridMode;
  onOpenCell: (habitId: string, date: ISODate) => void;
  /** One-tap ticks: a toggle in place, or a change made in the quick popover. */
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  /** A filled cell was dragged to an empty day of its row. */
  onMoveEntry: (habitId: string, from: ISODate, to: ISODate) => void;
  /** Leftmost visible day, so the header can name the month you're looking at. */
  onVisibleDateChange: (date: ISODate) => void;
  onNeedMore: (edge: "start" | "end") => void;
  /** Saves the description typed on a habit's card. */
  onDescribe: (id: string, description: string | null) => void;
  /** Opens Manage habits, from a habit's card. */
  onManage: () => void;
};

export const CalendarGrid = forwardRef<GridApi, Props>(function CalendarGrid(
  {
    habits,
    days,
    entryMap,
    subtasksByHabit,
    mode,
    onOpenCell,
    onQuick,
    onMoveEntry,
    onVisibleDateChange,
    onDescribe,
    onManage,
    onNeedMore,
  },
  apiRef,
) {
  const todayISO = today();
  const { itemsByHabit } = useItems();
  const minDayCol = DAY_COL[mode];
  // A row shows while the leftmost day on screen is active. Activity only ever
  // ends, so if that day is not active, no day to its right is.
  const [leftDay, setLeftDay] = useState<ISODate>(todayISO);
  const rows = useMemo(() => habits.filter((habit) => isActiveOn(habit, leftDay)), [habits, leftDay]);
  const scroller = useDayScroller({
    apiRef,
    days,
    fallbackWidth: minDayCol,
    onVisibleDateChange: (date) => {
      setLeftDay(date);
      onVisibleDateChange(date);
    },
    onNeedMore,
  });
  // Compact and Detailed have different column widths, so a switch changes the
  // leftmost day without scrolling. Send the scroll event that reports it.
  const shownMode = useRef(mode);
  useEffect(() => {
    if (shownMode.current === mode) return;
    shownMode.current = mode;
    scroller.current?.dispatchEvent(new Event("scroll"));
  }, [mode, scroller]);
  const chartHeight = useSettings((s) => s.chartHeight);
  const setChartHeight = useSettings((s) => s.setChartHeight);

  // Contiguous runs of days belonging to the same month, for the top label row.
  const monthSpans = useMemo(() => {
    const spans: { key: string; label: string; span: number; first: ISODate }[] = [];
    for (const date of days) {
      const key = monthKey(date);
      const last = spans[spans.length - 1];
      if (last && last.key === key) last.span += 1;
      else spans.push({ key, label: formatMonthShort(date), span: 1, first: date });
    }
    return spans;
  }, [days]);

  // How much of each day got done, over the habits due that day. A habit that
  // is half-finished contributes half, same as everywhere else; weekly habits
  // are never due on one day, so they sit out of the chart.
  const dayTotals = useMemo(() => {
    const totals: Record<ISODate, DayTotal> = {};
    for (const date of days) totals[date] = dayTotal(habits, date, entryMap, subtasksByHabit);
    return totals;
  }, [days, habits, entryMap, subtasksByHabit]);

  // Weekly habits are scored by the week: a pill on the Sunday of every week
  // that has started, and this week's progress under the habit's name.
  const weekInfo = useMemo(() => {
    const weeks = gridWeeks(habits, days, entryMap, subtasksByHabit, todayISO);
    const subtitles: Record<string, string | null> = {};
    for (const habit of habits) {
      subtitles[habit.id] = habit.archived_on
        ? "Archived"
        : habitSubtitle(habit, weeks.thisWeek[habit.id] ?? null);
    }
    return { pills: weeks.pills, subtitles };
  }, [days, habits, entryMap, subtasksByHabit, todayISO]);

  const trend = useMemo(
    () => consistencyTrend(dueFractions(days, dayTotals, todayISO)),
    [days, dayTotals, todayISO],
  );

  // --- one-tap ticks -------------------------------------------------------
  // A plain tick habit toggles in place. Anything with more to say (subtasks,
  // an amount, a workout) opens a small popover pinned to the cell instead.
  const [popover, setPopover] = useState<{ habitId: string; date: ISODate; rect: DOMRect } | null>(
    null,
  );
  const closePopover = useCallback(() => setPopover(null), []);
  // The habit whose own card is open, from a click on its name.
  const [card, setCard] = useState<{ habitId: string; origin: { x: number; y: number } } | null>(null);
  const closeCard = useCallback(() => setCard(null), []);
  const cardHabit = card ? habits.find((h) => h.id === card.habitId) : undefined;

  const onActivate = useCallback(
    (habit: Habit, date: ISODate, rect: DOMRect) => {
      const plain = habit.tracking === "check" && (subtasksByHabit[habit.id] ?? []).length === 0;
      if (plain) onQuick(habit, date, { kind: "toggle" });
      else setPopover({ habitId: habit.id, date, rect });
    },
    [onQuick, subtasksByHabit],
  );

  // The popover is pinned to where the cell was. Once the grid moves, it goes.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !popover) return;
    el.addEventListener("scroll", closePopover, { passive: true });
    window.addEventListener("resize", closePopover);
    return () => {
      el.removeEventListener("scroll", closePopover);
      window.removeEventListener("resize", closePopover);
    };
  }, [scroller, popover, closePopover]);

  const popoverHabit = popover ? rows.find((h) => h.id === popover.habitId) : undefined;

  // --- drag the chart's top edge to resize it ------------------------------
  // Window listeners rather than pointer capture: the handle lives inside a
  // cell with overflow-hidden, so the pointer leaves it almost immediately.
  const onResizeStart = (event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation(); // don't let the grid start a horizontal pan
    const startY = event.clientY;
    const startHeight = chartHeight;
    document.body.classList.add("is-resizing");

    const onMove = (move: PointerEvent) => {
      const next = startHeight - (move.clientY - startY);
      setChartHeight(Math.round(Math.min(MAX_CHART_HEIGHT, Math.max(MIN_CHART_HEIGHT, next))));
    };
    const onUp = () => {
      document.body.classList.remove("is-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const resizeHandle = (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Drag to resize the chart"
      title="Drag to resize"
      onPointerDown={onResizeStart}
      className="group/resize absolute inset-x-0 top-0 z-20 flex h-2.5 cursor-row-resize items-start"
    >
      <span className="h-[3px] w-full bg-transparent transition-colors duration-150 group-hover/resize:bg-accent" />
    </div>
  );

  useEffect(() => () => document.body.classList.remove("is-resizing"), []);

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

  // --- drag to pan ---------------------------------------------------------
  // Trackpads already scroll horizontally; this is for dragging with a mouse or
  // a finger. A filled cell moves instead: see useMoveEntry.
  const drag = useRef({ active: false, startX: 0, startLeft: 0, moved: false });

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || move.isMoving()) return;
    const el = scroller.current;
    if (!el) return;
    drag.current = { active: true, startX: event.clientX, startLeft: el.scrollLeft, moved: false };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const el = scroller.current;
    if (!drag.current.active || !el) return;
    const dx = event.clientX - drag.current.startX;
    if (!drag.current.moved && Math.abs(dx) > 5) {
      drag.current.moved = true;
      document.body.classList.add("is-panning");
    }
    if (drag.current.moved) el.scrollLeft = drag.current.startLeft - dx;
  };

  const endDrag = () => {
    if (!drag.current.active) return;
    drag.current.active = false;
    document.body.classList.remove("is-panning");
    // Leave `moved` set so the click that follows this drag is swallowed.
    if (drag.current.moved) window.setTimeout(() => (drag.current.moved = false), 0);
  };

  // A drag that ends over a cell must not also open that cell.
  const onClickCapture = (event: React.MouseEvent) => {
    move.onClickCapture(event);
    if (drag.current.moved) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  useEffect(() => () => document.body.classList.remove("is-panning"), []);

  return (
    <>
    <div
      ref={scroller}
      className="h-full overflow-auto quiet-scroll overscroll-x-contain"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onClickCapture={onClickCapture}
    >
      <div
        className="grid min-h-full min-w-full border-t border-line [--habit-col:148px] sm:[--habit-col:208px]"
        style={{
          gridTemplateColumns: `var(--habit-col) repeat(${days.length}, minmax(${minDayCol}px, 1fr))`,
          // repeat(0, …) is not valid CSS and would drop the whole line.
          gridTemplateRows: `auto auto ${rows.length > 0 ? `repeat(${rows.length}, auto) ` : ""}1fr auto`,
          minWidth: `calc(var(--habit-col) + ${days.length * minDayCol}px)`,
        }}
        role="grid"
        aria-label="Habit calendar"
      >
        {/* month label row */}
        <div
          data-habitcol
          className="sticky left-0 top-0 z-40 border-b border-r border-line bg-page px-4 py-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted"
        >
          Habit
        </div>
        {monthSpans.map((span) => (
          <div
            key={span.key}
            style={{ gridColumn: `span ${span.span}` }}
            className="sticky top-0 z-30 flex items-center border-b border-r border-line bg-page px-2 py-1"
          >
            <span className="sticky left-2 whitespace-nowrap text-[13px] font-semibold tracking-[-0.01em] text-ink">
              {span.label}
            </span>
          </div>
        ))}

        {/* day header row */}
        <div className="sticky left-0 top-[27px] z-40 border-b border-r border-line bg-page" />
        {days.map((date) => {
          const isToday = date === todayISO;
          return (
            <div
              key={date}
              data-daycol
              data-date={date}
              className={`sticky top-[27px] z-20 flex flex-col items-center justify-center border-b border-r py-1.5 ${
                isToday
                  ? "border-line bg-accent text-white shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
                  : "border-line bg-page"
              }`}
            >
              <span
                className={`text-[10.5px] uppercase tracking-[0.06em] ${
                  isToday ? "text-white/85" : "text-muted"
                }`}
              >
                {isToday ? "Today" : weekdayShort(date)}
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
              fade="side"
              onOpen={(anchor) =>
                setCard({
                  habitId: habit.id,
                  origin: { x: anchor.left + anchor.width / 2, y: anchor.top + anchor.height / 2 },
                })
              }
            />
            {days.map((date) =>
              isActiveOn(habit, date) ? (
                <HabitCell
                  key={date}
                  habit={habit}
                  subtasks={subtasksByHabit[habit.id] ?? []}
                  date={date}
                  entry={entryMap[habit.id]?.[date]}
                  mode={mode}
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
                />
              ) : (
                <BlankCell key={date} habit={habit} date={date} isToday={date === todayISO} />
              ),
            )}
          </div>
        ))}

        {/* Spacer row. Keeps the habit column running down to the chart and
            holds the chart against the bottom when there are only a few habits. */}
        <div className="sticky left-0 z-10 border-r border-line bg-surface" />
        <div style={{ gridColumn: `span ${days.length}` }} />

        {/* daily total — always on the bottom edge of the scrollport */}
        <div className="contents">
          <div
            className="sticky bottom-0 left-0 z-40 flex flex-col gap-1.5 overflow-hidden border-r border-t border-line bg-surface px-3 pb-3 pt-2.5 pr-9 sm:px-4 sm:pr-10"
            style={{ height: chartHeight }}
          >
            {resizeHandle}
            {/* Trend sits at the top of the chart, level with the 100% rule,
                rather than floating halfway down the bars. */}
            <TrendBadge delta={trend.delta} />

            <div className="mt-auto">
              <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Day total
              </p>
              <p className="text-[12px] text-muted">of the habits due each day</p>
            </div>

            {/* Scale, sitting on the same rules the chart draws. */}
            <div
              className="tabular pointer-events-none absolute inset-y-0 right-1.5 flex flex-col justify-between py-[3px] text-[10.5px] text-muted"
              aria-hidden="true"
            >
              <span>100%</span>
              <span>50%</span>
              <span>0%</span>
            </div>
          </div>

          <div
            style={{ gridColumn: `span ${days.length}`, height: chartHeight }}
            className="sticky bottom-0 z-30 overflow-hidden border-t border-line bg-surface"
          >
            {resizeHandle}
            <DayTotalChart
              days={days}
              totals={dayTotals}
              todayISO={todayISO}
              height={chartHeight}
            />
          </div>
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
    {popover && popoverHabit && (
      <QuickPopover
        key={`${popover.habitId}|${popover.date}`}
        habit={popoverHabit}
        date={popover.date}
        entry={entryMap[popover.habitId]?.[popover.date]}
        subtasks={subtasksByHabit[popover.habitId] ?? []}
        anchor={popover.rect}
        onQuick={onQuick}
        onOpen={onOpenCell}
        onClose={closePopover}
      />
    )}
    </>
  );
});
