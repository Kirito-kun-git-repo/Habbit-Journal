"use client";

import { greeting } from "@/lib/profile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { QuickChip } from "@/components/entries/QuickControls";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { useHabitItems, useItems } from "@/components/items/ItemsContext";
import { InstallBanner } from "@/components/pwa/InstallBanner";
import { CheckIcon, ChevronRightIcon, PlusIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { RING_MS, confetti, wave } from "@/lib/celebrate";
import { habitColor } from "@/lib/colors";
import {
  formatLongDate,
  formatWeekRange,
  today,
  weekStart,
  weekdayShort,
  type ISODate,
} from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useSwipe } from "@/lib/hooks/useSwipe";
import { countText, itemName, suggestItems, usesList } from "@/lib/items";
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
  weekdaysLabel,
} from "@/lib/schedule";
import { partTitle, partWord, usesParts } from "@/lib/parts";
import { barSegments, inkOn, quickAdd, tileKind } from "@/lib/todayTiles";

type QuickHandler = (habit: Habit, date: ISODate, change: QuickChange) => void;
type OpenHandler = (habitId: string, date: ISODate, focus?: string) => void;
/** A tile calls it when its habit turns done: the screen answers with a wave. */
type DoneHandler = (tile: Element, color: string, afterMs: number) => void;

/** A change counts as the user's own for this long after their last touch on the view. */
const TOUCH_MS = 4000;
/** White text on a picture, and the softer white of a status line. */
const ON_PHOTO = "#FFFFFF";
const ON_PHOTO_SOFT = "rgba(255, 255, 255, 0.86)";

const HEADING = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";
const GRID = "grid grid-flow-row-dense grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4";
const TILE =
  "relative flex min-w-0 flex-col rounded-[22px] p-3.5 transition-[transform,background-color,color,opacity] duration-200";
/** A tile that opens the day shrinks under a press on itself, not under a press on one of its controls. */
const PRESS_BODY = "cursor-pointer [&:active:not(:has(button:active))]:scale-[0.97]";
const NAME =
  "block max-w-full truncate text-left text-[15.5px] font-bold leading-snug hover:underline";

/** A tap on the tile itself opens the entry; a tap on one of its controls doesn't. */
function openFromTile(event: React.MouseEvent, open: () => void) {
  if ((event.target as HTMLElement).closest("button, input")) return;
  open();
}

/**
 * One day as tiles: a summary card, what is due, what this week still needs,
 * and the weekday habits that are off. Every control saves straight away.
 */
