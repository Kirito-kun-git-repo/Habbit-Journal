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

/** How the Grid's chart draws its trend line: across the stacks, or in a band over them. */
export const CHART_STYLES = ["overlay", "bands"] as const;
export type ChartStyle = (typeof CHART_STYLES)[number];

export const CHART_STYLE_LABELS: Record<ChartStyle, string> = {
  overlay: "Line over blocks",
  bands: "Line above blocks",
};

/** The edge of a Grid name cell that holds the name: the habit's picture fades toward it. */
export const NAME_FADES = ["bottom", "top", "left", "right"] as const;
export type NameFade = (typeof NAME_FADES)[number];

export const NAME_FADE_LABELS: Record<NameFade, string> = {
  bottom: "Bottom",
  top: "Top",
  left: "Left",
  right: "Right",
};

/** The fade before one is picked: the phone's cell is tall and narrow, the desktop's is wide. */
export const PHONE_NAME_FADE: NameFade = "bottom";
export const DESKTOP_NAME_FADE: NameFade = "left";

// Lives in its own module so the root layout, a server component, can read it.
export { THEME_COLORS } from "@/lib/themeColors";

type SettingsState = {
  theme: ThemeKey;
  font: FontKey;
  gridMode: GridMode;
  /** Height of the day-total chart; dragged by its top edge. */
  chartHeight: number;
  chartStyle: ChartStyle;
  /** Null until one is picked: each layout then uses its own default. */
  nameFade: NameFade | null;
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
  setChartStyle: (style: ChartStyle) => void;
  setNameFade: (fade: NameFade) => void;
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
      chartStyle: "overlay",
      nameFade: null,
      view: "today",
      vibration: true,
      restTimer: true,
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setGridMode: (gridMode) => set({ gridMode }),
      setChartHeight: (chartHeight) => set({ chartHeight }),
      setChartStyle: (chartStyle) => set({ chartStyle }),
      setNameFade: (nameFade) => set({ nameFade }),
      setView: (view) => set({ view }),
      setVibration: (vibration) => set({ vibration }),
      setRestTimer: (restTimer) => set({ restTimer }),
    }),
    { name: "habit-journal/settings" },
  ),
);
