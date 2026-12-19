import { isSupabaseConfigured } from "@/lib/supabase/client";
import { demoRemote } from "@/lib/offline/demoRemote";
import { createOfflineStore } from "@/lib/offline/offlineStore";
import { localStore } from "./localStore";
import { supabaseStore } from "./supabaseStore";
import type { HabitStore, RemoteStore } from "./types";

/** The backend: Supabase when configured, browser-local otherwise. */
export const remoteStore: RemoteStore = isSupabaseConfigured ? supabaseStore : demoRemote(localStore);

/** The app's store: logging works offline, and syncs to the backend. */
export const offlineStore = createOfflineStore(remoteStore);
export const store: HabitStore = offlineStore;

export const isDemoBackend = remoteStore.kind === "local";

export * from "./normalize";
export * from "./types";
