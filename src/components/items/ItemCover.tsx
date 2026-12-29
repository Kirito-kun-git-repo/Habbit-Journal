"use client";

import { useEffect, useRef, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { validateImage } from "@/components/entries/PhotoUploader";
import { ImageIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useIsPhone } from "@/lib/hooks/useIsPhone";

/** A book is taller than it is wide. */
const height = (width: number) => Math.round(width * 1.4);

/** The cover of a book or topic beside its name; nothing without one. The name is next to it, so it has no words. */
export function ItemCover({ path, width }: { path: string | null | undefined; width: number }) {
  if (!path) return null;
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 overflow-hidden rounded-xs border border-line bg-sunken"
      style={{ width, height: height(width) }}
    >
      <EntryPhoto path={path} alt="" size="thumb" className="h-full w-full" fallback={null} />
    </span>
  );
}

/** A cover to tap: it picks a picture, or another one. `file` shows a picture that is not uploaded yet. */
export function CoverTile({
  path,
  file = null,
  label,
  disabled = false,
  onFile,
}: {
  path: string | null | undefined;
  file?: File | null;
  label: string;
  disabled?: boolean;
  onFile: (file: File) => void | Promise<void>;
}) {
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      setPreview(null);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const select = async (picked: File) => {
    const problem = validateImage(picked);
    if (problem) {
      notify(problem, "error");
      return;
    }
    setBusy(true);
    try {
      await onFile(picked);
    } finally {
      setBusy(false);
    }
  };

  const icon = <ImageIcon className="h-[16px] w-[16px] text-muted" />;
  const name = `${path || file ? "Change" : "Add"} the cover of ${label}`;
  const width = isPhone ? 44 : 32;

  return (
    <span className="block shrink-0">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void select(picked);
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled || busy}
        title={name}
        aria-label={name}
        className="flex items-center justify-center overflow-hidden rounded-xs border border-line-strong bg-sunken transition-colors duration-150 hover:border-accent disabled:opacity-50"
        style={{ width, height: height(width) }}
      >
        {busy ? (
          <span className="skeleton h-full w-full" />
        ) : preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-full w-full object-cover" />
        ) : path ? (
          <EntryPhoto path={path} alt="" size="thumb" className="h-full w-full" fallback={icon} />
        ) : (
          icon
        )}
      </button>
    </span>
  );
}
