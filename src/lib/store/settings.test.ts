import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEMES, THEME_COLORS, useSettings } from "./settings";

const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");

describe("THEME_COLORS", () => {
  it("matches each theme's page colour in globals.css", () => {
    for (const theme of THEMES) {
      const block = css.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`));
      const page = block?.[1].match(/--t-page:\s*(#[0-9a-f]{6})/i)?.[1];
      expect(THEME_COLORS[theme], theme).toBe(page);
    }
  });
});

describe("phone settings", () => {
  afterEach(() => {
    useSettings.setState({ vibration: true, restTimer: true });
    vi.restoreAllMocks();
  });

  it("vibration and the rest timer start on", () => {
    expect(useSettings.getState().vibration).toBe(true);
    expect(useSettings.getState().restTimer).toBe(true);
  });

  it("setVibration and setRestTimer switch them", () => {
    // Node has no localStorage, so persist warns on every write. Quiet it here.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    useSettings.getState().setVibration(false);
    useSettings.getState().setRestTimer(false);
    expect(useSettings.getState().vibration).toBe(false);
    expect(useSettings.getState().restTimer).toBe(false);
  });
});
