"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";

/** Never below zero, rounded to 2 dp: the only amounts the app stores. */
function clampAmount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

/** The text a field shows for an amount: empty at 0, so the placeholder shows. */
function textOf(value: number): string {
  return value === 0 ? "" : String(value);
}

/**
 * − / number / + for an amount habit. The field is empty at 0 so the
 * placeholder shows, and a typed value replaces it outright. It keeps the text
 * as typed, so "0" and "0." survive on the way to "0.05"; the text is only
 * redrawn when `value` changes to something the text doesn't already say.
 */
export function AmountInput({
  value,
  onChange,
  unit,
  label,
  step = 1,
  compact = false,
}: {
  value: number;
  onChange: (value: number) => void;
  unit: string | null;
  label: string;
  step?: number;
  compact?: boolean;
}) {
  const [text, setText] = useState(textOf(value));
  const [seen, setSeen] = useState(value);
  // − / + or an Undo from outside moves `value`; typing never redraws, because
  // the text it leaves behind already parses to the new value. Only a change in
  // `value` is looked at, so a stored value with more than 2 decimals settles.
  if (value !== seen) {
    setSeen(value);
    if (clampAmount(Number(text)) !== value) setText(textOf(value));
  }

  const button = `flex shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:opacity-35 ${
    compact ? "h-8 w-8" : "h-11 w-11"
  }`;
  const icon = compact ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]";

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"}`}>
      <button
        type="button"
        className={button}
        aria-label={`Decrease ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(clampAmount(value - step))}
      >
        <MinusIcon className={icon} />
      </button>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={text}
        placeholder="0"
        aria-label={label}
        onChange={(event) => {
          setText(event.target.value);
          onChange(clampAmount(Number(event.target.value)));
        }}
        className={`tabular rounded-sm border border-line-strong bg-surface text-center text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
          compact ? "h-8 w-[56px] text-[14px]" : "h-11 w-[72px] text-[16px] font-medium"
        }`}
      />
      <button
        type="button"
        className={button}
        aria-label={`Increase ${label}`}
        onClick={() => onChange(clampAmount(value + step))}
      >
        <PlusIcon className={icon} />
      </button>
      {unit && (
        <span className={`text-muted ${compact ? "text-[13px]" : "text-[14.5px]"}`}>{unit}</span>
      )}
    </div>
  );
}

/**
 * A local amount that saves itself after `delay` ms without a change, so five
 * taps on + send one write. A change still pending when the control goes away
 * is saved then, not lost. While nothing is pending, the value follows `saved`,
 * so an Undo or a save from elsewhere shows up here.
 */
export function useDebouncedAmount(
  saved: number,
  commit: (value: number) => void,
  delay = 600,
): readonly [value: number, change: (value: number) => void] {
  const [value, setValue] = useState(saved);
  const pending = useRef<{ timer: number; value: number } | null>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (!pending.current) setValue(saved);
  }, [saved]);

  const change = useCallback(
    (next: number) => {
      setValue(next);
      if (pending.current) window.clearTimeout(pending.current.timer);
      const timer = window.setTimeout(() => {
        pending.current = null;
        commitRef.current(next);
      }, delay);
      pending.current = { timer, value: next };
    },
    [delay],
  );

  useEffect(
    () => () => {
      const waiting = pending.current;
      if (!waiting) return;
      window.clearTimeout(waiting.timer);
      pending.current = null;
      commitRef.current(waiting.value);
    },
    [],
  );

  return [value, change] as const;
}
