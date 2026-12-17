"use client";

import { useMemo } from "react";
import { formatShortDate } from "@/lib/dates";
import { formatKg, type LiftPoint } from "@/lib/workout";

const PLOT_HEIGHT = 200;

/**
 * Two scales share one plot. Volume bars rise from zero into the lower 60%.
 * The top-set line spans the lowest to the highest top set in view, between
 * 30% and 92% of the height, so a climb from 60 to 70 kg reads as a climb
 * instead of a flat line near the top.
 */
const BAR_SCALE = 0.6;
const LINE_LOW = 0.3;
const LINE_HIGH = 0.92;

/** Past this many sessions the dots crowd into a smear; the line alone reads better. */
const MAX_DOTS = 40;

/**
 * One x step per session: a line for the top set and bars for volume. Same
 * construction as the day-total chart: bars are grid columns, the line is an
 * SVG stretched over them with a constant stroke width.
 */
export function LiftChart({ points, color }: { points: LiftPoint[]; color: string }) {
  // kg and reps can't share an axis. Once an exercise has had weight added,
  // its bodyweight-only sessions leave the chart (History still lists them).
  const shown = useMemo(
    () => (points.some((p) => !p.bodyweight) ? points.filter((p) => !p.bodyweight) : points),
    [points],
  );

  const scale = useMemo(() => {
    const tops = shown.map((p) => p.top);
    const low = Math.min(...tops);
    const high = Math.max(...tops);
    const maxVolume = Math.max(0, ...shown.map((p) => p.volume));
    return {
      low,
      high,
      maxVolume,
      line: (top: number) =>
        high === low
          ? (LINE_LOW + LINE_HIGH) / 2
          : LINE_LOW + ((top - low) / (high - low)) * (LINE_HIGH - LINE_LOW),
      bar: (volume: number) => (maxVolume > 0 ? (volume / maxVolume) * BAR_SCALE : 0),
    };
  }, [shown]);

  const linePoints = useMemo(
    () => shown.map((p, i) => `${i + 0.5},${(1 - scale.line(p.top)) * 100}`).join(" "),
    [scale, shown],
  );

  if (shown.length === 0) {
    return (
      <p className="rounded-sm border border-dashed border-line-strong px-5 py-10 text-center text-[14px] text-muted">
        No sessions in this range.
      </p>
    );
  }

  const first = shown[0];
  const last = shown[shown.length - 1];
  const bodyweight = first.bodyweight;
  const unit = bodyweight ? "reps" : "kg";
  const topLabel = bodyweight ? "Best set" : "Top set";
  const volumeLabel = bodyweight ? "Total reps" : "Volume";
  const tint = `color-mix(in srgb, ${color} 30%, var(--color-surface))`;
  const columns = { gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` };

  return (
    <figure>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span
            className="h-[3px] w-4 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          {topLabel}
          <span className="tabular text-ink-soft">
            {scale.low === scale.high
              ? formatKg(scale.high)
              : `${formatKg(scale.low)}–${formatKg(scale.high)}`}{" "}
            {unit}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-[2px]"
            style={{ backgroundColor: tint }}
            aria-hidden="true"
          />
          {volumeLabel} up to
          <span className="tabular text-ink-soft">
            {formatKg(scale.maxVolume)} {unit}
          </span>
        </span>
      </figcaption>

      <div
        className="relative mt-3 border-b border-line"
        style={{ height: PLOT_HEIGHT }}
        role="img"
        aria-label={`${shown.length} ${shown.length === 1 ? "session" : "sessions"}. ${topLabel} went from ${formatKg(first.top)} to ${formatKg(last.top)} ${unit}.`}
      >
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {[0, 0.25, 0.5, 0.75].map((at) => (
            <div
              key={at}
              className="absolute inset-x-0 border-t border-line/70"
              style={{ top: `${at * 100}%` }}
            />
          ))}
        </div>

        <div className="absolute inset-0 grid items-end" style={columns}>
          {shown.map((point) => {
            const bar = scale.bar(point.volume);
            return (
              <div
                key={point.date}
                className="flex h-full items-end justify-center px-[14%]"
                title={`${formatShortDate(point.date)}: ${topLabel.toLowerCase()} ${formatKg(point.top)} ${unit} · ${volumeLabel.toLowerCase()} ${formatKg(point.volume)} ${unit}`}
              >
                {bar > 0 && (
                  <div
                    className="w-full max-w-[36px] rounded-t-[3px]"
                    style={{ height: `${bar * 100}%`, backgroundColor: tint }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* The viewBox is stretched to the session columns, so the stroke is
            pinned to a constant width. */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 ${shown.length} 100`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={linePoints}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {shown.length <= MAX_DOTS && (
          <div className="pointer-events-none absolute inset-0 grid" style={columns} aria-hidden="true">
            {shown.map((point) => (
              <div key={point.date} className="relative h-full">
                <span
                  className="absolute left-1/2 h-[8px] w-[8px] -translate-x-1/2 rounded-full border-[1.5px] border-surface"
                  style={{
                    bottom: `calc(${scale.line(point.top) * 100}% - 4px)`,
                    backgroundColor: color,
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="tabular mt-1.5 flex justify-between text-[12px] text-muted">
        <span>{formatShortDate(first.date)}</span>
        {shown.length > 1 && <span>{formatShortDate(last.date)}</span>}
      </div>
    </figure>
  );
}
