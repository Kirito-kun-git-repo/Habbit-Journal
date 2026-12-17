"use client";

import { useId } from "react";

/** A setting that is on or off. The whole row is the switch, so it is one easy tap. */
export function SwitchRow({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const labelId = useId();
  const hintId = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelId}
      aria-describedby={hint ? hintId : undefined}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border border-line-strong px-3.5 py-2 text-left transition-colors duration-150 hover:bg-sunken"
    >
      <span className="min-w-0">
        <span id={labelId} className="block text-[15px] font-medium text-ink">
          {label}
        </span>
        {hint && (
          <span id={hintId} className="block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 ${
          on ? "bg-accent" : "bg-line-strong"
        }`}
      >
        <span
          className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-150 ${
            on ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
