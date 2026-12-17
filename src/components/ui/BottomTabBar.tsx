"use client";

import {
  DumbbellIcon,
  GridIcon,
  JournalIcon,
  MoreIcon,
  TodayIcon,
  WeekIcon,
} from "@/components/ui/icons";
import { VIEW_LABELS, type ViewKey } from "@/components/ui/ViewSwitcher";
import { TAB_BAR_HEIGHT } from "@/lib/phoneChrome";

// The height lives in phoneChrome.ts, with the offsets built from it.
export { TAB_BAR_HEIGHT };

type Slot = { view: ViewKey; Icon: typeof TodayIcon };

/** Lifts takes the third slot while some habit tracks workouts; Weekly takes it otherwise. */
function barSlots(hasWorkouts: boolean): Slot[] {
  return [
    { view: "today", Icon: TodayIcon },
    { view: "grid", Icon: GridIcon },
    hasWorkouts ? { view: "lifts", Icon: DumbbellIcon } : { view: "weekly", Icon: WeekIcon },
    { view: "journal", Icon: JournalIcon },
  ];
}

/** The four views the bar holds. The More sheet holds the rest. */
export function barViews(hasWorkouts: boolean): ViewKey[] {
  return barSlots(hasWorkouts).map((slot) => slot.view);
}

/**
 * The phone's main navigation, fixed to the bottom edge: four views and More.
 * More reads as active while a view from the More sheet is showing.
 */
export function BottomTabBar({
  view,
  hasWorkouts,
  onChange,
  onMore,
}: {
  view: ViewKey;
  hasWorkouts: boolean;
  onChange: (view: ViewKey) => void;
  onMore: () => void;
}) {
  const slots = barSlots(hasWorkouts);
  const moreActive = !slots.some((slot) => slot.view === view);

  return (
    <nav
      aria-label="Views"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-safe"
      style={{ height: `calc(${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom))` }}
    >
      <div role="tablist" aria-label="View" className="grid h-full grid-cols-5">
        {slots.map(({ view: key, Icon }) => (
          <Tab key={key} label={VIEW_LABELS[key]} active={key === view} onClick={() => onChange(key)}>
            <Icon className="h-[22px] w-[22px]" />
          </Tab>
        ))}
        <Tab label="More" active={moreActive} popup onClick={onMore}>
          <MoreIcon className="h-[22px] w-[22px]" />
        </Tab>
      </div>
    </nav>
  );
}

/** One slot: an icon over its label, the full 56px tall and a fifth of the width. */
function Tab({
  label,
  active,
  popup = false,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  /** Opens a sheet rather than a view. */
  popup?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-haspopup={popup ? "dialog" : undefined}
      onClick={onClick}
      className={`flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11.5px] font-medium transition-colors duration-150 ${
        active ? "text-accent-strong" : "text-muted hover:text-ink"
      }`}
    >
      {children}
      {label}
    </button>
  );
}
