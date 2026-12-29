"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ExercisePicker } from "@/components/lifts/ExercisePicker";
import { LiftChart } from "@/components/lifts/LiftChart";
import { LiftsOverview } from "@/components/lifts/LiftsOverview";
import { PencilIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  exerciseKey,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
} from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { addDays, today } from "@/lib/dates";
import { useBackClose } from "@/lib/hooks/useBackClose";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import {
  exerciseHistory,
  formatBest,
  formatSessionDate,
  formatSets,
  liftGroups,
  liftPoints,
  markPRs,
  personalBests,
  priorBest,
  splitName,
  type LiftItem,
} from "@/lib/workout";

const RANGES = ["3m", "6m", "1y", "all"] as const;
type RangeKey = (typeof RANGES)[number];

const RANGE_LABELS: Record<RangeKey, string> = {
  "3m": "3 months",
  "6m": "6 months",
  "1y": "1 year",
  all: "All",
};

/** How far back each range reaches; `null` keeps everything. */
const RANGE_DAYS: Record<RangeKey, number | null> = { "3m": 91, "6m": 182, "1y": 365, all: null };

const sectionTitle = "text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted";

/**
 * The Lifts tab. It opens on the overview: the week's summary and every
 * exercise. Picking an exercise opens its chart and history, and the phone's
 * back button returns to the overview.
 */
export function LiftsView(props: {
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[];
  exercises: Exercise[];
  onRename: (id: string, name: string) => Promise<boolean>;
}) {
  const [detailId, setDetailId] = useState<string | null>(null);
  const back = useCallback(() => setDetailId(null), []);
  useBackClose(back, detailId !== null);

  if (detailId === null) {
    return (
      <LiftsOverview
        habits={props.habits}
        subtasksByHabit={props.subtasksByHabit}
        entries={props.entries}
        exercises={props.exercises}
        onOpen={setDetailId}
      />
    );
  }
  return <LiftDetail key={detailId} {...props} initialId={detailId} onBack={back} />;
}

/**
 * Progress per exercise. Sets are read by exercise id across every workout
 * habit and split, so removing a split or renaming an exercise never loses
 * history. On a phone the exercise list is a sheet behind one button, the
 * range buttons sit under the chart, and History and Personal bests stack.
 */
