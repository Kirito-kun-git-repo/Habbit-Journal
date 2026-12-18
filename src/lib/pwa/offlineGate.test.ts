import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/data/types";
import { gateFor, isNetworkError } from "./offlineGate";

const ana: SessionUser = { id: "user-1", email: "ana@example.com" };

describe("gateFor", () => {
  it("opens the app whenever the store confirms a user, network or not", () => {
    expect(gateFor({ online: true, user: ana, cachedUser: ana, networkError: false })).toBe("app");
    // The demo store answers from this browser, so it confirms users offline too.
    expect(gateFor({ online: false, user: ana, cachedUser: ana, networkError: false })).toBe("app");
  });

  it("shows the offline screen to a signed-in user when the browser is offline", () => {
    expect(gateFor({ online: false, user: null, cachedUser: ana, networkError: false })).toBe("offline");
    expect(gateFor({ online: false, user: null, cachedUser: ana, networkError: true })).toBe("offline");
  });

  it("shows the offline screen when the server cannot be reached on a live connection", () => {
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: true })).toBe("offline");
  });

  it("shows sign-in when nobody is signed in on this device", () => {
    expect(gateFor({ online: false, user: null, cachedUser: null, networkError: true })).toBe("auth");
    expect(gateFor({ online: true, user: null, cachedUser: null, networkError: false })).toBe("auth");
  });

  it("shows sign-in when the server answers that the stored session is no longer good", () => {
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: false })).toBe("auth");
  });

  it("opens the journal from the phone's copy when the server cannot be asked", () => {
    expect(gateFor({ online: false, user: null, cachedUser: ana, networkError: false, hasSnapshot: true })).toBe("app");
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: true, hasSnapshot: true })).toBe("app");
  });

  it("still asks for a sign-in when the server answers that the session ended", () => {
    expect(gateFor({ online: true, user: null, cachedUser: ana, networkError: false, hasSnapshot: true })).toBe("auth");
  });
});

describe("isNetworkError", () => {
  it("spots each browser's failed-fetch TypeError", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true); // Chrome
    expect(isNetworkError(new TypeError("NetworkError when attempting to fetch resource."))).toBe(true); // Firefox
    expect(isNetworkError(new TypeError("Load failed"))).toBe(true); // Safari
  });

  it("spots the error supabase-js returns when it cannot reach the server", () => {
    expect(isNetworkError(new AuthRetryableFetchError("Failed to fetch", 0))).toBe(true);
  });

  it("ignores every other error", () => {
    expect(isNetworkError(new TypeError("store.getUser is not a function"))).toBe(false);
    expect(isNetworkError(new Error("Invalid login credentials"))).toBe(false);
    expect(isNetworkError("Failed to fetch")).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});
