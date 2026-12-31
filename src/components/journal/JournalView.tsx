"use client";

import { useCallback, useMemo, useState, type MouseEvent } from "react";
import { CellDialog } from "@/components/calendar/CellDialog";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { ItemCover } from "@/components/items/ItemCover";
import { useItems } from "@/components/items/ItemsContext";
import {
  entryPhotoPaths,
  type EntryPart,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitItem,
  type Subtask,
} from "@/lib/data";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { PartList } from "@/components/entries/PartList";
import { itemLines, usesList } from "@/lib/items";
import { partTitle, usesParts } from "@/lib/parts";
import type { QuickChange } from "@/lib/quick";
import { useSettings } from "@/lib/store/settings";
import { inkOn } from "@/lib/todayTiles";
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
  /** The day's cards, for a habit that has them; [] for every other habit. */
  cards: EntryPart[];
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
    item.cards.length > 0 ||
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
    cards: usesParts(habit) ? entry.parts : [],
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
  exercises,
  onQuick,
  onOpenEntry,
}: {
  habits: Habit[];
  entries: HabitEntry[];
  subtasksByHabit: Record<string, Subtask[]>;
  exercises: Exercise[];
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  /** The full entry, to edit: one button away, on the day's card. */
  onOpenEntry: (habitId: string, date: ISODate) => void;
}) {
  // The day card that is open, as in the Grid: the day to read, not the form to edit.
  const [peek, setPeek] = useState<Peek | null>(null);
  const closePeek = useCallback(() => setPeek(null), []);
  const openPeek: OpenPeek = useCallback((entry, event, picture) => {
    const rect = event.currentTarget.getBoundingClientRect();
    // A click has its own point. The keyboard has none, so the card grows out of the middle.
    const origin =
      event.detail > 0
        ? { x: event.clientX, y: event.clientY }
        : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setPeek({ habitId: entry.habit_id, date: entry.date, origin, picture });
  }, []);
  const peekHabit = peek ? habits.find((h) => h.id === peek.habitId) : undefined;

  // "all", "photos", "notes", or a habit's id.
  const [filter, setFilter] = useState<string>("all");
  const { itemsByHabit } = useItems();
  const layout = useSettings((s) => s.journalLayout);
  const habitFilter = filter === "photos" || filter === "notes" ? "all" : filter;

  const grouped = useMemo(() => {
    const byId = new Map(habits.map((h) => [h.id, h]));
    const relevant = entries
      .filter((entry) => {
        const habit = byId.get(entry.habit_id);
        // A day below its target still says which book or topic it was.
        const named =
          habit !== undefined &&
          ((usesList(habit) && entry.items.length > 0) || (usesParts(habit) && entry.parts.length > 0));
        return hasContent(entry) || entry.completed || named;
      })
      .filter((entry) => habitFilter === "all" || entry.habit_id === habitFilter)
      .sort((a, b) => b.date.localeCompare(a.date));

    // Written entries get a card. Bare completions collapse into one line so a
    // productive day doesn't bury the days that were actually written about.
    const byDate = new Map<ISODate, JournalDay>();
    for (const entry of relevant) {
      const habit = byId.get(entry.habit_id);
      if (!habit) continue;
      const item = {
        ...toJournalEntry(entry, habit, itemsByHabit[habit.id]),
        workoutLines: workoutSummary(entry, subtasksByHabit[entry.habit_id] ?? [], entries),
      };
      // Sets of a deleted split alone make no card and no "Completed" line.
      if (!showsCard(item) && !entry.completed) continue;
      if (filter === "photos" && entryPhotoPaths(entry).length === 0) continue;
      if (filter === "notes" && !entry.note?.trim()) continue;
      const day = byDate.get(entry.date) ?? { written: [], alsoDone: [], colors: [] };
      day.colors.push(habitColor(habit.color));
      if (showsCard(item)) day.written.push(item);
      else {
        const amount = item.itemLines.join(", ") || amountText(item);
        day.alsoDone.push(amount ? `${item.habitName} (${amount})` : item.habitName);
      }
      byDate.set(entry.date, day);
    }
    return [...byDate.entries()];
  }, [entries, filter, habitFilter, habits, itemsByHabit, subtasksByHabit]);

  const chips: [string, string][] = [
    ["all", "All"],
    ["photos", "Photos"],
    ["notes", "Notes"],
    ...[...habits.filter((h) => !h.archived_on), ...habits.filter((h) => h.archived_on)].map(
      (habit): [string, string] => [habit.id, habit.archived_on ? `${habit.name} (archived)` : habit.name],
    ),
  ];

  return (
    <div className="soft mx-auto w-full max-w-2xl px-4 py-5 sm:px-6 sm:py-8">
      <div role="group" aria-label="Filter" className="quiet-scroll -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2">
        {chips.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold transition-colors duration-150 ${
              filter === key ? "bg-ink text-page" : "border border-line bg-surface text-ink-soft hover:bg-sunken"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="pb-4 pt-1 text-[13.5px] text-muted">
        {grouped.length === 0
          ? filter === "all"
            ? "Nothing logged yet."
            : "Nothing here for this filter."
          : `${grouped.length} ${grouped.length === 1 ? "day" : "days"} logged`}
      </p>

      {grouped.length === 0 ? (
        <p className="rounded-[18px] border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          Completed days, notes, and photos will collect here.
        </p>
      ) : (
        <ol className="space-y-3">
          {grouped.map(([date, day]) => (
            <li key={date} data-journal-day={date} className="rounded-[18px] border border-line bg-surface p-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15.5px] font-bold tracking-[-0.01em] text-ink">{formatLongDate(date)}</h3>
                <span className="tabular shrink-0 text-[12.5px] font-medium text-muted">
                  {day.colors.length} {day.colors.length === 1 ? "habit" : "habits"}
                </span>
              </div>
              {/* One bar for each habit logged that day, in its colour. */}
              <div className="mt-2 flex gap-1" aria-hidden="true">
                {day.colors.map((color, index) => (
                  <span key={index} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: color }} />
                ))}
              </div>

              {layout === "timeline" ? (
                <DayTimeline day={day} onOpen={openPeek} />
              ) : (
                <DayCompact day={day} onOpen={openPeek} />
              )}

              {day.alsoDone.length > 0 && (
                <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
                  {day.written.length > 0 ? "Also completed" : "Completed"}:{" "}
                  <span className="text-ink-soft">{day.alsoDone.join(", ")}</span>
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      {peek && peekHabit && (
        <CellDialog
          key={`${peek.habitId}|${peek.date}`}
          habit={peekHabit}
          date={peek.date}
          entry={entries.find((e) => e.habit_id === peek.habitId && e.date === peek.date)}
          subtasks={subtasksByHabit[peek.habitId] ?? []}
          exercises={exercises}
          origin={peek.origin}
          picture={peek.picture}
          onQuick={onQuick}
          onOpen={onOpenEntry}
          onClose={closePeek}
        />
      )}
    </div>
  );
}

type Peek = { habitId: string; date: ISODate; origin: { x: number; y: number }; picture?: string };
/** Open the day's card from a click on an entry; `picture` is the photo that was clicked, if one was. */
type OpenPeek = (entry: JournalEntry, event: MouseEvent<HTMLElement>, picture?: string) => void;

type JournalDay = {
  written: JournalEntry[];
  alsoDone: string[];
  /** The colour of each habit logged that day, written about or not. */
  colors: string[];
};

/** The entry's photos that belong to the day and not to one of its cards. */
function dayPhotos(entry: JournalEntry): string[] {
  const onCards = new Set(entry.cards.map((part) => part.photo_path));
  return entryPhotoPaths(entry).filter((path) => !onCards.has(path));
}

/** The photo under a click on a whole entry, if the click was on one. */
function tappedPhoto(event: MouseEvent<HTMLElement>): string | undefined {
  return (event.target as HTMLElement).closest<HTMLElement>("[data-photo]")?.dataset.photo;
}

/** What the entry counted, on the right of its name: "3 questions", or "Completed". */
function metaText(entry: JournalEntry): string {
  return amountText(entry) ?? (entry.completed ? "Completed" : "Logged");
}

/** The lines under an entry's name: its books or topics, and its workout. */
function EntryLines({ entry }: { entry: JournalEntry }) {
  if (entry.itemLines.length === 0 && entry.workoutLines.length === 0) return null;
  return (
    <ul className="tabular mt-1 space-y-0.5 text-[13.5px] text-ink-soft">
      {entry.itemLines.map((line, index) => (
        // By place: two removed items with the same count read the same.
        <li key={`i${index}`} className="flex items-center gap-2">
          <ItemCover path={entry.itemCovers[index]} width={26} />
          {line}
        </li>
      ))}
      {entry.workoutLines.map((line, index) => (
        <li key={`w${index}`}>{line}</li>
      ))}
    </ul>
  );
}

/** The day's entries on a line, a dot in each habit's colour, with large photos and whole notes. */
function DayTimeline({ day, onOpen }: { day: JournalDay; onOpen: OpenPeek }) {
  if (day.written.length === 0) return null;
  return (
    <ul className="ml-[5px] mt-3.5 space-y-3.5 border-l-2 border-line pl-4">
      {day.written.map((entry) => {
        const color = habitColor(entry.habitColor);
        // A card's photo goes with its card, below.
        const photos = dayPhotos(entry);
        return (
          <li key={entry.id} className="relative">
            <span
              aria-hidden="true"
              className="absolute -left-[23px] top-[5px] h-[10px] w-[10px] rounded-full ring-[3px] ring-surface"
              style={{ backgroundColor: color }}
            />
            <button
              type="button"
              onClick={(event) => onOpen(entry, event, tappedPhoto(event))}
              className="block w-full rounded-[12px] text-left transition-opacity duration-150 hover:opacity-85"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] font-bold" style={{ color: `color-mix(in srgb, ${color} 80%, var(--color-ink))` }}>
                  {entry.habitName}
                </span>
                <span className="tabular shrink-0 text-[12.5px] font-medium text-muted">{metaText(entry)}</span>
              </span>
              <EntryLines entry={entry} />
              <PartList parts={entry.cards} unit={entry.habitUnit} color={color} photos="large" />
              {photos.length > 0 && (
                <span className={`mt-2 grid gap-1.5 ${photos.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                  {photos.map((path) => (
                    // Named, so a click on the photo opens the card on that photo.
                    <span key={path} data-photo={path} className="block">
                      <EntryPhoto
                        path={path}
                        alt={`${entry.habitName} photo`}
                        lazy
                        className={`w-full rounded-[14px] ${photos.length === 1 ? "h-44 sm:h-60" : "h-28 sm:h-40"}`}
                      />
                    </span>
                  ))}
                </span>
              )}
              {entry.note?.trim() && (
                <NoteMarkdown text={entry.note} className="mt-2 text-[14px] leading-relaxed text-ink-soft" />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The day's photos side by side with a habit tag, then one short row for each entry. */
function DayCompact({ day, onOpen }: { day: JournalDay; onOpen: OpenPeek }) {
  if (day.written.length === 0) return null;
  const photos = day.written.flatMap((entry) => entryPhotoPaths(entry).map((path) => ({ path, entry })));
  return (
    <>
      {photos.length > 0 && (
        <div className="quiet-scroll -mx-3.5 mt-3 flex gap-1.5 overflow-x-auto px-3.5">
          {photos.map(({ path, entry }) => (
            <button
              key={path}
              type="button"
              onClick={(event) => onOpen(entry, event, path)}
              aria-label={`${entry.habitName} photo`}
              className="relative shrink-0"
            >
              <EntryPhoto path={path} alt="" lazy size="thumb" className="h-[122px] w-[122px] rounded-[14px]" />
              <span
                className="absolute bottom-1.5 left-1.5 max-w-[108px] truncate rounded-full px-2 py-[2px] text-[10.5px] font-bold"
                style={{ backgroundColor: habitColor(entry.habitColor), color: inkOn(habitColor(entry.habitColor)) }}
              >
                {entry.habitName}
              </span>
            </button>
          ))}
        </div>
      )}
      <ul className="mt-2.5">
        {day.written.map((entry) => (
          <li key={entry.id} className="border-t border-line first:border-t-0">
            <button
              type="button"
              onClick={(event) => onOpen(entry, event)}
              className="flex w-full items-start gap-2.5 py-2 text-left transition-opacity duration-150 hover:opacity-80"
            >
              <span
                aria-hidden="true"
                className="mt-[6px] h-[9px] w-[9px] shrink-0 rounded-full"
                style={{ backgroundColor: habitColor(entry.habitColor) }}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[14px] font-semibold text-ink">{entry.habitName}</span>
                  <span className="tabular shrink-0 text-[12.5px] font-medium text-muted">{metaText(entry)}</span>
                </span>
                {entry.workoutLines.length > 0 && (
                  <span className="tabular block truncate text-[13px] text-ink-soft">{entry.workoutLines[0]}</span>
                )}
                {entry.cards.length > 0 && (
                  <span className="line-clamp-2 block text-[13px] leading-snug text-ink-soft">
                    {entry.cards.map((part, index) => partTitle(part, index, entry.habitUnit)).join(" · ")}
                  </span>
                )}
                {entry.note?.trim() && (
                  <NoteMarkdown
                    compact
                    text={entry.note}
                    className="line-clamp-2 block text-[13px] leading-snug text-ink-soft"
                  />
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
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

      <PartList parts={entry.cards} unit={entry.habitUnit} color={habitColor(entry.habitColor)} photos="none" clamp />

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
