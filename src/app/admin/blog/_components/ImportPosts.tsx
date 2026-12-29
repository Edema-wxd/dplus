"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MAX_FILE_BYTES, POST_TEMPLATE } from "@/lib/blog/frontmatter";
import { importPostsAction, type ImportFileResult } from "../actions";

const MAX_FILES = 10;
// A Server Action body is capped at 1 MB, so check the batch here first.
const MAX_TOTAL_BYTES = 900 * 1024;

/** "Import .md files": up to ten at once, each becoming a draft. */
export function ImportPosts() {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [results, setResults] = useState<ImportFileResult[] | null>(null);

  const run = async (list: FileList) => {
    setError("");
    setResults(null);
    const files = Array.from(list);
    if (files.length > MAX_FILES) return setError(`Import up to ${MAX_FILES} files at once.`);
    const tooBig = files.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) return setError(`${tooBig.name} is larger than ${MAX_FILE_BYTES / 1024} KB.`);
    if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
      return setError("Those files are too large to import together. Try fewer at a time.");
    }
    const payload = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
    startTransition(async () => {
      const result = await importPostsAction(payload);
      if (!result.ok) return setError(result.error);
      setResults(result.results);
      router.refresh();
    });
  };

  const imported = results?.filter((r) => r.ok).length ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => picker.current?.click()}
          className="rounded-lg border border-border px-3.5 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50 active:scale-[0.97] transition-transform"
        >
          {pending ? "Importing…" : "Import .md files"}
        </button>
        <button
          type="button"
          className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([POST_TEMPLATE], { type: "text/markdown;charset=utf-8" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "post-template.md";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          Download the template
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            if (files?.length) void run(files);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {results && (
        <div role="status" className="rounded-xl border border-border bg-background px-4 py-3 text-sm">
          <p className="font-medium">
            {imported} of {results.length} {results.length === 1 ? "file" : "files"} imported as drafts
          </p>
          <ul className="mt-2 space-y-1.5">
            {results.map((r, i) => (
              <li key={i}>
                <span className="text-muted-foreground">{r.name}: </span>
                {r.ok ? (
                  <>
                    <Link href={`/admin/blog/${r.id}`} className="underline underline-offset-4">
                      {r.title}
                    </Link>
                    {r.note && <span className="text-muted-foreground"> {r.note}</span>}
                  </>
                ) : (
                  <span className="text-destructive">{r.error}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The toast for an action that ended on this page, such as deleting a draft. */
export function ListFlash({ flash }: { flash?: string }) {
  useEffect(() => {
    if (flash === "deleted") {
      toast.success("Draft deleted", { id: "flash-deleted" });
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [flash]);
  return null;
}
