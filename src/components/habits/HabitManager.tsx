"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  ArchiveIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  CloseIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/ui/icons";
import { ItemListEditor } from "@/components/items/ItemListEditor";
import { ExerciseListEditor } from "@/components/lifts/ExerciseListEditor";
import {
  DEFAULT_SETTINGS,
  DESCRIPTION_MAX,
  cleanDescription,
  type Exercise,
  type Habit,
  type HabitEntry,
  type HabitSettings,
  type Subtask,
} from "@/lib/data";
import { habitColor, nextColorForPosition } from "@/lib/colors";
import { addDays, formatShortDate, type ISODate } from "@/lib/dates";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { useOnline } from "@/lib/hooks/useOnline";
import { usesList } from "@/lib/items";
import { usesParts } from "@/lib/parts";
import { SHEET_BODY_PAD_BOTTOM } from "@/lib/phoneChrome";
import { cleanSettings, formatAmount, settingsProblem, weekdaysLabel } from "@/lib/schedule";
import { exerciseUsage } from "@/lib/workout";
import { ColorPicker } from "./ColorPicker";
import { HabitBadge } from "./HabitBadge";
import { ImagePicker } from "./ImagePicker";
import { ScheduleEditor } from "./ScheduleEditor";

const inputClass =
  "w-full rounded-sm border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/** The header that folds a section: Exercises, Archived. */
const sectionToggle =
  "flex items-center gap-1 text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:text-ink max-md:min-h-11";

/** "Last day Dec 21, 2026": the day before the first inactive one. */
function lastDayLabel(archivedOn: ISODate): string {
  const last = addDays(archivedOn, -1);
  return `Last day ${formatShortDate(last)}, ${last.slice(0, 4)}`;
}

/** A module function, so it runs only when the box mounts. */
const scrollIntoMiddle = (el: HTMLElement | null) => el?.scrollIntoView({ block: "center" });

