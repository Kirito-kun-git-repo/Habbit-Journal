"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import {
  AVATAR_EDGE,
  CROP_MAX_ZOOM,
  START_CROP,
  clampCrop,
  coverScale,
  cropSquare,
  zoomCrop,
  type Crop,
} from "@/lib/avatarCrop";

/** The round window's width, in px. It fits a 320 px phone with the dialog's padding. */
const SIZE = 264;

/**
 * Choose the round part of a picture for the profile. The picture lies under a
 * round window: one finger moves it, two fingers or the slider zoom it. "Use
 * this picture" hands back that square as a JPEG; the app shows it in a circle.
 */
export function AvatarCropper({
  file,
  onCancel,
  onDone,
}: {
  file: File;
  onCancel: () => void;
  /** The chosen square, 512 px on each side. */
  onDone: (cropped: File) => void;
}) {
  const titleId = useId();
  const [picture, setPicture] = useState<{ bitmap: ImageBitmap; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [crop, setCrop] = useState<Crop>(START_CROP);
  const cropRef = useRef(crop);
  cropRef.current = crop;
  const [busy, setBusy] = useState(false);

  // One function for the dialog's whole life: a new onClose makes Modal move the focus.
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const cancel = useCallback(() => cancelRef.current(), []);

  useEffect(() => {
    let live = true;
    const url = URL.createObjectURL(file);
    // The bitmap is turned the way the camera held it, as the <img> below is.
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((bitmap) => {
        if (live) setPicture({ bitmap, url });
        else bitmap.close();
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const width = picture?.bitmap.width ?? 1;
  const height = picture?.bitmap.height ?? 1;
  const change = (next: Crop) => setCrop(clampCrop(next, width, height, SIZE));

  // --- one finger moves, two fingers zoom --------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const onPointerDown = (event: React.PointerEvent) => {
    try {
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    } catch {}
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: cropRef.current.zoom };
    }
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      setCrop(zoomCrop(cropRef.current, (pinch.current.zoom * distance) / pinch.current.distance, width, height, SIZE));
    } else if (pointers.current.size === 1) {
      change({
        ...cropRef.current,
        x: cropRef.current.x + event.clientX - before.x,
        y: cropRef.current.y + event.clientY - before.y,
      });
    }
  };
  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const use = async () => {
    if (!picture) return;
    setBusy(true);
    const { left, top, side } = cropSquare(cropRef.current, width, height, SIZE);
    const edge = Math.min(AVATAR_EDGE, Math.round(side));
    const canvas = document.createElement("canvas");
    canvas.width = edge;
    canvas.height = edge;
    const context = canvas.getContext("2d");
    if (!context) return setFailed(true);
    // White under a picture with clear parts, as a JPEG has none.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, edge, edge);
    context.imageSmoothingQuality = "high";
    context.drawImage(picture.bitmap, left, top, side, side, 0, 0, edge, edge);
    canvas.toBlob(
      (blob) => {
        setBusy(false);
        if (!blob) return setFailed(true);
        onDone(new File([blob], "profile.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.88,
    );
  };

  const scale = coverScale(width, height, SIZE) * crop.zoom;
  return (
    <Modal open onClose={cancel} labelledBy={titleId} variant="center">
      <div className="soft p-5" data-avatar-cropper>
        <h2 id={titleId} className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">
          Choose the part to show
        </h2>
        <p className="mt-0.5 text-[13.5px] text-muted">Move the picture. Pinch or use the slider to zoom.</p>

        <div
          data-crop-window
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="relative mx-auto mt-4 touch-none select-none overflow-hidden rounded-[18px] bg-black"
          style={{ width: SIZE, height: SIZE, cursor: "grab" }}
        >
          {picture && (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL, drawn at an exact size
            <img
              src={picture.url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
              style={{
                width: width * scale,
                height: height * scale,
                transform: `translate(calc(-50% + ${crop.x}px), calc(-50% + ${crop.y}px))`,
              }}
            />
          )}
          {/* Everything outside the circle is dimmed: what stays bright is the profile picture. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(0,0,0,0.58)] ring-2 ring-white/90"
          />
          {failed && (
            <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] text-white">
              This picture could not be opened. Choose another one.
            </p>
          )}
        </div>

        <label className="mt-4 flex items-center gap-3">
          <span className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted">Zoom</span>
          <input
            type="range"
            min={1}
            max={CROP_MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            disabled={!picture}
            onChange={(event) => setCrop(zoomCrop(cropRef.current, Number(event.target.value), width, height, SIZE))}
            className="h-11 min-w-0 flex-1 accent-[var(--color-accent)]"
          />
        </label>

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={cancel}
            className="h-12 flex-1 rounded-full border border-line-strong text-[14.5px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-sunken"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void use()}
            disabled={!picture || busy}
            data-autofocus
            className="h-12 flex-[1.4] rounded-full bg-ink text-[14.5px] font-semibold text-page transition active:scale-[0.97] disabled:opacity-60"
          >
            {busy ? "One moment…" : "Use this picture"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
