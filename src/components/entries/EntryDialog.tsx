"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CheckIcon, CloseIcon, ImageIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  store,
  type EntryDraft,
  type EntryItem,
  type Exercise,
  type Habit,
  type HabitEntry,
  type Subtask,
  type SubtaskPhotos,
} from "@/lib/data";
import { CoverTile } from "@/components/items/ItemCover";
import { ItemRows } from "@/components/items/ItemRows";
import { ItemSearch } from "@/components/items/ItemPicker";
import { useHabitItems, useItems } from "@/components/items/ItemsContext";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { Lightbox } from "@/components/ui/Lightbox";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import { changeItem, changeUnnamed, usesList, type DayItems } from "@/lib/items";
import { SHEET_BODY_PAD_BOTTOM } from "@/lib/phoneChrome";
import { formatAmount, isWeekly, storedCompleted } from "@/lib/schedule";
import { AmountInput } from "./AmountInput";
import { NotesEditor } from "./NotesEditor";
import { PhotoGallery, validateImage } from "./PhotoUploader";
import { WorkoutLog } from "./WorkoutLog";
import {
  countLostSets,
  draftFromBlocks,
  isShownBlock,
  prefillGroups,
  workoutForSave,
  workoutGroups,
  type DraftBlock,
} from "@/lib/workout";

/** `focus` names a workout block to scroll to: a subtask id, or "day". */
export type EntryTarget = { habit: Habit; date: ISODate; focus?: string };

/**
 * Mount one dialog per habit/day — the caller keys it on the target, so every
 * open starts from the saved entry rather than whatever the last open left behind.
 */
