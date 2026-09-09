/**
 * A deliberately small subset of Markdown for entry notes: "- " bullets,
 * "**bold**" and "*italic*". Parsing returns data rather than an HTML string,
 * so React renders the spans itself and nothing is ever injected as raw HTML.
 */

export type Inline = { text: string; bold: boolean; italic: boolean };

/** One visual line: a bullet's contents, or a line inside a paragraph. */
export type NoteLine = Inline[];

export type NoteBlock =
  | { type: "list"; items: NoteLine[] }
  | { type: "para"; lines: NoteLine[] };

const BULLET = /^[ \t]*[-*+][ \t]+(.*)$/;

const SPACE = /\s/;
const WORD = /[\p{L}\p{N}]/u;

/**
 * Find the closing run for an emphasis marker, ignoring a "**" run while
 * looking for a lone "*" so that "**a**" never closes on its own opener.
 * A closer hugs the text it ends, so "3 * 10 * 2" stays arithmetic.
 */
function findClose(text: string, from: number, marker: string): number {
  const char = marker[0];
  let i = from;
  while (i < text.length) {
    if (text.startsWith(marker, i)) {
      if (marker.length === 1 && text[i + 1] === char) {
        i += 2;
        continue;
      }
      // "_" never breaks a word, so snake_case_names survive intact.
      const insideWord = char === "_" && WORD.test(text[i + marker.length] ?? "");
      if (!SPACE.test(text[i - 1]) && !insideWord) return i;
    }
    i += 1;
  }
  return -1;
}

/** Split one line into styled spans. Emphasis nests; an unclosed marker stays literal. */
function parseInline(text: string, bold = false, italic = false): NoteLine {
  const spans: NoteLine = [];
  let plain = "";

  const flush = () => {
    if (plain) spans.push({ text: plain, bold, italic });
    plain = "";
  };

  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === "*" || char === "_") {
      // One marker is italic, two bold, three both.
      let run = 1;
      while (run < 3 && text[i + run] === char) run += 1;
      const marker = char.repeat(run);
      const nextBold = run >= 2 || bold;
      const nextItalic = run === 2 ? italic : true;
      // Re-opening a style that's already on would just swallow the characters,
      // and an opener has to hug its text — a marker followed by a space is prose.
      const alreadyOn = nextBold === bold && nextItalic === italic;
      const opens =
        i + run < text.length &&
        !SPACE.test(text[i + run]) &&
        !(char === "_" && WORD.test(text[i - 1] ?? ""));
      if (!alreadyOn && opens) {
        const close = findClose(text, i + run, marker);
        if (close > i + run) {
          flush();
          spans.push(...parseInline(text.slice(i + run, close), nextBold, nextItalic));
          i = close + marker.length;
          continue;
        }
      }
    }
    plain += char;
    i += 1;
  }

  flush();
  return spans;
}

/**
 * Group a note's lines into bullet lists and paragraphs. Runs of bullets become
 * one list; other lines keep their own soft breaks, matching how notes have
 * always been shown; blank lines end a block.
 */
export function parseNote(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let items: NoteLine[] | null = null;
  let lines: NoteLine[] | null = null;

  for (const raw of text.split("\n")) {
    const line = raw.replace(/[ \t]+$/, "");
    const bullet = BULLET.exec(line);

    if (bullet) {
      lines = null;
      if (!items) {
        items = [];
        blocks.push({ type: "list", items });
      }
      items.push(parseInline(bullet[1]));
      continue;
    }

    items = null;
    if (!line.trim()) {
      lines = null;
      continue;
    }
    if (!lines) {
      lines = [];
      blocks.push({ type: "para", lines });
    }
    lines.push(parseInline(line));
  }

  return blocks;
}
