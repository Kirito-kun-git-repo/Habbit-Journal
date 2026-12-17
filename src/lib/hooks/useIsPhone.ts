"use client";

import { useSyncExternalStore } from "react";

/** Below Tailwind's `md` (768 px), so JS and the `md:` classes agree on what a phone is. */
export const PHONE_QUERY = "(max-width: 767px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether the phone layout applies. False on the server and while hydrating,
 * so the first client render matches the server's HTML. Any later mount gets
 * the live answer at once, so a phone never flashes the desktop layout, and
 * the value follows the media query as the window changes.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
