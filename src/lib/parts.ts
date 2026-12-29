import type { EntryPart, Habit } from "@/lib/data/types";

/** An amount habit whose days are made of cards: one for each thing counted. */
export function usesParts(habit: Pick<Habit, "tracking" | "has_parts">): boolean {
  return habit.tracking === "amount" && habit.has_parts;
}

export function newPart(id: string): EntryPart {
  return { id, title: "", photo_path: null, note: "" };
}

/**
 * One of what the habit counts, for a card's label: "questions" gives
 * "question". A unit this cannot make singular, or no unit, gives "item".
 */
export function partWord(unit: string | null): string {
  const word = unit?.trim().toLowerCase() ?? "";
  if (!word || /\s/.test(word)) return word || "item";
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 2) return word.slice(0, -1);
  return word;
}

/** The day's amount for a habit with cards: one for each card. Null when there are none. */
export function partsAmount(parts: EntryPart[]): number | null {
  return parts.length > 0 ? parts.length : null;
}

/** A card with nothing typed and no photo: it still counts, and it reads as "Question 2". */
export function partTitle(part: EntryPart, index: number, unit: string | null): string {
  const word = partWord(unit);
  return part.title.trim() || `${word.charAt(0).toUpperCase()}${word.slice(1)} ${index + 1}`;
}
