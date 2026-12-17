"use client";

import { DownloadIcon } from "@/components/ui/icons";
import { useInstall } from "@/lib/hooks/useInstall";

/**
 * "Install app" under an App heading, while this browser can install the app:
 * Chrome's own prompt, or on an iPhone or iPad the Share-menu steps, which
 * the caller opens. Nothing shows once the app is installed.
 */
export function InstallRow({ className, onIosSteps }: { className?: string; onIosSteps: () => void }) {
  const { platform, offer, prompt } = useInstall();
  if (!offer) return null;

  return (
    <section className={className}>
      <h3 className="pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">App</h3>
      <button
        type="button"
        onClick={() => {
          if (platform === "ios") onIosSteps();
          else void prompt();
        }}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border border-line-strong px-3.5 text-left text-[15px] font-medium text-ink-soft transition-colors duration-150 hover:bg-sunken"
      >
        Install app
        <DownloadIcon className="h-4 w-4 text-muted" />
      </button>
    </section>
  );
}
