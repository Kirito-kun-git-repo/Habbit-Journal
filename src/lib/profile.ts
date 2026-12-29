/**
 * Who the user says they are: a name in place of the email, a quote they
 * like, and a picture. Kept on the account itself (Supabase user metadata),
 * so it needs no table. Pure functions; the stores read and write it.
 */

export type Profile = {
  /** What the app calls the user; null shows the start of the email. */
  name: string | null;
  /** A line the user finds worth reading each day; null when there is none. */
  quote: string | null;
  /** The storage path of the picture; null shows the first letter of the name. */
  avatar_path: string | null;
};

export const EMPTY_PROFILE: Profile = { name: null, quote: null, avatar_path: null };
export const NAME_MAX = 40;
export const QUOTE_MAX = 140;

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim().slice(0, max);
  return text || null;
};

/** A profile as it may be stored: unknown shapes become "not set", text is trimmed and cut. */
export function normalizeProfile(value: unknown): Profile {
  if (!value || typeof value !== "object") return EMPTY_PROFILE;
  const { name, quote, avatar_path } = value as Record<string, unknown>;
  return {
    name: clean(name, NAME_MAX),
    quote: clean(quote, QUOTE_MAX),
    avatar_path: typeof avatar_path === "string" && avatar_path ? avatar_path : null,
  };
}

/** The name to show: the user's own, or the part of the email before the @, or "You". */
export function displayName(profile: Profile, email: string | null): string {
  return profile.name?.trim() || email?.split("@")[0] || "You";
}

/** The letter for a profile with no picture. */
export function initial(profile: Profile, email: string | null): string {
  return displayName(profile, email).charAt(0).toUpperCase();
}

/** "Good morning", by the hour of the day on this device. */
export function greeting(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
