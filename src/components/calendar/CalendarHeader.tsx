"use client";

import { Button } from "@/components/ui/Button";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { SettingsMenu } from "@/components/ui/SettingsMenu";
import { ViewSwitcher, type ViewKey } from "@/components/ui/ViewSwitcher";
import { GridModeSwitcher } from "./GridModeSwitcher";
import type { GridMode } from "./HabitCell";
import { MonthSelector } from "./MonthSelector";

const PHONE_ARROW =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-35";

export function CalendarHeader({
  phone,
  view,
  onViewChange,
  hiddenViews,
  periodLabel,
  showMonthSelector,
  year,
  month,
  onMonthChange,
  onPrev,
  onNext,
  onToday,
  todayLabel,
  prevLabel,
  nextLabel,
  nextDisabled = false,
  gridMode,
  onGridModeChange,
  onManageHabits,
  email,
  onSignOut,
  syncBadge,
}: {
  /** One compact row: ‹ period › and Today. The tab bar and the More sheet hold the rest. */
  phone: boolean;
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  hiddenViews?: readonly ViewKey[];
  periodLabel: string | null;
  showMonthSelector: boolean;
  year: number;
  month: number;
  onMonthChange: (year: number, month: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  todayLabel: string;
  prevLabel: string;
  nextLabel: string;
  /** Today stops at today: nothing can be logged on a later day. */
  nextDisabled?: boolean;
  gridMode: GridMode | null;
  onGridModeChange: (mode: GridMode) => void;
  onManageHabits: () => void;
  email: string | null;
  onSignOut: () => void;
  /** The sync badge; renders nothing while everything has synced. */
  syncBadge?: React.ReactNode;
}) {
  if (phone) {
    return (
      <header className="shrink-0 border-b border-line bg-page pt-safe">
        <div className="flex h-14 items-center gap-1 px-2">
          {periodLabel === null ? (
            <h2 className="min-w-0 flex-1 truncate px-2 text-[17px] font-semibold tracking-[-0.015em] text-ink">
              {view === "lifts" ? "Lifts" : "All entries"}
            </h2>
          ) : (
            <>
              <button type="button" onClick={onPrev} aria-label={prevLabel} className={PHONE_ARROW}>
                <ChevronLeftIcon className="h-5 w-5" />
              </button>
              <h2 className="min-w-0 flex-1 truncate text-center text-[17px] font-semibold tracking-[-0.015em] text-ink">
                {periodLabel}
              </h2>
              <button type="button" onClick={onNext} disabled={nextDisabled} aria-label={nextLabel} className={PHONE_ARROW}>
                <ChevronRightIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onToday}
                className="ml-1 flex h-11 shrink-0 items-center rounded-sm border border-line-strong bg-surface px-3.5 text-[14.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
              >
                {todayLabel}
              </button>
            </>
          )}
          {syncBadge}
        </div>
      </header>
    );
  }

  return (
    <header className="shrink-0 border-b border-line bg-page">
      <div className="flex items-center justify-between gap-4 px-4 pt-3 sm:px-6">
        <h1 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          Habit Journal
        </h1>
        <div className="flex items-center gap-2">
          {syncBadge}
          <SettingsMenu />
          {email && (
            <span className="hidden max-w-[180px] truncate text-[13.5px] text-muted sm:inline">
              {email}
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 pb-3 pt-2.5 sm:px-6">
        {periodLabel === null && (
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            {view === "lifts" ? "Lifts" : "All entries"}
          </h2>
        )}

        {periodLabel !== null && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              aria-label={prevLabel}
              className="flex h-8 w-8 items-center justify-center rounded-sm text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink"
            >
              <ChevronLeftIcon className="h-[18px] w-[18px]" />
            </button>
            <h2 className="min-w-[150px] text-center text-[17px] font-semibold tracking-[-0.015em] text-ink sm:min-w-[190px] sm:text-left">
              {periodLabel}
            </h2>
            <button
              type="button"
              onClick={onNext}
              disabled={nextDisabled}
              aria-label={nextLabel}
              className="flex h-8 w-8 items-center justify-center rounded-sm text-ink-soft transition-colors duration-150 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronRightIcon className="h-[18px] w-[18px]" />
            </button>
            <Button size="sm" variant="secondary" className="ml-1.5" onClick={onToday}>
              {todayLabel}
            </Button>
          </div>
        )}

        {showMonthSelector && (
          <MonthSelector year={year} month={month} onChange={onMonthChange} />
        )}

        <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
          {gridMode && <GridModeSwitcher value={gridMode} onChange={onGridModeChange} />}
          <ViewSwitcher value={view} onChange={onViewChange} hidden={hiddenViews} />
          <Button size="sm" variant="secondary" onClick={onManageHabits}>
            Habits
          </Button>
        </div>
      </div>
    </header>
  );
}
