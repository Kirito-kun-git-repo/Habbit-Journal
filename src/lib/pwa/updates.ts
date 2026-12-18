import type { SwMessage } from "@/lib/pwa/swSource";

/**
 * Updates: a new deploy's worker installs in the background and waits behind
 * the one in control. The app offers Reload; nothing reloads by itself, and an
 * ignored update takes over at the next fresh launch.
 */

/** What the watch needs from a worker: a ServiceWorker, or a test's fake. */
type WorkerLike = EventTarget & {
  readonly state: string;
  postMessage(message: SwMessage): void;
};

/** The window event that carries a waiting worker from ServiceWorkerSetup to UpdatePrompt. */
export const UPDATE_EVENT = "hj:sw-update";

/**
 * Calls `onWaiting` with each new worker that has installed and now waits.
 * It also catches a worker that was already installing or waiting when the
 * watch started, because the browser checks for an update on every load.
 */
export function watchForUpdate<W extends WorkerLike>(
  registration: EventTarget & { readonly installing: W | null; readonly waiting: W | null },
  onWaiting: (worker: W) => void,
  container: { readonly controller: unknown } = navigator.serviceWorker,
): void {
  // With nothing in control this is the first install, not an update: the
  // worker takes over by itself and there is no newer version to offer.
  const follow = (worker: W) => {
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && container.controller) onWaiting(worker);
    });
  };
  if (registration.waiting && container.controller) onWaiting(registration.waiting);
  if (registration.installing) follow(registration.installing);
  registration.addEventListener("updatefound", () => {
    if (registration.installing) follow(registration.installing);
  });
}

/**
 * Reload: the waiting worker takes over, and the page reloads once when it
 * does. The listener starts only on a tap, so a reload can never trigger
 * another one.
 */
export function applyUpdate(
  worker: WorkerLike,
  container: EventTarget = navigator.serviceWorker,
  reload: () => void = () => window.location.reload(),
): void {
  // Reload in another tab already switched; only this page is behind.
  if (worker.state === "activating" || worker.state === "activated") {
    reload();
    return;
  }
  // A redundant worker can never take over: a newer one replaced it, or the
  // browser dropped it. A plain reload opens whatever version is current.
  if (worker.state === "redundant") {
    reload();
    return;
  }
  let reloaded = false;
  container.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    reload();
  });
  worker.postMessage({ type: "SKIP_WAITING" });
}

let waitingWorker: ServiceWorker | null = null;

/**
 * Hands a waiting worker to UpdatePrompt. ServiceWorkerSetup sits in the root
 * layout, outside the toasts, so it cannot raise one itself. The worker is
 * also kept here, for a prompt that mounts after the event.
 */
export function announceUpdate(worker: ServiceWorker): void {
  waitingWorker = worker;
  window.dispatchEvent(new CustomEvent<ServiceWorker>(UPDATE_EVENT, { detail: worker }));
}

/** The worker announced last, if any. */
export function pendingUpdate(): ServiceWorker | null {
  return waitingWorker;
}
