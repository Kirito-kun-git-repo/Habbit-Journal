"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { TOAST_BOTTOM, TOAST_TOP } from "@/lib/phoneChrome";

export type ToastTone = "info" | "error" | "success";
export type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; message: string; tone: ToastTone; action?: ToastAction };

const ToastContext = createContext<{
  /** Returns the new toast's id, for `dismiss`. */
  notify: (message: string, tone?: ToastTone, action?: ToastAction) => number;
  /** Removes a toast early. An id that is already gone is ignored. */
  dismiss: (id: number) => void;
} | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const toneStyles: Record<ToastTone, string> = {
  info: "border-line-strong bg-surface text-ink",
  success: "border-accent-soft bg-accent-tint text-accent-strong",
  error: "border-[#e8cfca] bg-[#fdf3f1] text-danger",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info", action?: ToastAction) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, message, tone, action }]);
      // An Undo needs a moment longer to reach for than a plain notice.
      window.setTimeout(() => dismiss(id), action ? 5000 : 4500);
      return id;
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Phones stack toasts just above the tab bar, in thumb reach of Undo and
          clear of the header arrows, and above the rest-timer pill while it
          shows. While a sheet or the keyboard is up they move to the top (see
          globals.css). From 768px they sit bottom-right. */}
      <div
        className="toast-stack pointer-events-none fixed inset-x-0 bottom-[var(--toast-bottom)] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-0 md:items-end md:p-6"
        style={
          {
            "--toast-bottom": TOAST_BOTTOM,
            "--toast-top": TOAST_TOP,
          } as React.CSSProperties
        }
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`anim-rise pointer-events-auto flex w-full max-w-sm items-center gap-3 md:w-auto rounded-md border px-3.5 py-2.5 text-[14px] shadow-[0_2px_10px_rgba(38,35,31,0.07)] ${toneStyles[toast.tone]}`}
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                // Pressing it must not pull focus off a field: on a phone the stack follows
                // focus (globals.css), and moving mid-tap would swallow the click.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="-my-1 -mr-1.5 ml-auto shrink-0 rounded-sm px-2 py-1 text-[13.5px] max-md:flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center font-semibold text-accent-strong transition-colors duration-150 hover:bg-sunken"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
