"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { ISODate } from "@/lib/dates";
import { haptic } from "@/lib/haptics";

/** How long a finger rests on a filled cell before the cell comes loose. */
const HOLD_MS = 500;
/** A finger that drifts this far before the hold ends is scrolling. */
const DRIFT_PX = 8;
/** A mouse, or a finger after the hold, that moves this far drags. */
const DRAG_PX = 5;
/** Within this distance of the days' left or right edge, the strip steps one day at a time. */
const EDGE_PX = 14;
const EDGE_STEP_MS = 350;
/** How long after a finger lifts a stray click can still come. */
const TOUCH_CLICK_MS = 60;

export type EntryDrag = { habitId: string; from: ISODate; over: ISODate | null };

type Press = {
  pointerId: number;
  touch: boolean;
  cell: HTMLElement;
  habitId: string;
  from: ISODate;
  x: number;
  y: number;
  /** The hold is over (touch), or the button is down (mouse): a move now drags. */
  loose: boolean;
  dragging: boolean;
  over: ISODate | null;
};

/**
 * Drags a filled cell along its own row to another day. A mouse drags at once;
 * a finger holds the cell first, so a normal swipe still scrolls. A finger that
 * holds and lifts without a move opens the entry.
 *
 * A cell takes part through three attributes: `data-move-habit`,
 * `data-move-date`, and `data-filled` when it has an entry. `canDrop` says
 * which days take the entry.
 */
