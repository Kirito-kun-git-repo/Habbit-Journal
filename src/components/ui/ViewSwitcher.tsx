"use client";

export const VIEWS = ["today", "grid", "journal", "weekly", "consistency", "lifts"] as const;
export type ViewKey = (typeof VIEWS)[number];

export const VIEW_LABELS: Record<ViewKey, string> = {
  today: "Today",
  grid: "Grid",
  journal: "Journal",
  weekly: "Weekly",
  consistency: "Consistency",
  lifts: "Lifts",
};

export function ViewSwitcher({
  value,
  onChange,
  hidden = [],
}: {
  value: ViewKey;
  onChange: (view: ViewKey) => void;
  /** Tabs not on offer right now, e.g. Lifts before any habit tracks a workout. */
  hidden?: readonly ViewKey[];
}) {
  return (
    <div
      role="tablist"
      aria-label="View"
      className="quiet-scroll inline-flex max-w-full overflow-x-auto rounded-sm border border-line-strong bg-sunken p-0.5"
    >
      {VIEWS.filter((view) => !hidden.includes(view)).map((view) => {
        const active = view === value;
        return (
          <button
            key={view}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(view)}
            className={`rounded-xs px-2.5 py-1.5 text-[14px] font-medium transition-colors duration-150 sm:px-3 ${
              active
                ? "bg-surface text-ink shadow-[0_1px_2px_rgba(38,35,31,0.08)]"
                : "text-muted hover:text-ink"
            }`}
          >
            {VIEW_LABELS[view]}
          </button>
        );
      })}
    </div>
  );
}
