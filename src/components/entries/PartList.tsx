import { EntryPhoto } from "@/components/entries/EntryPhoto";
import { NoteMarkdown } from "@/components/entries/NoteMarkdown";
import type { EntryPart } from "@/lib/data/types";
import { partTitle, partWord } from "@/lib/parts";

/**
 * A day's cards to read: each one's number, name and what was learned, with
 * its photo. `photos` is "large" where the photo is the point (the Journal's
 * timeline) and "small" where the row must stay short.
 */
export function PartList({
  parts,
  unit,
  color,
  photos = "small",
  clamp = false,
}: {
  parts: EntryPart[];
  unit: string | null;
  color: string;
  photos?: "large" | "small" | "none";
  /** Cut each note to two lines. */
  clamp?: boolean;
}) {
  if (parts.length === 0) return null;
  const letter = partWord(unit).charAt(0).toUpperCase();
  return (
    <span data-part-list className="mt-1.5 block space-y-2.5">
      {parts.map((part, index) => (
        <span key={part.id} className="flex items-start gap-2.5">
          <span
            className="tabular mt-[1px] shrink-0 rounded-full px-[7px] py-[2px] text-[11px] font-bold"
            style={{
              background: `color-mix(in srgb, ${color} 16%, var(--color-surface))`,
              color: `color-mix(in srgb, ${color} 72%, var(--color-ink))`,
            }}
          >
            {letter}
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold leading-snug text-ink">
              {partTitle(part, index, unit)}
            </span>
            {part.note.trim() && (
              <NoteMarkdown
                compact
                text={part.note.trim()}
                className={`block text-[13.5px] leading-relaxed text-ink-soft ${clamp ? "line-clamp-2" : ""}`}
              />
            )}
            {photos === "large" && part.photo_path && (
              // Named, so the Journal can open the day's card on this photo.
              <span data-photo={part.photo_path} className="block">
                <EntryPhoto
                  path={part.photo_path}
                  alt={`${partTitle(part, index, unit)} photo`}
                  lazy
                  className="mt-1.5 h-40 w-full rounded-[14px] sm:h-52"
                />
              </span>
            )}
          </span>
          {photos === "small" && part.photo_path && (
            <EntryPhoto
              path={part.photo_path}
              alt=""
              lazy
              size="thumb"
              className="h-12 w-12 shrink-0 rounded-[10px]"
            />
          )}
        </span>
      ))}
    </span>
  );
}
