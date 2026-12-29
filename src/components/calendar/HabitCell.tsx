"use client";

import { memo, useRef } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { entryPhotoPaths, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import type { MoveMark } from "@/lib/moves";
import type { DayProgress } from "@/lib/progress";
import { cellState, formatAmount, isWeekly, type CellState } from "@/lib/schedule";
import { CheckIcon, ExpandIcon } from "@/components/ui/icons";

/**
 * "compact" is the month-at-a-glance grid: one mark per day.
 * "detailed" keeps the same rows and columns but opens each cell up to show the
 * photo and note that were attached to it.
 */
export type GridMode = "compact" | "detailed";

/** How long a finger rests on a cell before it opens the entry instead. */
const LONG_PRESS_MS = 500;

type Props = {
  habit: Habit;
  subtasks: Subtask[];
  date: ISODate;
  entry?: HabitEntry;
  mode: GridMode;
  isToday: boolean;
  isFuture: boolean;
  isWeekend: boolean;
  /** A weekday habit on a day it isn't scheduled for. */
  offDay: boolean;
  /** The books or topics of the day in one string, for a screen reader. A string, so the memo on this cell holds. */
  itemNames?: string;
  /** The cover of the day's book: shown when the day has no photo of its own. */
  cover?: string;
  /** Set only on the Sunday cell of a weekly habit for a week that has started. */
  weekResult: DayProgress | null;
  onOpen: (habitId: string, date: ISODate) => void;
  /** A tap on a past or today cell: tick it, or open the day dialog from `anchor`. */
  onActivate: (habit: Habit, date: ISODate, anchor: DOMRect) => void;
  /** The ⤢ corner button. The phone Grid leaves it out: a long-press opens the entry there. */
  showCorner?: boolean;
  /** A compact cell shows its first photo behind the mark, not only a dot: the phone, with no Detailed grid. */
  showPhoto?: boolean;
  /** While an entry of this habit is dragged: the day it left, a day it can go to, or the day under the pointer. */
  move?: MoveMark;
};

/** What a screen reader hears about the day, in the habit's own terms. */
function describe(
  habit: Habit,
  cell: CellState,
  entry: HabitEntry | undefined,
  subtasks: Subtask[],
  itemNames?: string,
): string {
  const amount = entry?.amount ?? 0;
  if (habit.tracking === "amount" && amount > 0) {
    const count = [formatAmount(amount), habit.unit].filter(Boolean).join(" ");
    const logged = itemNames ? `${count} (${itemNames})` : count;
    return cell.complete && !isWeekly(habit) ? `${logged}, completed` : `${logged} logged`;
  }
  if (isWeekly(habit) && subtasks.length > 0 && cell.label) {
    const names = subtasks
      .filter((subtask) => entry?.completed_subtasks.includes(subtask.id))
      .map((subtask) => subtask.name);
    return `${names.join(", ")} done`;
  }
  if (cell.complete) return "Completed";
  if (cell.label) return `${cell.label} subtasks done`;
  if (entry) return "Logged, not completed";
  return isWeekly(habit) ? "Nothing logged" : "Not completed";
}

function HabitCellBase({
  habit,
  subtasks,
  date,
  entry,
  mode,
  isToday,
  isFuture,
  isWeekend,
  offDay,
  itemNames,
  cover,
  weekResult,
  onOpen,
  onActivate,
  showCorner = true,
  showPhoto = false,
  move,
}: Props) {
  // Nothing can be logged on a day that hasn't come. An entry already there still opens, to be deleted.
  const locked = isFuture && !entry;
  const color = habitColor(habit.color);
  const cell = cellState(habit, entry, subtasks);
  const pct = Math.round(cell.fraction * 100);
  const note = entry?.note?.trim() ?? "";
  const hasNote = Boolean(note);
  const photos = entry ? entryPhotoPaths(entry) : [];
  const hasPhoto = photos.length > 0;
  // What the cell draws. The words and the dot still speak of the day's own photos only.
  const pictures = hasPhoto || !cover ? photos : [cover];
  const detailed = mode === "detailed";
  const thumb = showPhoto && !detailed && pictures.length > 0;
  // An amount habit ignores its subtasks, so it doesn't draw them either.
  const showSubtasks = habit.tracking !== "amount" && subtasks.length > 0 && Boolean(entry);

  const extras = [
    offDay && "not a scheduled day",
    hasPhoto && (photos.length === 1 ? "has a photo" : `has ${photos.length} photos`),
    hasNote && "has a note",
    weekResult &&
      (weekResult.complete
        ? "week complete"
        : `week at ${formatAmount(weekResult.done)} of ${formatAmount(weekResult.total)}`),
  ]
    .filter(Boolean)
    .join(", ");

  const shell = [
    // No text selection or iOS callout while a finger rests on the cell.
    "select-none [-webkit-touch-callout:none]",
    "group relative flex w-full border-b border-r border-line transition-colors duration-150",
    detailed ? "flex-col items-stretch gap-1.5 p-1.5 text-left" : "h-[72px] items-center justify-center",
    (isWeekend || offDay) && cell.fraction === 0 && !isToday ? "bg-page" : "",
    offDay ? "habit-offday" : "",
    // A ring per cell stacks into a ladder of boxes. Rails on the left and
    // right edges instead, so the column reads as one continuous band.
    isToday
      ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
      : "",
    locked ? "cursor-default opacity-55" : "",
    move === "source" ? "opacity-40" : "",
  ].join(" ");

  const mark =
    cell.kind === "check" ? (
      <CheckIcon className="anim-mark h-[18px] w-[18px]" style={{ color }} />
    ) : cell.kind === "label" ? (
      <span className="tabular text-[12px] font-semibold" style={{ color }}>
        {cell.label}
      </span>
    ) : cell.kind === "logged" ? (
      <span className="h-[7px] w-[7px] rounded-full bg-line-strong" aria-hidden="true" />
    ) : (
      <span
        className={`h-[7px] w-[7px] rounded-full bg-transparent transition-colors duration-150 ${
          locked ? "" : "group-hover:bg-line-strong"
        }`}
        aria-hidden="true"
      />
    );

  const dots = (hasPhoto || hasNote) && (
    <span className="flex items-center gap-[3px]" aria-hidden="true">
      {hasPhoto && (
        <span className="h-[4px] w-[4px] rounded-full" style={{ backgroundColor: color }} />
      )}
      {hasNote && (
        <span
          className="h-[4px] w-[4px] rounded-full opacity-45"
          style={{ backgroundColor: color }}
        />
      )}
    </span>
  );

  // A weekly habit's week result rides on its Sunday: a tick, or how far it got.
  const pill = weekResult && (
    <span
      className="tabular pointer-events-none absolute left-1/2 top-[4px] flex h-[15px] -translate-x-1/2 items-center rounded-full px-[4px] text-[10px] font-semibold leading-none"
      style={
        weekResult.complete
          ? { backgroundColor: color, color: "#fff" }
          : {
              backgroundColor: "var(--color-surface)",
              color,
              boxShadow: `inset 0 0 0 1px ${color}`,
            }
      }
      aria-hidden="true"
    >
      {weekResult.complete ? (
        <CheckIcon className="h-[11px] w-[11px]" />
      ) : (
        `${formatAmount(weekResult.done)}/${formatAmount(weekResult.total)}`
      )}
    </span>
  );

  // One tap ticks; the entry is the corner button or, on touch (no hover), a
  // long-press away. A finger that drifts is panning the grid, not pressing.
  const press = useRef({ timer: 0, x: 0, y: 0, touch: false, fired: false });

  const startPress = (event: React.PointerEvent) => {
    window.clearTimeout(press.current.timer);
    press.current.fired = false;
    press.current.touch = event.pointerType === "touch";
    // useMoveEntry has the hold on a filled cell: it opens the entry, or drags it.
    if (!press.current.touch || isFuture || entry) return;
    press.current.x = event.clientX;
    press.current.y = event.clientY;
    press.current.timer = window.setTimeout(() => {
      press.current.fired = true;
      onOpen(habit.id, date);
    }, LONG_PRESS_MS);
  };

  const movePress = (event: React.PointerEvent) => {
    if (event.pointerType !== "touch") return;
    const dx = Math.abs(event.clientX - press.current.x);
    const dy = Math.abs(event.clientY - press.current.y);
    if (dx > 8 || dy > 8) window.clearTimeout(press.current.timer);
  };

  const endPress = () => window.clearTimeout(press.current.timer);

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (press.current.fired) {
      // The long-press already opened the entry.
      press.current.fired = false;
      return;
    }
    if (locked) return;
    if (isFuture) onOpen(habit.id, date);
    else onActivate(habit, date, event.currentTarget.getBoundingClientRect());
  };

  return (
    <div
      role="gridcell"
      className="group/cell relative flex"
      data-move-habit={habit.id}
      data-move-date={date}
      data-filled={entry ? "" : undefined}
    >
      <button
        type="button"
        onClick={handleClick}
        onPointerDown={startPress}
        onPointerMove={movePress}
        onPointerUp={endPress}
        onPointerCancel={endPress}
        onPointerLeave={endPress}
        onTouchEnd={(event) => {
          // Stops the click a finished long-press would otherwise fire.
          if (press.current.fired) event.preventDefault();
        }}
        onContextMenu={(event) => {
          if (press.current.touch) event.preventDefault();
        }}
        aria-disabled={locked || undefined}
        aria-label={`${habit.name}, ${formatLongDate(date)}. ${
          locked ? "Not yet" : describe(habit, cell, entry, subtasks, itemNames)
        }${
          extras ? `, ${extras}` : ""
        }.`}
        aria-pressed={cell.complete}
        className={shell}
        style={{ ["--habit-color" as string]: color }}
      >
        {/* Fill sits behind the content so the button keeps its own hover colour.
            Tones are mixed against the theme surface, so one hex works everywhere. */}
        <span
          className={`pointer-events-none absolute inset-0 transition-colors duration-150 ${
            cell.fraction >= 1
              ? "habit-fill-full habit-hover-full"
              : cell.fraction > 0
                ? "habit-hover-full"
                : locked
                  ? ""
                  : "habit-hover-empty"
          }`}
          style={
            cell.fraction > 0 && cell.fraction < 1
              ? {
                  background: `linear-gradient(to top,
                    color-mix(in srgb, var(--habit-color) 26%, var(--color-surface)) ${pct}%,
                    color-mix(in srgb, var(--habit-color) 9%, var(--color-surface)) ${pct}%)`,
                }
              : undefined
          }
          aria-hidden="true"
        />

        {(move === "open" || move === "over") && (
          <span
            aria-hidden="true"
            data-move-mark={move}
            className={`pointer-events-none absolute inset-[3px] rounded-sm border-2 ${
              move === "over" ? "border-solid" : "border-dashed"
            }`}
            style={{
              borderColor: color,
              backgroundColor: `color-mix(in srgb, ${color} ${move === "over" ? 40 : 10}%, transparent)`,
            }}
          />
        )}

        {detailed ? (
          <>
            <span className="relative flex min-h-[20px] items-center justify-between pr-5">
              {mark}
              {dots}
            </span>

            {pictures.length > 0 && (
              // The cell shows the first photo and says how many more there are;
              // the whole set is one click away in the entry.
              <span className="relative block overflow-hidden rounded-xs border border-line/70 bg-sunken">
                <EntryPhoto
                  path={pictures[0]}
                  size="thumb"
                  alt={`${habit.name} on ${formatLongDate(date)}`}
                  // A cover is tall: the wide box would cut it to a strip.
                  fit={hasPhoto ? "cover" : "contain"}
                  className={hasPhoto ? "h-[68px] w-full" : "h-[96px] w-full"}
                />
                {photos.length > 1 && (
                  <span className="absolute bottom-[3px] right-[3px] rounded-full bg-[rgba(12,12,14,0.7)] px-1.5 py-[1px] text-[11px] font-medium text-white">
                    +{photos.length - 1}
                  </span>
                )}
              </span>
            )}

            {showSubtasks && (
              <span className="relative flex flex-wrap gap-1" aria-hidden="true">
                {subtasks.map((subtask) => {
                  const done = (entry?.completed_subtasks ?? []).includes(subtask.id);
                  return (
                    <span
                      key={subtask.id}
                      title={subtask.name}
                      className="h-[3px] flex-1 min-w-[10px] rounded-full"
                      style={{
                        backgroundColor: done
                          ? color
                          : `color-mix(in srgb, ${color} 28%, var(--color-surface))`,
                      }}
                    />
                  );
                })}
              </span>
            )}

            {hasNote && (
              <NoteMarkdown
                text={note}
                compact
                className="relative line-clamp-4 text-[13px] leading-[1.45] text-ink-soft"
              />
            )}
          </>
        ) : thumb ? (
          // The photo stops short of the edges, so the day's fill still frames it.
          // It takes no touches: a finger on it taps or holds the cell.
          <span className="pointer-events-none absolute inset-[3px] overflow-hidden rounded-xs bg-sunken">
            <EntryPhoto
              path={pictures[0]}
              alt=""
              lazy
              size="thumb"
              className="h-full w-full"
              fallback={<span className="flex h-full items-center justify-center">{dots}</span>}
            />
            {photos.length > 1 && (
              // Below the week's pill on a Sunday.
              <span
                className={`tabular absolute right-[2px] rounded-full bg-[rgba(12,12,14,0.7)] px-[4px] text-[10px] font-medium leading-[14px] text-white ${
                  weekResult ? "top-[19px]" : "top-[2px]"
                }`}
              >
                +{photos.length - 1}
              </span>
            )}
            {(cell.kind === "check" || cell.kind === "label" || hasNote) && (
              <span className="absolute bottom-[2px] left-1/2 flex h-[20px] -translate-x-1/2 items-center gap-[3px] rounded-full bg-surface px-[4px]">
                {(cell.kind === "check" || cell.kind === "label") && mark}
                {hasNote && (
                  <span className="h-[4px] w-[4px] shrink-0 rounded-full opacity-45" style={{ backgroundColor: color }} />
                )}
              </span>
            )}
          </span>
        ) : (
          <>
            <span className="relative flex items-center justify-center">{mark}</span>
            {(hasPhoto || hasNote) && (
              <span className="absolute bottom-[5px] right-[5px]">{dots}</span>
            )}
          </>
        )}

        {pill}
      </button>
      {!isFuture && showCorner && (
        <button
          type="button"
          onClick={() => onOpen(habit.id, date)}
          aria-label={`Open the ${habit.name} entry for ${formatLongDate(date)}`}
          title="Open entry"
          data-no-move
          className={`absolute right-[3px] top-[3px] z-[1] flex h-[18px] w-[18px] items-center justify-center rounded-xs bg-surface text-muted shadow-[0_0_0_1px_var(--color-line-strong)] transition-opacity duration-150 hover:text-ink ${
            detailed
              ? ""
              : // Inert while hidden: a touch screen has no hover, and a tap in this
                // corner must tick the cell rather than open the dialog.
                "pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/cell:pointer-events-auto group-hover/cell:opacity-100 group-has-[:focus-visible]/cell:pointer-events-auto group-has-[:focus-visible]/cell:opacity-100"
          }`}
        >
          <ExpandIcon className="h-[12px] w-[12px]" />
        </button>
      )}
    </div>
  );
}

export const HabitCell = memo(HabitCellBase);

/** A day from the archive date on. Not a button: nothing can be logged there. */
export function BlankCell({ habit, date, isToday }: { habit: Habit; date: ISODate; isToday: boolean }) {
  return (
    <div
      role="gridcell"
      aria-label={`${habit.name}, ${formatLongDate(date)}. Archived.`}
      className={`border-b border-r border-line ${
        // Today's band runs unbroken from the header into the chart.
        isToday
          ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
          : "bg-page"
      }`}
    />
  );
}