export function HabitManager({
  open,
  habits,
  subtasksByHabit,
  onClose,
  onAdd,
  onRename,
  onRecolor,
  onUpdateSettings,
  onSetHabitImage,
  onArchive,
  onRestore,
  onDelete,
  onMove,
  onAddSubtask,
  onRenameSubtask,
  onSetSubtaskImage,
  onDeleteSubtask,
  exercises,
  entries,
  onRenameExercise,
  onDeleteExercise,
}: {
  open: boolean;
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  onClose: () => void;
  onAdd: (
    name: string,
    color: string,
    imagePath: string | null,
    settings: HabitSettings,
    description: string | null,
  ) => void;
  onRename: (id: string, name: string) => void;
  onRecolor: (id: string, color: string) => void;
  onUpdateSettings: (id: string, settings: HabitSettings) => void;
  onSetHabitImage: (id: string, path: string | null) => void;
  onArchive: (id: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onAddSubtask: (habitId: string, name: string, imagePath: string | null) => void;
  onRenameSubtask: (id: string, name: string) => void;
  onSetSubtaskImage: (id: string, path: string | null) => void;
  onDeleteSubtask: (id: string) => void;
  exercises: Exercise[];
  /** Every entry: an exercise that one uses can't be deleted. */
  entries: HabitEntry[];
  onRenameExercise: (id: string, name: string) => Promise<boolean>;
  onDeleteExercise: (id: string) => void;
}) {
  const titleId = useId();
  const isPhone = useIsPhone();
  const online = useOnline();
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>(nextColorForPosition(habits.length));
  const [newImage, setNewImage] = useState<string | null>(null);
  const [newAbout, setNewAbout] = useState("");
  const [newSettings, setNewSettings] = useState<HabitSettings>(DEFAULT_SETTINGS);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [showExercises, setShowExercises] = useState(false);
  const usage = useMemo(() => exerciseUsage(showExercises ? entries : []), [entries, showExercises]);

  if (!open) return null;

  const active = habits.filter((h) => !h.archived_on);
  const archived = habits.filter((h) => h.archived_on);

  // A new habit has no subtasks yet, so its settings are checked without them.
  const newProblem = settingsProblem(newSettings, false);

  const submitNew = () => {
    const name = newName.trim();
    if (!name || newProblem) return;
    onAdd(name, newColor, newImage, cleanSettings(newSettings, false), cleanDescription(newAbout));
    setNewName("");
    setNewAbout("");
    setNewImage(null);
    setNewColor(nextColorForPosition(habits.length + 1));
    setNewSettings(DEFAULT_SETTINGS);
  };

  const commitRename = (id: string) => {
    const name = draftName.trim();
    if (name) onRename(id, name);
    setEditingId(null);
  };

  return (
    <Modal open onClose={onClose} labelledBy={titleId} variant={isPhone ? "full" : "drawer"}>
      <div
        className={isPhone ? "flex min-h-0 flex-1 flex-col pt-safe pb-safe" : "flex min-h-full flex-col"}
      >
        <div
          className={`flex shrink-0 items-start justify-between gap-3 border-b border-line py-4 ${
            isPhone ? "px-4" : "px-5"
          }`}
        >
          <div>
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
              Manage habits
            </h2>
            <p className="text-[14px] text-muted">A habit is daily, weekly, or due on set days.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close habit manager"
            className={`flex items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink ${
              isPhone ? "-mr-3 h-11 w-11" : "-mr-1.5 h-8 w-8"
            }`}
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div
          className={
            isPhone
              ? "quiet-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5"
              : "flex-1 px-5 py-5"
          }
          style={isPhone ? { paddingBottom: SHEET_BODY_PAD_BOTTOM } : undefined}
        >
          {!online && (
            <p role="status" className="mb-4 rounded-sm bg-sunken px-3 py-2 text-[13.5px] text-ink-soft">
              {"Needs a connection. Habit changes work again when you're back online."}
            </p>
          )}
          <fieldset disabled={!online} className="m-0 min-w-0 border-0 p-0 disabled:opacity-60">
            <form
              className="space-y-2.5"
              onSubmit={(event) => {
                event.preventDefault();
                submitNew();
              }}
            >
              <div className="flex gap-2">
                <ImagePicker
                  path={newImage}
                  kind="habits"
                  label="the new habit"
                  color={newColor}
                  size={46}
                  onChange={setNewImage}
                />
                <input
                  className={inputClass}
                  value={newName}
                  maxLength={80}
                  placeholder="New habit, e.g. Read 20 pages"
                  aria-label="New habit name"
                  onChange={(event) => setNewName(event.target.value)}
                />
                <Button
                  variant="primary"
                  size={isPhone ? "lg" : "md"}
                  type="submit"
                  disabled={!newName.trim() || newProblem !== null}
                >
                  <PlusIcon className="h-[16px] w-[16px]" />
                  Add
                </Button>
              </div>
              <textarea
                className={`${inputClass} resize-none [field-sizing:content]`}
                value={newAbout}
                maxLength={DESCRIPTION_MAX}
                rows={2}
                placeholder="Why this habit? A few words for its card (optional)"
                aria-label="Description of the new habit"
                onChange={(event) => setNewAbout(event.target.value)}
              />
              <ColorPicker
                value={newColor}
                onChange={setNewColor}
                label="Colour for the new habit"
              />
              <ScheduleEditor
                value={newSettings}
                onChange={setNewSettings}
                hasSubtasks={false}
                label="Schedule for the new habit"
              />
            </form>

            <ul className="mt-5 divide-y divide-line border-y border-line">
              {active.map((habit, index) => {
                const color = habitColor(habit.color);
                const subtasks = subtasksByHabit[habit.id] ?? [];
                const expanded = expandedId === habit.id;

                return (
                  <li key={habit.id} className="py-2.5">
                    <div className="flex items-center gap-2">
                      <ImagePicker
                        path={habit.image_path}
                        kind="habits"
                        label={habit.name}
                        color={color}
                        size={42}
                        onChange={(path) => onSetHabitImage(habit.id, path)}
                      />

                      {editingId === habit.id ? (
                        <input
                          autoFocus
                          className={inputClass}
                          value={draftName}
                          maxLength={80}
                          aria-label={`Rename ${habit.name}`}
                          onChange={(event) => setDraftName(event.target.value)}
                          onBlur={() => commitRename(habit.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") commitRename(habit.id);
                            if (event.key === "Escape") setEditingId(null);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className={`flex-1 truncate rounded-sm px-1 py-1 text-left text-[15px] text-ink transition-colors duration-150 hover:bg-sunken ${
                            isPhone ? "min-h-11" : ""
                          }`}
                          onClick={() => {
                            setEditingId(habit.id);
                            setDraftName(habit.name);
                          }}
                          aria-label={`Rename ${habit.name}`}
                        >
                          {habit.name}
                        </button>
                      )}

                      <div className="flex items-center">
                        <IconButton
                          label={`Move ${habit.name} up`}
                          disabled={index === 0}
                          onClick={() => onMove(habit.id, -1)}
                        >
                          <ArrowUpIcon className="h-[16px] w-[16px]" />
                        </IconButton>
                        <IconButton
                          label={`Move ${habit.name} down`}
                          disabled={index === active.length - 1}
                          onClick={() => onMove(habit.id, 1)}
                        >
                          <ArrowDownIcon className="h-[16px] w-[16px]" />
                        </IconButton>
                        <IconButton
                          label={`Archive ${habit.name}`}
                          onClick={() => {
                            if (expanded) setExpandedId(null);
                            if (confirmingId === habit.id) setConfirmingId(null);
                            onArchive(habit.id);
                          }}
                        >
                          <ArchiveIcon className="h-[16px] w-[16px]" />
                        </IconButton>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setExpandedId(expanded ? null : habit.id)}
                      className="mt-1 ml-5 text-[13.5px] text-muted underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline max-md:flex max-md:min-h-11 max-md:items-center"
                    >
                      {settingsSummary(habit, subtasks.length)}
                    </button>

                    {expanded && (
                      <div className="anim-fade mt-3 ml-5 space-y-4 border-l border-line pl-4">
                        <HabitSettingsPanel
                          key={habit.id}
                          habit={habit}
                          hasSubtasks={subtasks.length > 0}
                          onSave={(settings) => onUpdateSettings(habit.id, settings)}
                        />
                        <ColorPicker
                          value={habit.color}
                          onChange={(key) => onRecolor(habit.id, key)}
                          label={`Colour for ${habit.name}`}
                        />
                        {usesList(habit) && <ItemListEditor habit={habit} />}
                        {/* An amount habit records a number; subtasks would be ignored. */}
                        {habit.tracking !== "amount" && (
                          <SubtaskEditor
                            habit={habit}
                            subtasks={subtasks}
                            color={color}
                            weekly={habit.schedule === "weekly"}
                            onAdd={onAddSubtask}
                            onRename={onRenameSubtask}
                            onSetImage={onSetSubtaskImage}
                            onDelete={onDeleteSubtask}
                          />
                        )}
                        {/* One list for every workout habit, so a lift keeps one history. */}
                        {habit.tracking === "workout" && exercises.length > 0 && (
                          <section>
                            <button
                              type="button"
                              aria-expanded={showExercises}
                              onClick={() => setShowExercises((value) => !value)}
                              className={sectionToggle}
                            >
                              Exercises ({exercises.length})
                              <ChevronRightIcon
                                className={`h-[14px] w-[14px] transition-transform duration-150 ${showExercises ? "rotate-90" : ""}`}
                              />
                            </button>
                            {showExercises && (
                              <ExerciseListEditor
                                exercises={exercises}
                                usage={usage}
                                onRename={onRenameExercise}
                                onDelete={onDeleteExercise}
                              />
                            )}
                          </section>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {active.length === 0 && (
              <p className="mt-5 text-[14.5px] text-muted">
                {archived.length === 0
                  ? "No habits yet. Add your first one above."
                  : "No active habits. Add one above, or restore one below."}
              </p>
            )}

            {archived.length > 0 && (
              <section className="mt-6">
                <button
                  type="button"
                  aria-expanded={showArchived}
                  onClick={() => setShowArchived((value) => !value)}
                  className={sectionToggle}
                >
                  Archived ({archived.length})
                  <ChevronRightIcon
                    className={`h-[14px] w-[14px] transition-transform duration-150 ${showArchived ? "rotate-90" : ""}`}
                  />
                </button>
                {showArchived && (
                  <ul className="mt-2 divide-y divide-line border-y border-line">
                    {archived.map((habit) => (
                      <li key={habit.id} className="flex items-center gap-2.5 py-2.5">
                        <HabitBadge imagePath={habit.image_path} color={habit.color} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] text-ink">{habit.name}</span>
                          <span className="block text-[13px] text-muted">{lastDayLabel(habit.archived_on!)}</span>
                        </span>
                        <Button
                          size={isPhone ? "lg" : "sm"}
                          aria-label={`Restore ${habit.name}`}
                          onClick={() => {
                            // A delete still waiting for its answer must not outlive the restore.
                            if (confirmingId === habit.id) setConfirmingId(null);
                            onRestore(habit.id);
                          }}
                        >
                          Restore
                        </Button>
                        <IconButton
                          label={`Delete ${habit.name}`}
                          danger
                          onClick={() => setConfirmingId(habit.id)}
                        >
                          <TrashIcon className="h-[16px] w-[16px]" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {confirmingId && archived.some((h) => h.id === confirmingId) && (
              // Delete sits at the end of the sheet, so the question would open below the fold.
              <div
                key={confirmingId}
                ref={scrollIntoMiddle}
                className="anim-rise mt-5 rounded-sm border border-[#e8cfca] bg-[#fdf3f1] px-4 py-3.5"
              >
                <p className="text-[14.5px] text-ink">
                  Delete “{habits.find((h) => h.id === confirmingId)?.name}”? Its subtasks, entries,
                  notes, and photos go with it.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="primary"
                    size={isPhone ? "lg" : "sm"}
                    className="bg-danger hover:bg-[#82302a]"
                    onClick={() => {
                      onDelete(confirmingId);
                      setConfirmingId(null);
                    }}
                  >
                    Delete habit
                  </Button>
                  <Button
                    variant="secondary"
                    size={isPhone ? "lg" : "sm"}
                    onClick={() => setConfirmingId(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </fieldset>
        </div>

        <div
          className={
            isPhone
              ? "flex h-14 shrink-0 items-center border-t border-line bg-surface px-4"
              : "sticky bottom-0 border-t border-line bg-surface px-5 py-3.5"
          }
        >
          <Button variant="secondary" size={isPhone ? "lg" : "md"} onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SubtaskEditor({
  habit,
  subtasks,
  color,
  weekly,
  onAdd,
  onRename,
  onSetImage,
  onDelete,
}: {
  habit: Habit;
  subtasks: Subtask[];
  color: string;
  /** Weekly subtasks are each due once a week, not shares of a day. */
  weekly: boolean;
  onAdd: (habitId: string, name: string, imagePath: string | null) => void;
  onRename: (id: string, name: string) => void;
  onSetImage: (id: string, path: string | null) => void;
  onDelete: (id: string) => void;
}) {
  const isPhone = useIsPhone();
  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const commit = (id: string) => {
    const next = draft.trim();
    if (next) onRename(id, next);
    setEditingId(null);
  };

  return (
    <div className="space-y-2">
      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        Subtasks
      </p>

      {subtasks.length > 0 && (
        <ul className="space-y-1">
          {subtasks.map((subtask) => (
            <li key={subtask.id} className="flex items-center gap-1.5">
              <ImagePicker
                path={subtask.image_path}
                kind="subtasks"
                label={subtask.name}
                color={color}
                size={40}
                onChange={(path) => onSetImage(subtask.id, path)}
              />
              {editingId === subtask.id ? (
                <input
                  autoFocus
                  className={inputClass}
                  value={draft}
                  maxLength={80}
                  aria-label={`Rename ${subtask.name}`}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={() => commit(subtask.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") commit(subtask.id);
                    if (event.key === "Escape") setEditingId(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(subtask.id);
                    setDraft(subtask.name);
                  }}
                  aria-label={`Rename ${subtask.name}`}
                  className={`flex-1 truncate rounded-sm px-1 py-1 text-left text-[14.5px] text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${
                    isPhone ? "min-h-11" : ""
                  }`}
                >
                  {subtask.name}
                </button>
              )}
              <IconButton label={`Delete ${subtask.name}`} danger onClick={() => onDelete(subtask.id)}>
                <TrashIcon className="h-[15px] w-[15px]" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          onAdd(habit.id, next, image);
          setName("");
          setImage(null);
        }}
      >
        <ImagePicker
          path={image}
          kind="subtasks"
          label="the new subtask"
          color={color}
          size={40}
          onChange={setImage}
        />
        <input
          className={inputClass}
          value={name}
          maxLength={80}
          placeholder="Add a subtask"
          aria-label={`New subtask for ${habit.name}`}
          onChange={(event) => setName(event.target.value)}
        />
        <Button
          variant="secondary"
          size={isPhone ? "lg" : "sm"}
          type="submit"
          disabled={!name.trim()}
        >
          Add
        </Button>
      </form>

      <p className="text-[13px] leading-relaxed text-muted">
        {weekly
          ? subtasks.length === 0
            ? "With no subtasks, the week counts ticked days."
            : `The week is done once each of the ${subtasks.length} has a tick on some day.`
          : subtasks.length === 0
            ? "With no subtasks, a day is a single tick."
            : `Each of the ${subtasks.length} counts for ${Math.round(100 / subtasks.length)}% of the day.`}
      </p>
    </div>
  );
}

/**
 * A local copy of one habit's settings with an explicit Save: a change
 * re-scores the habit's whole history, so it shouldn't happen on every click
 * of a segmented control.
 */
function HabitSettingsPanel({
  habit,
  hasSubtasks,
  onSave,
}: {
  habit: Habit;
  hasSubtasks: boolean;
  onSave: (settings: HabitSettings) => void;
}) {
  const isPhone = useIsPhone();
  const saved = settingsOf(habit);
  const [draft, setDraft] = useState<HabitSettings>(saved);
  const next = cleanSettings(draft, hasSubtasks);
  const changed = JSON.stringify(next) !== JSON.stringify(cleanSettings(saved, hasSubtasks));
  const problem = settingsProblem(draft, hasSubtasks);

  return (
    <div className="space-y-2">
      <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        Schedule
      </p>
      <ScheduleEditor
        value={draft}
        onChange={setDraft}
        hasSubtasks={hasSubtasks}
        label={`Schedule for ${habit.name}`}
      />
      <Button
        variant="secondary"
        size={isPhone ? "lg" : "sm"}
        disabled={!changed || problem !== null}
        onClick={() => onSave(next)}
      >
        Save settings
      </Button>
    </div>
  );
}

function settingsOf(habit: Habit): HabitSettings {
  return {
    schedule: habit.schedule,
    weekdays: habit.weekdays,
    tracking: habit.tracking,
    target: habit.target,
    unit: habit.unit,
    has_list: habit.has_list,
    has_parts: habit.has_parts,
  };
}

/** "Weekly · 4 subtasks", "Mon · Wed · Fri · Tick", "Weekly · 15 questions". */
function settingsSummary(habit: Habit, subtaskCount: number): string {
  const when =
    habit.schedule === "daily"
      ? "Daily"
      : habit.schedule === "weekly"
        ? "Weekly"
        : weekdaysLabel(habit.weekdays);
  const what =
    habit.tracking === "amount"
      ? [habit.target !== null ? formatAmount(habit.target) : null, habit.unit]
          .filter(Boolean)
          .join(" ") || "Amount"
      : subtaskCount > 0
        ? `${subtaskCount} subtask${subtaskCount === 1 ? "" : "s"}`
        : habit.tracking === "workout"
          ? "Workout"
          : "Tick";
  return [when, what, usesList(habit) && "List", usesParts(habit) && "Cards"].filter(Boolean).join(" · ");
}


function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-sm transition-colors duration-150 disabled:opacity-30 md:h-8 md:w-8 ${
        danger
          ? "text-muted hover:bg-[#f7ebe8] hover:text-danger"
          : "text-muted hover:bg-sunken hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
