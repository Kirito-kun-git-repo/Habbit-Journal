"use client";

import { useRef } from "react";
import { classifySwipe } from "@/lib/gestures";

/**
 * Where a swipe may not start: text fields, where a sideways drag selects
 * text, and anything marked `data-no-swipe`. A lone button is fine: once a
 * finger travels 60px the browser drops the tap, so a swipe that starts on one
 * never presses it. But callers mark every row of chips, a sideways-scrolling
 * row or an amount stepper with `data-no-swipe` (spec §3), so a finger there
 * scrolls or taps and never turns the day.
 */
export const SWIPE_IGNORE = "input, textarea, select, [contenteditable], [data-no-swipe]";

/**
 * Touch handlers that call `onSwipe` for a quick, mostly sideways drag (see
 * `classifySwipe`). Spread them on the element that owns the gesture. They
 * never call preventDefault, so vertical drags still scroll. `ignore` lists
 * where a swipe may not start.
 */
export function useSwipe(
  onSwipe: (direction: "left" | "right") => void,
  enabled = true,
  ignore = SWIPE_IGNORE,
): {
  onTouchStart: (event: React.TouchEvent) => void;
  onTouchEnd: (event: React.TouchEvent) => void;
} {
  const start = useRef<{ x: number; y: number; at: number } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    start.current = null;
    // A second finger is a pinch, not a swipe.
    if (!enabled || event.touches.length !== 1) return;
    if ((event.target as Element).closest?.(ignore)) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const from = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (!enabled || !from || !touch) return;
    const direction = classifySwipe({
      dx: touch.clientX - from.x,
      dy: touch.clientY - from.y,
      dt: event.timeStamp - from.at,
    });
    if (direction) onSwipe(direction);
  };

  return { onTouchStart, onTouchEnd };
}
