"use client";

import { useId } from "react";
import { CloseIcon, ShareIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";

const STEP =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-tint text-[13.5px] font-semibold text-accent-strong";

/**
 * Safari on an iPhone or iPad has no install prompt: the app goes on the
 * home screen from the Share menu. These are the three taps.
 */
export function IosInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId}>
      <div className="pb-safe">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-5 pr-2.5">
          <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
            Install Habit Journal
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

        <ol className="space-y-4 px-5 py-5 text-[15px] leading-relaxed text-ink-soft">
          <li className="flex items-start gap-3">
            <span className={STEP}>1</span>
            <span>
              Tap the Share button{" "}
              <ShareIcon className="inline-block h-[18px] w-[18px] align-[-3px] text-accent-strong" /> in
              Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className={STEP}>2</span>
            <span>
              Scroll and tap <strong className="font-semibold text-ink">Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className={STEP}>3</span>
            <span>
              Tap <strong className="font-semibold text-ink">Add</strong>.
            </span>
          </li>
        </ol>
        <p className="px-5 pb-5 text-[13.5px] text-muted">
          Habit Journal then opens from your home screen, full screen.
        </p>
      </div>
    </Modal>
  );
}
