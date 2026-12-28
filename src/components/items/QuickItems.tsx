"use client";

import { PlusIcon } from "@/components/ui/icons";
import type { Habit, HabitEntry } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import type { ISODate } from "@/lib/dates";
import { suggestItems } from "@/lib/items";
import type { QuickChange } from "@/lib/quick";
import { ItemCover } from "./ItemCover";
import { ItemRows } from "./ItemRows";
import { useHabitItems, useItems } from "./ItemsContext";

const chip =
  "inline-flex min-h-[36px] max-w-full items-center gap-1 rounded-full border bg-surface px-3 text-[13.5px] font-medium transition-colors duration-150 hover:bg-sunken max-md:min-h-11";

/**
 * The quick controls of a habit with a list: what the day has so far, one tap
 * for the likely next book or topic, and the picker for the rest.
 */
export function QuickItems({
  habit,
  date,
  entry,
  onQuick,
  compact,
  onBeforeChoose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  compact?: boolean;
  /** The popover and the phone dialog close here, so the picker is the only layer. */
  onBeforeChoose?: () => void;
}) {
  const items = useHabitItems(habit.id);
  const { usage, choose } = useItems();
  const day = { amount: entry?.amount ?? null, items: entry?.items ?? [] };
  const color = habitColor(habit.color);

  return (
    <div className="space-y-2">
      <ItemRows
        day={day}
        items={items}
        compact={compact}
        onStep={(id, delta) => onQuick(habit, date, { kind: "item", id, delta })}
      />
      <div className="flex flex-wrap gap-1.5">
        {suggestItems(items, day.items, usage).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={`Log ${item.name}`}
            onClick={() => onQuick(habit, date, { kind: "item", id: item.id, delta: 1 })}
            className={`${chip} border-line-strong text-ink-soft`}
          >
            <PlusIcon className="h-[14px] w-[14px] shrink-0" style={{ color }} />
            <ItemCover path={item.image_path} width={18} />
            <span className="truncate">{item.name}</span>
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            onBeforeChoose?.();
            choose(habit, date);
          }}
          className={`${chip} border-transparent text-accent-strong`}
        >
          Choose…
        </button>
      </div>
    </div>
  );
}
