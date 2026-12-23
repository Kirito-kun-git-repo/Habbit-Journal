"use client";

import { useId, useState } from "react";
import { CheckIcon, ChevronRightIcon, CloseIcon, PlusIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import type { Habit, HabitItem } from "@/lib/data";
import { exerciseKey } from "@/lib/data/normalize";
import { formatLongDate, formatShortDate, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import { MAX_ITEM_NAME, countText, searchItems } from "@/lib/items";
import { CoverTile, ItemCover } from "./ItemCover";
import { useHabitItems, useItems } from "./ItemsContext";

const ROW =
  "flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-sunken";

/**
 * Search a habit's list, pick a name, or add the one typed. The picker sheet
 * and the day editor both show it.
 */
export function ItemSearch({ habit, onPick }: { habit: Habit; onPick: (item: HabitItem) => void }) {
  const items = useHabitItems(habit.id);
  const { usage, addItem, setItemCover } = useItems();
  const online = useOnline();
  // On a phone the keyboard would cover the list, so the field waits for a tap there.
  const isPhone = useIsPhone();
  const [query, setQuery] = useState("");
  const [showFinished, setShowFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The cover picked for the name being typed. It uploads only when that name is added. */
  const [cover, setCover] = useState<File | null>(null);
  const { open, finished, add } = searchItems(items, usage, query);
  // A search opens the fold: a match must not hide in it.
  const unfolded = showFinished || query.trim() !== "";

  const addTyped = async () => {
    if (!add || busy) return;
    setBusy(true);
    const item = await addItem(habit.id, add);
    setBusy(false);
    if (!item) return;
    // The day is logged at once; the cover follows, and says so itself if it fails.
    if (cover) void setItemCover(item.id, cover);
    onPick(item);
  };

  const row = (item: HabitItem) => {
    const used = usage.get(item.id);
    return (
      <li key={item.id}>
        <button type="button" className={ROW} onClick={() => onPick(item)}>
          <span className="flex min-w-0 items-center gap-1.5 text-[15px] text-ink">
            {item.finished_on && <CheckIcon className="h-[14px] w-[14px] shrink-0 text-muted" />}
            <ItemCover path={item.image_path} width={30} />
            <span className="truncate">{item.name}</span>
          </span>
          {used && (
            <span className="tabular shrink-0 text-[13px] text-muted">
              {countText(used.total, habit.unit)} · {formatShortDate(used.last)}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div>
      <input
        type="text"
        data-autofocus={isPhone ? undefined : ""}
        value={query}
        maxLength={MAX_ITEM_NAME}
        placeholder="Search, or type a new name"
        aria-label={`Search the ${habit.name} list`}
        onChange={(event) => {
          setQuery(event.target.value);
          if (!event.target.value.trim()) setCover(null);
        }}
        onKeyDown={(event) => {
          // Cmd/Ctrl+Enter saves the day editor around this.
          if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (add) void addTyped();
          else if (query.trim()) {
            // The exact name wins over a longer one that was logged more lately.
            const exact = items.find((item) => exerciseKey(item.name) === exerciseKey(query.trim()));
            const first = exact ?? open[0] ?? finished[0];
            if (first) onPick(first);
          }
        }}
        className="h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-[16px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent"
      />

      <ul className="mt-2 divide-y divide-line">
        {add && (
          <li className="flex items-center">
            {online && (
              <CoverTile path={null} file={cover} label={add} disabled={busy} onFile={setCover} />
            )}
            <button type="button" className={ROW} disabled={busy} onClick={() => void addTyped()}>
              <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium text-accent-strong">
                <PlusIcon className="h-[15px] w-[15px] shrink-0" />
                <span className="truncate">Add “{add}”</span>
              </span>
            </button>
          </li>
        )}
        {open.map(row)}
      </ul>
      {add && (
        <p className="px-1 pt-1.5 text-[12.5px] text-muted">
          {!online
            ? "You are offline. You can add a cover later."
            : cover
              ? "The cover is added with the name."
              : "Tap the picture box to add a cover. It is optional."}
        </p>
      )}

      {items.length === 0 && !add && (
        <p className="px-3 py-4 text-[14.5px] text-muted">Type a name to add your first one.</p>
      )}

      {finished.length > 0 && (
        <section className="mt-3">
          <button
            type="button"
            aria-expanded={unfolded}
            onClick={() => setShowFinished((value) => !value)}
            className="flex min-h-11 items-center gap-1 px-3 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:text-ink"
          >
            Finished ({finished.length})
            <ChevronRightIcon
              className={`h-[14px] w-[14px] transition-transform duration-150 ${unfolded ? "rotate-90" : ""}`}
            />
          </button>
          {unfolded && <ul className="divide-y divide-line">{finished.map(row)}</ul>}
        </section>
      )}
    </div>
  );
}

/** The search in its own sheet, for a quick log. A pick logs one and closes it. Pass a stable `onClose`. */
export function ItemPicker({
  habit,
  date,
  onPick,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  onPick: (item: HabitItem) => void;
  onClose: () => void;
}) {
  const titleId = useId();

  return (
    <Modal open onClose={onClose} labelledBy={titleId}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {habit.name}
          </h2>
          <p className="text-[13.5px] text-muted">{formatLongDate(date)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the list"
          className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
        >
          <CloseIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="px-4 pb-safe">
        <div className="py-4">
          <ItemSearch habit={habit} onPick={onPick} />
        </div>
      </div>
    </Modal>
  );
}
