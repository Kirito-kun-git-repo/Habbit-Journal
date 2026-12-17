"use client";

import { useEffect } from "react";
import { THEME_COLORS, useSettings } from "@/lib/store/settings";

/**
 * Mirrors the persisted theme and typeface onto <html>, and the theme's page
 * colour onto the browser's bar. The inline script in the layout sets these
 * before first paint; this keeps them in step afterwards.
 */
export function SettingsSync() {
  const theme = useSettings((s) => s.theme);
  const font = useSettings((s) => s.font);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Every tag: the layout script may have added one ahead of Next's.
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = THEME_COLORS[theme];
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.font = font;
  }, [font]);

  return null;
}
