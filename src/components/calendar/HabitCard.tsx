"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { CloseIcon } from "@/components/ui/icons";
import { Lightbox } from "@/components/ui/Lightbox";
import { Modal } from "@/components/ui/Modal";
import { DESCRIPTION_MAX, type Habit, type HabitEntry, type Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { dayOfMonth, fromISODate, type ISODate } from "@/lib/dates";
import { habitStats } from "@/lib/habitCard";
import { haptic } from "@/lib/haptics";
import { habitSubtitle } from "@/lib/schedule";
import { inkOn } from "@/lib/todayTiles";

const LEAVE_MS = 170;
const SAVE_DELAY_MS = 800;
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const LABEL = "mb-[7px] text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55";
const GLASS = "rounded-[16px] border border-white/10 bg-white/[0.12] backdrop-blur-md";

function longDate(iso: ISODate): string {
  return fromISODate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** "Every day", "Mon · Wed", "4 a week": how often the habit is due, in a few words. */
function rhythm(habit: Habit, subtaskCount: number): string {
  if (habit.schedule === "weekly") {
    if (habit.tracking !== "amount" && subtaskCount > 0) return `${subtaskCount} splits a week`;
    return [habit.target ?? 1, habit.tracking === "amount" ? habit.unit : "times", "a week"].filter(Boolean).join(" ");
  }
  return habitSubtitle(habit, null) ?? "Every day";
}

/**
 * A habit's own card, from a tap on its name in the phone's Grid: the picture,
 * since when, how consistent, the last three weeks and the description. The
 * whole card takes the habit's colour. The description saves by itself.
 */
export function HabitCard({
  habit,
  entries,
  subtasks,
  todayISO,
  origin,
  onDescribe,
  onLog,
  onManage,
  onClose,
}: {
  habit: Habit;
  entries: Record<ISODate, HabitEntry> | undefined;
  subtasks: Subtask[];
  todayISO: ISODate;
  /** The middle of the name cell, so the card grows out of it. */
  origin?: { x: number; y: number };
  onDescribe: (id: string, description: string | null) => void;
  /** Opens today's entry. */
  onLog: () => void;
  /** Opens Manage habits. */
  onManage: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const color = habitColor(habit.color);
  // The habit's colour, lifted toward white so it reads on the dark card.
  const bright = `color-mix(in srgb, ${color} 58%, #fff)`;
  const stats = useMemo(() => habitStats(habit, entries, subtasks, todayISO), [habit, entries, subtasks, todayISO]);

  // --- the description saves by itself: after a pause, and on the way out ---
  const [about, setAbout] = useState(habit.description ?? "");
  const aboutRef = useRef(about);
  aboutRef.current = about;
  const describeRef = useRef(onDescribe);
  describeRef.current = onDescribe;
  const save = useCallback(() => describeRef.current(habit.id, aboutRef.current), [habit.id]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = window.setTimeout(save, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [about, save]);
  useEffect(() => save, [save]);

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
  // Escape and the backdrop close the full-size photo first, then the card.
  const [zoomed, setZoomed] = useState(false);
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;
  const close = useCallback(() => {
    if (zoomedRef.current) setZoomed(false);
    else leave();
  }, [leave]);

  const streakWord = `${stats.unit}${stats.streak === 1 ? "" : "s"}`;
  const tiles = [
    {
      value: stats.percent === null ? "–" : `${stats.percent}%`,
      label: stats.unit === "week" ? "of each week, on average" : "of days since the first",
    },
    { value: `${stats.streak} ${streakWord}`, label: `streak now (best ${stats.best})` },
    { value: String(stats.total), label: stats.total === 1 ? "day logged" : "days logged" },
  ];

  return (
    <>
    <Modal open onClose={close} labelledBy={titleId} variant="center" origin={origin} closing={closing}>
      <div
        className="soft no-scrollbar relative isolate max-h-[calc(100dvh-24px)] w-full overflow-y-auto rounded-[26px] bg-[#1f1c19] text-white"
        style={{ boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 75%, transparent)` }}
      >
        {/* The backdrop: the picture out of focus, or the colour itself. */}
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden="true">
          {habit.image_path ? (
            <EntryPhoto
              path={habit.image_path}
              alt=""
              size="thumb"
              className="h-full w-full scale-[1.35] opacity-55 blur-[28px] saturate-[1.25]"
              fallback={<span />}
            />
          ) : (
            <span
              className="absolute inset-0"
              style={{ background: `radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, ${color} 55%, transparent), transparent 75%)` }}
            />
          )}
          <span
            className="absolute inset-0"
            style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${color} 14%, transparent), rgba(20,17,15,0.35))` }}
          />
        </div>

        <button
          type="button"
          onClick={() => leave()}
          aria-label="Close"
          data-autofocus
          className="absolute right-[22px] top-[22px] z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition active:scale-90"
        >
          <CloseIcon className="h-[18px] w-[18px]" />
        </button>

        <div
          className="relative mx-3 mt-3 flex h-[214px] items-end overflow-hidden rounded-[18px]"
          style={habit.image_path ? undefined : { backgroundColor: color }}
        >
          {habit.image_path ? (
            <>
              <EntryPhoto path={habit.image_path} alt="" className="absolute inset-0 h-full w-full" fallback={<span />} />
              <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(15,12,10,0.82))]" />
              {/* The whole photo is the button: a tap shows it full size, as on a day's card. */}
              <button
                type="button"
                onClick={() => {
                  haptic("open");
                  setZoomed(true);
                }}
                aria-label={`Open the photo of ${habit.name}`}
                data-card-photo
                className="absolute inset-0 cursor-zoom-in"
              />
            </>
          ) : (
            <span
              className="absolute -right-2 -top-10 text-[190px] font-extrabold leading-none"
              style={{ color: `color-mix(in srgb, ${inkOn(color)} 16%, transparent)` }}
              aria-hidden="true"
            >
              {habit.name.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div className="pointer-events-none relative min-w-0 px-4 pb-[13px]" style={habit.image_path ? undefined : { color: inkOn(color) }}>
            <h2 id={titleId} className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em]">
              {habit.name}
            </h2>
            <p className="mt-[3px] text-[13.5px] opacity-80">
              {rhythm(habit, subtasks.length)} · started {longDate(stats.since)}
            </p>
          </div>
        </div>

        <div className="anim-settle grid gap-3.5 p-4">
          <div className="grid grid-cols-3 gap-2">
            {tiles.map((tile) => (
              <div key={tile.label} className={`${GLASS} px-2.5 pb-[9px] pt-2.5`}>
                <p className="tabular text-[20px] font-extrabold leading-[1.15] tracking-[-0.02em]" style={{ color: bright }}>
                  {tile.value}
                </p>
                <p className="text-[11.5px] font-medium leading-snug text-white/65">{tile.label}</p>
              </div>
            ))}
          </div>

          <div>
            <p className={LABEL}>Last 3 weeks</p>
            <div className="mb-[5px] grid grid-cols-7 gap-[5px] text-center text-[10px] font-semibold text-white/50" aria-hidden="true">
              {WEEKDAYS.map((day, index) => (
                <span key={index}>{day}</span>
              ))}
            </div>
            <ul className="grid grid-cols-7 gap-[5px]">
              {stats.days.map((day) => (
                <li
                  key={day.date}
                  aria-label={`${longDate(day.date)}: ${day.state === "done" ? "done" : day.state === "none" ? "not done" : "not counted"}`}
                  className={`tabular flex aspect-square items-center justify-center rounded-[8px] text-[10.5px] font-semibold ${
                    day.state === "out" ? "opacity-35" : ""
                  }`}
                  style={{
                    backgroundColor: day.state === "done" ? color : "rgba(255,255,255,0.1)",
                    color: day.state === "done" ? inkOn(color) : "rgba(255,255,255,0.58)",
                    boxShadow: day.today ? "inset 0 0 0 2px #fff" : undefined,
                  }}
                >
                  {dayOfMonth(day.date)}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label htmlFor={`${titleId}-about`} className={`block ${LABEL}`}>
              Why you started
            </label>
            <textarea
              id={`${titleId}-about`}
              value={about}
              maxLength={DESCRIPTION_MAX}
              rows={about ? 3 : 2}
              placeholder="A few words: what this habit is, and why you started it."
              onChange={(event) => setAbout(event.target.value)}
              onBlur={save}
              className="block w-full resize-none bg-transparent py-0.5 pl-[11px] pr-1 text-[14px] leading-[1.5] text-white/85 outline-none placeholder:text-white/45 [field-sizing:content]"
              style={{ borderLeft: `3px solid ${color}`, borderRadius: 0, outline: "none" }}
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => leave(onManage)}
              className="h-[46px] flex-1 rounded-full bg-white/[0.14] text-[14.5px] font-semibold transition active:scale-[0.97]"
            >
              Edit habit
            </button>
            <button
              type="button"
              onClick={() => {
                haptic("open");
                leave(onLog);
              }}
              className="h-[46px] flex-1 rounded-full text-[14.5px] font-semibold transition active:scale-[0.97]"
              style={{ backgroundColor: color, color: inkOn(color) }}
            >
              Log today
            </button>
          </div>
        </div>
      </div>
    </Modal>
      {/* Beside the card, not inside it: the card would become the box a fixed layer fills. */}
      <Lightbox path={zoomed ? habit.image_path : null} caption={habit.name} onClose={() => setZoomed(false)} />
    </>
  );
}
