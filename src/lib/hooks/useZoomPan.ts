"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const ZOOM_MAX = 5;
const DOUBLE_TAP_MS = 280;
const DOUBLE_TAP_ZOOM = 2.5;
/** A finger that moved less than this, in px, was a tap and not a drag. */
const TAP_SLOP = 8;

export type Zoom = { scale: number; x: number; y: number };
export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

/** How far a picture of `size` px, drawn `scale` times as large, may move from the middle. */
export function panLimit(size: number, scale: number): number {
  return Math.max(0, (size * (scale - 1)) / 2);
}

/** A zoom kept inside its limits: 1 to ZOOM_MAX, and no edge of the picture past the middle of its box. */
export function clampZoom(zoom: Zoom, width: number, height: number): Zoom {
  const scale = Math.max(1, Math.min(ZOOM_MAX, zoom.scale));
  if (scale === 1) return NO_ZOOM;
  const limitX = panLimit(width, scale);
  const limitY = panLimit(height, scale);
  return {
    scale,
    x: Math.max(-limitX, Math.min(limitX, zoom.x)),
    y: Math.max(-limitY, Math.min(limitY, zoom.y)),
  };
}

/**
 * The zoom after it goes to `nextScale` with the point (px, py) held still
 * under the fingers. The point is measured from the middle of the picture's box.
 */
export function zoomAt(zoom: Zoom, nextScale: number, px: number, py: number): Zoom {
  const scale = Math.max(1, Math.min(ZOOM_MAX, nextScale));
  const ratio = scale / zoom.scale;
  return { scale, x: px - (px - zoom.x) * ratio, y: py - (py - zoom.y) * ratio };
}

/**
 * Pinch, drag and double-tap for one picture. Two fingers zoom about the point
 * between them; one finger moves a zoomed picture; a double tap zooms in and
 * out; Ctrl or ⌘ with the wheel zooms on a laptop. Only the picture changes:
 * the element takes every touch (`touch-action: none`), so the page stays put.
 *
 * `moved()` says whether the last touch was a drag or a pinch, so a click
 * handler can tell it from a tap.
 */
export function useZoomPan(active: boolean) {
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const box = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance: number; scale: number } | null>(null);
  const travelled = useRef(0);
  const lastTap = useRef(0);
  const wasGesture = useRef(false);

  useEffect(() => {
    if (!active) setZoom(NO_ZOOM);
  }, [active]);

  const apply = useCallback((next: Zoom) => {
    const rect = box.current?.getBoundingClientRect();
    // The box is drawn at the current scale; its own size is that divided out.
    const scale = zoomRef.current.scale;
    setZoom(clampZoom(next, (rect?.width ?? 0) / scale, (rect?.height ?? 0) / scale));
  }, []);

  /** A screen point, measured from the middle of the unmoved picture. */
  const fromMiddle = (clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const { x, y } = zoomRef.current;
    return { x: clientX - (rect.left + rect.width / 2 - x), y: clientY - (rect.top + rect.height / 2 - y) };
  };

  const onPointerDown = (event: React.PointerEvent) => {
    // Capture keeps a finger that slides off the picture. Some browsers refuse
    // it for a pointer they no longer track; the gesture still works without.
    try {
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    } catch {}
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      travelled.current = 0;
      wasGesture.current = false;
    }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: zoomRef.current.scale };
      wasGesture.current = true;
    }
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const middle = fromMiddle((a.x + b.x) / 2, (a.y + b.y) / 2);
      apply(zoomAt(zoomRef.current, (gesture.current.scale * distance) / gesture.current.distance, middle.x, middle.y));
      return;
    }
    const dx = event.clientX - before.x;
    const dy = event.clientY - before.y;
    travelled.current += Math.hypot(dx, dy);
    if (pointers.current.size === 1 && zoomRef.current.scale > 1) {
      apply({ ...zoomRef.current, x: zoomRef.current.x + dx, y: zoomRef.current.y + dy });
    }
  };

  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (pointers.current.size > 0) return;
    if (travelled.current > TAP_SLOP) wasGesture.current = true;
    if (wasGesture.current) return;
    // A tap. Two of them close together zoom in on that point, or back out.
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      wasGesture.current = true;
      const point = fromMiddle(event.clientX, event.clientY);
      apply(zoomRef.current.scale > 1 ? NO_ZOOM : zoomAt(zoomRef.current, DOUBLE_TAP_ZOOM, point.x, point.y));
    } else {
      lastTap.current = now;
    }
  };

  // React's wheel listener is passive, and a passive one cannot stop the browser's own page zoom.
  useEffect(() => {
    const el = box.current;
    if (!el || !active) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey && zoomRef.current.scale === 1) return;
      event.preventDefault();
      const point = fromMiddle(event.clientX, event.clientY);
      apply(zoomAt(zoomRef.current, zoomRef.current.scale * Math.exp(-event.deltaY / 200), point.x, point.y));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // fromMiddle reads refs only.
  }, [active, apply]);

  return {
    zoom,
    box,
    moved: () => wasGesture.current,
    reset: () => setZoom(NO_ZOOM),
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}
