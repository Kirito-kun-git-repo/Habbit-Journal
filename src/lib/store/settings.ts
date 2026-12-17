"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GridMode } from "@/components/calendar/HabitCell";
import type { ViewKey } from "@/components/ui/ViewSwitcher";

export const THEMES = ["light", "warm", "dark", "midnight"] as const;
export type ThemeKey = (typeof THEMES)[number];

export const THEME_LABELS: Record<ThemeKey, string> = {
  light: "Light",
  warm: "Warm paper",
  dark: "Dark",
  midnight: "Midnight",
};

export const FONTS = ["inter", "montserrat", "poppins", "lexend", "courier"] as const;
export type FontKey = (typeof FONTS)[number];

export const FONT_LABELS: Record<FontKey, string> = {
  inter: "Inter",
  montserrat: "Montserrat",
  poppins: "Poppins",
  lexend: "Lexend",
  courier: "Courier Prime",
};

// Lives in its own module so the root layout, a server component, can read it.
export { THEME_COLORS } from "@/lib/themeColors";

type SettingsState = {
  theme: ThemeKey;
  font: FontKey;
  gridMode: GridMode;
  /** Height of the day-total chart; dragged by its top edge. */
  chartHeight: number;
  /** The tab the app opens on next time. */
  view: ViewKey;
  /** Short buzzes on ticks, sets and the end of a rest, where the phone can vibrate. */
  vibration: boolean;
  /** Start the rest timer when a set is ticked off. */
  restTimer: boolean;
  setTheme: (theme: ThemeKey) => void;
  setFont: (font: FontKey) => void;
  setGridMode: (mode: GridMode) => void;
  setChartHeight: (height: number) => void;
  setView: (view: ViewKey) => void;
  setVibration: (on: boolean) => void;
  setRestTimer: (on: boolean) => void;
};

/**
 * Theme, typeface, grid density and the phone switches. Persisted so the app
 * comes back looking the way you left it; `data-theme` / `data-font` on <html>
 * do the actual work so a change is one attribute write rather than a
 * re-render of the grid.
 */
export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: "warm",
      font: "inter",
      gridMode: "compact",
      chartHeight: 172,
      view: "today",
      vibration: true,
      restTimer: true,
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setGridMode: (gridMode) => set({ gridMode }),
      setChartHeight: (chartHeight) => set({ chartHeight }),
      setView: (view) => set({ view }),
      setVibration: (vibration) => set({ vibration }),
      setRestTimer: (restTimer) => set({ restTimer }),
    }),
    { name: "habit-journal/settings" },
  ),
);
