"use client";

import { useRef, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { validateImage } from "@/components/entries/PhotoUploader";
import { CloseIcon, ImageIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { store } from "@/lib/data";
import { useIsPhone } from "@/lib/hooks/useIsPhone";
import { prepareUpload } from "@/lib/imageResize";

/**
 * The little square that stands in for a habit or subtask. Uploads immediately
 * and hands back the storage path — the caller decides where to save it, which
 * lets the new-habit form pick an image before the habit exists.
 */
export function ImagePicker({
  path,
  kind,
  label,
  color,
  size = 34,
  onChange,
}: {
  path: string | null;
  kind: "habits" | "subtasks";
  label: string;
  color?: string;
  size?: number;
  onChange: (path: string | null) => void;
}) {
  const { notify } = useToast();
  const isPhone = useIsPhone();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const select = async (file: File) => {
    const problem = validateImage(file);
    if (problem) {
      notify(problem, "error");
      return;
    }
    setBusy(true);
    try {
      const uploaded = await store.uploadIcon(await prepareUpload(file), kind);
      // Drop whatever it replaced so the bucket doesn't fill with orphans.
      if (path) await store.removePhoto(path).catch(() => {});
      onChange(uploaded);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Image upload failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const clear = async (event: React.MouseEvent) => {
    event.stopPropagation();
    const previous = path;
    onChange(null);
    if (previous) await store.removePhoto(previous).catch(() => {});
  };

  // A phone's 44 px touch target: the square grows to it, and "remove" is a
  // button of its own beside the square instead of a badge on its corner.
  const side = isPhone ? Math.max(size, 44) : size;
  const box = { width: side, height: side };

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      className="sr-only"
      aria-label={`Image for ${label}`}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void select(file);
      }}
    />
  );

  const pick = (
    <button
      type="button"
      onClick={() => input.current?.click()}
      disabled={busy}
      title={path ? `Change image for ${label}` : `Add an image for ${label}`}
      aria-label={path ? `Change image for ${label}` : `Add an image for ${label}`}
      className="flex h-full w-full items-center justify-center overflow-hidden rounded-sm border transition-colors duration-150 disabled:opacity-50"
      style={{
        ...box,
        borderColor: color ?? "var(--color-line-strong)",
        backgroundColor: path ? "var(--color-sunken)" : "transparent",
      }}
    >
      {busy ? (
        <span className="skeleton h-full w-full" />
      ) : path ? (
        <EntryPhoto path={path} alt="" size="thumb" className="h-full w-full" />
      ) : (
        <ImageIcon className="h-[16px] w-[16px] text-muted" />
      )}
    </button>
  );

  const remove = path && !busy && (
    <button
      type="button"
      onClick={(event) => void clear(event)}
      aria-label={`Remove image for ${label}`}
      title="Remove image"
      className={
        isPhone
          ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-sunken hover:text-danger"
          : "absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors duration-150 hover:text-danger"
      }
    >
      <CloseIcon className={isPhone ? "h-[16px] w-[16px]" : "h-[10px] w-[10px]"} />
    </button>
  );

  if (isPhone) {
    return (
      <div className="flex shrink-0 items-center">
        <div className="relative shrink-0" style={box}>
          {fileInput}
          {pick}
        </div>
        {remove}
      </div>
    );
  }

  return (
    <div className="relative shrink-0" style={box}>
      {fileInput}
      {pick}
      {remove}
    </div>
  );
}
