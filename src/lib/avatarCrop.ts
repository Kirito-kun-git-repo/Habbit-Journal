/**
 * The maths of the profile picture's crop: a picture under a round window that
 * the user moves and zooms. Pure, so it is tested without a browser.
 *
 * `size` is the window's width in px. `zoom` is 1 when the picture's short
 * side just fills the window. `x` and `y` are how far the picture's middle is
 * from the window's middle, in px on screen.
 */
export type Crop = { zoom: number; x: number; y: number };

export const CROP_MAX_ZOOM = 4;
/** The side of the saved picture, in px: enough for the largest place it shows, at 3x. */
export const AVATAR_EDGE = 512;
export const START_CROP: Crop = { zoom: 1, x: 0, y: 0 };

/** Screen px for each picture px at zoom 1: the short side fills the window. */
export function coverScale(width: number, height: number, size: number): number {
  return size / Math.min(width, height);
}

/** A crop kept in its limits: the zoom in range, and no edge of the picture inside the window. */
export function clampCrop(crop: Crop, width: number, height: number, size: number): Crop {
  const zoom = Math.max(1, Math.min(CROP_MAX_ZOOM, crop.zoom));
  const scale = coverScale(width, height, size) * zoom;
  const limitX = Math.max(0, (width * scale - size) / 2);
  const limitY = Math.max(0, (height * scale - size) / 2);
  return {
    zoom,
    x: Math.max(-limitX, Math.min(limitX, crop.x)),
    y: Math.max(-limitY, Math.min(limitY, crop.y)),
  };
}

/** The zoom changed to `zoom` with the window's middle held still. */
export function zoomCrop(crop: Crop, zoom: number, width: number, height: number, size: number): Crop {
  const next = Math.max(1, Math.min(CROP_MAX_ZOOM, zoom));
  const ratio = next / crop.zoom;
  return clampCrop({ zoom: next, x: crop.x * ratio, y: crop.y * ratio }, width, height, size);
}

/** The square of the picture that the window shows, in picture px. */
export function cropSquare(
  crop: Crop,
  width: number,
  height: number,
  size: number,
): { left: number; top: number; side: number } {
  const scale = coverScale(width, height, size) * crop.zoom;
  const side = size / scale;
  return {
    left: width / 2 - crop.x / scale - side / 2,
    top: height / 2 - crop.y / scale - side / 2,
    side,
  };
}
