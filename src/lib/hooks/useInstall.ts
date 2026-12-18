"use client";

import { useSyncExternalStore } from "react";
import { today } from "@/lib/dates";
import {
  INSTALL_KEY,
  detectPlatform,
  isInstalledLaunch,
  nextVisitCount,
  parseInstallRecord,
  shouldOfferInstall,
  shouldShowBanner,
  type InstallRecord,
  type Platform,
} from "@/lib/pwa/install";

/** Chrome's install event. TypeScript's DOM types do not have it. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

const NO_RECORD: InstallRecord = { visits: null, dismissed: false };

// One store for the page, shared by every useInstall. Chrome fires
// beforeinstallprompt once per page load, often while the sign-in screen or
// the skeleton still shows, so the listeners start when this module loads,
// not when an Install row mounts. The visit is counted here too, once per load.
let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
let record = NO_RECORD;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The device and the way the app was opened do not change while the page is open. */
function never() {
  return () => {};
}

function save(next: InstallRecord) {
  record = next;
  try {
    window.localStorage.setItem(INSTALL_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: the count starts again, which only delays the banner.
  }
  emit();
}

if (typeof window !== "undefined") {
  let stored = NO_RECORD;
  try {
    stored = parseInstallRecord(window.localStorage.getItem(INSTALL_KEY));
  } catch {
    // Storage is blocked: count this as a first visit.
  }
  save({ ...stored, visits: nextVisitCount(stored.visits, today()) });

  window.addEventListener("beforeinstallprompt", (event) => {
    // Hold Chrome's own mini-bar back; the app offers Install where it fits.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    emit();
  });
}

/** Chrome's install dialog. A prompt event works once; Chrome sends a new one on a later visit. */
async function prompt(): Promise<InstallOutcome> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null;
  emit();
  try {
    await event.prompt();
    return (await event.userChoice).outcome;
  } catch {
    return "unavailable";
  }
}

function dismissBanner() {
  save({ ...record, dismissed: true });
}

function launchedInstalled(): boolean {
  return isInstalledLaunch({
    displayStandalone: window.matchMedia("(display-mode: standalone)").matches,
    iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    search: window.location.search,
  });
}

/**
 * Whether and how this browser can install the app, and whether Today's
 * banner shows. iPhone and iPad Safari never prompt: on `platform === "ios"`
 * show the Share-menu steps instead of calling `prompt`.
 */
export function useInstall(): {
  platform: Platform;
  installed: boolean;
  canPrompt: boolean;
  prompt: () => Promise<InstallOutcome>;
  offer: boolean;
  banner: boolean;
  dismissBanner: () => void;
} {
  const platform = useSyncExternalStore<Platform>(
    never,
    () => detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
    () => "other",
  );
  const launched = useSyncExternalStore(never, launchedInstalled, () => false);
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const installedHere = useSyncExternalStore(subscribe, () => installedNow, () => false);
  const saved = useSyncExternalStore(subscribe, () => record, () => NO_RECORD);
  const state = { installed: launched || installedHere, canPrompt, platform };

  return {
    ...state,
    prompt,
    offer: shouldOfferInstall(state),
    banner: shouldShowBanner({ ...state, visits: saved.visits?.count ?? 0, dismissed: saved.dismissed }),
    dismissBanner,
  };
}
