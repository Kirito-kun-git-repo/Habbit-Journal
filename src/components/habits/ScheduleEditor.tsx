"use client";

import { SwitchRow } from "@/components/ui/SwitchRow";
import type { HabitSettings, Schedule, Tracking } from "@/lib/data";
import { WEEKDAY_LABELS } from "@/lib/dates";
import { partWord } from "@/lib/parts";
import { settingsProblem, targetLabel, weekdaysLabel } from "@/lib/schedule";

const SCHEDULES: { key: Schedule; label: string; hint: string }[] = [
  { key: "daily", label: "Every day", hint: "Due each day" },
  { key: "weekly", label: "Each week", hint: "Scored Monday to Sunday" },
  { key: "weekdays", label: "Set days", hint: "Only the days you pick" },
];

const TRACKING: { key: Tracking; label: string; hint: string }[] = [
  { key: "check", label: "A tick", hint: "Done or not" },
  { key: "amount", label: "A number", hint: "A count against a target" },
  { key: "workout", label: "A workout", hint: "Exercises and sets" },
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
  const open = settings.tracking === "amount" && settings.target === null;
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
    open
      ? "No target: any number counts. A day with 1 or more is done, and a day with 0 is only a day off."
      : settings.tracking === "amount"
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

  const word = partWord(value.unit);

  return (
    <fieldset className="space-y-4">
      <legend className="sr-only">{label}</legend>

      <Question n={1} title="How often?">
        <Choices label={`${label}: when`} options={SCHEDULES} value={value.schedule} onChange={setSchedule} />
        {value.schedule === "weekdays" && (
          <div role="group" aria-label={`${label}: days`} className="mt-2 flex flex-wrap gap-1.5">
            {WEEKDAY_LABELS.map((name, day) => {
              const on = value.weekdays.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(day)}
                  className={`h-11 min-w-[44px] rounded-full border px-2.5 text-[13px] font-semibold transition-colors duration-150 md:h-9 ${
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
      </Question>

      <Question n={2} title="What do you record?">
        <Choices label={`${label}: what to track`} options={TRACKING} value={value.tracking} onChange={setTracking} />
        {(target !== null || value.tracking === "amount") && (
          <div className="mt-2 flex flex-wrap items-end gap-2">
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
                  placeholder={value.tracking === "amount" && value.schedule !== "weekly" ? "Any" : undefined}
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
      </Question>

      {value.tracking === "amount" && (
        <Question n={3} title={`Anything extra for each ${word}?`}>
          <div className="space-y-2">
            <SwitchRow
              label="A photo and a note for each one"
              hint={`A card for each ${word}: its name, a photo, what you learned. The cards are the count.`}
              on={value.has_parts}
              onChange={(has_parts) =>
                onChange({ ...value, has_parts, has_list: has_parts ? false : value.has_list })
              }
            />
            <SwitchRow
              label="Pick from a list"
              hint="Name what you did from a list you keep, e.g. a book or a topic"
              on={value.has_list}
              onChange={(has_list) =>
                onChange({ ...value, has_list, has_parts: has_list ? false : value.has_parts })
              }
            />
          </div>
        </Question>
      )}

      <p className={`text-[13px] leading-relaxed ${problem ? "text-danger" : "text-muted"}`}>
        {problem ?? scheduleHint(value, hasSubtasks)}
      </p>
    </fieldset>
  );
}

/** One numbered question of the form. */
function Question({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div data-question={n}>
      <p className="mb-2 flex items-center gap-2 text-[14.5px] font-semibold text-ink">
        <span className="tabular flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-ink text-[12px] font-bold text-page">
          {n}
        </span>
        {title}
      </p>
      {children}
    </div>
  );
}

/** One answer of several, each with a line on what it means. */
function Choices<K extends string>({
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
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-1.5">
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.key)}
            className={`flex min-h-[62px] flex-col justify-center rounded-[14px] border px-2.5 py-2 text-left transition-colors duration-150 ${
              active
                ? "border-accent bg-accent-tint"
                : "border-line-strong bg-surface hover:bg-sunken"
            }`}
          >
            <span className={`text-[14px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>
              {option.label}
            </span>
            <span className="text-[11.5px] leading-snug text-muted">{option.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
