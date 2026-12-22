"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export type ModalVariant = "drawer" | "full";

// "drawer" is a bottom sheet below 640 px and a side drawer from 640 px. On a
// phone, data-drawer lets globals.css drop the rest pill to the screen edge
// and pad the sheet to leave it room.
// "full" is a full-height sheet below 768 px (a phone) and the same side
// drawer from 768 px. Its children own the scrolling: a header and a footer
// that stay put around a body that scrolls.
const LAYOUT: Record<ModalVariant, { frame: string; panel: string }> = {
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
};

/**
 * A side drawer on desktop and a bottom sheet on a narrow screen; with
 * `variant="full"`, a full-height sheet on a phone. Traps focus, restores it
 * on close, and closes on Escape or backdrop click. Focus starts on the
 * control marked `data-autofocus`, if any. Pass a stable `onClose`: a new one
 * moves focus again.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  variant = "drawer",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  variant?: ModalVariant;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);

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
      restoreTo.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const layout = LAYOUT[variant];
  return (
    <div className={layout.frame}>
      <div
        className="anim-fade absolute inset-0 bg-[rgba(38,35,31,0.28)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-drawer={variant === "drawer" ? "" : undefined}
        className={layout.panel}
      >
        {children}
      </div>
    </div>
  );
}