export function TodayView({
  habits,
  dateISO,
  entryMap,
  subtasksByHabit,
  onQuick,
  onOpen,
  onStepDay,
  name,
}: {
  habits: Habit[];
  dateISO: ISODate;
  entryMap: Record<string, Record<ISODate, HabitEntry>>;
  subtasksByHabit: Record<string, Subtask[]>;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
  /** One day back (-1) or forward (1). A sideways swipe on phones calls it. */
  onStepDay: (delta: -1 | 1) => void;
  /** The user's own name, for the greeting; null shows the date alone. */
  name?: string | null;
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

  // The screen celebrates only what the user did here: not a day that loads done, nor one a sync finished.
  const touched = useRef(0);
  const fresh = () => Date.now() - touched.current < TOUCH_MS;
  const onDone = useCallback<DoneHandler>((tileEl, color, afterMs) => {
    if (Date.now() - touched.current >= TOUCH_MS) return;
    window.setTimeout(() => {
      if (!tileEl.isConnected) return;
      haptic("set");
      wave(tileEl, color);
    }, afterMs);
  }, []);

  const allDone = total.due > 0 && total.fraction >= 1;
  const dayColors = useMemo(() => due.map((habit) => habitColor(habit.color)), [due]);
  const seenDay = useRef({ date: dateISO, allDone });
  useEffect(() => {
    const before = seenDay.current;
    seenDay.current = { date: dateISO, allDone };
    if (before.date !== dateISO || before.allDone || !allDone || !fresh()) return;
    const timer = window.setTimeout(() => confetti(dayColors), RING_MS + 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires on the change of allDone, not of the colours
  }, [dateISO, allDone]);

  const tile = (habit: Habit, offDay = false) => (
    <HabitTile
      key={habit.id}
      habit={habit}
      dateISO={dateISO}
      isToday={isToday}
      entries={entryMap[habit.id]}
      subtasks={subtasksByHabit[habit.id] ?? []}
      offDay={offDay}
      onQuick={onQuick}
      onOpen={onOpen}
      onDone={onDone}
    />
  );

  return (
    <div
      {...swipe}
      onPointerDownCapture={() => {
        touched.current = Date.now();
      }}
      className="soft mx-auto w-full max-w-5xl px-4 py-5 max-md:min-h-full max-md:[touch-action:pan-y] sm:px-6 sm:py-8"
    >
      <Hero dateISO={dateISO} isToday={isToday} done={total.done} due={total.due} fraction={total.fraction} name={name?.trim() || null} />

      <section aria-label={isToday ? "Due today" : "Due this day"} className="mt-3.5">
        {due.length === 0 ? (
          <p className="rounded-[22px] border border-dashed border-line-strong px-5 py-6 text-center text-[14.5px] text-muted">
            Nothing is due {isToday ? "today" : "on this day"}.
          </p>
        ) : (
          <ul className={GRID}>{due.map((habit) => tile(habit))}</ul>
        )}
      </section>

      {weekly.length > 0 && (
        <section className="mt-6">
          <div className="flex items-baseline justify-between gap-4 px-1 pb-2.5">
            <h3 className={HEADING}>This week</h3>
            <p className="text-[13px] text-muted">{formatWeekRange(weekStart(dateISO))}</p>
          </div>
          <ul className={GRID}>{weekly.map((habit) => tile(habit))}</ul>
        </section>
      )}

      {off.length > 0 && (
        <section className="mt-6">
          <button
            type="button"
            aria-expanded={showOff}
            onClick={() => setShowOff((value) => !value)}
            className={`flex items-center gap-1 px-1 transition-colors duration-150 hover:text-ink max-md:min-h-11 ${HEADING}`}
          >
            {isToday ? "Not today" : "Not this day"} ({off.length})
            <ChevronRightIcon
              className={`h-[14px] w-[14px] transition-transform duration-150 ${showOff ? "rotate-90" : ""}`}
            />
          </button>
          {showOff && <ul className={`mt-2 ${GRID}`}>{off.map((habit) => tile(habit, true))}</ul>}
        </section>
      )}
      <InstallBanner />
    </div>
  );
}

/** The summary card: the date, how many habits are left, and the day's percentage as a ring. */
function Hero({
  dateISO,
  isToday,
  done,
  due,
  fraction,
  name,
}: {
  dateISO: ISODate;
  isToday: boolean;
  done: number;
  due: number;
  fraction: number;
  name: string | null;
}) {
  const left = due - done;
  const pct = Math.round(fraction * 100);
  const headline =
    due === 0
      ? "Nothing due"
      : left === 0
        ? isToday
          ? "Today is done."
          : "This day is done"
        : `${left} ${left === 1 ? "habit" : "habits"} left${isToday ? " for today" : ""}`;
  const size = 74;
  const width = 8;
  const radius = (size - width) / 2;
  const around = 2 * Math.PI * radius;

  return (
    <header className="today-hero flex items-center gap-3.5 rounded-[26px] py-[18px] pl-5 pr-[18px] sm:px-7 sm:py-6">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-medium opacity-65 sm:text-[13.5px]">
          {isToday && name ? `${greeting(new Date().getHours())}, ${name} · ` : ""}
          {formatLongDate(dateISO)}
        </p>
        {/* InstallBanner moves focus to the first h3 of this view when it closes. */}
        <h3
          tabIndex={-1}
          className="mt-[3px] max-w-[11em] text-[21px] font-bold leading-[1.2] tracking-[-0.02em] outline-none sm:max-w-none sm:text-[26px]"
        >
          {headline}
        </h3>
      </div>
      <div
        className="relative shrink-0"
        style={{ width: size, height: size }}
        role="img"
        aria-label={due === 0 ? "Nothing due" : `${done} of ${due} done, ${pct}%`}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.15}
            strokeWidth={width}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#4ade80"
            strokeWidth={width}
            strokeLinecap="round"
            strokeDasharray={around}
            strokeDashoffset={around * (1 - fraction)}
            className="transition-[stroke-dashoffset] duration-300"
            style={{ opacity: fraction > 0 ? 1 : 0 }}
          />
        </svg>
        <span className="tabular absolute inset-0 flex items-center justify-center text-[17px] font-extrabold">
          {due === 0 ? "–" : `${pct}%`}
        </span>
      </div>
    </header>
  );
}

/** One habit on the selected day, as the kind of tile `tileKind` gives it. */
function HabitTile({
  habit,
  dateISO,
  isToday,
  entries,
  subtasks,
  offDay,
  onQuick,
  onOpen,
  onDone,
}: {
  habit: Habit;
  dateISO: ISODate;
  isToday: boolean;
  entries: Record<ISODate, HabitEntry> | undefined;
  subtasks: Subtask[];
  /** A weekday habit on a day it isn't scheduled for: still loggable, shown quieter. */
  offDay: boolean;
  onQuick: QuickHandler;
  onOpen: OpenHandler;
  onDone: DoneHandler;
}) {
  const items = useHabitItems(habit.id);
  const { usage, choose } = useItems();

  const color = habitColor(habit.color);
  const kind = tileKind(habit, subtasks.length);
  const entry = entries?.[dateISO];
  const day = dayProgressFor(habit, entry, subtasks);
  const start = weekStart(dateISO);
  const lookup = (date: ISODate) => (isActiveOn(habit, date) ? entries?.[date] : undefined);
  const week = isWeekly(habit) ? weekProgress(habit, start, lookup, subtasks) : null;
  const dayWord = isToday ? "today" : weekdayShort(dateISO);
  const open = (focus?: string) => onOpen(habit.id, dateISO, focus);

  // A weekly tick fills for the selected day: the bar under it shows the week.
  const filled =
    kind === "tick"
      ? week
        ? (entry?.completed ?? false)
        : day.complete
      : kind === "amount"
        ? (week ?? day).complete
        : false;
  // With a picture the tile never fills: the picture stays sharp and the border draws around it.
  const photo = habit.image_path;
  const solid = filled && !photo;
  const ink = photo ? ON_PHOTO : solid ? inkOn(color) : "var(--color-ink)";
  const softInk = photo
    ? ON_PHOTO_SOFT
    : solid
      ? `color-mix(in srgb, ${ink} 84%, transparent)`
      : "var(--color-ink-soft)";
  const progress = week ?? day;
  const ringTurn = Math.round(progress.fraction * 360);
  const paint = photo
    ? ({
        backgroundColor: "#1C1917",
        color: ink,
        "--tile-color": color,
        "--tile-ring": `${ringTurn}deg`,
      } as React.CSSProperties)
    : {
        backgroundColor: solid ? color : `color-mix(in srgb, ${color} 11%, var(--color-surface))`,
        color: ink,
      };
  const frame = photo ? "tile-photo isolate" : "";
  const ringOn = photo && ringTurn > 0 ? "on" : undefined;
  const backdrop = photo && (
    <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden="true">
      <EntryPhoto path={photo} alt="" size="thumb" className="h-full w-full" fallback={<span />} />
      <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,12,10,0.3)_0%,rgba(15,12,10,0)_36%,rgba(15,12,10,0.82)_100%)]" />
    </span>
  );

  // Done, for the screen's answer: the tick of the day, or the target met.
  const doneNow = kind === "tick" ? filled : progress.complete;
  const self = useRef<HTMLLIElement>(null);
  const seen = useRef({ date: dateISO, done: doneNow });
  useEffect(() => {
    const before = seen.current;
    seen.current = { date: dateISO, done: doneNow };
    if (before.date !== dateISO || before.done || !doneNow || !self.current) return;
    onDone(self.current, color, photo ? RING_MS : 150);
  }, [dateISO, doneNow, onDone, color, photo]);

  const faded = offDay ? "opacity-60" : "";
  const badge = photo ? null : <TileBadge habit={habit} color={color} filled={solid} ink={ink} />;
  const bar = week && !photo && (
    <WeekBar
      label={`${habit.name} this week`}
      done={week.done}
      total={week.total}
      fraction={week.fraction}
      color={color}
      filled={solid}
    />
  );
  const logLinks = (
    <LogLinks habit={habit} entry={entry} subtasks={subtasks} filled={solid || Boolean(photo)} onOpen={open} />
  );

  if (kind === "splits") {
    return (
      <li
        ref={self}
        data-tile
        data-ring={ringOn}
        onClick={(event) => openFromTile(event, () => open())}
        className={`${TILE} ${PRESS_BODY} ${frame} col-span-2 ${photo ? "min-h-[150px] justify-end" : ""} ${faded}`}
        style={paint}
      >
        {backdrop}
        <div className="flex items-center gap-3">
          {badge}
          <div className="min-w-0 flex-1">
            <button type="button" onClick={() => open()} className={NAME}>
              {habit.name}
            </button>
            <p className="truncate text-[13px]" style={{ color: softInk }}>
              {habitSubtitle(habit, week) ?? "Every day"}
            </p>
          </div>
          <p
            className="tabular flex shrink-0 items-center gap-1 text-[17px] font-extrabold"
            style={{ color: photo ? ink : color }}
          >
            {progress.complete && <CheckIcon className="anim-mark h-[18px] w-[18px]" />}
            {formatAmount(progress.done)}/{formatAmount(progress.total)}
          </p>
        </div>
        {bar}
        <div className="mt-3 flex flex-wrap gap-1.5" data-no-swipe>
          {subtasks.map((subtask) => {
            const mine = entry?.completed_subtasks.includes(subtask.id) ?? false;
            // Ticked earlier (or later) this week: done, and the chip says when.
            const other = week && !mine ? firstDayTicked(start, lookup, subtask.id) : null;
            return (
              <QuickChip
                key={subtask.id}
                label={other ? `${subtask.name} · ${weekdayShort(other)}` : subtask.name}
                done={mine}
                soft={other !== null}
                color={color}
                onToggle={() => {
                  haptic("tick");
                  onQuick(habit, dateISO, { kind: "subtask", id: subtask.id });
                }}
              />
            );
          })}
        </div>
        {logLinks}
      </li>
    );
  }

  if (kind === "amount") {
    const list = usesList(habit);
    const last = entry?.items[entry.items.length - 1];
    const next = list && !last ? suggestItems(items, [], usage, 1)[0] : undefined;
    const cards = usesParts(habit);
    const add = () => {
      haptic("tick");
      // A card has a name, a photo and a note: the editor adds it.
      if (cards) return open();
      const change = quickAdd(habit, entry, items, usage);
      if (change) onQuick(habit, dateISO, change);
      else choose(habit, dateISO);
    };
    const todayAmount = entry?.amount ?? 0;
    const status = week
      ? [habitSubtitle(habit, week), todayAmount > 0 ? `${formatAmount(todayAmount)} ${dayWord}` : null]
          .filter(Boolean)
          .join(" · ")
      : habit.target === null
        ? countText(day.done, habit.unit)
        : `${formatAmount(day.done)}/${countText(habit.target, habit.unit)}`;
    const lastPart = cards ? entry?.parts[entry.parts.length - 1] : undefined;
    const itemLine = lastPart
      ? partTitle(lastPart, entry!.parts.length - 1, habit.unit)
      : last
        ? itemName(items, last.item_id)
        : next
          ? `Next: ${next.name}`
          : null;
    const addLabel = cards
      ? `Add a ${partWord(habit.unit)} to ${habit.name}`
      : !list
      ? `Add 1 to ${habit.name}`
      : last
        ? `Log ${itemName(items, last.item_id)}`
        : next
          ? `Log ${next.name}`
          : `Choose for ${habit.name}`;

    return (
      <li
        ref={self}
        data-tile
        data-ring={ringOn}
        onClick={(event) => openFromTile(event, () => open())}
        className={`${TILE} ${PRESS_BODY} ${frame} ${photo ? "min-h-[176px]" : "min-h-[142px]"} ${faded}`}
        style={paint}
      >
        {backdrop}
        <div className="flex items-start justify-between gap-2">
          {badge ?? <span />}
          <button
            type="button"
            aria-label={addLabel}
            aria-haspopup={cards || (list && !last && !next) ? "dialog" : undefined}
            onClick={add}
            data-no-swipe
            className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition duration-150 active:scale-[0.9]"
            style={
              solid
                ? { backgroundColor: ink, color }
                : { backgroundColor: color, color: inkOn(color) }
            }
          >
            <PlusIcon className="h-[20px] w-[20px]" />
          </button>
        </div>
        <div className="mt-auto min-w-0 pt-3">
          <button type="button" onClick={() => open()} className={NAME}>
            {habit.name}
          </button>
          <p className="tabular line-clamp-2 text-[13px] leading-snug" style={{ color: softInk }}>
            {status}
          </p>
          {itemLine && (
            <p className="truncate text-[13px]" style={{ color: softInk }}>
              {itemLine}
            </p>
          )}
          {bar}
        </div>
      </li>
    );
  }

  const status = week
    ? habitSubtitle(habit, week)
    : filled
      ? "Done"
      : habit.schedule === "weekdays"
        ? weekdaysLabel(habit.weekdays)
        : "Every day";

  // The checkbox covers the whole tile. The picture and the name lie on top of it and open the day.
  return (
    <li
      ref={self}
      data-tile
      data-ring={ringOn}
      className={`${TILE} ${frame} ${photo ? "min-h-[176px]" : "min-h-[142px]"} active:scale-[0.97] ${faded}`}
      style={paint}
    >
      {backdrop}
      <button
        type="button"
        role="checkbox"
        aria-checked={filled}
        aria-label={week ? `${habit.name} done ${dayWord}` : `${habit.name} done`}
        onClick={() => {
          haptic("tick");
          onQuick(habit, dateISO, { kind: "toggle" });
        }}
        className="absolute inset-0 rounded-[22px]"
      />
      <div className="pointer-events-none relative flex items-start justify-between gap-2">
        {badge ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Open ${habit.name}`}
            onClick={() => open()}
            className="pointer-events-auto -m-px rounded-[14px] p-px"
          >
            {badge}
          </button>
        ) : (
          <span />
        )}
        {/* On a picture the tick waits for the border to close. */}
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${photo ? "backdrop-blur-md" : ""}`}
          style={
            filled
              ? {
                  borderColor: ink,
                  backgroundColor: ink,
                  color,
                  transitionDelay: photo && !week ? `${RING_MS - 200}ms` : undefined,
                }
              : photo
                ? { borderColor: "rgba(255,255,255,0.7)", backgroundColor: "rgba(255,255,255,0.22)" }
                : { borderColor: `color-mix(in srgb, ${color} 45%, var(--color-surface))` }
          }
          aria-hidden="true"
        >
          {filled && (
            <CheckIcon
              className="anim-mark h-[18px] w-[18px]"
              style={photo && !week ? { animationDelay: `${RING_MS - 150}ms`, animationFillMode: "backwards" } : undefined}
            />
          )}
        </span>
      </div>
      <div className="pointer-events-none relative mt-auto min-w-0 pt-3">
        {/* The padding reaches down under the status line: a 44px target that stays in the tile's corner. */}
        <button
          type="button"
          onClick={() => open()}
          className="pointer-events-auto -mb-5 inline-flex max-w-full pb-5 pt-0.5 text-left text-[15.5px] font-bold leading-snug hover:underline"
        >
          <span className="truncate">{habit.name}</span>
        </button>
        {status && (
          <p className="relative truncate text-[13px]" style={{ color: softInk }}>
            {status}
          </p>
        )}
        {bar}
        <div className="pointer-events-auto empty:hidden">{logLinks}</div>
      </div>
    </li>
  );
}

