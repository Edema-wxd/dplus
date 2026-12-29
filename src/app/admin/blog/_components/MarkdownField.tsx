"use client";

import { useRef, useState } from "react";
import { applyFormat, insertImage, type Edit, type Format } from "@/lib/blog/format";
import type { RenderedPost } from "@/lib/blog/markdown";
import { useUpload } from "@/lib/use-upload";
import { ERROR } from "./fields";

const MARKDOWN_FILE = /\.(md|markdown|txt)$/i;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

const TOOLS: { format: Format; label: string; title: string; className?: string }[] = [
  { format: "h2", label: "H2", title: "Section heading (##)" },
  { format: "h3", label: "H3", title: "Subheading (###)" },
  { format: "bold", label: "B", title: "Bold (⌘B)", className: "font-bold" },
  { format: "italic", label: "I", title: "Italic (⌘I)", className: "italic" },
  { format: "link", label: "Link", title: "Link (⌘K)" },
  { format: "list", label: "• List", title: "Bulleted list" },
  { format: "numbered", label: "1. List", title: "Numbered list" },
  { format: "quote", label: "Quote", title: "Quote" },
  { format: "table", label: "Table", title: "Table" },
];

/**
 * Puts an edit on the textarea's own undo stack, so ⌘Z undoes toolbar edits.
 * execCommand is deprecated, but still the only way to do that.
 */
function applyEdit(textarea: HTMLTextAreaElement, edit: Edit, setValue: (v: string) => void) {
  const old = textarea.value;
  let start = 0;
  while (start < old.length && start < edit.value.length && old[start] === edit.value[start]) start += 1;
  let oldEnd = old.length;
  let newEnd = edit.value.length;
  while (oldEnd > start && newEnd > start && old[oldEnd - 1] === edit.value[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  textarea.focus();
  textarea.setSelectionRange(start, oldEnd);
  const inserted = document.execCommand?.("insertText", false, edit.value.slice(start, newEnd));
  if (!inserted || textarea.value !== edit.value) setValue(edit.value);
  requestAnimationFrame(() => textarea.setSelectionRange(edit.selection.start, edit.selection.end));
}

export function MarkdownField({
  value,
  onChange,
  title,
  excerpt,
  rendered,
  onImportFile,
}: {
  value: string;
  onChange: (value: string) => void;
  title: string;
  excerpt: string;
  rendered: RenderedPost;
  onImportFile: (file: File) => void;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const { startUpload, isUploading } = useUpload("blogImage", {
    onUploadError: (error) => setUploadError(error.message),
  });
  const picker = useRef<HTMLInputElement>(null);

  const format = (f: Format) => {
    const el = textarea.current;
    if (!el) return;
    applyEdit(el, applyFormat(el.value, { start: el.selectionStart, end: el.selectionEnd }, f), onChange);
  };

  const upload = async (file: File) => {
    setUploadError("");
    if (!IMAGE_TYPES.includes(file.type)) return setUploadError("Use a PNG, JPEG or WebP image.");
    if (file.size > 4 * 1024 * 1024) return setUploadError("Use an image under 4 MB.");
    const done = await startUpload([file]);
    const el = textarea.current;
    if (!done?.[0] || !el) return;
    // Inserted where the cursor is now: staff may have kept typing.
    applyEdit(el, insertImage(el.value, el.selectionEnd, done[0].url), onChange);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (MARKDOWN_FILE.test(file.name)) onImportFile(file);
    else if (file.type.startsWith("image/")) void upload(file);
  };

  const tabClass = (active: boolean) =>
    `px-1 pb-1.5 text-[14px] font-medium border-b-2 ${
      active ? "border-[var(--paper-ink)] text-[var(--paper-ink)]" : "border-transparent text-[var(--paper-soft)] hover:text-[var(--paper-ink)]"
    }`;

  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-4 border-b border-[var(--paper-rule)]">
        <div role="tablist" aria-label="Body" className="flex gap-4">
          <button type="button" role="tab" aria-selected={tab === "write"} className={tabClass(tab === "write")} onClick={() => setTab("write")}>
            Write
          </button>
          <button type="button" role="tab" aria-selected={tab === "preview"} className={tabClass(tab === "preview")} onClick={() => setTab("preview")}>
            Preview
          </button>
        </div>
        <span className="tabular pb-1.5 text-[12.5px] text-[var(--paper-soft)]">
          {rendered.words.toLocaleString("en-GB")} {rendered.words === 1 ? "word" : "words"}, {rendered.readingMinutes} min read
        </span>
      </div>

      {tab === "write" ? (
        <>
          <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1">
            {TOOLS.map((tool) => (
              <button
                key={tool.format}
                type="button"
                title={tool.title}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => format(tool.format)}
                className={`btn rounded-[3px] border border-[var(--paper-rule)] bg-white px-2.5 py-1 text-[13px] hover:border-[var(--paper-soft)] ${tool.className ?? ""}`}
              >
                {tool.label}
              </button>
            ))}
            <button
              type="button"
              title="Upload an image (PNG, JPEG or WebP, up to 4 MB)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => picker.current?.click()}
              disabled={isUploading}
              className="btn rounded-[3px] border border-[var(--paper-rule)] bg-white px-2.5 py-1 text-[13px] hover:border-[var(--paper-soft)] disabled:opacity-50"
            >
              {isUploading ? "Uploading…" : "Image"}
            </button>
            <input
              ref={picker}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </div>
          <textarea
            id="post-body"
            ref={textarea}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
              const key = e.key.toLowerCase();
              const f = key === "b" ? "bold" : key === "i" ? "italic" : key === "k" ? "link" : null;
              if (f) {
                e.preventDefault();
                format(f);
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            spellCheck
            aria-label="Body, in Markdown"
            className={`block h-[68vh] min-h-64 w-full resize-y rounded-[3px] border bg-white px-4 py-3 font-mono text-[14px] leading-[1.65] text-[var(--paper-ink)] focus:border-[var(--pin-ink)] focus:outline-none ${
              dragging ? "border-dashed border-[var(--pin-ink)]" : "border-[var(--paper-rule)]"
            }`}
          />
        </>
      ) : (
        <div role="tabpanel" className="min-h-[68vh] border-y border-[var(--paper-rule)] py-8">
          <h1 className="font-display max-w-[22ch] text-[clamp(2rem,4vw,3rem)] leading-[1] tracking-[-0.02em]">
            {title || "Untitled post"}
          </h1>
          {excerpt && <p className="mt-4 max-w-[46ch] text-[18px] leading-[1.55] text-[var(--paper-soft)]">{excerpt}</p>}
          <div className="post-body mt-8 max-w-[46rem]" dangerouslySetInnerHTML={{ __html: rendered.html }} />
        </div>
      )}

      {uploadError && (
        <p role="alert" className="text-[13px]" style={{ color: ERROR }}>
          {uploadError}
        </p>
      )}
      <p className="text-[12.5px] leading-[1.5] text-[var(--paper-soft)]">
        Markdown: ## for sections, **bold**, [links](https://…), - lists, &gt; quotes, tables. HTML is shown as text, never run.
        The title is the page&apos;s headline, so start sections at ##.
      </p>
    </div>
  );
}
