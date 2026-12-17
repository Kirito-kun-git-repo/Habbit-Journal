"use client";

import { useCallback, useRef, useState } from "react";
import { IosInstallSheet } from "@/components/pwa/IosInstallSheet";
import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/icons";
import { useInstall } from "@/lib/hooks/useInstall";
import { useIsPhone } from "@/lib/hooks/useIsPhone";

/**
 * A one-time card at the end of Today on a phone, from the third day the app
 * is opened. ✕ puts it away for good, and so does using it once; the More
 * sheet keeps its Install row. It sits last because Chrome may fire
 * `beforeinstallprompt` after the list has rendered: a card above the rows
 * would push them down under a finger that is about to tick one.
 */
export function InstallBanner() {
  const isPhone = useIsPhone();
  const { platform, banner, prompt, dismissBanner } = useInstall();
  const [steps, setSteps] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  // The card is gone after this, so focus moves to Today's first heading, not <body>.
  // preventScroll: the card sits at the end of Today, and the page must not jump to the top.
  const dismiss = useCallback(() => {
    dismissBanner();
    area.current?.parentElement?.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true });
  }, [dismissBanner]);
  const closeSteps = useCallback(() => {
    setSteps(false);
    dismiss();
  }, [dismiss]);

  const install = async () => {
    if (platform === "ios") {
      setSteps(true);
      return;
    }
    // Accepted or turned down, the person has answered. Only a lost prompt keeps the card.
    if ((await prompt()) !== "unavailable") dismissBanner();
  };

  return (
    <>
      {isPhone && banner && (
        <section
          aria-label="Install the app"
          className="mt-8 flex items-center gap-2 rounded-sm border border-accent-soft bg-accent-tint py-1.5 pl-3.5 pr-1.5"
        >
          <p className="min-w-0 flex-1 text-[14px] leading-snug text-ink">
            <span className="font-semibold">Install Habit Journal</span> — open it from your home
            screen, full screen.
          </p>
          <Button variant="primary" size="lg" onClick={() => void install()} className="shrink-0">
            {platform === "ios" ? "How" : "Install"}
          </Button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismiss}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </section>
      )}
      {/* The sheet renders inside Today's swipe area: a swipe on it must not change the day. */}
      <div ref={area} data-no-swipe>
        <IosInstallSheet open={steps} onClose={closeSteps} />
      </div>
    </>
  );
}
