"use client";

import { useRef, useState } from "react";
import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { CloseIcon, ImageIcon } from "@/components/ui/icons";
import { PART_NOTE_MAX, PART_TITLE_MAX, PARTS_MAX } from "@/lib/data/normalize";
import type { EntryPart } from "@/lib/data/types";
import { haptic } from "@/lib/haptics";
import { newPart, partWord } from "@/lib/parts";

/**
 * A day of a habit with cards: one card for each thing counted, with its
 * name, one photo and what was learned. Adding a card adds one to the day;
 * nobody types a number. Every change goes to `onChange`, which autosaves.
 */
export function PartCards({
  parts,
  unit,
  color,
  onChange,
  onUpload,
  onRelease,
  onZoom,
}: {
  parts: EntryPart[];
  /** What the habit counts, e.g. "questions". */
  unit: string | null;
  color: string;
  onChange: (parts: EntryPart[]) => void;
  /** Uploads a photo and gives its path, or null when it failed. */
  onUpload: (file: File) => Promise<string | null>;
  /** A photo a card no longer shows: gone, if it was never saved. */
  onRelease: (path: string) => void;
  onZoom: (path: string, caption: string) => void;
}) {
  const word = partWord(unit);
  const Word = `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const patch = (id: string, change: Partial<EntryPart>) =>
    onChange(parts.map((part) => (part.id === id ? { ...part, ...change } : part)));

  const add = () => {
    haptic("tick");
    onChange([...parts, newPart(crypto.randomUUID())]);
    // The new card's name is the next thing to type.
    requestAnimationFrame(() => {
      const inputs = list.current?.querySelectorAll<HTMLInputElement>("input[data-part-title]");
      inputs?.[inputs.length - 1]?.focus();
    });
  };

  const remove = (part: EntryPart) => {
    onChange(parts.filter((p) => p.id !== part.id));
    if (part.photo_path) onRelease(part.photo_path);
  };

  const setPhoto = async (part: EntryPart, file: File | undefined) => {
    if (!file) return;
    setBusy(part.id);
    const path = await onUpload(file);
    setBusy(null);
    if (!path) return;
    const replaced = part.photo_path;
    patch(part.id, { photo_path: path });
    if (replaced) onRelease(replaced);
  };

  return (
    <div>
      <ol ref={list} className="space-y-3">
        {parts.map((part, index) => (
          <li
            key={part.id}
            data-part
            className="overflow-hidden rounded-[18px] border border-line bg-surface"
          >
            {part.photo_path ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => onZoom(part.photo_path!, part.title.trim() || `${Word} ${index + 1}`)}
                  aria-label={`Open the photo of ${word} ${index + 1}`}
                  className="block w-full"
                >
                  <EntryPhoto path={part.photo_path} alt="" className="h-44 w-full" />
                </button>
                <div className="absolute right-2 top-2 flex gap-1.5">
                  <label className="flex h-9 cursor-pointer items-center rounded-full bg-black/60 px-3 text-[12.5px] font-semibold text-white backdrop-blur-sm">
                    {busy === part.id ? "Uploading…" : "Replace"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={busy !== null}
                      onChange={(event) => {
                        void setPhoto(part, event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const path = part.photo_path!;
                      patch(part.id, { photo_path: null });
                      onRelease(path);
                    }}
                    aria-label={`Remove the photo of ${word} ${index + 1}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
                  >
                    <CloseIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <label
                className="flex h-[84px] cursor-pointer items-center justify-center gap-2 border-b border-dashed border-line-strong bg-sunken text-[13.5px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-accent-tint"
              >
                <ImageIcon className="h-[18px] w-[18px]" />
                {busy === part.id ? "Uploading…" : "Add a photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={busy !== null}
                  onChange={(event) => {
                    void setPhoto(part, event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </label>
            )}

            <div className="p-3.5">
              <div className="flex items-center gap-2">
                <span
                  className="tabular shrink-0 rounded-full px-2 py-[3px] text-[11.5px] font-bold"
                  style={{
                    background: `color-mix(in srgb, ${color} 16%, var(--color-surface))`,
                    color: `color-mix(in srgb, ${color} 72%, var(--color-ink))`,
                  }}
                >
                  {Word.charAt(0)}
                  {index + 1}
                </span>
                <input
                  data-part-title
                  value={part.title}
                  maxLength={PART_TITLE_MAX}
                  placeholder={`${Word} name`}
                  aria-label={`Name of ${word} ${index + 1}`}
                  onChange={(event) => patch(part.id, { title: event.target.value })}
                  className="min-w-0 flex-1 rounded-[10px] border border-transparent bg-transparent px-1.5 py-1 text-[16px] font-bold text-ink placeholder:font-medium placeholder:text-muted hover:border-line focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => remove(part)}
                  aria-label={`Remove ${word} ${index + 1}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
              <label className="mt-2.5 block">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">
                  What I learned
                </span>
                <textarea
                  value={part.note}
                  maxLength={PART_NOTE_MAX}
                  rows={3}
                  placeholder="The idea, the mistake, what to remember."
                  onChange={(event) => patch(part.id, { note: event.target.value })}
                  className="mt-1 block w-full resize-y rounded-[12px] border border-line bg-surface px-3 py-2 text-[16px] leading-relaxed text-ink placeholder:text-muted focus:border-accent md:text-[14.5px]"
                />
              </label>
            </div>
          </li>
        ))}
      </ol>

      {parts.length < PARTS_MAX && (
        <button
          type="button"
          onClick={add}
          data-part-add
          className={`flex h-[52px] w-full items-center justify-center rounded-[18px] border-[1.5px] border-dashed border-accent/60 bg-accent-tint text-[14.5px] font-bold text-accent-strong transition-colors duration-150 hover:border-accent ${
            parts.length > 0 ? "mt-3" : ""
          }`}
        >
          + Add a {word}
        </button>
      )}
    </div>
  );
}
