"use client";

import { useRef } from "react";
import { NoteMarkdown } from "./NoteMarkdown";

const BULLET_LINE = /^([ \t]*)([-*+])([ \t]+)(.*)$/;

/**
 * Edit the textarea through the browser's own insertion command so the change
 * lands on the native undo stack. React hears it via the input event; the
 * fallback goes through the value setter React's change tracker watches.
 *
 * The caret is placed explicitly afterwards either way: deleting up to a
 * trailing newline leaves Chrome's caret on the line above it.
 */
function replaceRange(field: HTMLTextAreaElement, start: number, end: number, text: string) {
  const caret = start + text.length;
  field.focus();
  field.setSelectionRange(start, end);

  if (!document.execCommand?.("insertText", false, text)) {
    const next = field.value.slice(0, start) + text + field.value.slice(end);
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    setValue?.call(field, next);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  field.setSelectionRange(caret, caret);
}

/** Wrap the selection in `marker`, leaving the inner text selected so it can be wrapped again. */
function wrapSelection(field: HTMLTextAreaElement, marker: string) {
  const { selectionStart: start, selectionEnd: end, value } = field;
  const selected = value.slice(start, end);
  replaceRange(field, start, end, `${marker}${selected}${marker}`);
  field.setSelectionRange(start + marker.length, start + marker.length + selected.length);
}

export function NotesEditor({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  id: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = el;

    // Bold in one stroke, or unwrap a selection that's already bold.
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
      event.preventDefault();
      const selected = el.value.slice(start, end);
      if (selected.length >= 4 && selected.startsWith("**") && selected.endsWith("**")) {
        const inner = selected.slice(2, -2);
        replaceRange(el, start, end, inner);
        el.setSelectionRange(start, start + inner.length);
      } else if (selected) {
        wrapSelection(el, "**");
        el.setSelectionRange(start, start + selected.length + 4);
      } else {
        replaceRange(el, start, end, "****");
        el.setSelectionRange(start + 2, start + 2);
      }
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    // Press "*" over a selection to wrap it; the inner text stays selected, so
    // a second press turns *italic* into **bold**.
    if (event.key === "*" && start !== end) {
      event.preventDefault();
      wrapSelection(el, "*");
      return;
    }

    // Enter carries a bullet to the next line, and an empty bullet ends the list.
    if (event.key === "Enter" && !event.shiftKey) {
      const lineStart = el.value.lastIndexOf("\n", start - 1) + 1;
      const bullet = BULLET_LINE.exec(el.value.slice(lineStart, start));
      if (!bullet) return;
      event.preventDefault();
      if (bullet[4].trim()) {
        replaceRange(el, start, end, `\n${bullet[1]}${bullet[2]}${bullet[3]}`);
      } else {
        replaceRange(el, lineStart, end, "");
      }
    }
  };

  return (
    <section className="space-y-2">
      <label
        htmlFor={id}
        className="block text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted"
      >
        Notes
      </label>
      <textarea
        ref={field}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        rows={5}
        placeholder="What actually happened?"
        className="w-full resize-y rounded-sm border border-line-strong bg-surface px-3 py-2.5 text-[15px] leading-relaxed text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-accent"
      />
      <p className="text-[12.5px] text-muted">
        Start a line with <code className="font-semibold">-</code> for a bullet. Select text and
        press <code className="font-semibold">*</code> twice — or ⌘/Ctrl+B — for{" "}
        <strong className="font-semibold">bold</strong>, once for <em>italic</em>.
      </p>

      {value.trim() && (
        <div className="rounded-sm border border-line bg-sunken px-3 py-2.5">
          <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            Preview
          </p>
          <NoteMarkdown
            text={value}
            className="text-[15px] leading-relaxed text-ink-soft"
          />
        </div>
      )}
    </section>
  );
}
