"use client";

import { useId, useRef } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { QuickItems } from "@/components/items/QuickItems";
import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { usesList } from "@/lib/items";
import type { QuickChange } from "@/lib/quick";

/**
 * The phone Grid's one-tap for habits that need more than a tick: the same
 * split chips, amount or "Done" as the desktop popover, in a short bottom
 * sheet. Changes save as they happen; the full entry is one link away.
 */
export function QuickSheet({
  habit,
  date,
  entry,
  subtasks,
  onQuick,
  onOpen,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const flushAmount = useRef<(() => void) | null>(null);
  const color = habitColor(habit.color);

  const openEntry = () => {
    // Save a pending amount first, so the entry opens with it.
    flushAmount.current?.();
    onClose();
    onOpen(habit.id, date);
  };

  return (
    <Modal open onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="px-5 pb-5 pt-3">
          <div className="flex items-center gap-3 pb-3">
            <HabitBadge imagePath={habit.image_path} color={habit.color} size={28} label={habit.name} />
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">
                {habit.name}
              </h2>
              <p className="text-[13.5px] text-muted">{formatLongDate(date)}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          {usesList(habit) ? (
            <QuickItems habit={habit} date={date} entry={entry} onQuick={onQuick} onBeforeChoose={onClose} />
          ) : habit.tracking === "amount" ? (
            <QuickAmount
              habit={habit}
              date={date}
              entry={entry}
              unit={amountUnit(habit)}
              onQuick={onQuick}
              flushRef={flushAmount}
            />
          ) : subtasks.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {subtasks.map((subtask) => (
                <QuickChip
                  key={subtask.id}
                  label={subtask.name}
                  done={entry?.completed_subtasks.includes(subtask.id) ?? false}
                  color={color}
                  onToggle={() => onQuick(habit, date, { kind: "subtask", id: subtask.id })}
                />
              ))}
            </div>
          ) : (
            <QuickChip
              label="Done"
              done={entry?.completed ?? false}
              color={color}
              onToggle={() => onQuick(habit, date, { kind: "toggle" })}
            />
          )}

          <button
            type="button"
            onClick={openEntry}
            className="mt-4 inline-flex min-h-11 items-center gap-0.5 text-[14.5px] font-medium text-accent-strong hover:underline"
          >
            Open entry
            <ChevronRightIcon className="h-[15px] w-[15px]" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
