"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import { CheckIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry } from "@/lib/data";
import type { ISODate } from "@/lib/dates";
import type { QuickChange } from "@/lib/quick";
import { formatAmount } from "@/lib/schedule";
import { AmountInput, useDebouncedAmount } from "./AmountInput";

/** "of 20 pages" for a daily target. A weekly target is not a per-day goal, so just the unit. */
export function amountUnit(habit: Habit): string | null {
  if (habit.schedule === "weekly" || habit.target === null) return habit.unit;
  return `of ${formatAmount(habit.target)}${habit.unit ? ` ${habit.unit}` : ""}`;
}

/** A subtask (or a lone "Done") as a pill that saves on tap. */
export function QuickChip({
  label,
  done,
  soft = false,
  color,
  onToggle,
}: {
  label: string;
  /** Ticked on this day. */
  done: boolean;
  /** Done on another day this week: shown as done, but this day is still open. */
  soft?: boolean;
  color: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      onClick={onToggle}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-medium transition duration-150 active:scale-[0.95] max-md:min-h-11"
      style={
        done
          ? {
              borderColor: color,
              backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-surface))`,
              color: "var(--color-ink)",
            }
          : soft
            ? {
                borderColor: `color-mix(in srgb, ${color} 45%, var(--color-surface))`,
                backgroundColor: `color-mix(in srgb, ${color} 6%, var(--color-surface))`,
                color: "var(--color-ink-soft)",
              }
            : {
                borderColor: "var(--color-line-strong)",
                backgroundColor: "var(--color-surface)",
                color: "var(--color-ink-soft)",
              }
      }
    >
      {(done || soft) && <CheckIcon className="anim-mark h-[14px] w-[14px] shrink-0" style={{ color }} />}
      {label}
    </button>
  );
}

/**
 * The day's amount, saved 600 ms after the last change, so five taps on + are
 * one write. Key it on the date: unmounting flushes a pending value to the day
 * it was typed for. A parent that opens the entry calls `flushRef.current()`
 * first, so the dialog starts from the amount just typed.
 */
export function QuickAmount({
  habit,
  date,
  entry,
  unit,
  onQuick,
  compact,
  flushRef,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  unit: string | null;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  compact?: boolean;
  flushRef?: MutableRefObject<(() => void) | null>;
}) {
  const saved = entry?.amount ?? 0;
  const savedRef = useRef(saved);
  savedRef.current = saved;

  const [value, change, flush] = useDebouncedAmount(saved, (next) => {
    // A + then a − inside the window lands where it started: nothing to save.
    if (next !== savedRef.current) onQuick(habit, date, { kind: "amount", value: next });
  });

  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, flush]);

  return (
    <AmountInput
      value={value}
      onChange={change}
      unit={unit}
      label={`${habit.name} amount`}
      compact={compact}
    />
  );
}
