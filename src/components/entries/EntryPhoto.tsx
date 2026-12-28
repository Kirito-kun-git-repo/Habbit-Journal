"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { store } from "@/lib/data";
import { useOnline } from "@/lib/hooks/useOnline";

// Signed URLs are valid for an hour; resolving each path once per session keeps
// the journal from re-signing the same photo on every render. A miss is not
// kept: offline it only means the photo is not on this phone.
const cache = new Map<string, Promise<string | null>>();

function resolve(path: string) {
  let found = cache.get(path);
  if (!found) {
    found = store.photoUrl(path).then((url) => {
      if (!url) cache.delete(path);
      return url;
    });
    cache.set(path, found);
  }
  return found;
}

export function EntryPhoto({
  path,
  alt,
  className = "",
  fit = "cover",
  lazy = false,
  fallback,
  onSize,
}: {
  path: string;
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
  /** Downloads the file only near the screen: for a long strip of cells. */
  lazy?: boolean;
  /** Shown in place of the words when the photo can't load, where they don't fit. */
  fallback?: ReactNode;
  /** The picture's own width and height, once it has loaded: for a layout that follows its shape. */
  onSize?: (width: number, height: number) => void;
}) {
  const online = useOnline();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // A photo that could not show offline gets one more try when the network returns.
  const missedOffline = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    void resolve(path).then((value) => {
      if (cancelled) return;
      if (value) setUrl(value);
      else {
        setFailed(true);
        missedOffline.current = !navigator.onLine;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  useEffect(() => {
    if (online && missedOffline.current) {
      missedOffline.current = false;
      setAttempt((n) => n + 1);
    }
  }, [online]);

  if (failed && fallback !== undefined) return <>{fallback}</>;

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-sunken text-[13px] text-muted ${className}`}
      >
        {online ? "Photo unavailable" : "Photo shows when you're online"}
      </div>
    );
  }

  if (!url) return <div className={`skeleton ${className}`} aria-hidden="true" />;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      loading={lazy ? "lazy" : undefined}
      src={url}
      alt={alt}
      onLoad={
        onSize
          ? (event) => onSize(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)
          : undefined
      }
      onError={() => setFailed(true)}
      className={`${fit === "cover" ? "object-cover" : "object-contain"} ${className}`}
    />
  );
}
