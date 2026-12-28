"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CloseIcon, MinusIcon, PlusIcon, StarIcon } from "@/components/ui/icons";
import {
  exerciseKey,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
  type WorkoutSet,
} from "@/lib/data";
import { formatShortDate, type ISODate } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useRestTimer } from "@/lib/store/restTimer";
import { useSettings } from "@/lib/store/settings";
import {
  addSet,
  confirmHinted,
  draftSetValue,
  editSet,
  formatKg,
  formatSets,
  isHinted,
  markPRs,
  newBlock,
  previousSession,
  priorBest,
  stepWeight,
  type DraftBlock,
  type DraftSet,
} from "@/lib/workout";

/** What one tap of − / + beside a weight moves it by. */
const WEIGHT_STEP = 2.5;

const inputClass =
  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/** A set is logged: a firmer buzz, and the rest starts if the timer is on. */
function setLogged() {
  haptic("set");
  if (useSettings.getState().restTimer) useRestTimer.getState().start();
}

const fieldClass =
  "tabular h-8 min-w-0 shrink-0 rounded-xs border bg-surface px-1 text-center text-[14.5px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";

/** Phone set fields: 44 px tall, 16 px text, sharing the row's spare width. */
const phoneFieldClass =
  "tabular h-11 min-w-0 rounded-xs border bg-surface px-1 text-center text-[16px] text-ink placeholder:text-muted/60 transition-colors duration-150 focus:border-accent";

/**
 * The exercise log inside the entry dialog: one group per ticked split (or one
 * for a habit without splits), each a list of exercise cards. It edits a draft
 * the dialog owns and saves by itself. A set is logged by typing its numbers,
 * by − / +, or by "Same as last time"; a row left grey is never stored.
 */
