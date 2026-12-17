/**
 * Rest-timer maths. The timer is stored as the time it ends (epoch ms), never
 * as a running count, so every reading is worked out from the clock: a page
 * that slept in the background is right again on its first tick.
 */

export const REST_CHOICES = [60, 90, 120, 180] as const;
export type RestSeconds = (typeof REST_CHOICES)[number];

/** How long "Rest done" stays up once the count reaches 0. */
export const DONE_MS = 5000;

export type RestPhase = "idle" | "running" | "done" | "expired";

/** Whole seconds left, rounded up so the count reads 0 only at the end. */
export function remaining(endsAt: number | null, now: number): number {
  if (endsAt === null) return 0;
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function isDone(endsAt: number | null, now: number): boolean {
  return endsAt !== null && now >= endsAt;
}

/** 72 → "1:12", 5 → "0:05". */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** +30 s: pushes a running rest back, or starts a fresh one from now. */
export function extend(endsAt: number | null, now: number, by = 30): number {
  return endsAt === null || now >= endsAt ? now + by * 1000 : endsAt + by * 1000;
}

/**
 * Where the timer stands: nothing set, counting, showing "Rest done" for
 * DONE_MS after the end, or past that and due to be cleared.
 */
export function restPhase(endsAt: number | null, now: number): RestPhase {
  if (endsAt === null) return "idle";
  if (now < endsAt) return "running";
  return now < endsAt + DONE_MS ? "done" : "expired";
}
