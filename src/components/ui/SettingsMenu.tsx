"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { InstallRow } from "@/components/pwa/InstallRow";
import { IosInstallSheet } from "@/components/pwa/IosInstallSheet";
import { RestTimerSetting } from "./RestTimerSetting";
import {
  CHART_STYLES,
  CHART_STYLE_LABELS,
  DESKTOP_NAME_FADE,
  FONTS,
  FONT_LABELS,
  JOURNAL_LAYOUTS,
  PHONE_DAY_CHOICES,
  PHONE_DAYS_LABELS,
  JOURNAL_LAYOUT_LABELS,
  LIFTS_LAYOUTS,
  LIFTS_LAYOUT_LABELS,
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

const HEADING = "pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted";
const OPTION = "rounded-sm border transition-colors duration-150 max-md:min-h-11";
const ON = "border-accent bg-accent-tint text-ink";
const OFF = "border-line-strong text-ink-soft hover:bg-sunken";

export type LookSection = {
  id: string;
  title: string;
  /** The choice in force, in words: for a row that shows it closed. */
  value: string;
  /** The row's badge on the phone: a letter on a colour. */
  letter: string;
  color: string;
  body: ReactNode;
};

/**
 * Every Look setting as a titled block of choices. The Look menu lists them
 * all on a desktop; the More sheet shows each as a row that opens.
 */
export function useLookSections(defaultFade: NameFade, phone = false): LookSection[] {
  const settings = useSettings();
  const fade = settings.nameFade ?? defaultFade;

  /** A row of text choices: two or more buttons of equal width. */
  const choices = <K extends string>(
    keys: readonly K[],
    labels: Record<K, string>,
    current: K,
    pick: (key: K) => void,
  ) => (
    <div className={`grid gap-1.5 ${keys.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={current === key}
          onClick={() => pick(key)}
          className={`${OPTION} px-2 py-1.5 text-[13.5px] ${current === key ? ON : OFF}`}
        >
          {labels[key]}
        </button>
      ))}
    </div>
  );

  const all: LookSection[] = [
    {
      id: "theme",
      title: "Theme",
      value: THEME_LABELS[settings.theme],
      letter: "T",
      color: "#f97316",
      body: (
        <div className="grid grid-cols-2 gap-1.5">
          {THEMES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={settings.theme === key}
              onClick={() => settings.setTheme(key)}
              className={`${OPTION} flex items-center gap-2 px-2 py-1.5 text-[13.5px] ${
                settings.theme === key ? ON : OFF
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
      ),
    },
    {
      id: "chart",
      title: "Grid chart",
      value: CHART_STYLE_LABELS[settings.chartStyle],
      letter: "G",
      color: "#14b8a6",
      body: (
        <div className="grid grid-cols-2 gap-1.5">
          {CHART_STYLES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={settings.chartStyle === key}
              onClick={() => settings.setChartStyle(key)}
              className={`${OPTION} flex flex-col items-center gap-1.5 px-1.5 py-2 text-[12.5px] leading-tight ${
                settings.chartStyle === key ? ON : OFF
              }`}
            >
              <ChartGlyph style={key} />
              {CHART_STYLE_LABELS[key]}
            </button>
          ))}
        </div>
      ),
    },
    {
      id: "fade",
      title: "Habit photo fades to",
      value: NAME_FADE_LABELS[fade],
      letter: "F",
      color: "#eab308",
      body: (
        <div className="grid grid-cols-4 gap-1.5">
          {NAME_FADES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={fade === key}
              onClick={() => settings.setNameFade(key)}
              className={`${OPTION} flex flex-col items-center gap-1.5 px-1 py-2 text-[12.5px] leading-tight ${
                fade === key ? ON : OFF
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
      ),
    },
    {
      id: "phoneDays",
      title: "Days across the Grid",
      value: PHONE_DAYS_LABELS[settings.phoneDays],
      letter: "D",
      color: "#10b981",
      body: choices(PHONE_DAY_CHOICES, PHONE_DAYS_LABELS, settings.phoneDays, settings.setPhoneDays),
    },
    {
      id: "lifts",
      title: "Lifts layout",
      value: LIFTS_LAYOUT_LABELS[settings.liftsLayout],
      letter: "L",
      color: "#f43f5e",
      body: choices(LIFTS_LAYOUTS, LIFTS_LAYOUT_LABELS, settings.liftsLayout, settings.setLiftsLayout),
    },
    {
      id: "journal",
      title: "Journal layout",
      value: JOURNAL_LAYOUT_LABELS[settings.journalLayout],
      letter: "J",
      color: "#3b82f6",
      body: choices(JOURNAL_LAYOUTS, JOURNAL_LAYOUT_LABELS, settings.journalLayout, settings.setJournalLayout),
    },
    {
      id: "font",
      title: "Typeface",
      value: FONT_LABELS[settings.font],
      letter: "A",
      color: "#a855f7",
      body: (
        <div className="space-y-1">
          {FONTS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={settings.font === key}
              onClick={() => settings.setFont(key)}
              style={{ fontFamily: FONT_VAR[key] }}
              className={`flex w-full items-center justify-between rounded-sm border px-2.5 py-1.5 text-[14px] transition-colors duration-150 max-md:min-h-11 ${
                settings.font === key ? ON : "border-transparent text-ink-soft hover:bg-sunken"
              }`}
            >
              {FONT_LABELS[key]}
              <span className="tabular text-[13px] text-muted">31</span>
            </button>
          ))}
        </div>
      ),
    },
  ];
  // Only the phone's Grid has a choice of days: the desktop shows what fits.
  return phone ? all : all.filter((section) => section.id !== "phoneDays");
}

/** Every Look setting, open, one under the other: the desktop's Look menu. */
export function LookOptions({ defaultFade }: { defaultFade: NameFade }) {
  const sections = useLookSections(defaultFade);
  return (
    <>
      {sections.map((section, index) => (
        <div key={section.id} className={index > 0 ? "pt-4" : ""}>
          <p className={HEADING}>{section.title}</p>
          {section.body}
        </div>
      ))}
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