function LiftDetail({
  habits,
  subtasksByHabit,
  entries,
  exercises,
  onRename,
  initialId,
  onBack,
}: {
  initialId: string;
  onBack: () => void;
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[];
  exercises: Exercise[];
  onRename: (id: string, name: string) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const online = useOnline();
  const todayISO = today();
  const top = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [range, setRange] = useState<RangeKey>("3m");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");

  const groups = useMemo(
    () => liftGroups(entries, exercises, habits, subtasksByHabit),
    [entries, exercises, habits, subtasksByHabit],
  );
  const bests = useMemo(() => personalBests(entries, exercises), [entries, exercises]);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  const items = groups.flatMap((group) => group.items);
  // Until something is picked, open on the lift logged most recently.
  const selected =
    items.find((item) => item.exercise.id === selectedId) ??
    items.reduce<LiftItem | null>(
      (latest, item) => (latest === null || item.last.date > latest.last.date ? item : latest),
      null,
    );
  const exerciseId = selected?.exercise.id ?? null;

  const points = useMemo(() => {
    if (!exerciseId) return [];
    const days = RANGE_DAYS[range];
    return liftPoints(entries, exerciseId, days === null ? null : addDays(todayISO, -days));
  }, [entries, exerciseId, range, todayISO]);

  // Newest first, each flagged when one of its sets beat every earlier date.
  const history = useMemo(() => {
    if (!exerciseId) return [];
    return [...exerciseHistory(entries, exerciseId)].reverse().map((session) => ({
      session,
      pr: markPRs(session.sets, priorBest(entries, exerciseId, session.date)).some(Boolean),
    }));
  }, [entries, exerciseId]);

  if (!selected) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <p className="rounded-md border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          No lifts logged yet. Tick a split on a workout habit, then log its exercises in the
          entry.
        </p>
      </div>
    );
  }

  const color = habitColor(habits.find((h) => h.id === selected.last.habitId)?.color);

  const select = (id: string) => {
    setSelectedId(id);
    setEditing(false);
  };

  // On a phone the Personal bests sit far below the chart: a pick there brings
  // the chart back into view.
  const selectBest = (id: string) => {
    select(id);
    top.current?.scrollIntoView({ block: "start" });
  };

  const startRename = () => {
    // The default pick is the latest lift, with ties broken by list order. A
    // rename re-sorts the list, so pin this one or the view jumps to another.
    setSelectedId(selected.exercise.id);
    setDraftName(selected.exercise.name);
    setEditing(true);
  };

  const commitRename = () => {
    const name = draftName.trim();
    setEditing(false);
    if (!name || name === selected.exercise.name) return;
    // Checked here as well as in the store, so a clash never flashes the
    // taken name in the list before the optimistic rename reverts.
    const taken = exercises.some(
      (e) => e.id !== selected.exercise.id && exerciseKey(e.name) === exerciseKey(name),
    );
    if (taken) {
      notify("You already have an exercise with that name.", "error");
      return;
    }
    void onRename(selected.exercise.id, name);
  };

  // Beside the title on a desktop; full width under the chart on a phone.
  const rangeButtons = (
    <div
      role="group"
      aria-label="Chart range"
      className={
        isPhone
          ? "mt-3 flex w-full rounded-sm border border-line-strong bg-sunken p-0.5"
          : "inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
      }
    >
      {RANGES.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={range === key}
          onClick={() => setRange(key)}
          className={`rounded-xs text-[13px] font-medium transition-colors duration-150 ${
            isPhone ? "h-11 flex-1" : "px-2.5 py-1"
          } ${
            range === key
              ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
              : "text-muted hover:text-ink"
          }`}
        >
          {RANGE_LABELS[key]}
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={top}
      className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8"
    >
      {isPhone ? (
        <ExercisePicker groups={groups} selectedId={selected.exercise.id} onSelect={select} />
      ) : (
        <nav
          aria-label="Exercises"
          className="quiet-scroll max-h-64 overflow-auto rounded-sm border border-line bg-surface lg:max-h-none lg:self-start"
        >
          {groups.map((group) => (
            <section key={group.key} className="pb-1.5">
              <h3 className="sticky top-0 bg-surface px-3 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </h3>
              <ul>
                {group.items.map((item) => {
                  const active = item.exercise.id === selected.exercise.id;
                  return (
                    <li key={item.exercise.id}>
                      <button
                        type="button"
                        onClick={() => select(item.exercise.id)}
                        aria-current={active ? "true" : undefined}
                        className={`flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left transition-colors duration-150 ${
                          active ? "bg-accent-tint" : "hover:bg-sunken"
                        }`}
                      >
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-[14.5px] text-ink ${
                              active ? "font-semibold" : ""
                            }`}
                          >
                            {item.exercise.name}
                          </span>
                          <span className="block text-[12.5px] text-muted">
                            {formatSessionDate(item.last.date, todayISO)}
                          </span>
                        </span>
                        <span className="tabular shrink-0 text-[13px] text-ink-soft">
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
      )}

      <div className="min-w-0 space-y-9">
        <section>
          <button
            type="button"
            onClick={onBack}
            className="-ml-2 mb-2 flex h-9 items-center gap-1 rounded-full px-2.5 text-[14px] font-semibold text-accent-strong transition-colors duration-150 hover:bg-sunken"
          >
            <span aria-hidden="true">‹</span> All lifts
          </button>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {editing ? (
              <input
                autoFocus
                value={draftName}
                maxLength={80}
                aria-label={`Rename ${selected.exercise.name}`}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitRename();
                  if (event.key === "Escape") setEditing(false);
                }}
                className="min-w-0 flex-1 rounded-sm border border-line-strong bg-surface px-3 py-1.5 text-[17px] font-semibold text-ink transition-colors duration-150 focus:border-accent"
              />
            ) : (
              <h2 className="flex min-w-0 items-center gap-1 text-[19px] font-semibold tracking-[-0.015em] text-ink">
                <span className="truncate">{selected.exercise.name}</span>
                <button
                  type="button"
                  onClick={startRename}
                  disabled={!online}
                  aria-label={`Rename ${selected.exercise.name}`}
                  title={online ? "Rename" : "Needs a connection"}
                  className={`flex shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-45 ${
                    isPhone ? "h-11 w-11" : "h-8 w-8"
                  }`}
                >
                  <PencilIcon className="h-[16px] w-[16px]" />
                </button>
              </h2>
            )}

            {!isPhone && rangeButtons}
          </div>

          <p className="mt-1 text-[14px] text-muted">
            Best <span className="tabular font-semibold text-ink">{formatBest(selected.best)}</span>{" "}
            on {formatSessionDate(selected.best.date, todayISO)}
          </p>

          <div className={`mt-4 rounded-sm border border-line bg-surface ${isPhone ? "p-3" : "p-4"}`}>
            <LiftChart points={points} color={color} />
          </div>

          {isPhone && rangeButtons}
        </section>

        <section>
          <h3 className={sectionTitle}>History</h3>
          {isPhone ? (
            // Date and split on one line, the sets under them: no table to scroll sideways.
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {history.map(({ session, pr }, index) => (
                <li key={`${session.date}-${index}`} className="py-2.5">
                  <p className="text-[13.5px] text-ink-soft">
                    <span className="tabular">{formatSessionDate(session.date, todayISO)}</span>
                    {" · "}
                    {splitName(habits, subtasksByHabit, session.habitId, session.subtaskId)}
                  </p>
                  <p className="tabular mt-0.5 text-[14.5px] text-ink">
                    {formatSets(session.sets)}
                    {pr && (
                      <span className="ml-2 whitespace-nowrap text-[12.5px] font-semibold text-accent-strong">
                        ★ PR
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <table className="mt-3 w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-line text-[12.5px] text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Date
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Split
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Sets
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map(({ session, pr }, index) => (
                  <tr key={`${session.date}-${index}`}>
                    <td className="tabular whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                      {formatSessionDate(session.date, todayISO)}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 align-top text-ink-soft">
                      {splitName(habits, subtasksByHabit, session.habitId, session.subtaskId)}
                    </td>
                    <td className="tabular py-2 text-ink">
                      {formatSets(session.sets)}
                      {pr && (
                        <span className="ml-2 whitespace-nowrap text-[12.5px] font-semibold text-accent-strong">
                          ★ PR
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3 className={sectionTitle}>Personal bests</h3>
          {isPhone ? (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {bests.map((best) => {
                const active = best.exerciseId === selected.exercise.id;
                return (
                  <li key={best.exerciseId}>
                    <button
                      type="button"
                      onClick={() => selectBest(best.exerciseId)}
                      aria-current={active ? "true" : undefined}
                      className={`flex min-h-11 w-full flex-col items-start justify-center px-2 py-2 text-left transition-colors duration-150 ${
                        active ? "bg-accent-tint" : "hover:bg-sunken"
                      }`}
                    >
                      <span className="text-[14.5px] text-ink">{names.get(best.exerciseId)}</span>
                      <span className="tabular text-[13.5px] text-ink-soft">
                        {formatBest(best)} · {formatSessionDate(best.date, todayISO)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <table className="mt-3 w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-line text-[12.5px] text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Exercise
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Best
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {bests.map((best) => (
                  <tr
                    key={best.exerciseId}
                    className={best.exerciseId === selected.exercise.id ? "bg-accent-tint" : ""}
                  >
                    <td className="py-1 pr-4">
                      <button
                        type="button"
                        onClick={() => select(best.exerciseId)}
                        className="-mx-1 rounded-xs px-1 py-1 text-left text-ink transition-colors duration-150 hover:text-accent-strong"
                      >
                        {names.get(best.exerciseId)}
                      </button>
                    </td>
                    <td className="tabular whitespace-nowrap py-2 pr-4 text-ink">
                      {formatBest(best)}
                    </td>
                    <td className="tabular whitespace-nowrap py-2 text-ink-soft">
                      {formatSessionDate(best.date, todayISO)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
