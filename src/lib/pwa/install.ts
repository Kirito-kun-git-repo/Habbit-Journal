import type { ISODate } from "@/lib/dates";

/**
 * Who gets an install offer, and when Today's banner shows. Pure, so the
 * rules are tested without a browser; useInstall feeds them.
 */

export type Platform = "ios" | "other";
export type VisitRecord = { count: number; lastDay: ISODate };
export type InstallRecord = { visits: VisitRecord | null; dismissed: boolean };

/** localStorage key: `{ visits: VisitRecord, dismissed: boolean }`. */
export const INSTALL_KEY = "habit-journal/install";

/** The banner shows from the third day the app is opened. */
export const BANNER_VISITS = 3;

/**
 * iPhone and iPad Safari have no install prompt, so they get the Share-menu
 * steps instead. iPadOS asks for the desktop site and says it is a Mac; its
 * touch screen gives it away.
 */
export function detectPlatform(userAgent: string, maxTouchPoints: number): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "ios";
  return "other";
}

/** Opened from the home screen: standalone display, iOS's own flag, or the manifest's `?source=pwa`. */
export function isInstalledLaunch(s: { displayStandalone: boolean; iosStandalone: boolean; search: string }): boolean {
  return s.displayStandalone || s.iosStandalone || new URLSearchParams(s.search).get("source") === "pwa";
}

/** Install is on offer until the app is installed: through a held prompt, or through iOS's steps. */
export function shouldOfferInstall(s: { installed: boolean; canPrompt: boolean; platform: Platform }): boolean {
  return !s.installed && (s.canPrompt || s.platform === "ios");
}

export function shouldShowBanner(s: {
  visits: number;
  dismissed: boolean;
  installed: boolean;
  canPrompt: boolean;
  platform: Platform;
}): boolean {
  return shouldOfferInstall(s) && !s.dismissed && s.visits >= BANNER_VISITS;
}

/**
 * Counts days with a visit, not page loads: three reloads in one minute are
 * one visit. A day before the last one (a clock set back) adds nothing.
 */
export function nextVisitCount(stored: VisitRecord | null, today: ISODate): VisitRecord {
  if (!stored) return { count: 1, lastDay: today };
  if (today <= stored.lastDay) return stored;
  return { count: stored.count + 1, lastDay: today };
}

function isVisitRecord(value: unknown): value is VisitRecord {
  if (typeof value !== "object" || value === null) return false;
  const { count, lastDay } = value as Record<string, unknown>;
  return (
    typeof count === "number" &&
    Number.isInteger(count) &&
    count > 0 &&
    typeof lastDay === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(lastDay)
  );
}

/** The stored record. Anything missing, unreadable or of the wrong shape reads as "never seen". */
export function parseInstallRecord(raw: string | null): InstallRecord {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null) return { visits: null, dismissed: false };
    const { visits, dismissed } = value as Record<string, unknown>;
    return {
      visits: isVisitRecord(visits) ? { count: visits.count, lastDay: visits.lastDay } : null,
      dismissed: dismissed === true,
    };
  } catch {
    return { visits: null, dismissed: false };
  }
}
