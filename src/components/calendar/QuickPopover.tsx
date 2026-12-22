"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { QuickItems } from "@/components/items/QuickItems";
import { ChevronRightIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatShortDate, type ISODate } from "@/lib/dates";
import { usesList } from "@/lib/items";
import type { QuickChange } from "@/lib/quick";

const GAP = 6;
const MARGIN = 8;

/**
 * The grid's one-tap for habits that need more than a tick: subtask chips or
 * the day's amount, saved as they change, with the full entry one link away.
 * Fixed to the viewport under the cell, or above it near the bottom edge.
 */
export function QuickPopover({
  habit,
  date,
  entry,
  subtasks,
  anchor,
  onQuick,
  onOpen,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  anchor: DOMRect;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const flushAmount = useRef<(() => void) | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const placed = pos !== null;
  const color = habitColor(habit.color);

  // Measure first, then place: the panel's height depends on what it holds.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = anchor.bottom + GAP;
    const top =
      below + height <= window.innerHeight - MARGIN
        ? below
        : Math.max(MARGIN, anchor.top - GAP - height);
    const centred = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.min(Math.max(MARGIN, centred), window.innerWidth - width - MARGIN);
    setPos({ top, left });
  }, [anchor]);

  // A list adds a row per book or topic logged. Move up only if the panel
  // would leave the screen, so it stays still under the pointer otherwise.
  const rows = entry?.items.length ?? 0;
  useLayoutEffect(() => {
    const height = panel.current?.getBoundingClientRect().height ?? 0;
    const lowest = Math.max(MARGIN, window.innerHeight - MARGIN - height);
    setPos((current) => (current && current.top > lowest ? { ...current, top: lowest } : current));
  }, [rows]);

  // The panel is hidden until it is placed, and a browser will not focus
  // anything inside a hidden subtree. Wait for the second render.
  useEffect(() => {
    if (!placed) return;
    panel.current?.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    // Captured on the first commit, before focus moves into the panel.
    const restore = document.activeElement as HTMLElement | null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
      restore?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={`${habit.name}, ${formatShortDate(date)}`}
      className="quiet-scroll anim-rise fixed z-[45] max-h-[calc(100dvh-16px)] w-[252px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-md border border-line-strong bg-surface p-3 shadow-[0_6px_24px_rgba(38,35,31,0.14)]"
      style={
        pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }
      }
    >
      <div className="flex items-baseline justify-between gap-3 pb-2.5">
        <p className="truncate text-[14px] font-semibold text-ink">{habit.name}</p>
        <p className="shrink-0 text-[12.5px] text-muted">{formatShortDate(date)}</p>
      </div>

      {usesList(habit) ? (
        <QuickItems habit={habit} date={date} entry={entry} onQuick={onQuick} compact onBeforeChoose={onClose} />
      ) : habit.tracking === "amount" ? (
        <QuickAmount
          habit={habit}
          date={date}
          entry={entry}
          unit={amountUnit(habit)}
          onQuick={onQuick}
          compact
          flushRef={flushAmount}
        />
      ) : subtasks.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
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
        onClick={() => {
          // Save a pending amount first, so the entry opens with it.
          flushAmount.current?.();
          onClose();
          onOpen(habit.id, date);
        }}
        className="mt-3 inline-flex items-center gap-0.5 text-[13.5px] font-medium text-accent-strong hover:underline"
      >
        Open entry
        <ChevronRightIcon className="h-[14px] w-[14px]" />
      </button>
    </div>
  );
}
