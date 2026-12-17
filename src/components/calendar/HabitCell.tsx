"use client";

import { memo } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { entryPhotoPaths, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import type { DayProgress } from "@/lib/progress";
import { cellState, formatAmount, isWeekly, type CellState } from "@/lib/schedule";
import { CheckIcon } from "@/components/ui/icons";

/**
 * "compact" is the month-at-a-glance grid: one mark per day.
 * "detailed" keeps the same rows and columns but opens each cell up to show the
 * photo and note that were attached to it.
 */
export type GridMode = "compact" | "detailed";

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
  /** Set only on the Sunday cell of a weekly habit for a week that has started. */
  weekResult: DayProgress | null;
  onOpen: (habitId: string, date: ISODate) => void;
};

/** What a screen reader hears about the day, in the habit's own terms. */
function describe(habit: Habit, cell: CellState, entry: HabitEntry | undefined, subtasks: Subtask[]): string {
  const amount = entry?.amount ?? 0;
  if (habit.tracking === "amount" && amount > 0) {
    const logged = [formatAmount(amount), habit.unit].filter(Boolean).join(" ");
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
  weekResult,
  onOpen,
}: Props) {
  const color = habitColor(habit.color);
  const cell = cellState(habit, entry, subtasks);
  const pct = Math.round(cell.fraction * 100);
  const note = entry?.note?.trim() ?? "";
  const hasNote = Boolean(note);
  const photos = entry ? entryPhotoPaths(entry) : [];
  const hasPhoto = photos.length > 0;
  const detailed = mode === "detailed";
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
    "group relative flex w-full border-b border-r border-line transition-colors duration-150",
    detailed ? "flex-col items-stretch gap-1.5 p-1.5 text-left" : "h-[72px] items-center justify-center",
    (isWeekend || offDay) && cell.fraction === 0 && !isToday ? "bg-page" : "",
    offDay ? "habit-offday" : "",
    // A ring per cell stacks into a ladder of boxes. Rails on the left and
    // right edges instead, so the column reads as one continuous band.
    isToday
      ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
      : "",
    isFuture && !entry ? "opacity-55" : "",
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
        className="h-[7px] w-[7px] rounded-full bg-transparent transition-colors duration-150 group-hover:bg-line-strong"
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

  return (
    <button
      type="button"
      onClick={() => onOpen(habit.id, date)}
      aria-label={`${habit.name}, ${formatLongDate(date)}. ${describe(habit, cell, entry, subtasks)}${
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

      {detailed ? (
        <>
          <span className="relative flex min-h-[20px] items-center justify-between">
            {mark}
            {dots}
          </span>

          {hasPhoto && (
            // The cell shows the first photo and says how many more there are;
            // the whole set is one click away in the entry.
            <span className="relative block overflow-hidden rounded-xs border border-line/70 bg-sunken">
              <EntryPhoto
                path={photos[0]}
                alt={`${habit.name} on ${formatLongDate(date)}`}
                className="h-[68px] w-full"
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
  );
}

export const HabitCell = memo(HabitCellBase);
