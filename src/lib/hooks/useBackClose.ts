"use client";

import { useEffect, useRef } from "react";

/**
 * The phone's back button closes the layer on top and leaves the app where it
 * is. A layer is a dialog, a sheet, a full-size photo, or a view other than
 * the Grid: back from there shows the Grid. With no layer left, back leaves
 * the app, as it does on any page.
 *
 * All open layers share one extra step in the browser history. Back takes that
 * step and the top layer's `onBack` runs. When the last layer closes by a
 * button, the step is taken out a moment later, and not at once: a browser
 * picks where `history.back()` goes when it is called, so a back in the same
 * moment as the next dialog's step would land one page too far. A dialog that
 * opens in that moment uses the step that is still there.
 */

const layers: (() => void)[] = [];
/** The extra step is in the history, and the page is on it. */
let armed = false;
/** Steps this file took out on its own: their popstate is not the user's. */
let own = 0;
let tidy = 0;
let listening = false;

/** How long a closed dialog's step waits for the next dialog before it goes. */
const TIDY_MS = 80;

function arm() {
  if (armed) return;
  armed = true;
  // The same state again, so the router sees a step inside the page it is on.
  window.history.pushState(window.history.state, "");
}

function listen() {
  if (listening) return;
  listening = true;
  // One listener for good: a layer's own listener would be gone before the
  // popstate of a step taken out after it closed.
  window.addEventListener("popstate", () => {
    if (own > 0) {
      own -= 1;
      return;
    }
    armed = false;
    const top = layers.pop();
    if (!top) return;
    top();
    // A layer under it is still open: it needs a step of its own again.
    if (layers.length > 0) arm();
  });
}

/** `active` is whether the layer is there now: an open dialog, a view that is not the Grid. */
export function useBackClose(onBack: () => void, active = true) {
  const latest = useRef(onBack);
  latest.current = onBack;

  useEffect(() => {
    if (!active) return;
    listen();
    window.clearTimeout(tidy);
    const layer = () => latest.current();
    layers.push(layer);
    arm();
    return () => {
      const at = layers.indexOf(layer);
      // Gone already: back closed it, and took the step with it.
      if (at >= 0) layers.splice(at, 1);
      if (layers.length > 0 || !armed) return;
      window.clearTimeout(tidy);
      tidy = window.setTimeout(() => {
        if (layers.length > 0 || !armed) return;
        armed = false;
        own += 1;
        window.history.back();
      }, TIDY_MS);
    };
  }, [active]);
}
