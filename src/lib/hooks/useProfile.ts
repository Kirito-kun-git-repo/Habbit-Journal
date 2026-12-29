"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { store } from "@/lib/data";
import { EMPTY_PROFILE, normalizeProfile, type Profile } from "@/lib/profile";

/**
 * The signed-in user's profile. A change shows at once and saves after a short
 * pause, so typing a name sends one request and not one for each letter. A
 * save that fails puts back what the account last held.
 */
export function useProfile(userId: string, onError: (message: string) => void) {
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  // "saved" shows the small mark for a moment after a save lands.
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const saved = useRef<Profile>(EMPTY_PROFILE);
  const pending = useRef<Profile | null>(null);
  // The profile as the screen shows it, for a change made before the next render.
  const latest = useRef<Profile>(EMPTY_PROFILE);
  const timer = useRef(0);
  const mark = useRef(0);

  useEffect(() => {
    let live = true;
    void store
      .getProfile()
      .then((loaded) => {
        if (!live) return;
        saved.current = loaded;
        latest.current = loaded;
        setProfile(loaded);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setState("saving");
    try {
      saved.current = await store.updateProfile(next);
      // Typed again while this was on its way: that change is the newer one.
      if (!pending.current) {
        setState("saved");
        window.clearTimeout(mark.current);
        mark.current = window.setTimeout(() => setState("idle"), 1500);
      }
    } catch (error) {
      if (!pending.current) {
        latest.current = saved.current;
        setProfile(saved.current);
      }
      setState("idle");
      onError(error instanceof Error ? error.message : "Could not save the profile.");
    }
  }, [onError]);

  /** `now` for a change that is not typing: a new picture saves at once. */
  const change = useCallback(
    (patch: Partial<Profile>, now = false) => {
      const next = { ...latest.current, ...patch };
      latest.current = next;
      // The text as typed stays on screen; what is sent is the cleaned form.
      pending.current = normalizeProfile(next);
      setProfile(next);
      window.clearTimeout(timer.current);
      if (now) void flush();
      else timer.current = window.setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  useEffect(
    () => () => {
      window.clearTimeout(mark.current);
      void flush();
    },
    [flush],
  );

  return { profile, change, flush, state };
}
