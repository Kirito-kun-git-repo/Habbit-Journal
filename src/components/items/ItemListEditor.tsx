"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TrashIcon } from "@/components/ui/icons";
import type { Habit, HabitItem } from "@/lib/data";
import { formatShortDate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { MAX_ITEM_NAME, countText, parseNames, sortItems, type ItemUsage } from "@/lib/items";
import { CoverTile } from "./ItemCover";
import { useHabitItems, useItems } from "./ItemsContext";

const fieldClass =
  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/** A habit's books or topics in Manage habits: paste many at once, rename, finish, delete. */
export function ItemListEditor({ habit }: { habit: Habit }) {
  const isPhone = useIsPhone();
  const items = useHabitItems(habit.id);
  const { usage, addItems } = useItems();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    const { names, skipped } = parseNames(text, items);
    setBusy(true);
    const added = await addItems(habit.id, names);
    setBusy(false);
    // A name that did not save stays in the box, so nothing has to be pasted again.
    setText(names.slice(added).join("\n"));
    setMessage([`${added} added`, skipped > 0 && `${skipped} already in the list`].filter(Boolean).join(", ") + ".");
  };

  const sorted = sortItems(items, usage);
  const rows = [...sorted.filter((i) => !i.finished_on), ...sorted.filter((i) => i.finished_on)];

  return (
    <div className="space-y-2">
      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">List</p>

      {rows.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((item) => (
            <ItemRow key={item.id} item={item} usage={usage.get(item.id)} unit={habit.unit} isPhone={isPhone} />
          ))}
        </ul>
      )}

      <form
        className="space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <textarea
          className={`${fieldClass} quiet-scroll block resize-y`}
          rows={3}
          value={text}
          readOnly={busy}
          placeholder="One name per line"
          aria-label={`Names to add to ${habit.name}`}
          onChange={(event) => {
            setText(event.target.value);
            setMessage(null);
          }}
        />
        <div className="flex items-center gap-2.5">
          <Button size={isPhone ? "lg" : "sm"} type="submit" disabled={busy || !text.trim()}>
            {busy ? "Adding…" : "Add to list"}
          </Button>
          <p role="status" className="text-[13px] text-muted">
            {message}
          </p>
        </div>
      </form>
    </div>
  );
}

function ItemRow({
  item,
  usage,
  unit,
  isPhone,
}: {
  item: HabitItem;
  usage: ItemUsage | undefined;
  unit: string | null;
  isPhone: boolean;
}) {
  const { renameItem, finishItem, setItemCover, removeItem } = useItems();
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const next = draft?.trim();
    if (next && next !== item.name) renameItem(item.id, next);
    setDraft(null);
  };

  const facts = usage
    ? `${countText(usage.total, unit)} · ${formatShortDate(usage.last)}`
    : "Not logged yet";

  return (
    <li className="py-1.5">
      <div className="flex items-center gap-1.5">
        <CoverTile path={item.image_path} label={item.name} onFile={(file) => setItemCover(item.id, file)} />
        {draft !== null ? (
          <input
            autoFocus
            className={fieldClass}
            value={draft}
            maxLength={MAX_ITEM_NAME}
            aria-label={`Rename ${item.name}`}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              }
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setDraft(item.name)}
            aria-label={`Rename ${item.name}`}
            className="min-w-0 flex-1 rounded-sm px-1 py-1 text-left transition-colors duration-150 hover:bg-sunken max-md:min-h-11"
          >
            <span className={`block truncate text-[14.5px] ${item.finished_on ? "text-muted" : "text-ink"}`}>
              {item.name}
            </span>
            <span className="tabular block truncate text-[12.5px] text-muted">
              {item.finished_on ? `Finished ${formatShortDate(item.finished_on)} · ${facts}` : facts}
            </span>
          </button>
        )}
        <Button
          variant="ghost"
          size={isPhone ? "lg" : "sm"}
          aria-label={item.finished_on ? `Reopen ${item.name}` : `Mark ${item.name} finished`}
          onClick={() => finishItem(item.id, !item.finished_on)}
        >
          {item.finished_on ? "Reopen" : "Finished"}
        </Button>
        <button
          type="button"
          aria-label={`Delete ${item.name}`}
          disabled={usage !== undefined}
          onClick={() => removeItem(item.id)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-[#f7ebe8] hover:text-danger disabled:opacity-30 md:h-8 md:w-8"
        >
          <TrashIcon className="h-[15px] w-[15px]" />
        </button>
      </div>
      {item.image_path && (
        <button
          type="button"
          onClick={() => void setItemCover(item.id, null)}
          aria-label={`Remove the cover of ${item.name}`}
          className="px-1 text-[12.5px] text-muted underline-offset-2 hover:text-danger hover:underline max-md:min-h-11"
        >
          Remove cover
        </button>
      )}
      {usage && (
        <p className="px-1 text-[12.5px] text-muted">
          {`Used in ${usage.entries} ${usage.entries === 1 ? "entry" : "entries"}.`}
          {!item.finished_on && " Mark it finished instead."}
        </p>
      )}
    </li>
  );
}
