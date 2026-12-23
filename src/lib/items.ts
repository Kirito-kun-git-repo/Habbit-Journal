/**
 * A list for an amount habit: the books or topics its amount was made of.
 *
 * `amount` is the score, and `items` says what it was made of. A day logged
 * before the list was turned on, or edited by an old tab, has more amount than
 * items: that rest is "unnamed", and it stays until the user lowers it.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`, as in schedule.ts.
 */
import { exerciseKey as nameKey } from "@/lib/data/normalize";
import type { EntryItem, Habit, HabitEntry, HabitItem } from "@/lib/data/types";
import type { ISODate } from "@/lib/dates";
import { formatAmount } from "@/lib/schedule";

export const REMOVED_ITEM = "Removed item";
export const UNNAMED = "No name";
export const MAX_ITEM_NAME = 120;

/** What one day holds that a list touches. */
export type DayItems = { amount: number | null; items: EntryItem[] };

const round = (n: number) => Math.round(n * 100) / 100;
const sum = (items: EntryItem[]) => round(items.reduce((total, item) => total + item.count, 0));

/** The list applies only while the habit tracks an amount. */
export function usesList(habit: Pick<Habit, "tracking" | "has_list">): boolean {
  return habit.tracking === "amount" && habit.has_list;
}

/** The part of the amount that no item explains. */
export function unnamedAmount(day: DayItems): number {
  return Math.max(0, round((day.amount ?? 0) - sum(day.items)));
}

function withTotal(unnamed: number, items: EntryItem[]): DayItems {
  const amount = round(unnamed + sum(items));
  return { amount: amount > 0 ? amount : null, items };
}

/** Adds `delta` to one item. An item at 0 leaves the day; a new one joins at the end. */
export function changeItem(day: DayItems, itemId: string, delta: number): DayItems {
  const unnamed = unnamedAmount(day);
  const known = day.items.some((item) => item.item_id === itemId);
  const items = (known ? day.items : [...day.items, { item_id: itemId, count: 0 }])
    .map((item) => (item.item_id === itemId ? { ...item, count: Math.max(0, round(item.count + delta)) } : item))
    .filter((item) => item.count > 0);
  return withTotal(unnamed, items);
}

/** Adds `delta` to the part no item explains, never below 0. */
export function changeUnnamed(day: DayItems, delta: number): DayItems {
  return withTotal(Math.max(0, round(unnamedAmount(day) + delta)), day.items);
}

export type ItemUsage = { total: number; entries: number; last: ISODate };

/** How much each item was logged, on how many days, and when last. */
export function itemUsage(entries: Iterable<HabitEntry>): Map<string, ItemUsage> {
  const usage = new Map<string, ItemUsage>();
  for (const entry of entries) {
    for (const { item_id, count } of entry.items) {
      const seen = usage.get(item_id);
      usage.set(item_id, {
        total: round((seen?.total ?? 0) + count),
        entries: (seen?.entries ?? 0) + 1,
        last: seen && seen.last > entry.date ? seen.last : entry.date,
      });
    }
  }
  return usage;
}

/** Last logged first, then never logged, oldest first. */
export function sortItems(items: HabitItem[], usage: Map<string, ItemUsage>): HabitItem[] {
  return [...items].sort((a, b) => {
    const lastA = usage.get(a.id)?.last ?? "";
    const lastB = usage.get(b.id)?.last ?? "";
    if (lastA !== lastB) return lastA > lastB ? -1 : 1;
    return a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name);
  });
}

/** The one-tap chips: open items that this day does not hold yet. */
export function suggestItems(
  items: HabitItem[],
  logged: EntryItem[],
  usage: Map<string, ItemUsage>,
  limit = 3,
): HabitItem[] {
  const taken = new Set(logged.map((item) => item.item_id));
  return sortItems(
    items.filter((item) => !item.finished_on && !taken.has(item.id)),
    usage,
  ).slice(0, limit);
}

/** What the picker shows for a search. `add` is the name to offer when no item has it yet. */
export function searchItems(
  items: HabitItem[],
  usage: Map<string, ItemUsage>,
  query: string,
): { open: HabitItem[]; finished: HabitItem[]; add: string | null } {
  const text = query.trim();
  const wanted = nameKey(text);
  const found = sortItems(
    items.filter((item) => nameKey(item.name).includes(wanted)),
    usage,
  );
  const exists = items.some((item) => nameKey(item.name) === wanted);
  return {
    open: found.filter((item) => !item.finished_on),
    finished: found.filter((item) => item.finished_on),
    add: text && !exists ? text.slice(0, MAX_ITEM_NAME) : null,
  };
}

/** Pasted text, one name per line. Blank lines go; names the list or the text already has are counted. */
export function parseNames(text: string, items: HabitItem[]): { names: string[]; skipped: number } {
  const seen = new Set(items.map((item) => nameKey(item.name)));
  const names: string[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim().slice(0, MAX_ITEM_NAME).trim();
    if (!name) continue;
    if (seen.has(nameKey(name))) {
      skipped += 1;
      continue;
    }
    seen.add(nameKey(name));
    names.push(name);
  }
  return { names, skipped };
}

export function itemName(items: HabitItem[], id: string): string {
  return items.find((item) => item.id === id)?.name ?? REMOVED_ITEM;
}

/** "2 chapters", or "2" for a habit with no unit. The unit prints as the user typed it. */
export function countText(count: number, unit: string | null): string {
  return [formatAmount(count), unit].filter(Boolean).join(" ");
}

/** "Atomic Habits · 2 chapters" for each item of the day, then the unnamed rest. */
export function itemLines(habit: Habit, entry: HabitEntry | undefined, items: HabitItem[]): string[] {
  if (!entry || !usesList(habit) || entry.items.length === 0) return [];
  const lines = entry.items.map(({ item_id, count }) => `${itemName(items, item_id)} · ${countText(count, habit.unit)}`);
  const rest = unnamedAmount(entry);
  return rest > 0 ? [...lines, `${UNNAMED} · ${countText(rest, habit.unit)}`] : lines;
}

/** The first cover among the day's items: what its grid cell shows when the day has no photo. */
export function dayCover(habit: Habit, entry: HabitEntry | undefined, items: HabitItem[] = []): string | undefined {
  if (!entry || !usesList(habit)) return undefined;
  for (const { item_id } of entry.items) {
    const path = items.find((item) => item.id === item_id)?.image_path;
    if (path) return path;
  }
  return undefined;
}

/** "Atomic Habits, Deep Work" for a day, or undefined when it names nothing. */
export function itemNames(habit: Habit, entry: HabitEntry | undefined, items: HabitItem[] = []): string | undefined {
  if (!entry || !usesList(habit) || entry.items.length === 0) return undefined;
  return entry.items.map(({ item_id }) => itemName(items, item_id)).join(", ");
}
