"use client";

import type { ReactNode } from "react";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import type { HabitItem } from "@/lib/data";
import { ItemCover } from "./ItemCover";
import { UNNAMED, itemName, unnamedAmount, type DayItems } from "@/lib/items";
import { formatAmount } from "@/lib/schedule";

/** What one day logged: a row per book or topic, with − count +, then the part with no name. */
export function ItemRows({
  day,
  items,
  compact = false,
  onStep,
  cover,
  extra,
}: {
  day: DayItems;
  items: HabitItem[];
  compact?: boolean;
  /** `id` is null for the part with no name. */
  onStep: (id: string | null, delta: 1 | -1) => void;
  /** In place of the plain cover before a name: the day editor puts a tile to change it here. */
  cover?: (item: HabitItem) => ReactNode;
  /** More about one item, under its row: the day editor puts Finished here. */
  extra?: (id: string) => ReactNode;
}) {
  const rest = unnamedAmount(day);
  if (day.items.length === 0 && rest === 0) return null;

  const button = `flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
    compact ? "h-8 w-8" : "h-11 w-11"
  }`;
  const icon = compact ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]";

  const row = (id: string | null, name: string, count: number, item?: HabitItem) => (
    <li key={id ?? "unnamed"}>
      <div className="flex items-center gap-2">
        {item && (cover ? cover(item) : <ItemCover path={item.image_path} width={compact ? 22 : 30} />)}
        <span className={`min-w-0 flex-1 truncate ${compact ? "text-[13.5px]" : "text-[14.5px]"} ${id ? "text-ink" : "text-muted"}`} title={name}>
          {name}
        </span>
        <button type="button" className={button} aria-label={`One less: ${name}`} onClick={() => onStep(id, -1)}>
          <MinusIcon className={icon} />
        </button>
        <span className="tabular min-w-[24px] text-center text-[14.5px] font-medium text-ink">{formatAmount(count)}</span>
        {/* The part with no name can only go down: new amounts have a name. */}
        <button
          type="button"
          className={`${button} ${id ? "" : "invisible"}`}
          aria-label={`One more: ${name}`}
          onClick={() => onStep(id, 1)}
        >
          <PlusIcon className={icon} />
        </button>
      </div>
      {id && extra?.(id)}
    </li>
  );

  return (
    <ul className="w-full space-y-1.5">
      {day.items.map(({ item_id, count }) => 
        row(item_id, itemName(items, item_id), count, items.find((item) => item.id === item_id)),
      )}
      {rest > 0 && row(null, UNNAMED, rest)}
    </ul>
  );
}
