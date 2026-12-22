import type { RefObject } from "react";
import { formatDayShort } from "@/lib/dates";
import type { EntryDrag } from "@/lib/hooks/useMoveEntry";

/** Follows the pointer during a move, above it, because a finger covers the cell. */
export function MoveLabel({ drag, labelRef }: { drag: EntryDrag; labelRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={labelRef}
      role="status"
      data-move-label
      className="pointer-events-none fixed left-0 top-0 z-[60] whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-[13px] font-medium text-page shadow-[0_4px_16px_rgba(12,12,14,0.25)]"
    >
      {drag.over ? `Move to ${formatDayShort(drag.over)}` : "Drag to an empty day"}
    </div>
  );
}
