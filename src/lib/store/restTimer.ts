"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { extend, type RestSeconds } from "@/lib/restTimer";

type RestTimerState = {
  /** When the rest ends, in epoch ms; null while no rest runs. */
  endsAt: number | null;
  /** The length of the next rest. */
  seconds: RestSeconds;
  start: (now?: number) => void;
  addThirty: (now?: number) => void;
  stop: () => void;
  setSeconds: (seconds: RestSeconds) => void;
};

/**
 * The rest between sets. It keeps the end time, never a running count, so a
 * reload or a phone that slept still shows the right time.
 */
export const useRestTimer = create<RestTimerState>()(
  persist(
    (set, get) => ({
      endsAt: null,
      seconds: 90,
      start: (now = Date.now()) => set({ endsAt: now + get().seconds * 1000 }),
      addThirty: (now = Date.now()) => set({ endsAt: extend(get().endsAt, now) }),
      stop: () => set({ endsAt: null }),
      setSeconds: (seconds) => set({ seconds }),
    }),
    { name: "habit-journal/rest-timer" },
  ),
);
