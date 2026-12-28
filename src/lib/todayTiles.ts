/**
 * The phone's Today tiles: what kind of tile a habit gets, and what one tap on
 * its + adds. Pure functions over plain data.
 *
 * Types come from `@/lib/data/types`, never `@/lib/data`, as in schedule.ts.
 */
import type { Habit, HabitEntry, HabitItem } from "@/lib/data/types";
import { suggestItems, usesList, type ItemUsage } from "@/lib/items";
import type { QuickChange } from "@/lib/quick";

/**
 * "tick": the whole tile is the button. "amount": a + adds one, and the tile
 * opens the day. "splits": a wide tile, with a chip for each subtask.
 */
export type TileKind = "tick" | "amount" | "splits";

export function tileKind(habit: Pick<Habit, "tracking">, subtaskCount: number): TileKind {
  // An amount habit ignores its subtasks, as everywhere else.
  if (habit.tracking === "amount") return "amount";
  return subtaskCount > 0 ? "splits" : "tick";
}

/**
 * One tap on a tile's +. A plain amount goes up by one. A list adds one to the
 * book or topic the day already has, else to the one most likely next. Null
 * when the list has nothing to offer: the picker has to ask.
 */
export function quickAdd(
  habit: Habit,
  entry: HabitEntry | undefined,
  items: HabitItem[],
  usage: Map<string, ItemUsage>,
): QuickChange | null {
  if (!usesList(habit)) {
    return { kind: "amount", value: Math.round(((entry?.amount ?? 0) + 1) * 100) / 100 };
  }
  const last = entry?.items[entry.items.length - 1];
  if (last) return { kind: "item", id: last.item_id, delta: 1 };
  const next = suggestItems(items, [], usage, 1)[0];
  return next ? { kind: "item", id: next.id, delta: 1 } : null;
}

/** A week of 6 or fewer whole steps draws one segment for each; a longer one draws a plain bar. */
export function barSegments(total: number): number | null {
  return Number.isInteger(total) && total >= 2 && total <= 6 ? total : null;
}

/** White, or a dark ink for the light colours (amber, yellow, lime, green) where white is hard to read. */
export const INK_LIGHT = "#FFFFFF";
export const INK_DARK = "#1C1917";

/** The text colour for a tile filled with `hex`, by the WCAG relative luminance of the fill. */
export function inkOn(hex: string): string {
  const channel = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.4 ? INK_DARK : INK_LIGHT;
}
