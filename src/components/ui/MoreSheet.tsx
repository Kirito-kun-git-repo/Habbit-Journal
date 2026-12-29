"use client";

import { useCallback, useId, useState } from "react";
import { InstallRow } from "@/components/pwa/InstallRow";
import { IosInstallSheet } from "@/components/pwa/IosInstallSheet";
import { barViews } from "@/components/ui/BottomTabBar";
import { ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { LookOptions } from "@/components/ui/SettingsMenu";
import { SwitchRow } from "@/components/ui/SwitchRow";
import { VIEW_LABELS, type ViewKey } from "@/components/ui/ViewSwitcher";
import { PHONE_NAME_FADE, useSettings } from "@/lib/store/settings";

const HEADING = "pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted";
const ROW =
  "flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border px-3.5 text-left text-[15px] font-medium transition-colors duration-150";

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
}: {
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

  return (
    <>
      <Modal open={open} onClose={onClose} labelledBy={titleId}>
        <div className="pb-safe">
          <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-2.5">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
              More
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-6 px-5 py-5">
            <section>
              <h3 className={HEADING}>Views</h3>
              <div className="space-y-1.5">
                {views.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-current={key === view ? "page" : undefined}
                    onClick={() => {
                      onViewChange(key);
                      onClose();
                    }}
                    className={`${ROW} ${
                      key === view
                        ? "border-accent bg-accent-tint text-ink"
                        : "border-line-strong text-ink-soft hover:bg-sunken"
                    }`}
                  >
                    {VIEW_LABELS[key]}
                    <ChevronRightIcon className="h-4 w-4 text-muted" />
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3 className={HEADING}>Habits</h3>
              <button
                type="button"
                onClick={onManageHabits}
                className={`${ROW} border-line-strong text-ink-soft hover:bg-sunken`}
              >
                Manage habits
                <ChevronRightIcon className="h-4 w-4 text-muted" />
              </button>
            </section>

            <section aria-label="Look">
              <LookOptions defaultFade={PHONE_NAME_FADE} />
            </section>

            <section>
              <h3 className={HEADING}>Phone</h3>
              <div className="space-y-1.5">
                <SwitchRow
                  label="Vibration"
                  hint="A short buzz on ticks, sets and the end of a rest. iPhone browsers cannot vibrate."
                  on={vibration}
                  onChange={setVibration}
                />
                <SwitchRow
                  label="Rest timer"
                  hint="Starts when you tick off a set."
                  on={restTimer}
                  onChange={setRestTimer}
                />
              </div>
            </section>

            <InstallRow
              onIosSteps={() => {
                onClose();
                setIosSteps(true);
              }}
            />

            <section>
              <h3 className={HEADING}>Account</h3>
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-[14.5px] text-ink-soft">{email ?? "Signed in"}</p>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex h-11 shrink-0 items-center rounded-sm border border-line-strong px-3.5 text-[14.5px] font-medium text-ink transition-colors duration-150 hover:bg-sunken"
                >
                  Sign out
                </button>
              </div>
            </section>
          </div>
        </div>
      </Modal>
      <IosInstallSheet open={iosSteps} onClose={closeIosSteps} />
    </>
  );
}
