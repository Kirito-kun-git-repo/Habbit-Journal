"use client";

import { useState } from "react";
import { TrashIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { exerciseKey, type Exercise } from "@/lib/data";
import { formatShortDate } from "@/lib/dates";
import type { ExerciseUsage } from "@/lib/workout";

const fieldClass =
  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name, undefined, { numeric: true });

/** Every exercise, in a workout habit's Manage habits panel, logged or not: rename any, delete one that no day uses. */
export function ExerciseListEditor({
  exercises,
  usage,
  onRename,
  onDelete,
}: {
  exercises: Exercise[];
  usage: Map<string, ExerciseUsage>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => void;
}) {
  const { notify } = useToast();
  // The order from when the section opened, so a rename does not move the row under the finger.
  const [order] = useState(() => new Map([...exercises].sort(byName).map((e, index) => [e.id, index])));
  const place = (e: Exercise) => order.get(e.id) ?? order.size;
  const rows = [...exercises].sort((a, b) => place(a) - place(b) || byName(a, b));

  const rename = (exercise: Exercise, name: string) => {
    // Checked here too, so a clash never flashes the taken name in the list.
    if (exercises.some((e) => e.id !== exercise.id && exerciseKey(e.name) === exerciseKey(name))) {
      notify("You already have an exercise with that name.", "error");
      return;
    }
    void onRename(exercise.id, name);
  };

  return (
    <ul className="mt-2 divide-y divide-line border-y border-line">
      {rows.map((exercise) => (
        <ExerciseRow
          key={exercise.id}
          exercise={exercise}
          usage={usage.get(exercise.id)}
          onRename={(name) => rename(exercise, name)}
          onDelete={() => onDelete(exercise.id)}
        />
      ))}
    </ul>
  );
}

function ExerciseRow({
  exercise,
  usage,
  onRename,
  onDelete,
}: {
  exercise: Exercise;
  usage: ExerciseUsage | undefined;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const next = draft?.trim();
    if (next && next !== exercise.name) onRename(next);
    setDraft(null);
  };

  return (
    <li className="flex items-center gap-1.5 py-1.5">
      {draft !== null ? (
        <input
          autoFocus
          className={fieldClass}
          value={draft}
          maxLength={80}
          aria-label={`Rename ${exercise.name}`}
          // Escape leaves the name as it was; the drawer stays open.
          data-own-escape
          onFocus={(event) => event.target.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            } else if (event.key === "Escape") {
              setDraft(null);
            }
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setDraft(exercise.name)}
          aria-label={`Rename ${exercise.name}`}
          className="min-w-0 flex-1 rounded-sm px-1 py-1 text-left transition-colors duration-150 hover:bg-sunken max-md:min-h-11"
        >
          <span className="block truncate text-[14.5px] text-ink">{exercise.name}</span>
          <span className="block truncate text-[12.5px] text-muted">
            {usage
              ? `Logged on ${usage.days} ${usage.days === 1 ? "day" : "days"} · ${formatShortDate(usage.last)}`
              : "Not logged yet"}
          </span>
        </button>
      )}
      {/* Its sets would lose their name, so a logged exercise has no delete. */}
      {!usage && (
        <button
          type="button"
          aria-label={`Delete ${exercise.name}`}
          title={`Delete ${exercise.name}`}
          onClick={onDelete}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-[#f7ebe8] hover:text-danger md:h-8 md:w-8"
        >
          <TrashIcon className="h-[15px] w-[15px]" />
        </button>
      )}
    </li>
  );
}
