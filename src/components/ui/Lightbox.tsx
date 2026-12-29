"use client";

import { useEffect, useRef } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { CloseIcon } from "@/components/ui/icons";
import { useBackClose } from "@/lib/hooks/useBackClose";
import { useZoomPan } from "@/lib/hooks/useZoomPan";

/**
 * Full-screen look at one picture. `contain` on a dim backdrop, so whatever was
 * uploaded is shown whole rather than cropped to fit a box.
 */
export function Lightbox({
  path,
  caption,
  onClose,
}: {
  path: string | null;
  caption: string;
  onClose: () => void;
}) {
  // The phone's back button closes the picture, and what is under it stays.
  useBackClose(onClose, Boolean(path));

  useEffect(() => {
    if (!path) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [path, onClose]);

  const { zoom, box, handlers, moved } = useZoomPan(Boolean(path));
  // A jump in scale (the double tap, the way back to 1) glides; a pinch follows the fingers.
  const lastScale = useRef(1);
  const gliding = Math.abs(zoom.scale - lastScale.current) > 0.6 || zoom.scale === 1;
  lastScale.current = zoom.scale;

  if (!path) return null;

  return (
    <div
      className="anim-fade fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[rgba(12,12,14,0.88)] p-4 sm:p-10"
      role="dialog"
      aria-modal="true"
      aria-label={caption}
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close image"
        className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-[rgba(255,255,255,0.12)] text-white transition-colors duration-150 hover:bg-[rgba(255,255,255,0.22)]"
      >
        <CloseIcon className="h-5 w-5" />
      </button>

      {/* The picture takes every touch on it: a pinch zooms the picture and
          never the page. A tap beside it, or on it while it is not zoomed, closes. */}
      <div
        ref={box}
        data-zoom={zoom.scale.toFixed(2)}
        {...handlers}
        onClick={(event) => {
          if (moved() || zoom.scale > 1) event.stopPropagation();
        }}
        className={`touch-none select-none ${zoom.scale > 1 ? "cursor-grab" : "cursor-zoom-in"}`}
        style={{
          transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
          // The fingers move it directly; only the double tap and the reset glide.
          transition: gliding ? "transform 220ms cubic-bezier(0.2, 0.8, 0.3, 1)" : "none",
        }}
      >
        <EntryPhoto
          path={path}
          alt={caption}
          fit="contain"
          className="pointer-events-none max-h-[82vh] w-auto max-w-full"
        />
      </div>
      <p className="pt-3 text-center text-[14.5px] text-white/80">
        {zoom.scale > 1 ? "Double-tap to zoom out" : caption}
      </p>
    </div>
  );
}
