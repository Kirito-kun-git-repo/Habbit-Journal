"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { ABOVE_SHEET_EDGE, ABOVE_TAB_BAR, PILL_LIFT_VAR } from "@/lib/phoneChrome";
import {
  REST_CHOICES,
  formatClock,
  remaining,
  restPhase,
  type RestSeconds,
} from "@/lib/restTimer";
import { useRestTimer } from "@/lib/store/restTimer";

/** How often the count re-reads the clock while a rest runs. */
const TICK_MS = 250;

/**
 * The rest between sets, started by ✓ on a set. The count is worked out from
 * the stored end time on every tick, so a page that slept in the background
 * is right again the moment it is visible. On a phone the pill floats above
 * the tab bar, and above an open full-height sheet's footer, drops to the
 * screen edge under a bottom sheet, and lifts the toasts above itself; on a desktop it sits bottom-left, clear of the toasts. Tapping the
 * time offers four lengths.
 */
export function RestTimerPill() {
  const isPhone = useIsPhone();
  const endsAt = useRestTimer((s) => s.endsAt);
  const seconds = useRestTimer((s) => s.seconds);
  const start = useRestTimer((s) => s.start);
  const addThirty = useRestTimer((s) => s.addThirty);
  const stop = useRestTimer((s) => s.stop);
  const setSeconds = useRestTimer((s) => s.setSeconds);
  const [now, setNow] = useState(() => Date.now());
  const [choosing, setChoosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The end time that already buzzed, so "Rest done" vibrates once.
  const buzzedFor = useRef<number | null>(null);

  // A new end time re-reads the clock before paint, so a fresh start never
  // shows a count worked out from an old `now`.
  useLayoutEffect(() => {
    setNow(Date.now());
  }, [endsAt]);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const timer = window.setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [endsAt]);

  const phase = restPhase(endsAt, now);

  useEffect(() => {
    if (phase === "expired") {
      stop();
      setChoosing(false);
    } else if (phase === "done" && buzzedFor.current !== endsAt) {
      buzzedFor.current = endsAt;
      haptic("timer");
    }
  }, [phase, endsAt, stop]);

  const visible = phase === "running" || phase === "done";
  const lifts = isPhone && visible;

  // Tell the toast stack how high the pill is (with its length chips open, if
  // they are), so a toast never covers it.
  useLayoutEffect(() => {
    const el = root.current;
    if (!lifts || !el) return;
    const html = document.documentElement;
    const publish = () => html.style.setProperty(PILL_LIFT_VAR, `${el.offsetHeight + 8}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      html.style.removeProperty(PILL_LIFT_VAR);
    };
  }, [lifts]);

  if (!visible) return null;

  const done = phase === "done";
  const size = isPhone ? "h-11 px-3.5 text-[15px]" : "h-8 px-2.5 text-[13.5px]";
  const quiet = `rounded-full font-medium text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink ${size}`;

  const pick = (choice: RestSeconds) => {
    // A new length restarts this rest and is kept for the next set.
    setSeconds(choice);
    start();
    setChoosing(false);
  };

  const end = () => {
    stop();
    setChoosing(false);
  };

  return (
    <div
      ref={root}
      className={
        isPhone
          ? "rest-pill pointer-events-none fixed inset-x-0 bottom-[var(--pill-bottom)] z-[55] flex flex-col items-center gap-1.5 px-4"
          : "fixed bottom-6 left-6 z-[55] flex flex-col items-start gap-1.5"
      }
      style={
        isPhone
          ? ({
              "--pill-bottom": ABOVE_TAB_BAR,
              "--pill-bottom-sheet": ABOVE_SHEET_EDGE,
            } as React.CSSProperties)
          : undefined
      }
    >
      {choosing && !done && (
        <div
          role="group"
          aria-label="Rest length"
          className="anim-rise pointer-events-auto flex gap-1 rounded-full border border-line-strong bg-surface p-1 shadow-[0_2px_10px_rgba(38,35,31,0.1)]"
        >
          {REST_CHOICES.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={seconds === choice}
              onClick={() => pick(choice)}
              className={`tabular rounded-full font-medium transition-colors duration-150 ${size} ${
                seconds === choice ? "bg-accent-tint text-accent-strong" : "text-ink-soft hover:bg-sunken"
              }`}
            >
              {formatClock(choice)}
            </button>
          ))}
        </div>
      )}

      <div
        role="timer"
        aria-label="Rest timer"
        className="anim-rise pointer-events-auto flex items-center gap-0.5 rounded-full border border-line-strong bg-surface p-1 shadow-[0_2px_10px_rgba(38,35,31,0.1)]"
      >
        {done ? (
          <span role="status" className={`flex items-center font-semibold text-accent-strong ${size}`}>
            Rest done
          </span>
        ) : (
          <button
            type="button"
            aria-expanded={choosing}
            title="Change the rest length"
            onClick={() => setChoosing((open) => !open)}
            className={`tabular rounded-full font-semibold text-ink transition-colors duration-150 hover:bg-sunken ${size}`}
          >
            Rest {formatClock(remaining(endsAt, now))}
          </button>
        )}
        <button type="button" onClick={() => addThirty()} className={quiet}>
          +30 s
        </button>
        <button type="button" onClick={end} className={quiet}>
          Stop
        </button>
      </div>
    </div>
  );
}
