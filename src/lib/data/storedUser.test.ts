import { GoTrueClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { readStoredUser } from "./supabaseStore";

// readStoredUser reads supabase-js internals (`storage`, `storageKey`) and the
// shape of the session it saves. These tests use a real auth client, so a
// supabase-js update that renames either one fails here, not in the field.

const KEY = "sb-test-auth-token";
const USER = { id: "11111111-2222-4333-8444-555555555555", email: "reader@example.com" };

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** An unsigned JWT that expires in an hour. The client only decodes it. */
function accessToken() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: USER.id, exp, aud: "authenticated", role: "authenticated" })}.sig`;
}

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: async (key: string) => items.get(key) ?? null,
    setItem: async (key: string, value: string) => void items.set(key, value),
    removeItem: async (key: string) => void items.delete(key),
  };
}

/** A real auth client on in-memory storage. Its server answers GET /user with USER. */
function newClient(storage = memoryStorage()) {
  const fakeFetch = vi.fn(async () =>
    new Response(JSON.stringify({ ...USER, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
  const client = new GoTrueClient({
    url: "http://auth.test",
    storageKey: KEY,
    storage,
    autoRefreshToken: false,
    persistSession: true,
    fetch: fakeFetch as unknown as typeof fetch,
  });
  return { client, storage };
}

describe("readStoredUser", () => {
  it("reads the user from a session the client saved itself", async () => {
    const { client } = newClient();
    const { error } = await client.setSession({ access_token: accessToken(), refresh_token: "refresh" });
    expect(error).toBeNull();
    expect(await readStoredUser(client)).toEqual(USER);
  });

  it("finds nobody on a client with empty storage", async () => {
    expect(await readStoredUser(newClient().client)).toBeNull();
  });

  it("finds nobody, and does not throw, when the internals are missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await readStoredUser({})).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("with strict, throws when the storage cannot be read: a sign-out must not take that for nobody", async () => {
    const { client, storage } = newClient();
    await client.setSession({ access_token: accessToken(), refresh_token: "refresh" });
    storage.getItem = async () => {
      throw new Error("The storage could not be read.");
    };
    await expect(readStoredUser(client, { strict: true })).rejects.toThrow("The storage could not be read.");
  });

  it("with strict, still finds nobody in empty storage", async () => {
    expect(await readStoredUser(newClient().client, { strict: true })).toBeNull();
  });

  it("finds nobody when the stored value is not JSON", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client, storage } = newClient();
    storage.items.set(KEY, "{not json");
    expect(await readStoredUser(client)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
