import type { SessionUser } from "@/lib/data/types";

export type Gate = "app" | "auth" | "offline";

/**
 * Which screen the app opens on. A user the store confirms gets the app. A
 * user signed in on this device whom the server cannot be asked about (no
 * network, or no answer) gets the offline screen instead of a sign-in form
 * they could not use anyway. Everyone else signs in.
 */
export function gateFor({
  online,
  user,
  cachedUser,
  networkError,
}: {
  online: boolean;
  user: SessionUser | null;
  cachedUser: SessionUser | null;
  networkError: boolean;
}): Gate {
  if (user) return "app";
  if ((!online || networkError) && cachedUser) return "offline";
  return "auth";
}

// What fetch throws when a request never reaches a server: Chrome says
// "Failed to fetch", Firefox "NetworkError when attempting to fetch
// resource.", Safari "Load failed".
const FAILED_FETCH = /^(Failed to fetch|NetworkError|Load failed)/;

/** Whether `error` means "the server could not be reached", not a real answer. */
export function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return FAILED_FETCH.test(error.message);
  // supabase-js wraps a failed fetch (and a 502, 503 or 504) in this error.
  return error instanceof Error && error.name === "AuthRetryableFetchError";
}
