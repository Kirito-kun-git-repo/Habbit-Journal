"use client";

import { useEffect, useRef } from "react";
import { useBackClose } from "@/lib/hooks/useBackClose";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export type ModalVariant = "drawer" | "full" | "center";

// "drawer" is a bottom sheet below 640 px and a side drawer from 640 px. On a
// phone, data-drawer lets globals.css drop the rest pill to the screen edge
// and pad the sheet to leave it room.
// "full" is a full-height sheet below 768 px (a phone) and the same side
// drawer from 768 px. Its children own the scrolling: a header and a footer
// that stay put around a body that scrolls.
// "center" is a card in the middle of the screen at every width, on a darker
// backdrop: for a dialog that is looked at more than typed in. Its children own
// the scrolling and the background. It grows out of `origin` (the thing that
// was tapped) and, while `closing`, goes back to it.
const DIM = "bg-[rgba(38,35,31,0.28)]";
const LAYOUT: Record<ModalVariant, { frame: string; panel: string; backdrop?: string }> = {
  drawer: {
    frame: "fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end",
    panel:
      "anim-rise relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-md border border-line bg-surface shadow-[0_-4px_24px_rgba(38,35,31,0.1)] sm:anim-slide sm:max-h-none sm:h-full sm:w-[460px] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:shadow-[-4px_0_24px_rgba(38,35,31,0.08)] quiet-scroll",
  },
  full: {
    frame: "fixed inset-0 z-50 flex items-stretch justify-center md:justify-end",
    panel:
      "anim-rise relative flex h-[100dvh] w-full flex-col overflow-hidden bg-surface md:anim-slide md:h-full md:w-[460px] md:overflow-y-auto md:border-l md:border-line md:shadow-[-4px_0_24px_rgba(38,35,31,0.08)] quiet-scroll",
  },
  center: {
    // Clear of the notch and the gesture bar, and never closer than 12px to an edge.
    frame:
      "fixed inset-0 z-50 flex items-center justify-center px-3 py-[max(0.75rem,env(safe-area-inset-top),env(safe-area-inset-bottom))]",
    panel:
      "relative flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-[26px] bg-surface shadow-[0_18px_56px_rgba(20,16,12,0.36)]",
    backdrop: "bg-[rgba(24,21,18,0.5)] backdrop-blur-[3px]",
  },
};

/**
 * A side drawer on desktop and a bottom sheet on a narrow screen; with
 * `variant="full"`, a full-height sheet on a phone; with `variant="center"`,
 * a card in the middle of the screen. Traps focus, restores it
 * on close, and closes on Escape, on a backdrop click and on the phone's back
 * button. Focus starts on the
 * control marked `data-autofocus`, if any. Pass a stable `onClose`: a new one
 * moves focus again.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  variant = "drawer",
  origin,
  closing = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  variant?: ModalVariant;
  /** "center" only: the middle of what opened the dialog, in viewport pixels. */
  origin?: { x: number; y: number };
  /** "center" only: plays the way out. The owner unmounts the dialog when it is over. */
  closing?: boolean;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  useBackClose(onClose, open);

  useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement as HTMLElement | null;

    const panel = panelRef.current;
    // A control marked data-autofocus (a dialog's safe choice) first, else the first control.
    (
      panel?.querySelector<HTMLElement>("[data-autofocus]:not([disabled])") ??
      panel?.querySelector<HTMLElement>(FOCUSABLE)
    )?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      // With one dialog over another, the keys belong to the one on top: the last in the page.
      const panels = document.querySelectorAll("[data-modal-panel]");
      if (panel && panels[panels.length - 1] !== panel) return;
      if (event.key === "Escape") {
        // An open combobox closes its own list first; the next Escape gets here.
        const target = event.target as Element | null;
        if (target?.closest?.('[role="combobox"][aria-expanded="true"]')) return;
        // So does a rename field: its Escape drops the edit.
        if (target?.closest?.("[data-own-escape]")) return;
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null,
      );
      // Every control is disabled (a dialog that is busy): keep focus where it is, inside the panel.
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      restoreTo.current?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;

  const layout = LAYOUT[variant];
  const center = variant === "center";
  // How far the tapped thing is from the middle of the screen, where the card sits.
  const from =
    center && origin
      ? ({
          ["--pop-x" as string]: `${Math.round(origin.x - window.innerWidth / 2)}px`,
          ["--pop-y" as string]: `${Math.round(origin.y - window.innerHeight / 2)}px`,
        } as React.CSSProperties)
      : undefined;
  return (
    <div className={layout.frame}>
      <div
        className={`${closing ? "anim-fade-out" : "anim-fade"} absolute inset-0 ${layout.backdrop ?? DIM}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-modal-panel=""
        data-drawer={variant === "drawer" ? "" : undefined}
        className={center ? `${closing ? "anim-pop-out" : "anim-pop"} ${layout.panel}` : layout.panel}
        style={from}
      >
        {children}
      </div>
    </div>
  );
}
