"use client";

import { useMemo, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { ItemCover } from "@/components/items/ItemCover";
import { useItems } from "@/components/items/ItemsContext";
import { entryPhotoPaths, type Habit, type HabitEntry, type HabitItem, type Subtask } from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { itemLines, usesList } from "@/lib/items";
import { workoutSummary } from "@/lib/workout";
import { formatAmount } from "@/lib/schedule";

export type JournalEntry = HabitEntry & {
  habitName: string;
  habitColor: string;
  habitImage: string | null;
  /** What the habit counts in, e.g. "questions". */
  habitUnit: string | null;
  /** One summary line per split of a workout entry; empty until the workout log exists. */
  workoutLines: string[];
  /** "Atomic Habits · 2 chapters" for each book or topic of the day. */
  itemLines: string[];
  /** The cover for each line of itemLines, null where there is none. */
  itemCovers: (string | null)[];
};

/** An entry worth reading has something to read: a note, a photo or a logged workout. */
export function hasContent(entry: HabitEntry): boolean {
  return (
    Boolean(entry.note?.trim()) || entryPhotoPaths(entry).length > 0 || entry.workout.length > 0
  );
}

/**
 * Whether the card has anything to show once built. `hasContent` can be true
 * for sets filed under a split that was deleted since: they are kept, but no
 * summary line is written for them, so the card would be a bare header.
 */
export function showsCard(item: JournalEntry): boolean {
  return (
    Boolean(item.note?.trim()) ||
    entryPhotoPaths(item).length > 0 ||
    item.workoutLines.length > 0 ||
    // The line of completed names has no place for a cover.
    item.itemCovers.some(Boolean) ||
    // A day below its target has no "Completed" line, so its books or topics need the card.
    (!item.completed && item.itemLines.length > 0)
  );
}

/** An entry as a card shows it: with its habit's name, colour, picture and unit. */
export function toJournalEntry(entry: HabitEntry, habit: Habit, items: HabitItem[] = []): JournalEntry {
  return {
    ...entry,
    // A number left from an earlier amount setting stays stored, but unseen.
    amount: habit.tracking === "amount" ? entry.amount : null,
    habitName: habit.name,
    habitColor: habit.color,
    habitImage: habit.image_path,
    habitUnit: habit.unit,
    workoutLines: [],
    itemLines: itemLines(habit, entry, items),
    itemCovers: entry.items.map(({ item_id }) => items.find((i) => i.id === item_id)?.image_path ?? null),
  };
}

/** "4 questions", or null when there is no amount to show. */
export function amountText(entry: JournalEntry): string | null {
  if (entry.amount === null || entry.amount <= 0) return null;
  return [formatAmount(entry.amount), entry.habitUnit].filter(Boolean).join(" ");
}

export function JournalView({
  habits,
  entries,
  subtasksByHabit,
  onOpenEntry,
}: {
  habits: Habit[];
  entries: HabitEntry[];
  subtasksByHabit: Record<string, Subtask[]>;
  onOpenEntry: (habitId: string, date: ISODate) => void;
}) {
  const [habitFilter, setHabitFilter] = useState<string>("all");
  const { itemsByHabit } = useItems();

  const grouped = useMemo(() => {
    const byId = new Map(habits.map((h) => [h.id, h]));
    const relevant = entries
      .filter((entry) => {
        const habit = byId.get(entry.habit_id);
        // A day below its target still says which book or topic it was.
        const named = habit !== undefined && usesList(habit) && entry.items.length > 0;
        return hasContent(entry) || entry.completed || named;
      })
      .filter((entry) => habitFilter === "all" || entry.habit_id === habitFilter)
      .sort((a, b) => b.date.localeCompare(a.date));

    // Written entries get a card. Bare completions collapse into one line so a
    // productive day doesn't bury the days that were actually written about.
    const byDate = new Map<ISODate, { written: JournalEntry[]; alsoDone: string[] }>();
    for (const entry of relevant) {
      const habit = byId.get(entry.habit_id);
      if (!habit) continue;
      const item = {
        ...toJournalEntry(entry, habit, itemsByHabit[habit.id]),
        workoutLines: workoutSummary(entry, subtasksByHabit[entry.habit_id] ?? [], entries),
      };
      // Sets of a deleted split alone make no card and no "Completed" line.
      if (!showsCard(item) && !entry.completed) continue;
      const day = byDate.get(entry.date) ?? { written: [], alsoDone: [] };
      if (showsCard(item)) day.written.push(item);
      else {
        const amount = item.itemLines.join(", ") || amountText(item);
        day.alsoDone.push(amount ? `${item.habitName} (${amount})` : item.habitName);
      }
      byDate.set(entry.date, day);
    }
    return [...byDate.entries()];
  }, [entries, habitFilter, habits, itemsByHabit, subtasksByHabit]);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      {/* On a phone the filter takes the full width, above the count. */}
      <div className="flex flex-col-reverse gap-3 pb-5 md:flex-row md:items-center md:justify-between md:gap-4">
        <p className="text-[14px] text-muted">
          {grouped.length === 0
            ? "Nothing logged yet."
            : `${grouped.length} ${grouped.length === 1 ? "day" : "days"} logged`}
        </p>
        <label className="flex w-full items-center gap-2 text-[14px] text-muted md:w-auto">
          <span className="sr-only sm:not-sr-only">Habit</span>
          <select
            value={habitFilter}
            onChange={(event) => setHabitFilter(event.target.value)}
            aria-label="Filter by habit"
            className="h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-[16px] text-ink transition-colors duration-150 hover:bg-sunken md:h-8 md:w-auto md:text-[14px]"
          >
            <option value="all">All habits</option>
            {[...habits.filter((h) => !h.archived_on), ...habits.filter((h) => h.archived_on)].map((habit) => (
              <option key={habit.id} value={habit.id}>
                {habit.archived_on ? `${habit.name} (archived)` : habit.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {grouped.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          Completed days, notes, and photos will collect here.
        </p>
      ) : (
        <ol className="space-y-9">
          {grouped.map(([date, day]) => (
            <li key={date}>
              <h3 className="sticky top-0 z-10 -mx-1 bg-page/95 px-1 pb-2 pt-1 text-[15px] font-semibold tracking-[-0.01em] text-ink backdrop-blur-sm">
                {formatLongDate(date)}
              </h3>
              <div className="space-y-3 border-l border-line pl-4">
                {day.written.length > 0 && (
                  <ul className="space-y-3">
                    {day.written.map((entry) => (
                      <li key={entry.id}>
                        <JournalCard entry={entry} onOpen={onOpenEntry} />
                      </li>
                    ))}
                  </ul>
                )}
                {day.alsoDone.length > 0 && (
                  <p className="text-[14px] leading-relaxed text-muted">
                    {day.written.length > 0 ? "Also completed" : "Completed"}:{" "}
                    <span className="text-ink-soft">{day.alsoDone.join(", ")}</span>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function JournalCard({
  entry,
  onOpen,
  compact = false,
}: {
  entry: JournalEntry;
  onOpen: (habitId: string, date: ISODate) => void;
  compact?: boolean;
}) {
  const photos = entryPhotoPaths(entry);
  const amount = amountText(entry);

  return (
    <button
      type="button"
      onClick={() => onOpen(entry.habit_id, entry.date)}
      className="w-full rounded-sm border border-line bg-surface p-4 text-left transition-colors duration-150 hover:border-line-strong hover:bg-accent-tint/40"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 text-[15px] font-medium text-ink">
          <HabitBadge imagePath={entry.habitImage} color={entry.habitColor} size={20} />
          {entry.habitName}
        </span>
        <span className="shrink-0 text-[13px] text-muted">
          {entry.completed ? "Completed" : "Logged"}
        </span>
      </div>

      {amount && (
        <p
          className="tabular mt-1.5 text-[15px] font-semibold"
          style={{ color: habitColor(entry.habitColor) }}
        >
          {amount}
        </p>
      )}

      {entry.itemLines.length > 0 && (
        <ul className="tabular mt-1 space-y-0.5 text-[14px] text-ink-soft">
          {entry.itemLines.map((line, index) => (
            // By place: two removed items with the same count read the same.
            <li key={index} className="flex items-center gap-2">
              <ItemCover path={entry.itemCovers[index]} width={30} />
              {line}
            </li>
          ))}
        </ul>
      )}

      {entry.workoutLines.length > 0 && (
        <ul className="tabular mt-2 space-y-0.5 text-[14px] text-ink-soft">
          {entry.workoutLines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}

      {photos.length > 0 && (
        // One photo fills the card; several tile, so a day with a dozen shots
        // stays the same height as a day with one.
        <div
          className={`mt-3 grid gap-1.5 ${
            photos.length === 1 ? "grid-cols-1" : compact ? "grid-cols-2" : "grid-cols-3"
          }`}
        >
          {photos.map((path) => (
            <div key={path} className="overflow-hidden rounded-xs border border-line bg-sunken">
              <EntryPhoto
                path={path}
                alt={`${entry.habitName} photo`}
                className={
                  photos.length === 1 ? (compact ? "h-36 w-full" : "h-56 w-full") : "h-24 w-full"
                }
              />
            </div>
          ))}
        </div>
      )}

      {entry.note?.trim() && (
        <NoteMarkdown
          text={entry.note}
          className="mt-3 text-[15px] leading-relaxed text-ink-soft"
        />
      )}
    </button>
  );
}
