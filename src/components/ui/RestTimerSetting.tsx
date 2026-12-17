"use client";

import { SwitchRow } from "@/components/ui/SwitchRow";
import { useSettings } from "@/lib/store/settings";

/**
 * The Look menu's Rest timer switch. Desktops cannot vibrate, so there is no
 * Vibration switch beside it; phones have both in the More sheet.
 */
export function RestTimerSetting() {
  const on = useSettings((s) => s.restTimer);
  const setRestTimer = useSettings((s) => s.setRestTimer);

  return (
    <>
      <p className="pb-2 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
        Gym
      </p>
      <SwitchRow label="Rest timer" hint="Starts when ✓ logs a set" on={on} onChange={setRestTimer} />
    </>
  );
}
