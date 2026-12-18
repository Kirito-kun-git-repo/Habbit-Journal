/**
 * Sideways swipes on the phone's Today view move a day. (The phone Grid
 * scrolls natively instead.) Pure, so the thresholds are tested without a
 * touch screen.
 */

export type SwipeInput = { dx: number; dy: number; dt: number };

/** At least 60 px sideways, 1.5× more sideways than up or down, within 600 ms. */
export const SWIPE = { minDx: 60, ratio: 1.5, maxMs: 600 } as const;

/**
 * Names a finished drag by the way the finger went: "left" (dx < 0) shows the
 * next day, "right" the previous one. Anything short, slow or mostly
 * vertical is null, so it stays a scroll or a tap.
 */
export function classifySwipe({ dx, dy, dt }: SwipeInput): "left" | "right" | null {
  if (dt > SWIPE.maxMs) return null;
  if (Math.abs(dx) < SWIPE.minDx) return null;
  if (Math.abs(dx) < SWIPE.ratio * Math.abs(dy)) return null;
  return dx < 0 ? "left" : "right";
}
