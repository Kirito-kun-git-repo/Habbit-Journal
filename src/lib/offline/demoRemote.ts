import type { RemoteStore } from "@/lib/data/types";

/**
 * Demo mode's backend: the browser-local store, made to fail like a server
 * while the browser is offline. The offline layer then runs for real in demo
 * mode, and browser checks can test it with no Supabase project.
 */
export function demoRemote(local: RemoteStore, online: () => boolean = () => navigator.onLine): RemoteStore {
  return new Proxy(local, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      // The signed-in user is on this device either way, as with Supabase.
      if (typeof value !== "function" || prop === "getCachedUser") return value;
      return async (...args: unknown[]) => {
        if (online()) return value.apply(target, args);
        // supabase-js drops the session on this device before it finds the server gone.
        if (prop === "signOut") await value.apply(target, args);
        throw new TypeError("Failed to fetch");
      };
    },
  });
}
