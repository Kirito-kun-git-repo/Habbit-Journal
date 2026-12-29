"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InstallRow } from "@/components/pwa/InstallRow";
import { IosInstallSheet } from "@/components/pwa/IosInstallSheet";
import { RestTimerSetting } from "./RestTimerSetting";
import {
  CHART_STYLES,
  CHART_STYLE_LABELS,
  DESKTOP_NAME_FADE,
  FONTS,
  FONT_LABELS,
  NAME_FADES,
  NAME_FADE_LABELS,
  THEMES,
  THEME_LABELS,
  useSettings,
  type ChartStyle,
  type FontKey,
  type NameFade,
  type ThemeKey,
} from "@/lib/store/settings";

const THEME_SWATCH: Record<ThemeKey, string[]> = {
  light: ["#f7f8fa", "#3b82f6"],
  warm: ["#faf8f4", "#f97316"],
  dark: ["#1f2126", "#fb923c"],
  midnight: ["#151b23", "#38bdf8"],
};

const FONT_VAR: Record<FontKey, string> = {
  inter: "var(--font-inter)",
  montserrat: "var(--font-montserrat)",
  poppins: "var(--font-poppins)",
  lexend: "var(--font-lexend)",
  courier: "var(--font-courier)",
};

export function SettingsMenu() {
  const theme = useSettings((s) => s.theme);
  const [open, setOpen] = useState(false);
  // On an iPad the install steps open in a sheet, after the menu closes.
  const [iosSteps, setIosSteps] = useState(false);
  const closeIosSteps = useCallback(() => setIosSteps(false), []);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 items-center gap-2 rounded-sm border border-line-strong bg-surface px-2.5 text-[13.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
      >
        <span className="flex gap-[3px]" aria-hidden="true">
          {THEME_SWATCH[theme].map((c) => (
            <span key={c} className="h-3 w-3 rounded-full border border-line" style={{ background: c }} />
          ))}
        </span>
        Look
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance"
          className="anim-rise absolute right-0 z-50 mt-1.5 max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto rounded-md border border-line bg-surface p-3 shadow-[0_6px_24px_rgba(0,0,0,0.14)]"
        >
          <LookOptions defaultFade={DESKTOP_NAME_FADE} />
          <RestTimerSetting />
          <InstallRow
            className="pt-4"
            onIosSteps={() => {
              setOpen(false);
              setIosSteps(true);
            }}
          />
        </div>
      )}
      <IosInstallSheet open={iosSteps} onClose={closeIosSteps} />
    </div>
  );
}

/**
 * The theme swatches and the typeface list. The Look menu shows them on
 * desktop; the More sheet shows them on phones, where each row grows to a
 * 44px target.
 */
export function LookOptions({ defaultFade }: { defaultFade: NameFade }) {
  const { theme, font, chartStyle, nameFade, setTheme, setFont, setChartStyle, setNameFade } = useSettings();
  const fade = nameFade ?? defaultFade;

  return (
    <>
      <p className="pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Theme
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {THEMES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={theme === key}
            onClick={() => setTheme(key)}
            className={`flex items-center gap-2 rounded-sm border px-2 py-1.5 text-[13.5px] transition-colors duration-150 max-md:min-h-11 ${
              theme === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-line-strong text-ink-soft hover:bg-sunken"
            }`}
          >
            <span
              className="h-4 w-4 shrink-0 rounded-full border border-line"
              style={{
                background: `linear-gradient(135deg, ${THEME_SWATCH[key][0]} 50%, ${THEME_SWATCH[key][1]} 50%)`,
              }}
              aria-hidden="true"
            />
            {THEME_LABELS[key]}
          </button>
        ))}
      </div>

      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Grid chart
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {CHART_STYLES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={chartStyle === key}
            onClick={() => setChartStyle(key)}
            className={`flex flex-col items-center gap-1.5 rounded-sm border px-1.5 py-2 text-[12.5px] leading-tight transition-colors duration-150 max-md:min-h-11 ${
              chartStyle === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-line-strong text-ink-soft hover:bg-sunken"
            }`}
          >
            <ChartGlyph style={key} />
            {CHART_STYLE_LABELS[key]}
          </button>
        ))}
      </div>

      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Habit photo fades to
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        {NAME_FADES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={fade === key}
            onClick={() => setNameFade(key)}
            className={`flex flex-col items-center gap-1.5 rounded-sm border px-1 py-2 text-[12.5px] leading-tight transition-colors duration-150 max-md:min-h-11 ${
              fade === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-line-strong text-ink-soft hover:bg-sunken"
            }`}
          >
            <span
              className="h-6 w-8 rounded-[5px] border border-line"
              style={{
                background: `linear-gradient(${FADE_ANGLE[key]}deg, var(--color-line-strong) 15%, var(--color-accent) 75%)`,
              }}
              aria-hidden="true"
            />
            {NAME_FADE_LABELS[key]}
          </button>
        ))}
      </div>

      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Typeface
      </p>
      <div className="space-y-1">
        {FONTS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={font === key}
            onClick={() => setFont(key)}
            style={{ fontFamily: FONT_VAR[key] }}
            className={`flex w-full items-center justify-between rounded-sm border px-2.5 py-1.5 text-[14px] transition-colors duration-150 max-md:min-h-11 ${
              font === key
                ? "border-accent bg-accent-tint text-ink"
                : "border-transparent text-ink-soft hover:bg-sunken"
            }`}
          >
            {FONT_LABELS[key]}
            <span className="tabular text-[13px] text-muted">31</span>
          </button>
        ))}
      </div>
    </>
  );
}

const FADE_ANGLE: Record<NameFade, number> = { bottom: 180, top: 0, left: 270, right: 90 };

/** A small drawing of a chart style: three stacks of blocks and the trend line. */
function ChartGlyph({ style }: { style: ChartStyle }) {
  const bands = style === "bands";
  const stacks = [2, 1, 3];
  const base = 30;
  return (
    <svg viewBox="0 0 48 32" className="h-8 w-12" aria-hidden="true">
      {stacks.map((count, i) =>
        Array.from({ length: count }, (_, k) => (
          <rect
            key={`${i}-${k}`}
            x={4 + i * 15}
            y={base - 5 - k * (bands ? 5 : 7)}
            width="10"
            height={bands ? 3.5 : 5}
            rx="1.5"
            fill={["#F43F5E", "#3B82F6", "#22C55E"][k]}
          />
        )),
      )}
      <path
        d={bands ? "M9,7 C16,7 16,10 24,10 C32,10 32,3 39,3" : "M9,16 C16,16 16,23 24,23 C32,23 32,9 39,9"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
