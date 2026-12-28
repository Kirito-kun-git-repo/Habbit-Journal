import { useSettings } from "@/lib/store/settings";

export type HapticKind = "open" | "tick" | "set" | "timer";

/** Vibration patterns in ms: a touch as a dialog opens, a tap, a firmer tap, and a long double buzz for "rest done". */
export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  open: 8,
  tick: 12,
  set: 18,
  timer: [200, 100, 200, 100, 400],
};

type Vibrator = { vibrate?: (pattern: number | number[]) => boolean };

/**
 * A short buzz for a tick, a confirmed set or the end of a rest. Does nothing
 * when Vibration is off or the browser cannot vibrate (iPhone browsers, most
 * desktops), and never throws: a buzz is never worth breaking a save over.
 * `enabled` and `nav` default to the setting and the real navigator.
 */
export function haptic(kind: HapticKind, opts: { enabled?: boolean; nav?: Vibrator } = {}): void {
  try {
    const enabled = opts.enabled ?? useSettings.getState().vibration;
    const nav: Vibrator | undefined = opts.nav ?? globalThis.navigator;
    if (!enabled || typeof nav?.vibrate !== "function") return;
    nav.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Some browsers throw when there was no recent user gesture. Stay quiet.
  }
}
