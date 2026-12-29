"use client";

import { useMemo, useState } from "react";
import type { Exercise, Habit, HabitEntry, Subtask } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { addDays, formatMonthDay, today } from "@/lib/dates";
import { smoothPath } from "@/lib/dayLog";
import { haptic } from "@/lib/haptics";
import { formatDelta, liftTrend, setLabel, weekChange, weekVolumes, type LiftTrend } from "@/lib/liftsOverview";
import { useSettings } from "@/lib/store/settings";
import { formatBest, formatKg, formatSessionDate, liftGroups, type LiftItem } from "@/lib/workout";

/** How far back a card's trend line reaches. */
const TREND_DAYS = 91;

type Row = { item: LiftItem; split: string; trend: LiftTrend; color: string };

/**
 * The Lifts tab's first screen: a dark summary of the week, the splits as
 * chips, and every exercise with its trend, its best and its last session.
 * The Look settings pick full cards, or short rows that open in place.
 */
export function LiftsOverview({
  habits,
  subtasksByHabit,
  entries,
  exercises,
  onOpen,
}: {
  habits: Habit[];
  subtasksByHabit: Record<string, Subtask[]>;
  entries: HabitEntry[];
  exercises: Exercise[];
  onOpen: (exerciseId: string) => void;
}) {
  const layout = useSettings((s) => s.liftsLayout);
  const todayISO = today();
  const [split, setSplit] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const weeks = useMemo(() => weekVolumes(entries, todayISO), [entries, todayISO]);
  const groups = useMemo(
    () => liftGroups(entries, exercises, habits, subtasksByHabit),
    [entries, exercises, habits, subtasksByHabit],
  );
  const rows = useMemo(() => {
    const since = addDays(todayISO, -TREND_DAYS);
    return groups.flatMap((group) =>
      group.items.map(
        (item): Row => ({
          item,
          split: group.label,
          trend: liftTrend(entries, item.exercise.id, since),
          color: habitColor(habits.find((h) => h.id === item.last.habitId)?.color),
        }),
      ),
    );
  }, [entries, groups, habits, todayISO]);

  if (rows.length === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <p className="rounded-md border border-dashed border-line-strong px-5 py-10 text-center text-[15px] text-muted">
          No lifts logged yet. Tick a split on a workout habit, then log its exercises in the
          entry.
        </p>
      </div>
    );
  }

  const splits = [...new Set(groups.map((group) => group.label))];
  const shown = split === null || !splits.includes(split) ? rows : rows.filter((row) => row.split === split);
  const accent = rows[0].color;

  return (
    <div className="soft mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-8">
      <WeekSummary weeks={weeks} color={accent} />

      {splits.length > 1 && (
        <div role="group" aria-label="Split" className="quiet-scroll -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-3 pt-4">
          {[null, ...splits].map((key) => (
            <button
              key={key ?? "all"}
              type="button"
              aria-pressed={split === key}
              onClick={() => setSplit(key)}
              className={`h-9 shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold transition-colors duration-150 ${
                split === key
                  ? "bg-ink text-page"
                  : "border border-line bg-surface text-ink-soft hover:bg-sunken"
              }`}
            >
              {key ?? "All"}
            </button>
          ))}
        </div>
      )}

      {layout === "cards" ? (
        <ul className={`grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 ${splits.length > 1 ? "" : "pt-4"}`}>
          {shown.map((row) => (
            <li key={row.item.exercise.id}>
              <button
                type="button"
                onClick={() => onOpen(row.item.exercise.id)}
                data-lift-card
                className="h-full w-full rounded-[18px] border border-line bg-surface p-3.5 text-left transition-colors duration-150 hover:border-line-strong active:bg-sunken"
              >
                <span className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <Pills row={row} />
                    <span className="mt-1.5 block truncate text-[17px] font-extrabold tracking-[-0.02em] text-ink">
                      {row.item.exercise.name}
                    </span>
                    <span className="tabular block text-[12.5px] font-medium text-muted">
                      Best {formatBest(row.item.best)} · {formatSessionDate(row.item.last.date, todayISO)}
                    </span>
                  </span>
                  <Spark tops={row.trend.tops} color={row.color} width={104} height={44} />
                </span>
                <Sets row={row} className="mt-2.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={`overflow-hidden rounded-[18px] border border-line bg-surface ${splits.length > 1 ? "" : "mt-4"}`}>
          {shown.map((row) => {
            const id = row.item.exercise.id;
            const open = openId === id;
            const delta = formatDelta(row.trend);
            return (
              <li key={id} className={`border-line [&+li]:border-t ${open ? "bg-accent-tint" : ""}`}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => {
                    haptic("open");
                    setOpenId(open ? null : id);
                  }}
                  data-lift-row
                  className="flex min-h-[58px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink">{row.item.exercise.name}</span>
                    <span className="tabular block truncate text-[12.5px] font-medium text-muted">
                      {row.split} · best {formatBest(row.item.best)}
                    </span>
                  </span>
                  <Spark tops={row.trend.tops} color={row.color} width={66} height={28} />
                  <span
                    className={`tabular w-[58px] shrink-0 text-right text-[12.5px] font-bold ${
                      delta ? (row.trend.delta > 0 ? "text-[#16a34a]" : "text-[#dc2626]") : "text-muted"
                    }`}
                  >
                    {delta ?? "–"}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`text-[17px] text-muted transition-transform duration-150 ${open ? "rotate-90" : ""}`}
                  >
                    ›
                  </span>
                </button>
                {open && (
                  <div className="anim-rise px-3.5 pb-3.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                      Last session · {formatMonthDay(row.item.last.date)}
                    </p>
                    <Sets row={row} onTint className="mt-1.5" />
                    <p className="mt-3 text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                      Top set, last 3 months
                    </p>
                    <div className="mt-1.5">
                      <Spark tops={row.trend.tops} color={row.color} width={300} height={60} wide />
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpen(id)}
                      className="mt-1 flex h-9 items-center text-[13.5px] font-bold text-accent-strong"
                    >
                      Full history ›
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The dark card on top: this week's volume and sessions, and six weeks of volume as bars. */
function WeekSummary({ weeks, color }: { weeks: ReturnType<typeof weekVolumes>; color: string }) {
  const now = weeks[weeks.length - 1];
  const change = weekChange(weeks);
  const max = Math.max(1, ...weeks.map((week) => week.volume));
  return (
    <section
      aria-label="This week"
      data-lift-summary
      className="rounded-[22px] bg-[linear-gradient(135deg,#2a2522,#1f1c19)] p-4 text-white"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-white/60">Volume this week</p>
          <p className="tabular text-[27px] font-extrabold leading-tight tracking-[-0.03em]">
            {formatKg(Math.round(now.volume))} kg
          </p>
          {change !== null && (
            <p className={`tabular text-[12.5px] font-bold ${change >= 0 ? "text-[#4ade80]" : "text-[#fca5a5]"}`}>
              {change >= 0 ? "▲" : "▼"} {Math.abs(change)}% vs last week
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="tabular text-[27px] font-extrabold leading-tight tracking-[-0.03em]">{now.sessions}</p>
          <p className="text-[12.5px] font-medium text-white/60">{now.sessions === 1 ? "session" : "sessions"}</p>
        </div>
      </div>
      <div className="mt-3.5 flex h-[54px] items-end gap-1.5" aria-hidden="true">
        {weeks.map((week, i) => (
          <span
            key={week.week}
            className="flex-1 rounded-[6px_6px_3px_3px]"
            style={{
              height: `${Math.max(4, (week.volume / max) * 100)}%`,
              background: i === weeks.length - 1 ? color : `color-mix(in srgb, ${color} 32%, #fff)`,
              opacity: week.volume > 0 ? 1 : 0.25,
            }}
          />
        ))}
      </div>
    </section>
  );
}

function Pills({ row }: { row: Row }) {
  const delta = formatDelta(row.trend);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span
        className="rounded-full px-2 py-[3px] text-[11px] font-bold"
        style={{
          background: `color-mix(in srgb, ${row.color} 16%, var(--color-surface))`,
          color: `color-mix(in srgb, ${row.color} 72%, var(--color-ink))`,
        }}
      >
        {row.split}
      </span>
      {delta && (
        <span
          className={`tabular rounded-full px-2 py-[3px] text-[11px] font-bold ${
            row.trend.delta > 0 ? "bg-[#16a34a]/15 text-[#16a34a]" : "bg-[#dc2626]/15 text-[#dc2626]"
          }`}
        >
          {delta}
        </span>
      )}
    </span>
  );
}

/** The sets of the exercise's last session, one chip each. */
function Sets({ row, className, onTint = false }: { row: Row; className: string; onTint?: boolean }) {
  return (
    <span className={`flex flex-wrap gap-[5px] ${className}`}>
      {row.item.last.sets.map((set, i) => (
        <span
          key={i}
          className={`tabular rounded-[8px] px-2 py-[3px] text-[12px] font-semibold text-ink ${
            onTint ? "bg-surface" : "bg-sunken"
          }`}
        >
          {setLabel(set)}
        </span>
      ))}
    </span>
  );
}

/** A trend line with no axis: the top set of each session, oldest at the left. */
function Spark({
  tops,
  color,
  width,
  height,
  wide = false,
}: {
  tops: number[];
  color: string;
  width: number;
  height: number;
  wide?: boolean;
}) {
  const low = Math.min(...tops);
  const span = Math.max(...tops) - low;
  // One session is a level line, so the card still has its mark.
  const values = tops.length === 1 ? [tops[0], tops[0]] : tops;
  const points = values.map((top, i): [number, number] => [
    4 + (i / Math.max(values.length - 1, 1)) * (width - 8),
    span === 0 ? height / 2 : height - 5 - ((top - low) / span) * (height - 10),
  ]);
  const last = points[points.length - 1];
  if (!last) return <span style={{ width, height }} className={wide ? "block w-full" : "shrink-0"} />;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={wide ? "block h-[60px] w-full" : "shrink-0"}
      style={wide ? undefined : { width, height }}
      aria-hidden="true"
    >
      <path d={smoothPath(points)} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill={color} />
    </svg>
  );
}
