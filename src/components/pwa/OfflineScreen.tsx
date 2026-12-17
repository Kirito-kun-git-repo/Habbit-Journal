"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

/**
 * What a signed-in user sees on opening the app with no network, in place of
 * a sign-in form they could not use anyway. It tries again by itself when the
 * browser reports a connection.
 */
export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  useEffect(() => {
    window.addEventListener("online", onRetry);
    return () => window.removeEventListener("online", onRetry);
  }, [onRetry]);

  return (
    <div className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-[352px]">
        <AppMark />
        <h1 className="mt-5 text-[19px] font-semibold tracking-[-0.02em] text-ink">
          {"You're offline"}
        </h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">
          Habit Journal needs a connection to load your journal. Offline logging is coming in the
          next update.
        </p>
        <Button variant="primary" size="lg" className="mt-7 w-full" onClick={onRetry}>
          Retry
        </Button>
      </div>
    </div>
  );
}

// The app icon (src/app/icon.svg), drawn inline so it shows with no network.
function AppMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-12 w-12" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#F97316" />
      <rect x="7" y="8" width="7" height="4" rx="1.4" fill="#FFFFFF" opacity="0.55" />
      <rect x="16" y="8" width="9" height="4" rx="1.4" fill="#FFFFFF" opacity="0.9" />
      <rect x="7" y="14" width="9" height="4" rx="1.4" fill="#FFFFFF" opacity="0.9" />
      <rect x="18" y="14" width="7" height="4" rx="1.4" fill="#FFFFFF" opacity="0.55" />
      <path
        d="M7.5 22.8l3 3 7-7.2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
