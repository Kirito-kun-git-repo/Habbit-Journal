"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { offlineStore, type Habit } from "@/lib/data";
import { conflictMessage, habitDeletedMessage } from "@/lib/offline/describe";
import { useSyncStatus } from "@/lib/offline/syncStatus";

/**
 * Runs the sync engine while the journal is open. It feeds the badge, and
 * turns what the engine did on its own into toasts.
 */
export function useSync(userId: string, habits: Habit[]): void {
  const { notify } = useToast();
  // The newest names, without restarting the engine each time a habit changes.
  const habitsRef = useRef(habits);
  habitsRef.current = habits;

  useEffect(() => {
    const name = (habitId: string) => habitsRef.current.find((h) => h.id === habitId)?.name ?? "A habit";
    const off = offlineStore.subscribe((event) => {
      if (event.type === "state") useSyncStatus.getState().set(event.state, event.ops);
      else if (event.type === "conflict") notify(conflictMessage(event.op, name), "info");
      else if (event.type === "habitDeleted") notify(habitDeletedMessage(event.op, name), "error");
      else if (event.type === "photoFailed") notify("Photo could not upload", "error");
    });
    offlineStore.startSync(userId);
    return () => {
      off();
      offlineStore.stopSync();
      useSyncStatus.getState().reset();
    };
  }, [notify, userId]);
}
