"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CheckIcon, CloseIcon, ImageIcon, TrashIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  store,
  type EntryDraft,
  type EntryItem,
  type EntryPart,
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
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import { changeItem, changeUnnamed, usesList, type DayItems } from "@/lib/items";
import { partWord, partsAmount, usesParts } from "@/lib/parts";
import { SHEET_BODY_PAD_BOTTOM } from "@/lib/phoneChrome";
import { isEmptyDraft } from "@/lib/quick";
import { partPhotos } from "@/lib/data/normalize";
import { draftPaths as draftPhotos } from "@/lib/offline/ops";
import { formatAmount, isWeekly, storedCompleted } from "@/lib/schedule";
import { AmountInput } from "./AmountInput";
import { PartCards } from "./PartCards";
import { NotesEditor } from "./NotesEditor";
import { PhotoGallery, validateImage } from "./PhotoUploader";
import { WorkoutLog } from "./WorkoutLog";
import {
  draftFromBlocks,
  isShownBlock,
  prefillGroups,
  workoutForSave,
  workoutGroups,
  type DraftBlock,
} from "@/lib/workout";
import { prepareUpload } from "@/lib/imageResize";

/** How long after the last change the entry saves. A close, a back press or a hidden tab saves at once. */
const SAVE_DELAY_MS = 500;

type SaveState = "idle" | "saving" | "saved" | "failed";

/** `focus` names a workout block to scroll to: a subtask id, or "day". */
export type EntryTarget = { habit: Habit; date: ISODate; focus?: string };

