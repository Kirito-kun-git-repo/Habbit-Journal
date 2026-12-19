"use client";

import { create } from "zustand";
import type { StoredOp } from "./ops";
import type { SyncState } from "./sync";

type SyncStatus = {
  state: SyncState;
  /** Every change on this phone that has not synced: queued and failed. */
  ops: StoredOp[];
  set(state: SyncState, ops: StoredOp[]): void;
  reset(): void;
};

/** What the sync badge and sheet show. The engine's state events fill it. */
export const useSyncStatus = create<SyncStatus>((set) => ({
  state: "idle",
  ops: [],
  set: (state, ops) => set({ state, ops }),
  reset: () => set({ state: "idle", ops: [] }),
}));
