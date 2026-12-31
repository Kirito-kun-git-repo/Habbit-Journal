"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import { QuickAmount, QuickChip, amountUnit } from "@/components/entries/QuickControls";
import { HabitBadge } from "@/components/habits/HabitBadge";
import { useHabitItems } from "@/components/items/ItemsContext";
import { QuickItems } from "@/components/items/QuickItems";
import { ChevronRightIcon, CloseIcon, ExpandIcon, PencilIcon } from "@/components/ui/icons";
import { Lightbox } from "@/components/ui/Lightbox";
import { Modal } from "@/components/ui/Modal";
import type { Exercise, Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { formatLongDate, type ISODate } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { PartList } from "@/components/entries/PartList";
import { dayCover, usesList } from "@/lib/items";
import { partWord, usesParts } from "@/lib/parts";
import { TALL_RATIO, peekPictures, peekSummary, peekWorkout, pictureIndex, type PeekGroup } from "@/lib/peek";
import type { QuickChange } from "@/lib/quick";
import { formatKg } from "@/lib/workout";

// Height over width of each picture seen this session, so a day opened again
// takes its shape at once.
const ratios = new Map<string, number>();
/** Until a picture has loaded: a phone photo held upright. */
const GUESS_RATIO = 16 / 9;

/** As long as the way out in globals.css (.anim-pop-out). */
const LEAVE_MS = 170;

const iconButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition duration-150 active:scale-90";

/**
 * A tap on a phone Grid cell: the day in the middle of the screen. A day with
 * a photo is the photo first, with what was logged on a glass panel over it
 * (a tall photo) or under it (a wide one). The panel folds to one line, so
 * the whole photo shows. A day with no photo is a plain card. Either way the
 * quick controls save as they change, and the full entry is one button away.
 * The card grows out of the tapped cell and goes back to it.
 */
export function CellDialog({
  habit,
  date,
  entry,
  subtasks,
  exercises,
  origin,
  picture,
  onQuick,
  onOpen,
  onClose,
}: {
  habit: Habit;
  date: ISODate;
  entry: HabitEntry | undefined;
  subtasks: Subtask[];
  exercises: Exercise[];
  /** The middle of the tapped cell, in viewport pixels. */
  origin?: { x: number; y: number };
  /** The photo that was tapped, where the tap was on one: the card opens on it. */
  picture?: string;
  onQuick: (habit: Habit, date: ISODate, change: QuickChange) => void;
  onOpen: (habitId: string, date: ISODate) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const flushAmount = useRef<(() => void) | null>(null);
  const items = useHabitItems(habit.id);
  const color = habitColor(habit.color);
  const pictures = peekPictures(entry, dayCover(habit, entry, items));
  const longDate = formatLongDate(date);

  const [index, setIndex] = useState(() => pictureIndex(pictures, picture));
  const shown = Math.min(index, pictures.length - 1);
  const [folded, setFolded] = useState(false);
  const [, redraw] = useState(0);
  const first = pictures[0];
  const ratio = first ? ratios.get(first) : undefined;
  const tall = (ratio ?? GUESS_RATIO) >= TALL_RATIO;

  // Escape and the backdrop close the full-size photo first, then the dialog.
  const [zoomed, setZoomed] = useState<string | null>(null);
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;
  const closeZoom = useCallback(() => setZoomed(null), []);

  // The way out plays first; the grid takes the dialog away when it is over.
  const [closing, setClosing] = useState(false);
  const leaveTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  const leave = useCallback(
    (then?: () => void) => {
      if (leaveTimer.current) return;
      setClosing(true);
      leaveTimer.current = window.setTimeout(() => {
        onClose();
        then?.();
      }, LEAVE_MS);
    },
    [onClose],
  );
  const close = useCallback(() => {
    if (zoomedRef.current) setZoomed(null);
    else leave();
  }, [leave]);
  const dismiss = () => leave();

  const openEntry = () => {
    // Save a pending amount first, so the entry opens with it.
    flushAmount.current?.();
    leave(() => onOpen(habit.id, date));
  };

  const toggleFold = () => {
    haptic("open");
    setFolded((value) => !value);
  };

  const note = entry?.note?.trim() ?? "";
  const workout = peekWorkout(entry, subtasks, exercises);
  // One split with sets, and its chip is the only one ticked: the chip already names it.
  const ticked = subtasks.filter((subtask) => entry?.completed_subtasks.includes(subtask.id));
  const chipNamesIt = workout.length === 1 && ticked.length === 1 && ticked[0].name === workout[0].label;
  const summary = peekSummary(habit, entry, subtasks, items, exercises);

  const cards = usesParts(habit);
  const controls = cards ? (
    <div>
      {/* The photos are above, in the dialog's own gallery. */}
      <PartList parts={entry?.parts ?? []} unit={habit.unit} color={color} photos="none" clamp />
      <button
        type="button"
        onClick={() => leave(() => onOpen(habit.id, date))}
        data-part-add
        className={`flex min-h-11 w-full items-center justify-center rounded-full border-[1.5px] border-dashed border-line-strong bg-sunken px-4 text-[14px] font-bold text-ink transition-colors duration-150 hover:border-ink ${
          (entry?.parts.length ?? 0) > 0 ? "mt-3" : ""
        }`}
      >
        + Add a {partWord(habit.unit)}
      </button>
    </div>
  ) : usesList(habit) ? (
    <QuickItems habit={habit} date={date} entry={entry} onQuick={onQuick} onBeforeChoose={onClose} />
  ) : habit.tracking === "amount" ? (
    <QuickAmount
      habit={habit}
      date={date}
      entry={entry}
      unit={amountUnit(habit)}
      onQuick={onQuick}
      flushRef={flushAmount}
    />
  ) : subtasks.length > 0 ? (
    <div className="flex flex-wrap gap-2">
      {subtasks.map((subtask) => (
        <QuickChip
          key={subtask.id}
          label={subtask.name}
          done={entry?.completed_subtasks.includes(subtask.id) ?? false}
          color={color}
          onToggle={() => onQuick(habit, date, { kind: "subtask", id: subtask.id })}
        />
      ))}
    </div>
  ) : (
    <QuickChip
      label="Done"
      done={entry?.completed ?? false}
      color={color}
      onToggle={() => onQuick(habit, date, { kind: "toggle" })}
    />
  );

  const details = (
    <>
      {controls}
      {workout.length > 0 && <Workout groups={workout} color={color} labels={!chipNamesIt} />}
      {note && (
        <section>
          <Label>Note</Label>
          <NoteMarkdown text={note} className="mt-1 text-[14px] leading-[1.55] text-ink-soft" />
        </section>
      )}
    </>
  );

  const editButton = (
    <button
      type="button"
      onClick={openEntry}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-page transition duration-150 hover:opacity-90 active:scale-[0.97]"
    >
      <PencilIcon className="h-[17px] w-[17px]" />
      {entry ? "Edit entry" : "Open entry"}
    </button>
  );

  const title = (
    <div className="min-w-0 flex-1">
      <h2 id={titleId} className="truncate text-[16px] font-semibold leading-tight tracking-[-0.01em]">
        {habit.name}
      </h2>
      <p className="truncate text-[13.5px] leading-snug text-muted">{longDate}</p>
    </div>
  );

  // --- no photo: a plain card ------------------------------------------------
  if (pictures.length === 0) {
    return (
      <Modal open onClose={close} labelledBy={titleId} variant="center" origin={origin} closing={closing}>
        <div className="soft flex items-center gap-3 pb-2 pl-5 pr-2.5 pt-3 text-ink">
          <HabitBadge imagePath={habit.image_path} color={habit.color} size={30} label={habit.name} />
          {title}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close"
            data-autofocus
            className={`${iconButton} text-muted hover:bg-sunken hover:text-ink`}
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="soft quiet-scroll min-h-0 space-y-4 overflow-y-auto px-5 pb-4 pt-1.5">{details}</div>
        <div className="px-5 pb-5 pt-1">{editButton}</div>
      </Modal>
    );
  }

  // --- a photo: the photo first ------------------------------------------------
  const onSize = (width: number, height: number) => {
    if (!first || !width || ratios.has(first)) return;
    ratios.set(first, height / width);
    redraw((n) => n + 1);
  };

  const header = (
    <div
      className={`relative z-[2] flex items-center gap-3 pb-2 pl-4 pr-2 pt-2.5 ${
        // Over the photo: a shade behind the words, so they read on a bright sky.
        tall ? "bg-gradient-to-b from-[rgba(12,10,8,0.74)] to-transparent pb-10" : ""
      }`}
    >
      <HabitBadge imagePath={habit.image_path} color={habit.color} size={30} label={habit.name} />
      {title}
      {pictures.length > 1 && (
        <span className="tabular rounded-full bg-white/15 px-2 py-[3px] text-[12px] font-medium leading-none">
          {shown + 1}/{pictures.length}
        </span>
      )}
      <button
        type="button"
        onClick={() => setZoomed(pictures[shown])}
        aria-label="Show the photo full screen"
        className={`${iconButton} -mr-2 hover:bg-white/15`}
      >
        <ExpandIcon className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Close"
        data-autofocus
        className={`${iconButton} hover:bg-white/15`}
      >
        <CloseIcon className="h-5 w-5" />
      </button>
    </div>
  );

  const strip = (
    <Pictures
      paths={pictures}
      alt={`${habit.name} on ${longDate}`}
      fit={tall ? "cover" : "contain"}
      start={pictureIndex(pictures, picture)}
      onIndex={setIndex}
      onSize={onSize}
      // A tall photo is under the panel: a tap moves the panel away. A wide one is in the clear.
      onTap={tall ? toggleFold : () => setZoomed(pictures[shown])}
      tapLabel={tall ? (folded ? "Show the details" : "Hide the details") : "Show the photo full screen"}
    />
  );

  const panel = (
    <>
      <div className="no-scrollbar min-h-0 space-y-4 overflow-y-auto px-4 pb-3">{details}</div>
      <div className="px-4 pb-4 pt-1">{editButton}</div>
    </>
  );

  return (
    <>
      <Modal open onClose={close} labelledBy={titleId} variant="center" origin={origin} closing={closing}>
        {tall ? (
          <div
            className="soft peek-dark relative min-h-[min(560px,calc(100dvh-24px))] w-full shrink"
            // The card takes the photo's shape, so the photo is whole; a screen too short for that cuts it.
            style={{ aspectRatio: `1 / ${ratio ?? GUESS_RATIO}` }}
          >
            <div className="absolute inset-0">{strip}</div>
            {header}
            <div className="anim-settle peek-glass absolute inset-x-2.5 bottom-2.5 z-[2] flex max-h-[54%] flex-col overflow-hidden rounded-[20px] border border-white/10">
              <button
                type="button"
                onClick={toggleFold}
                aria-expanded={!folded}
                className="flex min-h-12 w-full shrink-0 items-center gap-2 py-2 pl-4 pr-3 text-left"
              >
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{summary}</span>
                <ChevronRightIcon
                  className={`h-[18px] w-[18px] shrink-0 text-muted transition-transform duration-200 ${
                    folded ? "-rotate-90" : "rotate-90"
                  }`}
                />
              </button>
              {/* A row that goes from its full height to none, so the fold is a movement and not a jump. */}
              <div
                className={`grid min-h-0 transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  folded ? "grid-rows-[0fr]" : "grid-rows-[1fr]"
                }`}
              >
                <div
                  inert={folded}
                  className={`flex min-h-0 flex-col overflow-hidden transition-opacity duration-200 ${
                    folded ? "opacity-0" : "opacity-100"
                  }`}
                >
                  {panel}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="soft peek-dark relative flex min-h-0 w-full flex-col">
            {/* The same photo, blurred, in place of flat black around a wide picture. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <EntryPhoto
                path={pictures[shown]}
                alt=""
                fallback={null}
                className="h-full w-full scale-125 opacity-55 blur-2xl"
              />
            </div>
            {header}
            <div className="relative mx-2.5 shrink-0 overflow-hidden rounded-[16px]">
              <div className="max-h-[46dvh] w-full" style={{ aspectRatio: `1 / ${Math.max(ratio ?? 1, 0.3)}` }}>
                {strip}
              </div>
            </div>
            <div className="anim-settle peek-glass relative m-2.5 flex min-h-0 flex-col overflow-hidden rounded-[20px] border border-white/10 pt-4">
              {panel}
            </div>
          </div>
        )}
      </Modal>
      {/* Beside the dialog, not inside it: the glass panel would become the box a fixed layer fills. */}
      <Lightbox path={zoomed} caption={`${habit.name} · ${longDate}`} onClose={closeZoom} />
    </>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{children}</p>;
}

/** The day's exercises as they were logged, every set written out. */
function Workout({ groups, color, labels }: { groups: PeekGroup[]; color: string; labels: boolean }) {
  return (
    <section className="space-y-3.5">
      {groups.map((group) => (
        <div key={group.label ?? "workout"}>
          {labels && group.label && (
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              <span className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
              {group.label}
            </p>
          )}
          <ul className="space-y-3">
            {group.exercises.map((exercise, at) => (
              <li key={at}>
                <p className="flex items-baseline justify-between gap-3 text-[14.5px] font-semibold leading-snug">
                  <span className="min-w-0 truncate">{exercise.name}</span>
                  <span className="tabular shrink-0 text-[12.5px] font-normal text-muted">
                    {exercise.sets.length === 0
                      ? "no sets"
                      : `${exercise.sets.length} ${exercise.sets.length === 1 ? "set" : "sets"}`}
                  </span>
                </p>
                {exercise.sets.length > 0 && (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {exercise.sets.map((set, n) => (
                      <li key={n} className="tabular rounded-[9px] bg-sunken px-2 py-[3px] text-[13px] text-ink-soft">
                        <b className="font-semibold text-ink">{set.weight === null ? "BW" : formatKg(set.weight)}</b>
                        {set.weight === null ? " × " : " kg × "}
                        <b className="font-semibold text-ink">{set.reps}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * The day's pictures, one to a page: a sideways strip that snaps. Each page is
 * a button, so a tap on the photo does something.
 */
function Pictures({
  paths,
  alt,
  fit,
  start,
  onIndex,
  onSize,
  onTap,
  tapLabel,
}: {
  paths: string[];
  alt: string;
  fit: "cover" | "contain";
  /** The page the strip opens on. */
  start: number;
  onIndex: (index: number) => void;
  /** The first picture's own size: the dialog takes its shape from it. */
  onSize: (width: number, height: number) => void;
  onTap: () => void;
  tapLabel: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Before the first paint, so the card never shows the wrong photo.
  useLayoutEffect(() => {
    const el = strip.current;
    if (el && start > 0) el.scrollLeft = start * el.clientWidth;
    // Only where the card opens: after that the strip is the reader's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={strip}
      className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
      onScroll={(event) => {
        const strip = event.currentTarget;
        if (strip.clientWidth > 0) onIndex(Math.round(strip.scrollLeft / strip.clientWidth));
      }}
    >
      {paths.map((path, at) => (
        <button
          key={path}
          type="button"
          onClick={onTap}
          aria-label={tapLabel}
          className="h-full w-full shrink-0 snap-center"
        >
          <EntryPhoto
            path={path}
            alt={paths.length > 1 ? `${alt}, photo ${at + 1} of ${paths.length}` : alt}
            fit={fit}
            onSize={at === 0 ? onSize : undefined}
            className="h-full w-full"
          />
        </button>
      ))}
    </div>
  );
}
