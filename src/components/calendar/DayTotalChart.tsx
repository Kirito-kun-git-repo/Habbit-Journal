"use client";

import { dayOfMonth, type ISODate } from "@/lib/dates";
import { blockUnit, smoothPath, type DayLog } from "@/lib/dayLog";
import type { ChartStyle } from "@/lib/store/settings";

export const DEFAULT_CHART_HEIGHT = 172;
export const MIN_CHART_HEIGHT = 96;
export const MAX_CHART_HEIGHT = 460;

/** Comparison window for the direction arrow, in days. */
const WINDOW = 7;

/**
 * Direction of travel: this week's average against the week before it.
 * Only the sign is shown — the blocks already say how much by.
 */
export function consistencyTrend(values: number[]) {
  if (values.length < 2) return { delta: 0, recent: 0 };
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const recent = mean(values.slice(-WINDOW));
  const prior = values.slice(-WINDOW * 2, -WINDOW);
  if (prior.length === 0) return { delta: 0, recent };
  return { delta: Math.round((recent - mean(prior)) * 100), recent };
}

/** Room under the lowest block, and above the tallest stack for the line's dot. */
const PAD_BOTTOM = 6;
const PAD_TOP = 8;
/** The line of the count above a stack, in the "bands" style. */
const COUNT_LABEL = 14;
const DOT = 7;

/**
 * One stack per day: a block for each habit logged that day, in the habit's
 * colour, with a trend line of how many were logged. Weekly habits count on
 * the days they were logged, like the rest. A block is one habit, so a day
 * reads without an axis; blocks get thinner as habits are added and the chart
 * keeps its height.
 *
 * "overlay" draws the line across the tops of the stacks, with an outline for
 * each habit not logged. "bands" draws the line in its own band over the
 * stacks.
 */
export function DayTotalChart({
  days,
  logs,
  todayISO,
  height,
  style,
}: {
  days: ISODate[];
  logs: Record<string, DayLog>;
  todayISO: ISODate;
  height: number;
  style: ChartStyle;
}) {
  const bands = style === "bands";
  const rows = Math.max(1, ...days.map((date) => logs[date]?.of ?? 0));
  const lineBand = bands ? Math.round(Math.min(64, Math.max(30, height * 0.34))) : 0;
  const space = height - lineBand - PAD_BOTTOM - (bands ? COUNT_LABEL : PAD_TOP);
  const { unit, gap } = blockUnit(space, rows);
  const block = unit - gap;
  /** The top of a stack of `count` blocks, in px from the chart's bottom edge. */
  const stackTop = (count: number) => PAD_BOTTOM + Math.max(0, count * unit - gap);
  /** Where the line passes a day, in px from the top of its drawing. */
  const lineY = (date: ISODate) => {
    const { blocks = [], of = 0 } = logs[date] ?? {};
    if (!bands) return height - stackTop(blocks.length);
    return 6 + (1 - (of > 0 ? blocks.length / of : 0)) * (lineBand - 12);
  };

  const past = days.filter((date) => date <= todayISO);
  const points = past.map((date, i): [number, number] => [i + 0.5, lineY(date)]);
  const path = smoothPath(points);
  const lineHeight = bands ? lineBand : height;

  return (
    <div className="relative" style={{ height }}>
      <div
        className="absolute inset-0 grid"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {days.map((date) => {
          const { blocks = [], of = 0 } = logs[date] ?? {};
          const future = date > todayISO;
          return (
            <div
              key={date}
              data-chart-day={date}
              data-logged={blocks.length}
              className={`relative h-full ${
                date === todayISO
                  ? "bg-accent-tint shadow-[inset_1px_0_0_var(--color-accent),inset_-1px_0_0_var(--color-accent)]"
                  : ""
              }`}
              title={
                of === 0
                  ? `${dayOfMonth(date)}: no habits`
                  : `${dayOfMonth(date)}: ${blocks.length} of ${of} habits logged`
              }
            >
              <div
                className="absolute inset-x-[14%] flex flex-col-reverse"
                style={{ bottom: PAD_BOTTOM, gap, opacity: future ? 0.5 : 1 }}
              >
                {blocks.map((b) => (
                  <span
                    key={b.habitId}
                    className="block w-full shrink-0"
                    style={{
                      height: block,
                      borderRadius: Math.min(5, block / 2),
                      // A part-done day fills its block from the left.
                      background:
                        b.fraction >= 1
                          ? b.color
                          : `linear-gradient(90deg, ${b.color} ${b.fraction * 100}%, color-mix(in srgb, ${b.color} 28%, var(--color-surface)) ${b.fraction * 100}%)`,
                    }}
                  />
                ))}
                {/* An outline for each habit not logged. A day still to come has none. */}
                {!bands &&
                  !future &&
                  Array.from({ length: Math.max(0, of - blocks.length) }, (_, i) => (
                    <span
                      key={i}
                      className="block w-full shrink-0 shadow-[inset_0_0_0_1px_var(--color-line)]"
                      style={{ height: block, borderRadius: Math.min(5, block / 2) }}
                    />
                  ))}
              </div>

              {bands && blocks.length > 0 && (
                <span
                  className={`tabular pointer-events-none absolute inset-x-0 text-center text-[10.5px] font-bold leading-none ${
                    date === todayISO ? "text-accent-strong" : "text-muted"
                  }`}
                  style={{ bottom: stackTop(blocks.length) + 3 }}
                >
                  {blocks.length}
                </span>
              )}

              {!future && of > 0 && (
                <span
                  className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full border-[1.5px] border-ink"
                  style={{
                    top: lineY(date) - DOT / 2,
                    width: DOT,
                    height: DOT,
                    backgroundColor: date === todayISO ? "var(--color-ink)" : "var(--color-surface)",
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* The viewBox is stretched to the day columns, so the stroke is pinned
          to a constant width. Its height is in px. */}
      {points.length > 1 && (
        <svg
          className="pointer-events-none absolute inset-x-0 top-0 w-full overflow-visible"
          style={{ height: lineHeight }}
          viewBox={`0 0 ${days.length} ${lineHeight}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {bands && (
            <>
              <defs>
                <linearGradient id="chart-band-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-ink)" stopOpacity="0.16" />
                  <stop offset="1" stopColor="var(--color-ink)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d={`${path} L${points[points.length - 1][0]},${lineHeight} L${points[0][0]},${lineHeight} Z`}
                fill="url(#chart-band-fill)"
              />
            </>
          )}
          <path
            d={path}
            fill="none"
            stroke="var(--color-ink)"
            strokeOpacity="0.85"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}

export function TrendBadge({ delta }: { delta: number }) {
  const flat = Math.abs(delta) < 2;
  const up = delta > 0;
  const color = flat ? "var(--color-muted)" : up ? "#16A34A" : "#DC2626";

  return (
    <svg
      viewBox="0 0 16 16"
      className="h-[18px] w-[18px] shrink-0"
      style={{ color }}
      role="img"
      aria-label={flat ? "Consistency is steady" : `Consistency is ${up ? "rising" : "falling"}`}
    >
      {flat ? (
        <path d="M3 8h10M11 5.5 13.5 8 11 10.5" fill="none" stroke="currentColor"
          strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d={up ? "M3 12 8 5l5 7" : "M3 4l5 7 5-7"} fill="none" stroke="currentColor"
          strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
