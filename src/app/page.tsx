"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "@/components/AuthPanel";
import { SettingsSync } from "@/components/SettingsSync";
import { UpdatePrompt } from "@/components/pwa/UpdatePrompt";
import { HabitTracker } from "@/components/HabitTracker";
import { OfflineScreen } from "@/components/pwa/OfflineScreen";
import { ToastProvider } from "@/components/ui/Toast";
import { GridSkeleton } from "@/components/ui/Skeleton";
import { store, type SessionUser } from "@/lib/data";
import { gateFor, isNetworkError } from "@/lib/pwa/offlineGate";

export default function Page() {
  return (
    <ToastProvider>
      <SettingsSync />
      <UpdatePrompt />
      <SessionGate />
    </ToastProvider>
  );
}

function SessionGate() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  // Signed in on this device, but the server could not be asked.
  const [offline, setOffline] = useState(false);
  // Retry, and the browser's online event, bump this to check again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      let session: SessionUser | null = null;
      let networkError = false;
      try {
        session = await store.getUser();
      } catch (error) {
        networkError = isNetworkError(error);
        if (!networkError && navigator.onLine) console.error(error);
      }
      const cachedUser = session ? null : await store.getCachedUser().catch(() => null);
      if (cancelled) return;
      const gate = gateFor({ online: navigator.onLine, user: session, cachedUser, networkError });
      setUser(session);
      setOffline(gate === "offline");
      setChecking(false);
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setChecking(true);
    setAttempt((n) => n + 1);
  }, []);

  if (checking) return <GridSkeleton />;
  if (offline) return <OfflineScreen onRetry={retry} />;
  if (!user) return <AuthPanel onAuthenticated={setUser} />;
  // Remounting on user change keeps one user's data from leaking into the next.
  return <HabitTracker key={user.id} user={user} onSignedOut={() => setUser(null)} />;
}
