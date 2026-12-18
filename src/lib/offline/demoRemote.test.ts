import { describe, expect, it, vi } from "vitest";
import type { RemoteStore } from "@/lib/data/types";
import { isNetworkError } from "@/lib/pwa/offlineGate";
import { demoRemote } from "./demoRemote";

const local = {
  kind: "local",
  listHabits: vi.fn(async () => []),
  getCachedUser: vi.fn(async () => ({ id: "user-1", email: null })),
} as unknown as RemoteStore;

describe("demoRemote", () => {
  it("passes calls through while the browser is online", async () => {
    expect(await demoRemote(local, () => true).listHabits()).toEqual([]);
    expect(local.listHabits).toHaveBeenCalledOnce();
  });

  it("fails like an unreachable server while the browser is offline", async () => {
    const error = await demoRemote(local, () => false).listHabits().catch((e: unknown) => e);
    expect(isNetworkError(error)).toBe(true);
  });

  it("still reads the signed-in user offline: that needs no network", async () => {
    expect(await demoRemote(local, () => false).getCachedUser()).toEqual({ id: "user-1", email: null });
  });

  it("signs out on this device while offline, then fails like supabase-js", async () => {
    const signOut = vi.fn(async () => {});
    const error = await demoRemote({ ...local, signOut } as RemoteStore, () => false)
      .signOut()
      .catch((e: unknown) => e);
    expect(signOut).toHaveBeenCalledOnce();
    expect(isNetworkError(error)).toBe(true);
  });

  it("keeps plain fields", () => {
    expect(demoRemote(local, () => false).kind).toBe("local");
  });
});
