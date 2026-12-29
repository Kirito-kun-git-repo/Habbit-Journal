"use client";

import { EntryPhoto } from "@/components/entries/EntryPhoto";
import type { Habit } from "@/lib/data";
import { habitColor } from "@/lib/colors";
import type { NameFade } from "@/lib/store/settings";
import { inkOn } from "@/lib/todayTiles";

/** The gradient's angle: it runs from the picture to the edge that holds the name. */
const ANGLE: Record<NameFade, number> = { bottom: 180, top: 0, left: 270, right: 90 };

/** The picture keeps clear of the name's edge, so the name sits on plain colour. */
const PHOTO: Record<NameFade, string> = {
  bottom: "absolute inset-x-0 top-0 h-[72%] w-full",
  top: "absolute inset-x-0 bottom-0 h-[72%] w-full",
  left: "absolute inset-y-0 right-0 h-full w-[62%]",
  right: "absolute inset-y-0 left-0 h-full w-[62%]",
};

/** The big first letter of a habit with no picture, on the side a picture would be. */
const LETTER: Record<NameFade, string> = {
  bottom: "-right-1 -top-3",
  top: "-bottom-3 -right-1",
  left: "right-2 top-1/2 -translate-y-1/2",
  right: "left-2 top-1/2 -translate-y-1/2",
};

/**
 * The first cell of a Grid row: the habit's picture over the whole cell, fading
 * into the habit's colour, with the name on that colour. A tap opens the
 * habit's card.
 *
 * `fade` is the edge that holds the name, picked in the Look settings. `wide`
 * is the desktop's cell, which is wide and can be one line high; the phone's
 * is narrow and tall.
 */
export function NameCell({
  habit,
  subtitle,
  fade,
  wide = false,
  onOpen,
}: {
  habit: Habit;
  subtitle: string | null | undefined;
  fade: NameFade;
  wide?: boolean;
  onOpen: (anchor: DOMRect) => void;
}) {
  const color = habitColor(habit.color);
  const ink = inkOn(color);
  const side = fade === "left" || fade === "right";
  const letter = habit.name.trim().charAt(0).toUpperCase();
  const pad = wide ? "px-3 sm:px-4" : "px-2";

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
      data-fade={fade}
      className={`sticky left-0 z-10 flex min-w-0 overflow-hidden border-b border-r border-line transition-[filter] duration-150 hover:brightness-[1.06] active:brightness-90 ${
        fade === "bottom" ? "items-end" : fade === "top" ? "items-start" : "items-center"
      } ${fade === "right" ? "justify-end text-right" : "text-left"}`}
      style={{ backgroundColor: color, color: ink }}
    >
      {habit.image_path ? (
        <>
          <EntryPhoto path={habit.image_path} alt="" lazy size="thumb" className={PHOTO[fade]} fallback={<span />} />
          <span
            className="absolute inset-0"
            style={{
              background: side
                ? `linear-gradient(${ANGLE[fade]}deg, transparent 12%, color-mix(in srgb, ${color} 55%, transparent) 38%, ${color} 60%)`
                : `linear-gradient(${ANGLE[fade]}deg, transparent 18%, color-mix(in srgb, ${color} 55%, transparent) 52%, ${color} 76%)`,
            }}
          />
        </>
      ) : (
        <>
          <span
            className="absolute inset-0"
            style={{
              background: side
                ? `linear-gradient(${ANGLE[fade]}deg, color-mix(in srgb, ${color} 18%, var(--color-surface)) 0%, ${color} 60%)`
                : `linear-gradient(${ANGLE[fade]}deg, color-mix(in srgb, ${color} 18%, var(--color-surface)) 20%, ${color} 78%)`,
            }}
          />
          <span
            className={`absolute font-extrabold leading-none ${LETTER[fade]} ${wide && side ? "text-[64px]" : "text-[58px]"}`}
            style={{ color: `color-mix(in srgb, ${color} 45%, transparent)` }}
            aria-hidden="true"
          >
            {letter}
          </span>
        </>
      )}
      <span
        className={`relative min-w-0 ${pad} ${
          side ? "max-w-[66%] py-1.5" : `flex-1 ${fade === "bottom" ? "pb-[7px]" : "pt-[7px]"}`
        }`}
      >
        <span className={`block truncate font-bold leading-tight ${wide ? "text-[14.5px]" : "text-[13px]"}`}>
          {habit.name}
        </span>
        {subtitle && (
          <span
            className={`tabular block truncate font-medium leading-tight opacity-90 ${wide ? "text-[12px]" : "text-[11px]"}`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </button>
  );
}
