import { store } from "@/lib/data";
import { resizeImage } from "./imageResize";
import { THUMB_EDGE, limiter, thumbPath } from "./thumbs";

/** Thumbnails kept on this device, so a second visit shows them with no network. */
const CACHE = "habit-thumbs-v1";
const key = (path: string) => `/__thumb/${encodeURIComponent(path)}`;

/** Object URLs for this session. A miss is not kept: offline it may only mean "not on this phone". */
const urls = new Map<string, string>();
const loading = new Map<string, Promise<string | null>>();
/** Making a thumbnail downloads the whole photo: a few at a time. */
const heavy = limiter(3);

async function open(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function fetchImage(url: string): Promise<Blob | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function keep(cache: Cache | null, path: string, blob: Blob): Promise<string> {
  // The cache is a speed-up only: a full disk must not hide the picture.
  await cache?.put(key(path), new Response(blob, { headers: { "Content-Type": blob.type || "image/jpeg" } })).catch(() => {});
  const url = URL.createObjectURL(blob);
  urls.set(path, url);
  return url;
}

async function load(path: string): Promise<string | null> {
  const cache = await open();

  // 1. On this device already.
  const hit = await cache?.match(key(path)).catch(() => undefined);
  if (hit) {
    const blob = await hit.blob();
    if (blob.size > 0) {
      const url = URL.createObjectURL(blob);
      urls.set(path, url);
      return url;
    }
  }

  // 2. Made before, by this or another device: a small download.
  const remoteThumb = await store.photoUrl(thumbPath(path)).catch(() => null);
  if (remoteThumb) {
    const blob = await fetchImage(remoteThumb);
    if (blob && blob.type.startsWith("image/")) return keep(cache, path, blob);
  }

  // 3. An older photo with no thumbnail yet: make it from the photo, once.
  return heavy(async () => {
    const full = await store.photoUrl(path).catch(() => null);
    if (!full) return null;
    const original = await fetchImage(full);
    // The photo cannot be read as data here: show it the plain way.
    if (!original) return full;
    const thumb = await resizeImage(original, THUMB_EDGE, 0.72);
    // Small already, or a kind this browser cannot draw: it is its own thumbnail.
    if (!thumb) return keep(cache, path, original);
    // A photo still waiting on this phone has nothing on the server to sit beside.
    if (/^https?:/.test(full)) void store.uploadThumb(path, thumb).catch(() => {});
    return keep(cache, path, thumb);
  });
}

/**
 * A small copy of the photo at `path`, for a cell, a tile or a badge. It comes
 * from this device when it can, then from the server, and is made from the
 * photo itself the first time an older photo is shown.
 */
export function thumbUrl(path: string): Promise<string | null> {
  const ready = urls.get(path);
  if (ready) return Promise.resolve(ready);
  let pending = loading.get(path);
  if (!pending) {
    pending = load(path)
      .catch(() => store.photoUrl(path).catch(() => null))
      .finally(() => loading.delete(path));
    loading.set(path, pending);
  }
  return pending;
}

/** The thumbnail if this session has it already: a stand-in while the full photo loads. */
export function readyThumb(path: string): string | null {
  return urls.get(path) ?? null;
}

/** Sign-out: the next person on this device must not get the last one's pictures. */
export async function forgetThumbs(): Promise<void> {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  loading.clear();
  if (typeof caches !== "undefined") await caches.delete(CACHE).catch(() => false);
}