/** The habit's picture, or its first letter on its colour when it has none. */
function TileBadge({
  habit,
  color,
  filled,
  ink,
}: {
  habit: Habit;
  color: string;
  filled: boolean;
  ink: string;
}) {
  if (habit.image_path) {
    return <HabitBadge imagePath={habit.image_path} color={filled ? ink : color} size={42} />;
  }
  return (
    <span
      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-sm text-[17px] font-extrabold"
      style={
        filled
          ? { backgroundColor: `color-mix(in srgb, ${ink} 22%, transparent)`, color: ink }
          : { backgroundColor: color, color: inkOn(color) }
      }
      aria-hidden="true"
    >
      {habit.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** The week so far: one segment for each step of a short target, a plain bar for the rest. */
function WeekBar({
  label,
  done,
  total,
  fraction,
  color,
  filled,
}: {
  label: string;
  done: number;
  total: number;
  fraction: number;
  color: string;
  filled: boolean;
}) {
  const segments = barSegments(total);
  const pct = Math.round(fraction * 100);
  const track = filled
    ? "color-mix(in srgb, currentColor 30%, transparent)"
    : `color-mix(in srgb, ${color} 22%, var(--color-surface))`;
  const fill = filled ? "currentColor" : color;

  return (
    <div
      className="mt-2.5 flex h-[5px] w-full gap-1 overflow-hidden rounded-full"
      style={segments ? undefined : { backgroundColor: track }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      {segments ? (
        Array.from({ length: segments }, (_, index) => (
          <span
            key={index}
            className="h-full flex-1 rounded-full transition-colors duration-200"
            style={{ backgroundColor: index < Math.floor(done) ? fill : track }}
          />
        ))
      ) : (
        <span
          className="h-full rounded-full transition-[width] duration-200"
          style={{ width: `${pct}%`, backgroundColor: fill }}
        />
      )}
    </div>
  );
}

/** "Log exercises ›" for each split of a workout habit ticked on the selected day. */
function LogLinks({
  habit,
  entry,
  subtasks,
  filled,
  onOpen,
}: {
  habit: Habit;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  /** On a filled tile the link takes the tile's text colour. */
  filled: boolean;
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
          className={`inline-flex items-center gap-0.5 text-[13.5px] font-medium hover:underline max-md:min-h-11 max-md:px-1 ${filled ? "" : "text-accent-strong"}`}
        >
          {link.label}
          <ChevronRightIcon className="h-[14px] w-[14px]" />
        </button>
      ))}
    </div>
  );
}
