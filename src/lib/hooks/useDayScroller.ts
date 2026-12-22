"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { REST_EDGE_PX, nearEdge, scrollLeftFor, visibleDayIndex } from "@/lib/dayStrip";
import { daysBetween, type ISODate } from "@/lib/dates";

/**
 * Without `scrollend`: how long a snapping strip must be still, with no finger
 * on it, before it asks for earlier days.
 */
const REST_MS = 150;

export type GridApi = {
  /**
   * `start` tucks the date against the habit column; `center` puts it in the
   * middle of the visible day area, where the eye already is.
   */
  scrollToDate: (
    date: ISODate,
    behavior?: ScrollBehavior,
    align?: "start" | "center",
  ) => void;
};

/**
 * The scrolling that the desktop Grid and the phone Grid share. Both put a
 * sticky habit column (marked `data-habitcol`) beside one header cell per day
 * (marked `data-daycol`) in the scroller this hook returns. The hook keeps
 * the reader's place when days are added on the left, reports the leftmost
 * visible day, asks for more days near either end, and hands `scrollToDate`
 * to the parent through `apiRef`.
 */
export function useDayScroller({
  apiRef,
  days,
  fallbackWidth,
  snaps = false,
  onVisibleDateChange,
  onNeedMore,
  onRest,
}: {
  apiRef: Ref<GridApi>;
  days: ISODate[];
  /** The column width to assume while no day column is laid out. */
  fallbackWidth: number;
  /** The strip has CSS scroll snap (the phone), so earlier days load only at rest. */
  snaps?: boolean;
  /** Leftmost visible day, so the header can name what you're looking at. */
  onVisibleDateChange: (date: ISODate) => void;
  onNeedMore: (edge: "start" | "end") => void;
  /** The leftmost day each time a snapping strip comes to rest. Never called without `snaps`. */
  onRest?: (date: ISODate) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  const columnWidth = useCallback(() => {
    const el = scroller.current?.querySelector<HTMLElement>("[data-daycol]");
    return el?.getBoundingClientRect().width || fallbackWidth;
  }, [fallbackWidth]);

  const scrollToDate = useCallback(
    (date: ISODate, behavior: ScrollBehavior = "smooth", align: "start" | "center" = "start") => {
      const el = scroller.current;
      if (!el || days.length === 0) return;
      const habitCol = el.querySelector<HTMLElement>("[data-habitcol]")?.getBoundingClientRect().width ?? 0;
      const left = scrollLeftFor({
        index: daysBetween(days[0], date),
        dayCount: days.length,
        columnWidth: columnWidth(),
        clientWidth: el.clientWidth,
        habitColumnWidth: habitCol,
        align,
      });
      el.scrollTo({ left, behavior });
    },
    [columnWidth, days],
  );

  useImperativeHandle(apiRef, () => ({ scrollToDate }), [scrollToDate]);

  // The leftmost day as of the last scroll frame.
  const leftDay = useRef<ISODate | null>(null);
  // The days the scroll listener reads. They change in the same commit as a
  // prepend's restore, so the scroll event that restore sends reads the new
  // days: the old array, at the new index, names a day 60 days later.
  const daysRef = useRef(days);

  // Prepending days would visually yank the grid sideways, so put back what was
  // on screen. A free strip (the desktop) offsets the scroll by exactly what was
  // added, so the day under your cursor stays put. A snapping strip grows only
  // at rest, on a whole day, and the browser may already have re-snapped to
  // that day's column, so an offset could count the days twice: it scrolls
  // that day back to the left edge instead, which is right either way.
  const prevFirst = useRef<ISODate | undefined>(days[0]);
  useLayoutEffect(() => {
    daysRef.current = days;
    const el = scroller.current;
    if (!el || !days[0]) return;
    if (prevFirst.current && days[0] !== prevFirst.current) {
      const added = daysBetween(days[0], prevFirst.current);
      if (added > 0 && snaps && leftDay.current) scrollToDate(leftDay.current, "auto");
      else if (added > 0) el.scrollLeft += added * columnWidth();
    }
    prevFirst.current = days[0];
  }, [days, columnWidth, snaps, scrollToDate]);

  // Report the leftmost day, and ask for more when an edge comes near.
  const reportRef = useRef({ onVisibleDateChange, onNeedMore, onRest });
  reportRef.current = { onVisibleDateChange, onNeedMore, onRest };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    let rest = 0;
    let fingerDown = false;
    // A snapping strip asks for earlier days only at rest, with a wider margin.
    // After a drag the browser animates it to a snap point, and that animation
    // aims at a fixed scrollLeft, so it would undo a prepend's correction made
    // in the meantime: the strip would leap 60 days back. `scrollend` fires once
    // the finger is up and the snap is done. Where it is missing, a quiet spell
    // with no finger on the strip stands in: a finger that holds the strip still
    // sends no scroll events either. Later days add nothing on the left, so they
    // load at any time.
    const restWaits = snaps && !("onscrollend" in window);
    const atRest = () => {
      if (fingerDown) return;
      const days = daysRef.current;
      const date = days[visibleDayIndex(el.scrollLeft, columnWidth(), days.length)];
      if (date) reportRef.current.onRest?.(date);
      if (nearEdge(el, REST_EDGE_PX) === "start") reportRef.current.onNeedMore("start");
    };
    const waitForRest = () => {
      window.clearTimeout(rest);
      if (!fingerDown) rest = window.setTimeout(atRest, REST_MS);
    };
    const onTouchStart = () => {
      fingerDown = true;
      window.clearTimeout(rest);
    };
    const onTouchEnd = (event: TouchEvent) => {
      // `touches` counts every finger on the screen; only one on the strip holds it.
      fingerDown = Array.from(event.touches).some((touch) => el.contains(touch.target as Node));
      waitForRest();
    };
    const onScroll = () => {
      if (restWaits) waitForRest();
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const days = daysRef.current;
        const date = days[visibleDayIndex(el.scrollLeft, columnWidth(), days.length)];
        if (date) {
          leftDay.current = date;
          reportRef.current.onVisibleDateChange(date);
        }
        const edge = nearEdge(el);
        if (edge === "end" || (edge === "start" && !snaps)) reportRef.current.onNeedMore(edge);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    if (restWaits) {
      el.addEventListener("touchstart", onTouchStart, { passive: true });
      el.addEventListener("touchend", onTouchEnd, { passive: true });
      el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    } else if (snaps) {
      el.addEventListener("scrollend", atRest);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("scrollend", atRest);
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(rest);
    };
  }, [columnWidth, snaps]);

  return scroller;
}
