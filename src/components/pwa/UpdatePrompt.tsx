"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { UPDATE_EVENT, applyUpdate, pendingUpdate } from "@/lib/pwa/updates";

/**
 * "New version ready" with Reload, while a new deploy's service worker waits.
 * The toast stays until it is used or dismissed: nothing reloads by itself,
 * and an ignored update takes over at the next fresh launch.
 */
export function UpdatePrompt() {
  const { notify, dismiss } = useToast();
  const shown = useRef<number | null>(null);

  useEffect(() => {
    const show = (worker: ServiceWorker) => {
      // A newer deploy replaces the one waiting: one toast, for the newest.
      if (shown.current !== null) dismiss(shown.current);
      shown.current = notify(
        "New version ready",
        "info",
        { label: "Reload", onClick: () => applyUpdate(worker) },
        { duration: null },
      );
    };
    const onUpdate = (event: Event) => show((event as CustomEvent<ServiceWorker>).detail);
    const waiting = pendingUpdate();
    if (waiting) show(waiting);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, [notify, dismiss]);

  return null;
}
