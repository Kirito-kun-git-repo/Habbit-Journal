import type { Habit } from "@/lib/data/types";

/**
 * The list with one habit moved past its nearest active neighbour, or null when
 * there is none that way. Archived habits are not on screen, so a move skips
 * them, and they keep their places for a restore.
 */
export function moveHabitInList(habits: Habit[], id: string, direction: -1 | 1): Habit[] | null {
  const index = habits.findIndex((h) => h.id === id);
  if (index < 0) return null;
  let target = index + direction;
  while (habits[target]?.archived_on) target += direction;
  if (!habits[target]) return null;
  const next = [...habits];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
