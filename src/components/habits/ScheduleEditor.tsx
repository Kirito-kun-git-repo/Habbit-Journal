"use client";

import { SwitchRow } from "@/components/ui/SwitchRow";
import type { HabitSettings, Schedule, Tracking } from "@/lib/data";
import { WEEKDAY_LABELS } from "@/lib/dates";
import { settingsProblem, targetLabel, weekdaysLabel } from "@/lib/schedule";

const SCHEDULES: { key: Schedule; label: string; hint: string }[] = [
  { key: "daily", label: "Daily", hint: "Due every day" },
  { key: "weekly", label: "Weekly", hint: "Scored by the Monday–Sunday week" },
  { key: "weekdays", label: "Days", hint: "Due on the days you pick" },
];

const TRACKING: { key: Tracking; label: string; hint: string }[] = [
  { key: "check", label: "Tick", hint: "Done or not, or one tick per subtask" },
  { key: "amount", label: "Amount", hint: "A number against a target, e.g. 15 questions" },
  { key: "workout", label: "Workout", hint: "Ticks, plus a log of exercises and sets" },
];

/** Mon · Wed · Fri — the first guess when "Days" is picked with none chosen. */
const DEFAULT_DAYS = [0, 2, 4];

const fieldClass =
  "rounded-sm border border-line-strong bg-surface px-2.5 py-1.5 text-[14.5px] text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent";

/** A weekly tick habit needs a count; start it at once a week rather than at an error. */
function withCount(next: HabitSettings, hasSubtasks: boolean): HabitSettings {
  return targetLabel(next, hasSubtasks) === "Times per week" && next.target === null
    ? { ...next, target: 1 }
    : next;
}

/** One line on how the habit will be scored, shown while the settings are valid. */
function scheduleHint(settings: HabitSettings, hasSubtasks: boolean): string {
  if (settings.schedule === "weekly") {
    if (settings.tracking === "amount") return "The week is done once its total reaches the target.";
    return hasSubtasks
      ? "The week is done once each subtask has a tick on some day."
      : "The week is done after that many ticked days.";
  }
  const days =
    settings.schedule === "weekdays"
      ? `Due on ${weekdaysLabel(settings.weekdays)}. Other days are hatched in the grid, and you can still log them.`
      : null;
  const day =
    settings.tracking === "amount"
      ? "A day is done once its amount reaches the target."
      : hasSubtasks
        ? "Each subtask is an equal share of the day."
        : "One tick a day.";
  return days ? `${days} ${day}` : day;
}

/**
 * When a habit is due and what one day of it records. Fully controlled: the
 * caller holds the settings and decides when they are saved.
 */
export function ScheduleEditor({
  value,
  onChange,
  hasSubtasks,
  label,
}: {
  value: HabitSettings;
  onChange: (next: HabitSettings) => void;
  hasSubtasks: boolean;
  label: string;
}) {
  const target = targetLabel(value, hasSubtasks);
  const problem = settingsProblem(value, hasSubtasks);
  const perWeek = target === "Times per week";

  const setSchedule = (schedule: Schedule) => {
    const weekdays =
      schedule === "weekdays" && value.weekdays.length === 0 ? DEFAULT_DAYS : value.weekdays;
    onChange(withCount({ ...value, schedule, weekdays }, hasSubtasks));
  };

  const setTracking = (tracking: Tracking) =>
    onChange(withCount({ ...value, tracking }, hasSubtasks));

  const toggleDay = (day: number) =>
    onChange({
      ...value,
      weekdays: value.weekdays.includes(day)
        ? value.weekdays.filter((d) => d !== day)
        : [...value.weekdays, day].sort((a, b) => a - b),
    });

  return (
    <fieldset className="space-y-2.5">
      <legend className="sr-only">{label}</legend>

      {/* On a phone each control takes its own row. */}
      <div className="flex flex-col items-start gap-2 md:flex-row md:flex-wrap md:items-center">
        <Segmented
          label={`${label}: when`}
          options={SCHEDULES}
          value={value.schedule}
          onChange={setSchedule}
        />
        <Segmented
          label={`${label}: what to track`}
          options={TRACKING}
          value={value.tracking}
          onChange={setTracking}
        />
      </div>

      {value.schedule === "weekdays" && (
        <div role="group" aria-label={`${label}: days`} className="flex flex-wrap gap-1">
          {WEEKDAY_LABELS.map((name, day) => {
            const on = value.weekdays.includes(day);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(day)}
                className={`h-11 min-w-[44px] rounded-sm border px-2 text-[13px] font-medium transition-colors duration-150 md:h-8 ${
                  on
                    ? "border-accent bg-accent-tint text-accent-strong"
                    : "border-line-strong bg-surface text-muted hover:text-ink"
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}

      {(target !== null || value.tracking === "amount") && (
        <div className="flex flex-wrap items-end gap-2">
          {target !== null && (
            <label className="block space-y-1">
              <span className="block text-[12.5px] text-muted">{target}</span>
              <input
                type="number"
                inputMode={perWeek ? "numeric" : "decimal"}
                min={perWeek ? 1 : 0}
                max={perWeek ? 7 : undefined}
                step={perWeek ? 1 : "any"}
                value={value.target ?? ""}
                onChange={(event) =>
                  onChange({
                    ...value,
                    target: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
                className={`${fieldClass} tabular w-[96px]`}
              />
            </label>
          )}
          {value.tracking === "amount" && (
            <label className="block space-y-1">
              <span className="block text-[12.5px] text-muted">Unit</span>
              <input
                type="text"
                maxLength={24}
                placeholder="e.g. questions"
                value={value.unit ?? ""}
                onChange={(event) => onChange({ ...value, unit: event.target.value || null })}
                className={`${fieldClass} w-[168px]`}
              />
            </label>
          )}
        </div>
      )}

      {value.tracking === "amount" && (
        <SwitchRow
          label="Pick from a list"
          hint="Name what you did, e.g. a book or a topic"
          on={value.has_list}
          onChange={(has_list) => onChange({ ...value, has_list })}
        />
      )}

      <p className={`text-[13px] leading-relaxed ${problem ? "text-danger" : "text-muted"}`}>
        {problem ?? scheduleHint(value, hasSubtasks)}
      </p>
    </fieldset>
  );
}

function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: K; label: string; hint: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-sm border border-line-strong bg-sunken p-0.5"
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            onClick={() => onChange(option.key)}
            className={`h-11 rounded-xs px-3 text-[13.5px] font-medium transition-colors duration-150 md:h-auto md:px-2.5 md:py-1 ${
              active
                ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
                : "text-muted hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
