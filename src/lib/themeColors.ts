import type { ThemeKey } from "@/lib/store/settings";

/**
 * Each theme's page colour (--t-page in globals.css), for the browser's
 * theme-color bar. Its own module, without "use client", so the root layout
 * (a server component) can read it for the no-flash script.
 */
export const THEME_COLORS: Record<ThemeKey, string> = {
  warm: "#faf8f4",
  light: "#f7f8fa",
  dark: "#17181c",
  midnight: "#0d1117",
};