export function useMoveEntry({
  scroller,
  canDrop,
  onMove,
  onOpen,
}: {
  scroller: RefObject<HTMLDivElement | null>;
  canDrop: (habitId: string, date: ISODate) => boolean;
  onMove: (habitId: string, from: ISODate, to: ISODate) => void;
  onOpen: (habitId: string, date: ISODate) => void;
}) {
  /** Set from the moment the cell comes loose. */
  const [drag, setDrag] = useState<EntryDrag | null>(null);
  /** The label that follows the pointer. */
  const label = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const placeLabel = useCallback(() => {
    const el = label.current;
    if (!el) return;
    // Stay on screen over the first and last days.
    const half = el.offsetWidth / 2 + 8;
    const x = Math.min(Math.max(pointer.current.x, half), window.innerWidth - half);
    el.style.setProperty("transform", `translate(${x}px, ${pointer.current.y}px) translate(-50%, calc(-100% - 28px))`);
  }, []);
  // The label mounts with the first drag state, after the pointer has moved.
  useLayoutEffect(placeLabel, [drag, placeLabel]);
  const press = useRef<Press | null>(null);
  /** True from a drag's start until the click that follows it has passed. */
  const swallowClick = useRef(false);
  const deps = useRef({ canDrop, onMove, onOpen });
  deps.current = { canDrop, onMove, onOpen };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let hold = 0;
    let edge = 0;
    let edgeStep: -1 | 0 | 1 = 0;
    let at = { x: 0, y: 0 };

    const habitEdge = () =>
      el.querySelector<HTMLElement>("[data-habitcol]")?.getBoundingClientRect().right ?? el.getBoundingClientRect().left;

    /** The day under the pointer in the cell's own row, when the entry can go there. */
    const dayUnder = (p: Press): ISODate | null => {
      const row = p.cell.getBoundingClientRect();
      // Well away from the row means "never mind".
      if (at.y < row.top - row.height || at.y > row.bottom + row.height) return null;
      if (at.x <= habitEdge() || at.x >= el.getBoundingClientRect().right) return null;
      for (const cell of el.querySelectorAll<HTMLElement>(`[data-move-habit="${CSS.escape(p.habitId)}"]`)) {
        const box = cell.getBoundingClientRect();
        if (at.x < box.left || at.x >= box.right) continue;
        const date = cell.dataset.moveDate!;
        return deps.current.canDrop(p.habitId, date) ? date : null;
      }
      return null;
    };

    const show = (p: Press) => {
      p.over = p.dragging ? dayUnder(p) : null;
      setDrag((current) =>
        current && current.over === p.over && current.from === p.from && current.habitId === p.habitId
          ? current
          : { habitId: p.habitId, from: p.from, over: p.over },
      );
      pointer.current = at;
      placeLabel();
    };

    const stopEdge = () => {
      window.clearInterval(edge);
      edge = 0;
      edgeStep = 0;
    };
    const watchEdge = () => {
      const next = at.x < habitEdge() + EDGE_PX ? -1 : at.x > el.getBoundingClientRect().right - EDGE_PX ? 1 : 0;
      if (next === edgeStep) return;
      stopEdge();
      edgeStep = next;
      if (next === 0) return;
      edge = window.setInterval(() => {
        const width = el.querySelector<HTMLElement>("[data-daycol]")?.getBoundingClientRect().width ?? 0;
        el.scrollBy({ left: next * width, behavior: "smooth" });
      }, EDGE_STEP_MS);
    };

    const end = () => {
      window.clearTimeout(hold);
      stopEdge();
      const p = press.current;
      if (p?.dragging) document.body.classList.remove("is-panning");
      if (p?.dragging || (p?.touch && p.loose)) {
        swallowClick.current = true;
        // The click that follows comes before the timer.
        window.setTimeout(() => (swallowClick.current = false), p.touch ? TOUCH_CLICK_MS : 0);
      }
      press.current = null;
      setDrag(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", end);
    };

    const onMove = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.pointerId) return;
      at = { x: event.clientX, y: event.clientY };
      const moved = Math.hypot(at.x - p.x, at.y - p.y);
      if (!p.loose) {
        if (moved > DRIFT_PX) end();
        return;
      }
      if (!p.dragging) {
        if (moved <= DRAG_PX) return;
        p.dragging = true;
        document.body.classList.add("is-panning");
      }
      watchEdge();
      show(p);
    };

    const onUp = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.pointerId) return;
      const { loose, dragging, touch, habitId, from } = p;
      const to = dragging ? dayUnder(p) : null;
      end();
      if (to) deps.current.onMove(habitId, from, to);
      else if (touch && loose && !dragging) deps.current.onOpen(habitId, from);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !press.current?.dragging) return;
      event.preventDefault();
      event.stopPropagation();
      end();
      // The button is still down: its click comes later, on release.
      swallowClick.current = true;
      window.addEventListener("pointerup", () => window.setTimeout(() => (swallowClick.current = false), 0), { once: true });
    };

    const onDown = (event: PointerEvent) => {
      // A second finger means a pinch, not a move.
      if (press.current) {
        end();
        return;
      }
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      const cell = target.closest<HTMLElement>("[data-filled]");
      // The ⤢ corner is a button of its own.
      if (!cell || target.closest("[data-no-move]")) return;
      const touch = event.pointerType === "touch";
      at = { x: event.clientX, y: event.clientY };
      const p: Press = {
        pointerId: event.pointerId,
        touch,
        cell,
        habitId: cell.dataset.moveHabit!,
        from: cell.dataset.moveDate!,
        x: at.x,
        y: at.y,
        loose: !touch,
        dragging: false,
        over: null,
      };
      press.current = p;
      if (touch) {
        hold = window.setTimeout(() => {
          p.loose = true;
          // Measure the drag from where the finger is now.
          p.x = at.x;
          p.y = at.y;
          haptic("tick");
          show(p);
        }, HOLD_MS);
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", end);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("blur", end);
    };

    // Once the cell is loose the finger moves the entry, not the days. The
    // browser asks only listeners that are there before the touch starts.
    const onTouchMove = (event: TouchEvent) => {
      if (press.current?.loose && event.cancelable) event.preventDefault();
    };
    // Stops the click a hold would otherwise end with.
    const onTouchEnd = (event: TouchEvent) => {
      if (swallowClick.current && event.cancelable) event.preventDefault();
    };
    // The browser's own drag of a photo would take the pointer away.
    const onDragStart = (event: DragEvent) => event.preventDefault();

    // The days move under a still pointer at an edge.
    const onScroll = () => {
      if (press.current?.dragging) show(press.current);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: false });
    el.addEventListener("dragstart", onDragStart);
    return () => {
      end();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("dragstart", onDragStart);
    };
  }, [placeLabel, scroller]);

  /** For the scroller: a drag that ends over a cell must not also tap it. */
  const onClickCapture = useCallback((event: React.MouseEvent) => {
    if (!swallowClick.current) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  /** True while a press on a filled cell may become a move, so the grid must not pan. */
  const isMoving = useCallback(() => press.current !== null, []);

  return { drag, label, onClickCapture, isMoving };
}