export function WorkoutLog({
  habit,
  date,
  groups,
  subtasks,
  draft,
  onChange,
  copiedFrom,
  history,
  exercises,
  onCreateExercise,
  color,
}: {
  habit: Habit;
  date: ISODate;
  /** Ticked split ids in subtask order, or [null] for a habit without splits. */
  groups: (string | null)[];
  subtasks: Subtask[];
  draft: DraftBlock[];
  onChange: (next: DraftBlock[]) => void;
  /** Group key (subtaskId ?? "day") → the date its list was copied from. */
  copiedFrom: Record<string, ISODate>;
  history: HabitEntry[];
  exercises: Exercise[];
  onCreateExercise: (name: string) => Promise<Exercise | null>;
  color: string;
}) {
  const phone = useIsPhone();
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  // When each exercise was last logged, so suggestions lead with recent ones.
  const lastUsed = useMemo(() => {
    const map = new Map<string, ISODate>();
    for (const entry of history) {
      for (const block of entry.workout) {
        const seen = map.get(block.exercise_id);
        if (!seen || entry.date > seen) map.set(block.exercise_id, entry.date);
      }
    }
    return map;
  }, [history]);

  // Creating an exercise waits on the store. Its card joins the draft as the
  // draft is when that returns, not as it was when Enter was pressed.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  /** Swap one card for `next`; null removes it. */
  const replaceBlock = (key: string, next: DraftBlock | null) =>
    onChange(draft.flatMap((block) => (block.key !== key ? [block] : next ? [next] : [])));

  const addExercise = (exercise: Exercise, group: string | null) => {
    const current = latest.current;
    if (current.some((b) => b.subtaskId === group && b.exerciseId === exercise.id)) return;
    onChange([...current, newBlock(exercise.id, group, previousSession(history, exercise.id, date))]);
  };

  const heading = (
    <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">Workout</h3>
  );

  if (groups.length === 0) {
    return (
      <section className="space-y-1.5">
        {heading}
        <p className="text-[13.5px] text-muted">Tick a split above to log its exercises.</p>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label={`${habit.name} workout`}>
      {heading}
      {groups.map((group) => {
        const key = group ?? "day";
        const blocks = draft.filter((b) => b.subtaskId === group);
        const title =
          group === null ? "Exercises" : (subtasks.find((s) => s.id === group)?.name ?? "Split");
        const copied = copiedFrom[key];
        const pending = blocks.some((b) => b.sets.some((set) => !set.confirmed));

        return (
          <div key={key} id={`workout-${key}`} className="scroll-mt-4 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h4 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h4>
              {copied && (
                <span className="text-[13px] text-muted">copied from {formatShortDate(copied)}</span>
              )}
            </div>
            {copied && pending && (
              <p className="text-[13px] leading-relaxed text-muted">
                Grey numbers are last session. Type over a set to log it, or tap “Same as last
                time”. Sets you leave grey are not saved. The exercise stays in the list.
              </p>
            )}

            {blocks.map((block) => (
              <ExerciseCard
                key={block.key}
                block={block}
                name={names.get(block.exerciseId) ?? "Unknown exercise"}
                date={date}
                history={history}
                color={color}
                phone={phone}
                onChange={(next) => replaceBlock(block.key, next)}
              />
            ))}

            <AddExercise
              title={title}
              exercises={exercises}
              taken={new Set(blocks.map((b) => b.exerciseId))}
              lastUsed={lastUsed}
              onPick={(exercise) => addExercise(exercise, group)}
              onCreate={async (name) => {
                const exercise = await onCreateExercise(name);
                if (exercise) addExercise(exercise, group);
              }}
            />
          </div>
        );
      })}
    </section>
  );
}

function ExerciseCard({
  block,
  name,
  date,
  history,
  color,
  phone,
  onChange,
}: {
  block: DraftBlock;
  name: string;
  date: ISODate;
  history: HabitEntry[];
  color: string;
  phone: boolean;
  /** null removes the exercise. */
  onChange: (next: DraftBlock | null) => void;
}) {
  const prior = useMemo(
    () => priorBest(history, block.exerciseId, date),
    [history, block.exerciseId, date],
  );
  const previous = useMemo(
    () => previousSession(history, block.exerciseId, date),
    [history, block.exerciseId, date],
  );

  // markPRs reads logged sets only; walk its answers back onto their rows.
  const values = block.sets.map((set) => draftSetValue(set));
  const flags = markPRs(
    values.filter((value): value is WorkoutSet => value !== null),
    prior,
  );
  let flagIndex = 0;
  const records = values.map((value) => (value === null ? false : flags[flagIndex++]));

  const best = !prior
    ? null
    : prior.weight !== null
      ? `best ${formatKg(prior.weight)} kg`
      : prior.bodyweightReps !== null
        ? `best ${prior.bodyweightReps} reps`
        : null;

  const updateSet = (index: number, next: DraftSet) =>
    onChange({ ...block, sets: block.sets.map((set, i) => (i === index ? next : set)) });

  const removeSet = (index: number) => {
    const sets = block.sets.filter((_, i) => i !== index);
    // Removing the last row takes the exercise with it.
    onChange(sets.length > 0 ? { ...block, sets } : null);
  };

  return (
    <div className="rounded-md border border-line-strong bg-surface px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-[15px] font-medium text-ink">{name}</p>
        {best && <p className="tabular shrink-0 text-[13px] text-muted">{best}</p>}
      </div>
      <p className="tabular text-[13px] text-muted">
        {previous
          ? `Last time · ${formatShortDate(previous.date)} · ${formatSets(previous.sets)}`
          : "First time. Nothing to beat yet."}
        {values.every((value) => value === null) && " · No sets logged"}
      </p>

      <ol className="mt-2 space-y-1.5">
        {block.sets.map((set, index) => (
          <SetRow
            key={index}
            index={index}
            set={set}
            record={records[index]}
            color={color}
            phone={phone}
            onChange={(next) => updateSet(index, next)}
            onRemove={() => removeSet(index)}
          />
        ))}
      </ol>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size={phone ? "lg" : "sm"}
          className="rounded-full active:scale-[0.97]"
          onClick={() => onChange(addSet(block))}
        >
          <PlusIcon className="h-[15px] w-[15px]" />
          Add set
        </Button>
        {block.sets.some(isHinted) && (
          // One tap in place of a tick on every row.
          <Button
            variant="ghost"
            size={phone ? "lg" : "sm"}
            className="rounded-full active:scale-[0.97]"
            style={{ color }}
            onClick={() => {
              onChange(confirmHinted(block));
              setLogged();
            }}
          >
            Same as last time
          </Button>
        )}
      </div>
    </div>
  );
}

function SetRow({
  index,
  set,
  record,
  color,
  phone,
  onChange,
  onRemove,
}: {
  index: number;
  set: DraftSet;
  record: boolean;
  color: string;
  /** 44 px controls and fields that share the spare width, so a row fits 390 px. */
  phone: boolean;
  onChange: (next: DraftSet) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const value = draftSetValue(set);
  // Logged, but out of range: it is not stored, so say so.
  const invalid = set.confirmed && value === null;
  const logged = value !== null;
  // Typed in since the row last took focus: leaving the row then counts as "set done".
  const typed = useRef(false);
  const edit = (field: "weight" | "reps", text: string) => {
    typed.current = true;
    onChange(editSet(set, field, text));
  };
  const border = invalid ? "border-danger" : "border-line-strong";
  const weightHint = set.hint ? (set.hint.weight === null ? "BW" : formatKg(set.hint.weight)) : "kg";

  return (
    <li
      className="flex flex-wrap items-center gap-1"
      onBlur={(event) => {
        // Focus that moves from the weight to the reps is still the same set.
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (typed.current && logged) setLogged();
        typed.current = false;
      }}
    >
      {phone && record ? (
        // A phone row has no PR column: the star stands in for the set number.
        <span
          role="img"
          aria-label={`Set ${n}, personal record`}
          title="Personal record"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: color }}
        >
          <StarIcon className="h-[13px] w-[13px]" />
        </span>
      ) : (
        // The number fills with the habit's colour once the set is logged: what the tick used to say.
        <span
          aria-label={logged ? `Set ${n}, logged` : `Set ${n}, not logged`}
          className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold transition-colors duration-150"
          style={
            logged
              ? { backgroundColor: color, color: "#fff" }
              : { backgroundColor: "var(--color-sunken)", color: "var(--color-muted)" }
          }
        >
          {n}
        </span>
      )}
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg less`}
        phone={phone}
        onClick={() => onChange(stepWeight(set, -WEIGHT_STEP))}
      >
        <MinusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <input
        value={set.weight}
        inputMode="decimal"
        placeholder={weightHint}
        aria-label={`Set ${n} weight in kg`}
        onChange={(event) => edit("weight", event.target.value)}
        className={phone ? `${phoneFieldClass} ${border} flex-[3]` : `${fieldClass} ${border} w-14`}
      />
      <StepButton
        label={`Set ${n}: ${WEIGHT_STEP} kg more`}
        phone={phone}
        onClick={() => onChange(stepWeight(set, WEIGHT_STEP))}
      >
        <PlusIcon className="h-[14px] w-[14px]" />
      </StepButton>
      <span className="text-[13px] text-muted" aria-hidden="true">
        ×
      </span>
      <input
        value={set.reps}
        inputMode="numeric"
        placeholder={set.hint ? String(set.hint.reps) : "reps"}
        aria-label={`Set ${n} reps`}
        onChange={(event) => edit("reps", event.target.value)}
        className={phone ? `${phoneFieldClass} ${border} flex-[2]` : `${fieldClass} ${border} w-12`}
      />
      {!phone && (
        <span
          className="flex w-9 shrink-0 items-center gap-0.5 text-[12px] font-semibold"
          style={{ color }}
        >
          {record && (
            <>
              <StarIcon className="h-[13px] w-[13px]" />
              PR
            </>
          )}
        </span>
      )}
      <button
        type="button"
        aria-label={`Remove set ${n}`}
        title={`Remove set ${n}`}
        onClick={onRemove}
        className={`flex shrink-0 items-center justify-center rounded-full text-muted transition duration-150 hover:bg-sunken hover:text-danger active:scale-90 ${
          phone ? "h-11 w-9" : "h-8 w-7"
        }`}
      >
        <CloseIcon className="h-[15px] w-[15px]" />
      </button>
      {invalid && (
        <p className="w-full pl-7 text-[12.5px] text-danger">
          Not saved yet: reps must be 1–999 and weight 0–1000 kg.
        </p>
      )}
    </li>
  );
}

function StepButton({
  label,
  phone,
  onClick,
  children,
}: {
  label: string;
  phone: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full border border-line-strong text-ink-soft transition duration-150 hover:bg-sunken hover:text-ink active:scale-90 ${
        phone ? "h-11 w-11" : "h-8 w-8"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Pick an exercise or name a new one. Suggestions lead with the most recently
 * logged; Enter on a name with no match creates it.
 */
function AddExercise({
  title,
  exercises,
  taken,
  lastUsed,
  onPick,
  onCreate,
}: {
  title: string;
  exercises: Exercise[];
  /** Already in this group, so not offered again. */
  taken: Set<string>;
  lastUsed: Map<string, ISODate>;
  onPick: (exercise: Exercise) => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);

  const typed = exerciseKey(query);
  const options = exercises
    .filter((e) => !taken.has(e.id) && exerciseKey(e.name).includes(typed))
    .sort(
      (a, b) =>
        (lastUsed.get(b.id) ?? "").localeCompare(lastUsed.get(a.id) ?? "") ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 6);
  const exact = exercises.find((e) => exerciseKey(e.name) === typed);
  const showList = open && options.length > 0;

  const choose = (exercise: Exercise) => {
    onPick(exercise);
    setQuery("");
    setActive(-1);
    setOpen(false);
  };

  const submit = async () => {
    if (showList && active >= 0) {
      choose(options[active]);
    } else if (exact) {
      choose(exact);
    } else if (typed) {
      setBusy(true);
      await onCreate(query.trim());
      setBusy(false);
      setQuery("");
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <input
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={`Add an exercise to ${title}`}
          className={inputClass}
          value={query}
          maxLength={80}
          disabled={busy}
          placeholder="Add exercise, e.g. Bench Press"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, options.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(i - 1, -1));
            } else if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            } else if (event.key === "Escape" && showList) {
              // Closes the list and keeps the typed text; the dialog stays.
              setOpen(false);
              setActive(-1);
            }
          }}
        />
        <Button
          variant="secondary"
          className="max-md:h-11 max-md:px-4"
          onClick={() => void submit()}
          disabled={busy || !typed}
        >
          {busy ? "Adding…" : "Add"}
        </Button>
      </div>

      {typed && !exact && !busy && (
        <p className="mt-1 text-[13px] text-muted">
          Enter adds “{query.trim()}” as a new exercise.
        </p>
      )}

      {/* Options act on mousedown: a click would land after the input's blur
          had already closed the list. */}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Exercises"
          className="anim-fade absolute inset-x-0 top-12 z-10 overflow-hidden rounded-md border border-line-strong bg-surface shadow-[0_2px_10px_rgba(38,35,31,0.07)]"
        >
          {options.map((exercise, index) => (
            <li
              key={exercise.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(exercise);
              }}
              className={`cursor-pointer px-3 py-2 text-[14.5px] transition-colors duration-150 ${
                index === active ? "bg-sunken text-ink" : "text-ink-soft hover:bg-sunken"
              }`}
            >
              {exercise.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
