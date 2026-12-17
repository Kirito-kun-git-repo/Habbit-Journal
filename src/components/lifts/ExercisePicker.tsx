"use client";

import { useCallback, useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CloseIcon } from "@/components/ui/icons";
import { today } from "@/lib/dates";
import { formatBest, formatSessionDate, type LiftGroup } from "@/lib/workout";

/**
 * The phone's exercise list: one "Exercise: <name> ▾" button that opens a
 * sheet of every exercise, grouped by split as in the desktop list, each with
 * its best and its last date.
 */
export function ExercisePicker({
  groups,
  selectedId,
  onSelect,
}: {
  groups: LiftGroup[];
  selectedId: string | null;
  onSelect: (exerciseId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const titleId = useId();
  const todayISO = today();
  const selected = groups.flatMap((g) => g.items).find((i) => i.exercise.id === selectedId) ?? null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex h-11 w-full items-center justify-between gap-3 rounded-sm border border-line-strong bg-surface px-3 text-left transition-colors duration-150 hover:bg-sunken"
      >
        <span className="min-w-0 truncate text-[15px] text-ink">
          <span className="text-muted">Exercise: </span>
          <span className="font-semibold">{selected?.exercise.name ?? "None"}</span>
        </span>
        <span aria-hidden="true" className="shrink-0 text-[13px] text-muted">
          ▾
        </span>
      </button>

      <Modal open={open} onClose={close} labelledBy={titleId}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-1.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            Exercises
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close exercises"
            className="-mr-3 flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>

        <nav aria-label="Exercises" className="pb-safe">
          {groups.map((group) => (
            <section key={group.key} className="pb-1.5">
              <h3 className="px-4 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </h3>
              <ul>
                {group.items.map((item) => {
                  const active = item.exercise.id === selectedId;
                  return (
                    <li key={item.exercise.id}>
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => {
                          onSelect(item.exercise.id);
                          close();
                        }}
                        className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors duration-150 ${
                          active ? "bg-accent-tint" : "hover:bg-sunken"
                        }`}
                      >
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-[15px] text-ink ${active ? "font-semibold" : ""}`}
                          >
                            {item.exercise.name}
                          </span>
                          <span className="block text-[13px] text-muted">
                            {formatSessionDate(item.last.date, todayISO)}
                          </span>
                        </span>
                        <span className="tabular shrink-0 text-[13.5px] text-ink-soft">
                          ★ {formatBest(item.best)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </Modal>
    </>
  );
}