export function EntryDialog({
  target,
  entry,
  subtasks,
  history,
  exercises,
  onCreateExercise,
  onClose,
  onSave,
  onDelete,
}: {
  target: EntryTarget;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  /** Every loaded entry: last sessions, "Last time" and records read from here. */
  history: HabitEntry[];
  exercises: Exercise[];
  onCreateExercise: (name: string) => Promise<Exercise | null>;
  onClose: () => void;
  onSave: (draft: EntryDraft) => Promise<boolean>;
  onDelete: (habitId: string, date: ISODate) => Promise<boolean>;
}) {
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const titleId = useId();
  const notesId = useId();

  // A brand-new entry opens pre-marked as completed: that is the common case
  // and makes the primary interaction click → Save.
  const [completed, setCompleted] = useState(entry?.completed ?? subtasks.length === 0);
  const [doneSubtasks, setDoneSubtasks] = useState<string[]>(() => {
    const live = new Set(subtasks.map((s) => s.id));
    return (entry?.completed_subtasks ?? []).filter((id) => live.has(id));
  });
  const [note, setNote] = useState(entry?.note ?? "");
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [dayItems, setDayItems] = useState<EntryItem[]>(entry?.items ?? []);
  const [choosing, setChoosing] = useState(false);
  const listItems = useHabitItems(target.habit.id);
  const { finishItem, setItemCover } = useItems();
  const online = useOnline();
  // Holds Choose… or the search, whichever shows.
  const chooser = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  useEffect(() => {
    if (choosing) {
      // On a phone the keyboard would cover the list.
      if (!isPhone) chooser.current?.querySelector("input")?.focus();
    } else if (picked.current) {
      // The search left with the focus in it.
      picked.current = false;
      chooser.current?.querySelector("button")?.focus();
    }
  }, [choosing, isPhone]);
  const [photos, setPhotos] = useState<string[]>(entry?.photo_paths ?? []);
  const [subtaskPhotos, setSubtaskPhotos] = useState<SubtaskPhotos>(() => {
    const live = new Set(subtasks.map((s) => s.id));
    return Object.fromEntries(
      Object.entries(entry?.subtask_photos ?? {}).filter(([id]) => live.has(id)),
    );
  });
  // How many day photos are in flight, and which subtask is mid-upload.
  const [uploading, setUploading] = useState(0);
  const [busySubtask, setBusySubtask] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState<{ path: string; caption: string } | null>(null);

  // The workout log edits a draft. Saved sets open confirmed; a ticked split
  // with nothing saved yet starts from its last session, as placeholders.
  const isWorkout = target.habit.tracking === "workout";
  const [workoutStart] = useState(() => {
    if (!isWorkout) return { draft: [] as DraftBlock[], copiedFrom: {} as Record<string, ISODate> };
    const shown = (entry?.workout ?? []).filter((block) => isShownBlock(block, subtasks));
    return prefillGroups(
      draftFromBlocks(shown, history, target.date),
      workoutGroups(subtasks, doneSubtasks),
      history,
      target.habit.id,
      target.date,
    );
  });
  const [workout, setWorkout] = useState<DraftBlock[]>(workoutStart.draft);
  // The draft the user was warned about: a second Save of the same one goes through.
  const [warned, setWarned] = useState<DraftBlock[] | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<Record<string, ISODate>>(workoutStart.copiedFrom);

  // Opened from "Log exercises ›": bring that split's block into view.
  useEffect(() => {
    if (!target.focus) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById(`workout-${target.focus}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [target.focus]);

  // Objects uploaded during this session that aren't referenced by a saved
  // entry yet — cleaned up on close, or kept and their predecessors dropped on save.
  const orphans = useRef<string[]>([]);
  const savedPaths = useRef<string[]>([
    ...(entry?.photo_paths ?? []),
    ...Object.values(entry?.subtask_photos ?? {}),
  ]);

  const discardOrphans = useCallback(async () => {
    const paths = orphans.current;
    orphans.current = [];
    await Promise.all(paths.map((path) => store.removePhoto(path).catch(() => {})));
  }, []);

  /** Drop a photo that was uploaded in this sitting and never saved. */
  const releaseIfUnsaved = useCallback((path: string | null | undefined) => {
    if (!path || !orphans.current.includes(path)) return;
    orphans.current = orphans.current.filter((p) => p !== path);
    void store.removePhoto(path).catch(() => {});
  }, []);

  const close = useCallback(() => {
    void discardOrphans();
    onClose();
  }, [discardOrphans, onClose]);

  const { habit, date } = target;
  const color = habitColor(habit.color);
  const hasSubtasks = subtasks.length > 0;
  const isAmount = habit.tracking === "amount";
  const isList = usesList(habit);
  const applyDay = (next: DayItems) => {
    setAmount(next.amount ?? 0);
    setDayItems(next.items);
  };
  const goal = [formatAmount(habit.target ?? 1), habit.unit].filter(Boolean).join(" ");
  const doneCount = doneSubtasks.length;
  const allDone = hasSubtasks && doneCount === subtasks.length;
  const percent = hasSubtasks ? Math.round((doneCount / subtasks.length) * 100) : 0;

  const toggleSubtask = (id: string) => {
    const ticking = !doneSubtasks.includes(id);
    setDoneSubtasks((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    );
    // A split ticked here starts from its last session, unless the draft
    // already holds blocks for it (ticked, unticked, ticked again).
    if (ticking && isWorkout) {
      const next = prefillGroups(workout, [id], history, habit.id, date);
      setWorkout(next.draft);
      setCopiedFrom((current) => ({ ...current, ...next.copiedFrom }));
    }
  };

  /** Uploads happen straight away so the grid fills in as each file lands. */
  const upload = async (file: File): Promise<string | null> => {
    const problem = validateImage(file);
    if (problem) {
      notify(problem, "error");
      return null;
    }
    try {
      const path = await store.uploadPhoto(file, habit.id, date);
      orphans.current.push(path);
      return path;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Photo upload failed.", "error");
      return null;
    }
  };

  const handleSelect = async (files: File[]) => {
    setUploading((n) => n + files.length);
    await Promise.all(
      files.map(async (file) => {
        const path = await upload(file);
        if (path) setPhotos((current) => [...current, path]);
        setUploading((n) => n - 1);
      }),
    );
  };

  const handleRemovePhoto = (path: string) => {
    setPhotos((current) => current.filter((p) => p !== path));
    releaseIfUnsaved(path);
  };

  const handleSubtaskPhoto = async (subtaskId: string, file: File) => {
    setBusySubtask(subtaskId);
    const replaced = subtaskPhotos[subtaskId];
    const path = await upload(file);
    setBusySubtask(null);
    if (!path) return;
    setSubtaskPhotos((current) => ({ ...current, [subtaskId]: path }));
    releaseIfUnsaved(replaced);
  };

  const handleRemoveSubtaskPhoto = (subtaskId: string) => {
    const path = subtaskPhotos[subtaskId];
    setSubtaskPhotos((current) => {
      const next = { ...current };
      delete next[subtaskId];
      return next;
    });
    releaseIfUnsaved(path);
  };

  const lostSets = isWorkout ? countLostSets(workout, workoutGroups(subtasks, doneSubtasks)) : 0;
  const saveAnyway = lostSets > 0 && warned === workout;

  const handleSave = async () => {
    if (lostSets > 0 && !saveAnyway) {
      setWarned(workout);
      notify(
        lostSets === 1
          ? "1 set has no valid reps or weight, so it won't be saved. Fix the red row, or save anyway."
          : `${lostSets} sets have no valid reps or weight, so they won't be saved. Fix the red rows, or save anyway.`,
        "error",
      );
      return;
    }
    setSaving(true);
    const trimmed = note.trim();
    const live = new Set(subtasks.map((s) => s.id));
    const keptSubtaskPhotos = Object.fromEntries(
      Object.entries(subtaskPhotos).filter(([id]) => live.has(id)),
    );
    // An amount habit stores its number. Any other habit keeps whatever an
    // earlier amount setting left on the entry, so switching back loses nothing.
    const savedAmount = isAmount ? (amount > 0 ? amount : null) : (entry?.amount ?? null);
    // A habit no longer tracked as a workout keeps the blocks it has:
    // changing settings never changes stored data.
    const savedWorkout = isWorkout
      ? workoutForSave(entry?.workout ?? [], workout, workoutGroups(subtasks, doneSubtasks), subtasks)
      : (entry?.workout ?? []);
    const ok = await onSave({
      habit_id: habit.id,
      date,
      completed: storedCompleted(
        habit,
        { completed, completed_subtasks: doneSubtasks, amount: savedAmount },
        subtasks,
      ),
      completed_subtasks: doneSubtasks,
      note: trimmed ? trimmed : null,
      photo_paths: photos,
      subtask_photos: keptSubtaskPhotos,
      amount: savedAmount,
      workout: savedWorkout,
      // Nothing logged means nothing to name. Otherwise the names stay, also while the list is off.
      items: isAmount && savedAmount === null ? [] : dayItems,
    });
    setSaving(false);
    if (!ok) return;

    // Whatever the saved entry now points at is no longer an orphan; whatever
    // it used to point at and no longer does becomes one.
    const referenced = new Set([...photos, ...Object.values(keptSubtaskPhotos)]);
    orphans.current = orphans.current.filter((p) => !referenced.has(p));
    for (const path of savedPaths.current) {
      if (!referenced.has(path)) orphans.current.push(path);
    }
    savedPaths.current = [...referenced];
    await discardOrphans();

    notify("Entry saved.", "success");
    onClose();
  };

  const handleDelete = async () => {
    setSaving(true);
    const ok = await onDelete(habit.id, date);
    setSaving(false);
    if (!ok) return;
    await discardOrphans();
    notify("Entry deleted.");
    onClose();
  };

  const busy = saving || uploading > 0 || busySubtask !== null;

  return (
    <Modal open onClose={close} labelledBy={titleId} variant={isPhone ? "full" : "drawer"}>
      {/* On a phone the sheet is the screen: the header and the footer stay put
          inside the safe areas, and only the body scrolls. */}
      <div
        className={isPhone ? "flex min-h-0 flex-1 flex-col pt-safe pb-safe" : "flex min-h-full flex-col"}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !busy) {
            event.preventDefault();
            void handleSave();
          }
        }}
      >
        <div
          className={`flex shrink-0 items-start justify-between gap-3 border-b border-line py-4 ${
            isPhone ? "px-4" : "px-5"
          }`}
        >
          <div>
            <h2
              id={titleId}
              className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em] text-ink"
            >
              <HabitBadge
                imagePath={habit.image_path}
                color={color}
                size={44}
                label={habit.name}
                onClick={
                  habit.image_path
                    ? () => setZoom({ path: habit.image_path!, caption: habit.name })
                    : undefined
                }
              />
              {habit.name}
            </h2>
            <p className="text-[14px] text-muted">{formatLongDate(date)}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close entry"
            className={`flex items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink ${
              isPhone ? "-mr-3 h-11 w-11" : "-mr-1.5 h-8 w-8"
            }`}
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>

        {/* `relative` on a phone: the sr-only file inputs below are absolute, and
            without it they would stretch the panel and let it scroll under the footer. */}
        <div
          className={
            isPhone
              ? "quiet-scroll relative min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 pt-5"
              : "flex-1 space-y-6 px-5 py-5"
          }
          // The rest pill floats over the sheet's bottom, so the body scrolls clear of it.
          style={isPhone ? { paddingBottom: SHEET_BODY_PAD_BOTTOM } : undefined}
        >
          {isAmount ? (
            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Amount
                </h3>
                {habit.target !== null && (
                  <p className="tabular text-[13.5px] text-muted">
                    {isWeekly(habit) ? "Week target" : "Target"}{" "}
                    <span className="font-semibold" style={{ color }}>
                      {goal}
                    </span>
                  </p>
                )}
              </div>
              {isList ? (
                <>
                  <ItemRows
                    day={{ amount, items: dayItems }}
                    items={listItems}
                    onStep={(id, delta) =>
                      applyDay(
                        id === null
                          ? changeUnnamed({ amount, items: dayItems }, delta)
                          : changeItem({ amount, items: dayItems }, id, delta),
                      )
                    }
                    cover={(item) => (
                      <CoverTile
                        path={item.image_path}
                        label={item.name}
                        disabled={!online}
                        onFile={(file) => setItemCover(item.id, file)}
                      />
                    )}
                    extra={(id) => {
                      const item = listItems.find((i) => i.id === id);
                      return item ? (
                        <div className="flex flex-wrap items-center gap-x-4">
                          <label className="flex w-fit items-center gap-2 text-[13.5px] text-muted max-md:min-h-11">
                            <input
                              type="checkbox"
                              checked={item.finished_on !== null}
                              disabled={!online}
                              onChange={(event) => finishItem(id, event.target.checked)}
                              aria-label={`Finished: ${item.name}${online ? "" : " (needs a connection)"}`}
                              className="h-[16px] w-[16px]"
                              style={{ accentColor: color }}
                            />
                            {online ? "Finished" : "Finished (needs a connection)"}
                          </label>
                          {item.image_path && online && (
                            <button
                              type="button"
                              onClick={() => void setItemCover(id, null)}
                              aria-label={`Remove the cover of ${item.name}`}
                              className="text-[13.5px] text-muted underline-offset-2 hover:text-danger hover:underline max-md:min-h-11"
                            >
                              Remove cover
                            </button>
                          )}
                        </div>
                      ) : null;
                    }}
                  />
                  <div ref={chooser}>
                    {choosing ? (
                      <div className="rounded-sm border border-line p-2.5">
                        <ItemSearch
                          habit={habit}
                          onPick={(item) => {
                            picked.current = true;
                            setChoosing(false);
                            applyDay(changeItem({ amount, items: dayItems }, item.id, 1));
                          }}
                        />
                      </div>
                    ) : (
                      <Button size={isPhone ? "lg" : "md"} onClick={() => setChoosing(true)}>
                        Choose…
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <AmountInput
                  value={amount}
                  onChange={setAmount}
                  unit={habit.unit}
                  label={`${habit.name} amount`}
                />
              )}
              <p className="text-[13.5px] text-muted">
                {isWeekly(habit)
                  ? "Adds to this week's total."
                  : habit.target !== null && amount >= habit.target
                    ? "Target reached — this day counts as complete."
                    : "The day counts as complete once the amount reaches the target."}
              </p>
            </section>
          ) : hasSubtasks ? (
            <section className="space-y-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Subtasks
                </h3>
                <p className="tabular text-[13.5px] text-muted">
                  <span className="font-semibold" style={{ color: color }}>
                    {doneCount}/{subtasks.length}
                  </span>{" "}
                  · {percent}%
                </p>
              </div>

              <div
                className="h-1 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: `color-mix(in srgb, ${color} 28%, var(--color-surface))` }}
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Subtasks completed"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{ width: `${percent}%`, backgroundColor: color }}
                />
              </div>

              <ul className="space-y-2.5">
                {subtasks.map((subtask) => {
                  const done = doneSubtasks.includes(subtask.id);
                  return (
                    <li
                      key={subtask.id}
                      className="overflow-hidden rounded-sm border transition-colors duration-150"
                      style={{
                        borderColor: done ? color : "var(--color-line-strong)",
                        backgroundColor: done
                          ? `color-mix(in srgb, ${color} 10%, var(--color-surface))`
                          : "var(--color-surface)",
                      }}
                    >
                      {subtask.image_path && (
                        <button
                          type="button"
                          onClick={() =>
                            setZoom({ path: subtask.image_path!, caption: subtask.name })
                          }
                          title={`View ${subtask.name} full size`}
                          aria-label={`View the image for ${subtask.name} full size`}
                          className="flex w-full cursor-zoom-in items-center justify-center bg-sunken p-1"
                        >
                          {/* No fixed aspect box: the picture keeps its own shape,
                              so a 9:16 portrait isn't letterboxed into a 4:3 slot.
                              Capped by height so a tall one can't run off. */}
                          <EntryPhoto
                            path={subtask.image_path}
                            alt={subtask.name}
                            fit="contain"
                            className="max-h-[360px] w-auto max-w-full"
                          />
                        </button>
                      )}

                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={done}
                        onClick={() => toggleSubtask(subtask.id)}
                        className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                      >
                        <span
                          className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-xs border transition-colors duration-150"
                          style={
                            done
                              ? { borderColor: color, backgroundColor: color, color: "#fff" }
                              : {
                                  borderColor: "var(--color-line-strong)",
                                  backgroundColor: "var(--color-surface)",
                                }
                          }
                        >
                          {done && <CheckIcon className="anim-mark h-[15px] w-[15px]" />}
                        </span>
                        <span className={`text-[15px] ${done ? "text-ink" : "text-ink-soft"}`}>
                          {subtask.name}
                        </span>
                      </button>

                      <SubtaskDayPhoto
                        subtask={subtask}
                        date={date}
                        path={subtaskPhotos[subtask.id] ?? null}
                        busy={busySubtask === subtask.id}
                        onSelect={(file) => void handleSubtaskPhoto(subtask.id, file)}
                        onRemove={() => handleRemoveSubtaskPhoto(subtask.id)}
                        onZoom={(path) =>
                          setZoom({ path, caption: `${subtask.name} · ${formatLongDate(date)}` })
                        }
                      />
                    </li>
                  );
                })}
              </ul>

              <p className="text-[13.5px] text-muted">
                {isWeekly(habit)
                  ? "Tick what you did today. The week is complete once each one has a tick."
                  : allDone
                    ? "All subtasks done — this day counts as complete."
                    : "Each subtask is worth an equal share of the day."}
              </p>
            </section>
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={completed}
              onClick={() => setCompleted((value) => !value)}
              className="flex w-full items-center gap-3 rounded-sm border px-3.5 py-3 text-left transition-colors duration-150"
              style={
                completed
                  ? { borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 12%, var(--color-surface))` }
                  : { borderColor: "var(--color-line-strong)", backgroundColor: "#fff" }
              }
            >
              <span
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-xs border transition-colors duration-150"
                style={
                  completed
                    ? { borderColor: color, backgroundColor: color, color: "#fff" }
                    : { borderColor: "var(--color-line-strong)", backgroundColor: "#fff" }
                }
              >
                {completed && <CheckIcon className="anim-mark h-[15px] w-[15px]" />}
              </span>
              <span className="text-[15px] font-medium text-ink">
                {completed ? "Completed" : "Not completed"}
              </span>
            </button>
          )}

          {isWorkout && (
            <WorkoutLog
              habit={habit}
              date={date}
              groups={workoutGroups(subtasks, doneSubtasks)}
              subtasks={subtasks}
              draft={workout}
              onChange={setWorkout}
              copiedFrom={copiedFrom}
              history={history}
              exercises={exercises}
              onCreateExercise={onCreateExercise}
              color={color}
            />
          )}

          <PhotoGallery
            paths={photos}
            uploading={uploading}
            onSelect={(files) => void handleSelect(files)}
            onRemove={handleRemovePhoto}
            onZoom={(path) => setZoom({ path, caption: `${habit.name} · ${formatLongDate(date)}` })}
          />

          <NotesEditor id={notesId} value={note} onChange={setNote} />
        </div>

        {/* 56 px on a phone, so the rest-timer pill clears it. */}
        <div
          className={
            isPhone
              ? "flex h-14 shrink-0 items-center gap-2 border-t border-line bg-surface px-4"
              : "sticky bottom-0 flex items-center gap-2 border-t border-line bg-surface px-5 py-3.5"
          }
        >
          <Button
            variant="primary"
            size={isPhone ? "lg" : "md"}
            onClick={() => void handleSave()}
            disabled={busy}
            style={{ backgroundColor: color }}
          >
            {saving ? "Saving…" : saveAnyway ? "Save anyway" : "Save"}
          </Button>
          <Button variant="secondary" size={isPhone ? "lg" : "md"} onClick={close} disabled={saving}>
            Close
          </Button>
          {entry && (
            <Button
              variant="danger"
              size={isPhone ? "lg" : "md"}
              className="ml-auto"
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              Delete entry
            </Button>
          )}
        </div>
      </div>
      <Lightbox
        path={zoom?.path ?? null}
        caption={zoom?.caption ?? ""}
        onClose={() => setZoom(null)}
      />
    </Modal>
  );
}

/**
 * One photo per subtask, for this day — distinct from the subtask's standing
 * picture above, which is part of its definition and the same every day.
 */
function SubtaskDayPhoto({
  subtask,
  date,
  path,
  busy,
  onSelect,
  onRemove,
  onZoom,
}: {
  subtask: Subtask;
  date: ISODate;
  path: string | null;
  busy: boolean;
  onSelect: (file: File) => void;
  onRemove: () => void;
  onZoom: (path: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="border-t border-line px-3.5 py-2.5">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label={`Photo of ${subtask.name} for ${formatLongDate(date)}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onSelect(file);
        }}
      />

      {busy ? (
        <div className="skeleton h-24 w-full rounded-xs" aria-hidden="true" />
      ) : path ? (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onZoom(path)}
            title="View full size"
            aria-label={`View today's photo of ${subtask.name} full size`}
            className="flex w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-xs border border-line bg-sunken p-1"
          >
            <EntryPhoto
              path={path}
              alt={`${subtask.name} on ${formatLongDate(date)}`}
              fit="contain"
              className="max-h-[220px] w-auto max-w-full"
            />
          </button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
              Replace
            </Button>
            <Button variant="ghost" size="sm" onClick={onRemove}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-xs border border-dashed border-line-strong px-3 py-2 text-[13.5px] text-muted max-md:min-h-11 transition-colors duration-150 hover:border-accent hover:bg-accent-tint hover:text-accent-strong"
        >
          <ImageIcon className="h-[15px] w-[15px]" />
          Add a photo for today
        </button>
      )}
    </div>
  );
}
