"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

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
      {/* Phones keep toasts along the top: the bottom belongs to the tab bar,
          the sheets and the rest timer. From 768px they sit bottom-right. */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pb-4 pt-[calc(env(safe-area-inset-top)+12px)] sm:items-end sm:p-6 md:top-auto md:bottom-0"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`anim-rise pointer-events-auto flex max-w-sm items-center gap-3 rounded-md border px-3.5 py-2.5 text-[14px] shadow-[0_2px_10px_rgba(38,35,31,0.07)] ${toneStyles[toast.tone]}`}
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="-my-1 -mr-1.5 ml-auto shrink-0 rounded-sm px-2 py-1 text-[13.5px] font-semibold text-accent-strong transition-colors duration-150 hover:bg-sunken"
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
