"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "@/components/AuthPanel";
import { SettingsSync } from "@/components/SettingsSync";
import { UpdatePrompt } from "@/components/pwa/UpdatePrompt";
import { HabitTracker } from "@/components/HabitTracker";
import { OfflineScreen } from "@/components/pwa/OfflineScreen";
import { ToastProvider } from "@/components/ui/Toast";
import { GridSkeleton } from "@/components/ui/Skeleton";
import { offlineStore, store, type SessionUser } from "@/lib/data";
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

    // The journal is already open from the phone's copy; ask the server behind it.
    const confirm = async (cachedUser: SessionUser) => {
      let session: SessionUser | null;
      try {
        session = await store.getUser();
      } catch (error) {
        // No answer: stay in the journal. The sync engine tries again later.
        if (navigator.onLine && !isNetworkError(error)) console.error(error);
        return;
      }
      if (cancelled) return;
      if (session) {
        if (session.id !== cachedUser.id) setUser(session);
        return;
      }
      // The session ended. With changes waiting, the journal stays open and
      // the sync badge asks for a new sign-in; with none, sign in as before.
      // A storage failure counts as "changes wait": the safe side.
      const waiting = await offlineStore.pendingCount(cachedUser.id).catch(() => 1);
      if (waiting === 0 && !cancelled) setUser(null);
    };

    const check = async () => {
      const cachedUser = await store.getCachedUser().catch(() => null);
      const hasSnapshot = cachedUser ? await offlineStore.hasSnapshot(cachedUser.id).catch(() => false) : false;
      if (cancelled) return;
      if (cachedUser && hasSnapshot) {
        setUser(cachedUser);
        setOffline(false);
        setChecking(false);
        void confirm(cachedUser);
        return;
      }
      let session: SessionUser | null = null;
      let networkError = false;
      try {
        session = await store.getUser();
      } catch (error) {
        networkError = isNetworkError(error);
        if (!networkError && navigator.onLine) console.error(error);
      }
      if (cancelled) return;
      const gate = gateFor({ online: navigator.onLine, user: session, cachedUser, networkError, hasSnapshot });
      setUser(gate === "app" ? (session ?? cachedUser) : null);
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