/**
 * Mount one dialog per habit/day — the caller keys it on the target, so every
 * open starts from the saved entry rather than whatever the last open left behind.
 *
 * There is no Save button. Every change saves by itself a moment later, and
 * at once when the dialog closes, the back button is pressed or the app goes
 * to the background: nothing typed here can be lost by leaving. A dialog that
 * was only looked at saves nothing.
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

  // A brand-new entry opens pre-marked as completed: that is the common case.
  // The mark is stored with the first change, not by opening the dialog.
  const [completed, setCompleted] = useState(entry?.completed ?? subtasks.length === 0);
  const [doneSubtasks, setDoneSubtasks] = useState<string[]>(() => {
    const live = new Set(subtasks.map((s) => s.id));
    return (entry?.completed_subtasks ?? []).filter((id) => live.has(id));
  });
  const [note, setNote] = useState(entry?.note ?? "");
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [dayItems, setDayItems] = useState<EntryItem[]>(entry?.items ?? []);
  const [parts, setParts] = useState<EntryPart[]>(entry?.parts ?? []);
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
  const [deleting, setDeleting] = useState(false);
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
  // Assigned each render, further down: the draft as the fields stand now.
  const buildRef = useRef<() => EntryDraft>(null!);
  const orphans = useRef<string[]>([]);
  const savedPaths = useRef<string[]>([
    ...(entry?.photo_paths ?? []),
    ...Object.values(entry?.subtask_photos ?? {}),
    ...partPhotos(entry?.parts),
  ]);

  /** Removes uploads nothing points at. A photo in the draft stays: its save may still be on the way. */
  const discardOrphans = useCallback(async (all = false) => {
    const draft = all ? null : buildRef.current();
    const kept = new Set(draft ? draftPhotos(draft) : []);
    const paths = orphans.current.filter((path) => !kept.has(path));
    orphans.current = orphans.current.filter((path) => kept.has(path));
    await Promise.all(paths.map((path) => store.removePhoto(path).catch(() => {})));
  }, []);

  /** Drop a photo that was uploaded in this sitting and never saved. */
  const releaseIfUnsaved = useCallback((path: string | null | undefined) => {
    if (!path || !orphans.current.includes(path)) return;
    orphans.current = orphans.current.filter((p) => p !== path);
    void store.removePhoto(path).catch(() => {});
  }, []);

  const { habit, date } = target;
  const color = habitColor(habit.color);
  const hasSubtasks = subtasks.length > 0;
  const isAmount = habit.tracking === "amount";
  const isList = usesList(habit);
  const isParts = usesParts(habit);
  const applyDay = (next: DayItems) => {
    setAmount(next.amount ?? 0);
    setDayItems(next.items);
  };
  const goal = [formatAmount(habit.target ?? 1), habit.unit].filter(Boolean).join(" ");
  const doneCount = doneSubtasks.length;
  const allDone = hasSubtasks && doneCount === subtasks.length;
  const percent = hasSubtasks ? Math.round((doneCount / subtasks.length) * 100) : 0;

  const toggleSubtask = (id: string) => {
    haptic("tick");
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
      const path = await store.uploadPhoto(await prepareUpload(file), habit.id, date);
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

  // --- saving -------------------------------------------------------------------

  /** The entry as the fields stand now. */
  const buildDraft = (): EntryDraft => {
    const trimmed = note.trim();
    const live = new Set(subtasks.map((s) => s.id));
    const keptSubtaskPhotos = Object.fromEntries(
      Object.entries(subtaskPhotos).filter(([id]) => live.has(id)),
    );
    // An amount habit stores its number. Any other habit keeps whatever an
    // earlier amount setting left on the entry, so switching back loses nothing.
    // With cards, the amount is how many there are: nobody types it.
    const savedAmount = isParts
      ? partsAmount(parts)
      : isAmount
        ? amount > 0
          ? amount
          : null
        : (entry?.amount ?? null);
    // A habit no longer tracked as a workout keeps the blocks it has:
    // changing settings never changes stored data.
    const savedWorkout = isWorkout
      ? workoutForSave(entry?.workout ?? [], workout, workoutGroups(subtasks, doneSubtasks), subtasks)
      : (entry?.workout ?? []);
    return {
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
      // A habit whose cards were turned off keeps the ones it has.
      parts: isParts ? parts : (entry?.parts ?? []),
    };
  };
  buildRef.current = buildDraft;

  const [saveState, setSaveState] = useState<SaveState>("idle");
  // What the store was last sent: the dialog as it opened, until the first change.
  const sent = useRef<string | null>(null);
  if (sent.current === null) sent.current = JSON.stringify(buildDraft());
  const saveTimer = useRef(0);
  const inFlight = useRef(0);
  // The entry was deleted from here: nothing may save after that.
  const gone = useRef(false);
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const subtasksRef = useRef(subtasks);
  subtasksRef.current = subtasks;

  /** Sends the entry now, if it differs from what was last sent. */
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    if (gone.current) return;
    const draft = buildRef.current();
    const signature = JSON.stringify(draft);
    if (signature === sent.current) return;
    sent.current = signature;

    // Everything was taken out again: the row goes, as after a quick untick.
    const empty = isEmptyDraft(draft, subtasksRef.current);
    if (empty && !entryRef.current) return;

    inFlight.current += 1;
    setSaveState("saving");
    void (empty ? onDelete(draft.habit_id, draft.date) : onSave(draft)).then((ok) => {
      inFlight.current -= 1;
      if (!ok) {
        // The next change, or the close, sends it again.
        sent.current = "";
        setSaveState("failed");
        return;
      }
      // Whatever the saved entry now points at is no longer an orphan; whatever
      // it used to point at and no longer does goes. A delete took its photos itself.
      const referenced = new Set(draftPhotos(draft));
      orphans.current = orphans.current.filter((path) => !referenced.has(path));
      const dropped = empty ? [] : savedPaths.current.filter((path) => !referenced.has(path));
      savedPaths.current = [...referenced];
      for (const path of dropped) void store.removePhoto(path).catch(() => {});
      if (inFlight.current === 0) setSaveState("saved");
    });
  }, [onDelete, onSave]);

  // Every change saves a moment later. The first run is the dialog opening.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return;
    }
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, SAVE_DELAY_MS);
  }, [completed, doneSubtasks, note, amount, dayItems, parts, photos, subtaskPhotos, workout, flush]);

  // Leaving by any way saves first: the app sent to the background, the tab
  // closed, or the dialog taken away.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const close = useCallback(() => {
    flush();
    void discardOrphans();
    onClose();
  }, [discardOrphans, flush, onClose]);

  // The phone's back button closes the editor through Modal, and so saves.

  const handleDelete = async () => {
    window.clearTimeout(saveTimer.current);
    gone.current = true;
    setDeleting(true);
    const ok = await onDelete(habit.id, date);
    setDeleting(false);
    if (!ok) {
      gone.current = false;
      return;
    }
    await discardOrphans(true);
    notify("Entry deleted.");
    onClose();
  };

  const uploadingNow = uploading > 0 || busySubtask !== null;

  return (
    <Modal open onClose={close} labelledBy={titleId} variant={isPhone ? "full" : "drawer"}>
      {/* On a phone the sheet is the screen: the header and the footer stay put
          inside the safe areas, and only the body scrolls. */}
      <div
        className={isPhone ? "soft flex min-h-0 flex-1 flex-col pt-safe pb-safe" : "soft flex min-h-full flex-col"}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !uploadingNow) {
            event.preventDefault();
            close();
          }
        }}
      >
        <div
          className={`flex shrink-0 items-center gap-3 border-b border-line py-3 ${
            isPhone ? "pl-4 pr-2.5" : "pl-5 pr-3.5"
          }`}
        >
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.015em] text-ink"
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
              <span className="min-w-0">
                <span className="block truncate leading-tight">{habit.name}</span>
                <span className="block truncate text-[13.5px] font-normal tracking-normal text-muted">
                  {formatLongDate(date)}
                </span>
              </span>
            </h2>
          </div>
          <SaveBadge state={saveState} color={color} />
          <button
            type="button"
            onClick={close}
            aria-label="Close entry"
            className={`flex shrink-0 items-center justify-center rounded-full bg-sunken text-ink-soft transition duration-150 hover:text-ink active:scale-90 ${
              isPhone ? "h-11 w-11" : "h-9 w-9"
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
                  {isParts
                    ? `${parts.length} ${parts.length === 1 ? partWord(habit.unit) : (habit.unit ?? "items")} today`
                    : "Amount"}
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
              {isParts ? (
                <PartCards
                  parts={parts}
                  unit={habit.unit}
                  color={color}
                  onChange={setParts}
                  onUpload={upload}
                  onRelease={releaseIfUnsaved}
                  onZoom={(path, caption) => setZoom({ path, caption })}
                />
              ) : isList ? (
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
                      <div className="rounded-md border border-line p-2.5">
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
                  : habit.target === null
                    ? "No target: any number counts."
                    : (isParts ? parts.length : amount) >= habit.target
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
                      className="overflow-hidden rounded-md border transition-colors duration-150"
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
                        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-transform duration-150 active:scale-[0.99]"
                      >
                        <span
                          className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-150"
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
              onClick={() => {
                haptic("tick");
                setCompleted((value) => !value);
              }}
              className="flex w-full items-center gap-3 rounded-md border px-4 py-3.5 text-left transition duration-150 active:scale-[0.99]"
              style={
                completed
                  ? { borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 12%, var(--color-surface))` }
                  : { borderColor: "var(--color-line-strong)", backgroundColor: "var(--color-surface)" }
              }
            >
              <span
                className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-150"
                style={
                  completed
                    ? { borderColor: color, backgroundColor: color, color: "#fff" }
                    : { borderColor: "var(--color-line-strong)", backgroundColor: "var(--color-surface)" }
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

        {/* 56 px on a phone, so the rest-timer pill clears it. No Save: the entry saves by itself. */}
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
            className="flex-1 rounded-full font-semibold active:scale-[0.98]"
            onClick={close}
            disabled={uploadingNow || deleting}
            style={{ backgroundColor: color }}
          >
            {uploadingNow ? "Uploading…" : "Done"}
          </Button>
          {entry && (
            <Button
              variant="danger"
              size={isPhone ? "lg" : "md"}
              className="rounded-full"
              onClick={() => void handleDelete()}
              disabled={uploadingNow || deleting}
            >
              <TrashIcon className="h-[16px] w-[16px]" />
              {deleting ? "Deleting…" : "Delete"}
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

/** Says that the entry is safe, in place of a Save button. Empty until something changed. */
function SaveBadge({ state, color }: { state: SaveState; color: string }) {
  if (state === "idle") return null;
  return (
    <span
      role="status"
      className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-medium ${
        state === "failed" ? "bg-[color-mix(in_srgb,var(--color-danger)_12%,var(--color-surface))] text-danger" : "bg-sunken text-ink-soft"
      }`}
    >
      {state === "saved" && <CheckIcon className="anim-mark h-[13px] w-[13px]" style={{ color }} />}
      {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Not saved"}
    </span>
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
    <div className="border-t border-line px-4 py-3">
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
