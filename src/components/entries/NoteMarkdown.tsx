"use client";

import { Fragment, useMemo } from "react";
import { parseNote, type NoteLine } from "@/lib/markdown";

function Spans({ line }: { line: NoteLine }) {
  return (
    <>
      {line.map((span, index) => {
        let node = <>{span.text}</>;
        if (span.italic) node = <em>{node}</em>;
        if (span.bold) node = <strong className="font-semibold">{node}</strong>;
        return <Fragment key={index}>{node}</Fragment>;
      })}
    </>
  );
}

/**
 * A saved note, with its "- " bullets and "**bold**" rendered.
 *
 * `compact` renders everything as phrasing content in a single span — bullets
 * become a "•" prefix and a line break — so it can sit inside a calendar cell's
 * clamped span without breaking the clamp or the surrounding markup.
 */
export function NoteMarkdown({
  text,
  compact = false,
  className = "",
}: {
  text: string;
  compact?: boolean;
  className?: string;
}) {
  const blocks = useMemo(() => parseNote(text), [text]);
  if (blocks.length === 0) return null;

  if (compact) {
    const lines: NoteLine[] = [];
    const bulleted: boolean[] = [];
    for (const block of blocks) {
      const source = block.type === "list" ? block.items : block.lines;
      for (const line of source) {
        lines.push(line);
        bulleted.push(block.type === "list");
      }
    }
    return (
      <span className={className}>
        {lines.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && <br />}
            {bulleted[index] && <span aria-hidden="true">• </span>}
            <Spans line={line} />
          </Fragment>
        ))}
      </span>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {blocks.map((block, index) =>
        block.type === "list" ? (
          <ul key={index} className="list-disc space-y-1 pl-[1.15em] marker:text-muted">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Spans line={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={index} className="whitespace-pre-wrap">
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                <Spans line={line} />
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}
