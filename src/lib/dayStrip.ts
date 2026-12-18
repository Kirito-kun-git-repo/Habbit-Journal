/**
 * The maths of the Grid's strip of days, shared by the desktop grid and the
 * phone's. Pure, so the scroll positions are tested without a browser.
 */
import { addDays, type ISODate } from "@/lib/dates";

/** Days a phone shows across the screen, and how far its ‹ › move. */
export const PHONE_DAYS = 7;

/** How close to an end of the strip, in px, before it asks for more days. */
export const EDGE_PX = 900;

/**
 * The margin at the start for a strip that grows there only at rest (the
 * phone's, which snaps). A fling that reaches the first loaded day stops
 * there, so this strip keeps more days in hand: about 43 at 390 px. One
 * 60-day load always clears it, even at 320 px, so a load never sets off the next.
 */
export const REST_EDGE_PX = 1800;

const clampIndex = (index: number, dayCount: number) => Math.max(0, Math.min(dayCount - 1, index));

/**
 * The day at the left edge of the day area: the column nearest `scrollLeft`.
 * Rounding absorbs a snap that lands a fraction of a pixel off, and the clamp
 * absorbs overscroll.
 */
export function visibleDayIndex(scrollLeft: number, columnWidth: number, dayCount: number): number {
  return clampIndex(Math.round(scrollLeft / columnWidth), dayCount);
}

/**
 * The scrollLeft that puts day `index` against the habit column ("start") or
 * in the middle of the day area ("center"). The habit column is sticky over
 * the left edge, so the day area starts after it. Never below 0.
 */
export function scrollLeftFor({
  index,
  dayCount,
  columnWidth,
  clientWidth,
  habitColumnWidth,
  align,
}: {
  index: number;
  dayCount: number;
  columnWidth: number;
  clientWidth: number;
  habitColumnWidth: number;
  align: "start" | "center";
}): number {
  const left = clampIndex(index, dayCount) * columnWidth;
  const offset = align === "center" ? columnWidth / 2 - (clientWidth - habitColumnWidth) / 2 : 0;
  return Math.max(0, left + offset);
}

/** Which end of the strip is within `edgePx`, so it should load more days; the start wins a tie. */
export function nearEdge(
  {
    scrollLeft,
    scrollWidth,
    clientWidth,
  }: {
    scrollLeft: number;
    scrollWidth: number;
    clientWidth: number;
  },
  edgePx = EDGE_PX,
): "start" | "end" | null {
  if (scrollLeft < edgePx) return "start";
  if (scrollLeft > scrollWidth - clientWidth - edgePx) return "end";
  return null;
}

/** Where the phone's ‹ (-1) or › (1) sends the strip: seven days on from the day at its left edge. */
export function stepTarget(leftmost: ISODate, delta: -1 | 1): ISODate {
  return addDays(leftmost, delta * PHONE_DAYS);
}
