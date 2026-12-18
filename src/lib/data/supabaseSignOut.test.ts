import { createBrowserClient } from "@supabase/ssr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The app's own client: @supabase/ssr keeps the session in chunked cookies,
// with the app's CLIENT_OPTIONS (the 10 s deadline, no postgrest retries).
// Only the cookie jar and the network are fakes.
const net = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/client")>()),
  supabaseClient: () => net.client,
}));

import { CLIENT_OPTIONS } from "@/lib/supabase/client";
import { readStoredUser, supabaseStore } from "./supabaseStore";

const SUPABASE_URL = "http://db.test";
const KEY = "sb-db-auth-token";
const USER = { id: "11111111-2222-4333-8444-555555555555", email: "ana@example.com" };

const base64url = (value: object | string) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/** A session whose access token expired a minute ago, as after an hour offline. */
function expiredSession() {
  const exp = Math.floor(Date.now() / 1000) - 60;
  const claims = { sub: USER.id, exp, aud: "authenticated", role: "authenticated" };
  return {
    access_token: `${base64url({ alg: "none", typ: "JWT" })}.${base64url(claims)}.sig`,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { ...USER, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
}

type Cookie = { name: string; value: string; options?: { maxAge?: number } };

/** Cookies as a browser keeps them: a removal is an empty value with maxAge 0. */
function cookieJar() {
  const cookies = new Map<string, string>();
  let broken = false;
  return {
    cookies,
    /** From now on, reading the cookies fails. */
    break: () => void (broken = true),
    getAll: async () => {
      if (broken) throw new Error("The cookies could not be read.");
      return [...cookies].map(([name, value]) => ({ name, value }));
    },
    setAll: async (items: Cookie[]) => {
      for (const { name, value, options } of items) {
        if (!value || options?.maxAge === 0) cookies.delete(name);
        else cookies.set(name, value);
      }
    },
  };
}

let jar: ReturnType<typeof cookieJar>;
let requests: string[];
let answer: () => Response;

const auth = () => (net.client as ReturnType<typeof createBrowserClient>).auth as unknown as Record<string, unknown>;
const sessionCookies = () => [...jar.cookies.keys()].filter((name) => name.startsWith(KEY));

/** Signs out, and lets auth-js run its refresh retries (about 25 s) on fake time. */
async function signOut() {
  const outcome = supabaseStore.signOut().then(
    () => null,
    (error: unknown) => error,
  );
  await vi.advanceTimersByTimeAsync(60_000);
  return outcome;
}

beforeEach(async () => {
  vi.useFakeTimers();
  // auth-js warns when its startup refresh finds no network: expected here.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("navigator", { onLine: true });
  requests = [];
  answer = () => {
    throw new TypeError("Failed to fetch");
  };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    requests.push(String(input));
    return answer();
  });
  jar = cookieJar();
  // The session @supabase/ssr saved on this phone: base64url JSON in one cookie.
  jar.cookies.set(KEY, `base64-${base64url(expiredSession())}`);
  net.client = createBrowserClient(SUPABASE_URL, "anon-key", {
    ...CLIENT_OPTIONS,
    // A browser's default; the node test environment would turn it off.
    auth: { autoRefreshToken: true },
    cookies: { getAll: jar.getAll, setAll: jar.setAll },
  });
  // At startup auth-js tries to refresh the expired token, fails for about 25 s, and keeps the session.
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await readStoredUser(auth())).toEqual(USER);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("supabaseStore.signOut with an expired token", () => {
  it("still has auth-js's own teardown to end the session on this phone", () => {
    expect(typeof auth()._removeSession).toBe("function");
  });

  it("ends the session on this phone when the server cannot be reached", async () => {
    expect(await signOut()).toBeNull();
    expect(sessionCookies()).toEqual([]);
    expect(requests.some((url) => url.includes("/token?grant_type=refresh_token"))).toBe(true);
  });

  it("ends the session offline at once, and asks the server nothing", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const before = requests.length;
    expect(await signOut()).toBeNull();
    expect(sessionCookies()).toEqual([]);
    expect(requests.slice(before)).toEqual([]);
  });

  it("passes on a refusal from the server", async () => {
    answer = () =>
      new Response(JSON.stringify({ code: "refresh_token_not_found", message: "Invalid Refresh Token: Refresh Token Not Found" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    // As in a hidden tab, the refresh ticker stops. Past its 60 s cooldown, auth-js asks the server again.
    await (net.client as ReturnType<typeof createBrowserClient>).auth.stopAutoRefresh();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await signOut()).toMatchObject({ message: expect.stringContaining("Could not sign out: Invalid Refresh Token") });
  });

  it("stays signed in when the teardown is gone, as after an auth-js update renamed it", async () => {
    auth()._removeSession = undefined;
    expect(await signOut()).toMatchObject({ message: expect.stringContaining("Could not sign out"), status: 0 });
    expect(sessionCookies()).toEqual([KEY]);
  });

  it("stays signed in when the session is still stored after the teardown", async () => {
    auth()._removeSession = async () => {};
    expect(await signOut()).toMatchObject({ message: expect.stringContaining("Could not sign out") });
    expect(sessionCookies()).toEqual([KEY]);
  });

  it("stays signed in when the session cannot be read after the teardown", async () => {
    auth()._removeSession = async () => jar.break();
    // auth-js's refresh ticker cannot read the cookies either, and says so.
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await signOut()).toMatchObject({ message: expect.stringContaining("Could not sign out") });
    expect(sessionCookies()).toEqual([KEY]);
  });
});
