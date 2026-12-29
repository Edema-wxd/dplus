/**
 * The Markdown toolbar's edits, as pure functions of (text, selection). The
 * editor applies the result through the textarea's own undo stack.
 */

export type Selection = { start: number; end: number };
export type Edit = { value: string; selection: Selection };
export type Format = "bold" | "italic" | "link" | "h2" | "h3" | "list" | "numbered" | "quote" | "table";

function wrap(value: string, sel: Selection, before: string, after: string, placeholder: string): Edit {
  const selected = value.slice(sel.start, sel.end);
  const text = selected || placeholder;
  const next = value.slice(0, sel.start) + before + text + after + value.slice(sel.end);
  const start = sel.start + before.length;
  return { value: next, selection: { start, end: start + text.length } };
}

const ANY_PREFIX = /^(#{1,6} |> |- |\d+\. )/;

/** Prefixes every selected line, replacing any other prefix; removes the marker when every line has it. */
function prefixLines(value: string, sel: Selection, marker: (i: number) => string, has: RegExp): Edit {
  const lineStart = value.lastIndexOf("\n", sel.start - 1) + 1;
  const endBreak = value.indexOf("\n", Math.max(sel.end - (sel.end > sel.start ? 1 : 0), sel.start));
  const lineEnd = endBreak === -1 ? value.length : endBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const allMarked = lines.every((line) => has.test(line));
  const replaced = lines
    .map((line, i) => (allMarked ? line.replace(has, "") : marker(i) + line.replace(ANY_PREFIX, "")))
    .join("\n");
  const next = value.slice(0, lineStart) + replaced + value.slice(lineEnd);
  return { value: next, selection: { start: lineStart, end: lineStart + replaced.length } };
}

const TABLE = "\n| Column | Column |\n| --- | --- |\n| Value | Value |\n";

export function applyFormat(value: string, sel: Selection, format: Format): Edit {
  switch (format) {
    case "bold":
      return wrap(value, sel, "**", "**", "bold text");
    case "italic":
      return wrap(value, sel, "_", "_", "italic text");
    case "link": {
      const text = value.slice(sel.start, sel.end) || "link text";
      const next = value.slice(0, sel.start) + `[${text}](https://)` + value.slice(sel.end);
      const urlStart = sel.start + text.length + 3;
      return { value: next, selection: { start: urlStart, end: urlStart + "https://".length } };
    }
    case "h2":
      return prefixLines(value, sel, () => "## ", /^## /);
    case "h3":
      return prefixLines(value, sel, () => "### ", /^### /);
    case "list":
      return prefixLines(value, sel, () => "- ", /^- /);
    case "numbered":
      return prefixLines(value, sel, (i) => `${i + 1}. `, /^\d+\. /);
    case "quote":
      return prefixLines(value, sel, () => "> ", /^> /);
    case "table": {
      const next = value.slice(0, sel.end) + TABLE + value.slice(sel.end);
      const start = sel.end + TABLE.indexOf("Column");
      return { value: next, selection: { start, end: start + "Column".length } };
    }
  }
}

/** An uploaded image on a line of its own, with the alt text selected so it gets written. */
export function insertImage(value: string, at: number, url: string): Edit {
  const ALT = "Describe the image";
  const before = value.slice(0, at);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const snippet = `${lead}![${ALT}](${url})\n`;
  const next = before + snippet + value.slice(at);
  const start = at + lead.length + 2;
  return { value: next, selection: { start, end: start + ALT.length } };
}
