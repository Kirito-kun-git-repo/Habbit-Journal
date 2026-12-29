"use client";

import { useCallback, useId, useState } from "react";
import { InstallRow } from "@/components/pwa/InstallRow";
import { IosInstallSheet } from "@/components/pwa/IosInstallSheet";
import { barViews } from "@/components/ui/BottomTabBar";
import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { useLookSections } from "@/components/ui/SettingsMenu";
import { VIEW_LABELS, type ViewKey } from "@/components/ui/ViewSwitcher";
import { PHONE_NAME_FADE, useSettings } from "@/lib/store/settings";

const HEADING = "px-1 pb-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-muted";
/** A group of rows: one rounded card, a line between rows. */
const GROUP = "overflow-hidden rounded-[18px] border border-line bg-surface [&>*+*]:border-t [&>*+*]:border-line";
const ROW = "flex min-h-[54px] w-full items-center gap-3 px-3.5 py-2 text-left transition-colors duration-150 hover:bg-sunken";

/** The numbers on the account card. */
export type MoreStats = { habits: number; daysLogged: number; lastWeek: number };

/** A row's badge: a letter on a colour. */
function Badge({ letter, color }: { letter: string; color: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[11px] text-[15px] font-extrabold text-white"
      style={{ backgroundColor: color }}
    >
      {letter}
    </span>
  );
}

function RowText({ title, hint }: { title: string; hint?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold text-ink">{title}</span>
      {hint && <span className="block truncate text-[12.5px] font-medium text-muted">{hint}</span>}
    </span>
  );
}

const VIEW_BADGE: Partial<Record<ViewKey, { letter: string; color: string; hint: string }>> = {
  weekly: { letter: "W", color: "#3b82f6", hint: "Scores for each week" },
  consistency: { letter: "%", color: "#22c55e", hint: "Month by month" },
};

// Lifts never shows here: while a habit tracks workouts it has a slot in the
// bar, and while none does it is not on offer at all.
const SHEET_VIEWS: readonly ViewKey[] = ["weekly", "consistency"];

/**
 * Everything the phone's tab bar has no room for: the other views, the habit
 * manager, the look, the phone switches, the install offer and the account.
 */
export function MoreSheet({
  open,
  onClose,
  view,
  onViewChange,
  hasWorkouts,
  onManageHabits,
  email,
  onSignOut,
  stats,
}: {
  stats: MoreStats;
  open: boolean;
  onClose: () => void;
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  hasWorkouts: boolean;
  onManageHabits: () => void;
  email: string | null;
  onSignOut: () => void;
}) {
  const titleId = useId();
  const vibration = useSettings((s) => s.vibration);
  const restTimer = useSettings((s) => s.restTimer);
  const setVibration = useSettings((s) => s.setVibration);
  const setRestTimer = useSettings((s) => s.setRestTimer);
  // iPhone Safari's install steps: their own sheet, opened as this one closes.
  const [iosSteps, setIosSteps] = useState(false);
  const closeIosSteps = useCallback(() => setIosSteps(false), []);
  const inBar = barViews(hasWorkouts);
  const views = SHEET_VIEWS.filter((key) => !inBar.includes(key));

  const look = useLookSections(PHONE_NAME_FADE, true);
  // One Look row is open at a time; each closed row shows its choice.
  const [openLook, setOpenLook] = useState<string | null>(null);
  const switchRow = (title: string, hint: string, letter: string, color: string, on: boolean, set: (on: boolean) => void) => (
    <button type="button" role="switch" aria-checked={on} aria-label={title} onClick={() => set(!on)} className={ROW}>
      <Badge letter={letter} color={color} />
      <RowText title={title} hint={hint} />
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 ${on ? "bg-accent" : "bg-line-strong"}`}
      >
        <span
          className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-150 ${
            on ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );

  return (
    <>
      <Modal open={open} onClose={onClose} labelledBy={titleId}>
        <div className="soft pb-safe">
          <div className="flex items-center justify-between gap-3 py-1.5 pl-5 pr-2.5">
            <h2 id={titleId} className="text-[20px] font-extrabold tracking-[-0.025em] text-ink">
              More
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-5 px-4 pb-5 pt-1">
            {/* The account, with three numbers of the journal so far. */}
            <section
              aria-label="Account"
              data-more-account
              className="rounded-[22px] bg-[linear-gradient(135deg,#2a2522,#1f1c19)] p-4 text-white"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-accent text-[19px] font-extrabold uppercase"
                >
                  {(email ?? "?").charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15.5px] font-bold">{email ?? "Signed in"}</p>
                  <p className="text-[12.5px] font-medium text-white/60">Your journal</p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex h-10 shrink-0 items-center rounded-full bg-white/10 px-3.5 text-[13.5px] font-semibold transition-colors duration-150 hover:bg-white/20"
                >
                  Sign out
                </button>
              </div>
              <dl className="mt-3.5 grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    [stats.habits, stats.habits === 1 ? "habit" : "habits"],
                    [stats.daysLogged, "days logged"],
                    [stats.lastWeek, "logs, last 7 days"],
                  ] as const
                ).map(([value, label]) => (
                  <div key={label} className="rounded-[12px] bg-white/[0.08] px-1 py-2">
                    <dd className="tabular text-[18px] font-extrabold leading-tight">{value}</dd>
                    <dt className="text-[10.5px] font-medium text-white/60">{label}</dt>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className={HEADING}>Views</h3>
              <div className={GROUP}>
                {views.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-current={key === view ? "page" : undefined}
                    onClick={() => {
                      onViewChange(key);
                      onClose();
                    }}
                    className={`${ROW} ${key === view ? "bg-accent-tint" : ""}`}
                  >
                    <Badge letter={VIEW_BADGE[key]?.letter ?? "V"} color={VIEW_BADGE[key]?.color ?? "#6366f1"} />
                    <RowText title={VIEW_LABELS[key]} hint={VIEW_BADGE[key]?.hint} />
                    <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3 className={HEADING}>Habits</h3>
              <div className={GROUP}>
                <button type="button" onClick={onManageHabits} className={ROW}>
                  <Badge letter="H" color="#f43f5e" />
                  <RowText title="Manage habits" hint={`${stats.habits} active`} />
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
                </button>
              </div>
            </section>

            <section aria-label="Look">
              <h3 className={HEADING}>Look</h3>
              <div className={GROUP}>
                {look.map((section) => {
                  const isOpen = openLook === section.id;
                  return (
                    <div key={section.id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenLook(isOpen ? null : section.id)}
                        className={ROW}
                      >
                        <Badge letter={section.letter} color={section.color} />
                        <RowText title={section.title} hint={section.value} />
                        <ChevronRightIcon
                          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${isOpen ? "rotate-90" : ""}`}
                        />
                      </button>
                      {isOpen && <div className="anim-rise px-3.5 pb-3.5 pt-1">{section.body}</div>}
                    </div>
                  );
                })}
              </div>
            </section>

            <section>
              <h3 className={HEADING}>Phone</h3>
              <div className={GROUP}>
                {switchRow("Vibration", "On ticks, sets and the end of a rest. Not on iPhone browsers.", "V", "#6366f1", vibration, setVibration)}
                {switchRow("Rest timer", "Starts when you tick off a set.", "R", "#0ea5e9", restTimer, setRestTimer)}
              </div>
            </section>

            <InstallRow
              onIosSteps={() => {
                onClose();
                setIosSteps(true);
              }}
            />
          </div>
        </div>
      </Modal>
      <IosInstallSheet open={iosSteps} onClose={closeIosSteps} />
    </>
  );
}
