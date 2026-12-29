"use client";

import { EntryPhoto } from "@/components/entries/EntryPhoto";
import type { Habit } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import { inkOn } from "@/lib/todayTiles";

/**
 * The first cell of a Grid row: the habit's picture over the whole cell, fading
 * into the habit's colour, with the name on that colour. A tap opens the
 * habit's card.
 *
 * "down" is the phone's narrow, tall cell: the picture on top, the name under
 * it. "side" is the desktop's wide cell, which can be one line high: the name
 * at the left, the picture at the right.
 */
export function NameCell({
  habit,
  subtitle,
  fade,
  onOpen,
}: {
  habit: Habit;
  subtitle: string | null | undefined;
  fade: "down" | "side";
  onOpen: (anchor: DOMRect) => void;
}) {
  const color = habitColor(habit.color);
  const ink = inkOn(color);
  const side = fade === "side";
  const letter = habit.name.trim().charAt(0).toUpperCase();

  return (
    <button
      type="button"
      // A sticky cell that takes focus the usual way drags the day strip sideways with it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        onOpen(event.currentTarget.getBoundingClientRect());
      }}
      aria-label={`About ${habit.name}`}
      aria-haspopup="dialog"
      title={habit.name}
      className={`sticky left-0 z-10 flex min-w-0 overflow-hidden border-b border-r border-line text-left transition-[filter] duration-150 hover:brightness-[1.06] active:brightness-90 ${
        side ? "items-center" : "items-end"
      }`}
      style={{ backgroundColor: color, color: ink }}
    >
      {habit.image_path ? (
        <>
          <EntryPhoto
            path={habit.image_path}
            alt=""
            lazy
            className={side ? "absolute inset-y-0 right-0 h-full w-[62%]" : "absolute inset-x-0 top-0 h-[calc(100%-20px)] w-full"}
            fallback={<span />}
          />
          <span
            className="absolute inset-0"
            style={{
              background: side
                ? `linear-gradient(90deg, ${color} 40%, color-mix(in srgb, ${color} 55%, transparent) 62%, transparent 88%)`
                : `linear-gradient(180deg, transparent 18%, color-mix(in srgb, ${color} 55%, transparent) 52%, ${color} 76%)`,
            }}
          />
        </>
      ) : (
        <>
          <span
            className="absolute inset-0"
            style={{
              background: side
                ? `linear-gradient(90deg, ${color} 40%, color-mix(in srgb, ${color} 18%, var(--color-surface)) 100%)`
                : `linear-gradient(180deg, color-mix(in srgb, ${color} 18%, var(--color-surface)) 20%, ${color} 78%)`,
            }}
          />
          <span
            className={`absolute font-extrabold leading-none ${
              side ? "right-2 top-1/2 -translate-y-1/2 text-[64px]" : "-right-1 -top-3 text-[58px]"
            }`}
            style={{ color: `color-mix(in srgb, ${color} 45%, transparent)` }}
            aria-hidden="true"
          >
            {letter}
          </span>
        </>
      )}
      <span className={`relative min-w-0 ${side ? "max-w-[62%] py-1.5 pl-3 sm:pl-4" : "flex-1 px-2 pb-[7px]"}`}>
        <span className={`block truncate font-bold leading-tight ${side ? "text-[14.5px]" : "text-[13px]"}`}>
          {habit.name}
        </span>
        {subtitle && (
          <span
            className={`tabular block truncate font-medium leading-tight opacity-90 ${side ? "text-[12px]" : "text-[11px]"}`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </button>
  );
}
