"use client";

import { useEffect } from "react";
import type { SwMessage } from "@/lib/pwa/swSource";
import { announceUpdate, watchForUpdate } from "@/lib/pwa/updates";

// An open app asks the server for a new version this often while on screen.
const UPDATE_EVERY_MS = 60 * 60 * 1000;

/** Same-origin build files this page has fetched so far. */
function loadedBuildFiles(): string[] {
  const urls = new Set<string>();
  for (const entry of performance.getEntriesByType("resource")) urls.add(entry.name);
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((script) => urls.add(script.src));
  document.querySelectorAll<HTMLLinkElement>("link[href]").forEach((link) => urls.add(link.href));
  return [...urls].filter((href) => {
    const url = new URL(href, window.location.href);
    return url.origin === window.location.origin && url.pathname.startsWith("/_next/static/");
  });
}

/**
 * Registers the service worker, in production builds only: `next dev` never
 * gets one, and removes any a local production run left behind, so hot reload
 * keeps working. Once a worker is active it gets the build files this page
 * fetched before the worker existed (WARM). The app asks for a new version on
 * each load, then hourly while it is on screen. The visibility check catches
 * a phone that brings the app back after hours.
 */
export function ServiceWorkerSetup(): null {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // A worker left by a production run on this origin would serve stale chunks to `next dev`.
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registered) => registered.unregister())))
        .catch(() => {});
      return;
    }
    let registration: ServiceWorkerRegistration | null = null;
    let lastCheck = Date.now();

    const checkForUpdate = () => {
      if (!registration || document.visibilityState !== "visible") return;
      if (Date.now() - lastCheck < UPDATE_EVERY_MS) return;
      lastCheck = Date.now();
      registration.update().catch(() => {});
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registered) => {
        registration = registered;
        // A new deploy installs in the background and waits; UpdatePrompt offers Reload.
        watchForUpdate(registered, announceUpdate);
        // register() hands back an existing registration without looking for a
        // newer worker, so ask once per load. A first install has nothing to update.
        if (registered.active) registered.update().catch(() => {});
      })
      .catch(() => {
        // Blocked (private mode, storage turned off): the app stays a plain website.
      });

    void navigator.serviceWorker.ready.then((ready) => {
      const message: SwMessage = { type: "WARM", urls: loadedBuildFiles() };
      ready.active?.postMessage(message);
    });

    // A one-minute tick against the hourly limit: a check is never more than a minute late.
    const timer = window.setInterval(checkForUpdate, 60 * 1000);
    document.addEventListener("visibilitychange", checkForUpdate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  return null;
}
