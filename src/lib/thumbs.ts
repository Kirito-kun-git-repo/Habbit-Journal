/** The longest edge of a thumbnail, in px: enough for a Today tile on a dense screen. */
export const THUMB_EDGE = 480;
/** The longest edge of a photo as it is uploaded. A phone's original is several times this. */
export const FULL_EDGE = 1600;

const SUFFIX = ".thumb.jpg";

/** Where a photo's thumbnail is stored: beside the photo, by a fixed rule, so no table names it. */
export function thumbPath(path: string): string {
  return `${path}${SUFFIX}`;
}

export function isThumbPath(path: string): boolean {
  return path.endsWith(SUFFIX);
}

/**
 * The size that fits a picture's longest edge into `max` px and keeps its
 * shape. Null when it already fits: a small picture is never made larger.
 */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (!(longest > max) || !(width > 0) || !(height > 0)) return null;
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Runs at most `limit` jobs at a time, the rest in order. A Grid of old
 * photos would otherwise download every original at once to make thumbnails.
 */
export function limiter(limit: number): <T>(job: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    running -= 1;
    waiting.shift()?.();
  };
  return async (job) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await job();
    } finally {
      next();
    }
  };
}
