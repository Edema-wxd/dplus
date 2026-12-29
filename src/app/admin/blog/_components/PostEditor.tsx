"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import "@/components/blog/blog.css";
import { BLOG_PATH, SITE_NAME } from "@/lib/blog/config";
import { dateTime } from "@/lib/blog/dates";
import { MAX_FILE_BYTES, parsePostFile, POST_TEMPLATE, postToMarkdown } from "@/lib/blog/frontmatter";
import { renderMarkdown } from "@/lib/blog/markdown";
import {
  countWords,
  emptyPost,
  FIELD_ORDER,
  firstPostIssue,
  isPublic,
  LIMITS,
  postFieldsSchema,
  postState,
  slugify,
  TARGETS,
  type FaqRow,
  type Post,
  type PostFields,
  type SourceRow,
  type StepRow,
} from "@/lib/blog/schema";
import { auditPost, searchDescription, searchTitle } from "@/lib/blog/seo";
import { deletePostAction, savePostAction } from "../actions";
import { CommaInput, Counter, ERROR, Field, inputClass, Panel, RowList, AMBER } from "./fields";
import { MarkdownField } from "./MarkdownField";
import { Checklist, ChecklistSummary, GooglePreview, ImageInput, SocialPreview } from "./previews";

type Intent = "save" | "publish" | "unpublish";

const FLASH: Record<string, [string, string]> = {
  created: ["Post created", "It is a draft until you publish it."],
  published: ["Published", "The post is live on the blog."],
  scheduled: ["Scheduled", "The post goes live on its publish date."],
};

function pickFields(post: Post): PostFields {
  return Object.fromEntries(FIELD_ORDER.map((key) => [key, post[key]])) as PostFields;
}

/** ISO → the value a datetime-local input shows, in the browser's time zone. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ImportNote =
  | { file: string; error: string }
  | {
      file: string;
      filled: string[];
      warnings: string[];
      undo: { fields: PostFields; publishLocal: string; publishChanged: boolean; slugTouched: boolean };
    };

export default function PostEditor({ post, flash }: { post: Post | null; flash?: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Post | null>(post);
  const [savedFields, setSavedFields] = useState<PostFields>(() => (post ? pickFields(post) : emptyPost()));
  const [fields, setFields] = useState<PostFields>(savedFields);
  const [slugTouched, setSlugTouched] = useState(Boolean(post));
  const [mounted, setMounted] = useState(false);
  const [publishLocal, setPublishLocal] = useState("");
  const [publishChanged, setPublishChanged] = useState(false);
  const [markUpdated, setMarkUpdated] = useState(false);
  const [error, setError] = useState("");
  const [importNote, setImportNote] = useState<ImportNote | null>(null);
  const [pending, startTransition] = useTransition();
  const importPicker = useRef<HTMLInputElement>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  // The date input renders only after mount: its value depends on the
  // browser's time zone, which the server cannot know.
  useEffect(() => {
    setMounted(true);
    setPublishLocal(toLocalInput(post?.publishedAt));
    const message = flash ? FLASH[flash] : undefined;
    if (message) {
      // A fixed id, so running this effect twice shows one toast.
      toast.success(message[0], { description: message[1], id: `flash-${flash}` });
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [post?.publishedAt, flash]);

  const dirty = JSON.stringify(fields) !== JSON.stringify(savedFields) || publishChanged || markUpdated;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const body = useDeferredValue(fields.bodyMd);
  const rendered = useMemo(() => renderMarkdown(body), [body]);
  const checks = useMemo(() => auditPost(fields, rendered), [fields, rendered]);

  const set = <K extends keyof PostFields>(key: K, value: PostFields[K]) =>
    setFields((f) => ({ ...f, [key]: value }));

  const state = saved ? postState(saved) : null;
  const isLive = saved?.status === "published";
  const chosenDate = publishLocal ? new Date(publishLocal) : null;
  const futureDate = Boolean(chosenDate && chosenDate.getTime() > Date.now());

  const submit = useCallback(
    (intent: Intent) => {
      if (pending) return;
      const check = postFieldsSchema.safeParse(fieldsRef.current);
      if (!check.success) {
        setError(firstPostIssue(check.error));
        return;
      }
      if (intent === "unpublish") {
        const question =
          state === "scheduled"
            ? "Cancel the schedule and make this a draft again?"
            : "Unpublish this post? Its address will show the site's 404 until you publish it again.";
        if (!window.confirm(question)) return;
      }
      setError("");
      const snapshot = fieldsRef.current;
      startTransition(async () => {
        const result = await savePostAction({
          id: saved?.id,
          post: snapshot,
          intent,
          publishAt: publishChanged ? (publishLocal ? new Date(publishLocal).toISOString() : null) : undefined,
          markUpdated,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (result.redirect) {
          setSavedFields(snapshot);
          router.push(result.redirect);
          return;
        }
        const next = pickFields(result.post);
        setSaved(result.post);
        setSavedFields(next);
        // Keep anything typed while the save was on its way.
        if (JSON.stringify(fieldsRef.current) === JSON.stringify(snapshot)) setFields(next);
        setPublishLocal(toLocalInput(result.post.publishedAt));
        setPublishChanged(false);
        setMarkUpdated(false);
        toast.success(result.message);
        router.refresh();
      });
    },
    [pending, state, saved?.id, publishChanged, publishLocal, markUpdated, router]
  );

  // ⌘S saves from anywhere on the page: no animation, no confirmation.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        submitRef.current("save");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const importFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setImportNote({ file: file.name, error: `The file is larger than ${MAX_FILE_BYTES / 1024} KB.` });
      return;
    }
    const result = parsePostFile(await file.text());
    if (!result.ok) {
      setImportNote({ file: file.name, error: result.error });
      return;
    }
    const undo = { fields, publishLocal, publishChanged, slugTouched };
    // What the file says wins; what it leaves out stays as it was.
    const next: PostFields = { ...fields, ...result.fields };
    if (result.fields.slug) setSlugTouched(true);
    else if (!slugTouched && result.fields.title) next.slug = slugify(next.title);
    setFields(next);
    if (result.publishedAt) {
      setPublishLocal(toLocalInput(result.publishedAt));
      setPublishChanged(true);
    }
    setImportNote({ file: file.name, filled: result.filled, warnings: result.warnings, undo });
  };

  const undoImport = () => {
    if (!importNote || !("undo" in importNote)) return;
    const { undo } = importNote;
    setFields(undo.fields);
    setPublishLocal(undo.publishLocal);
    setPublishChanged(undo.publishChanged);
    setSlugTouched(undo.slugTouched);
    setImportNote(null);
  };

  const remove = () => {
    if (!saved || !window.confirm("Delete this draft? It cannot be brought back.")) return;
    startTransition(async () => {
      const result = await deletePostAction(saved.id);
      if (!result.ok) return setError(result.error);
      setSavedFields(fields);
      setPublishChanged(false);
      setMarkUpdated(false);
      router.push("/admin/blog?flash=deleted");
    });
  };

  const statusLine = !saved
    ? { text: "New draft, not saved yet", color: "var(--paper-rule)" }
    : state === "draft"
      ? { text: "Draft", color: "var(--paper-soft)" }
      : state === "scheduled"
        ? { text: `Scheduled for ${dateTime(saved.publishedAt!)}`, color: AMBER }
        : { text: `Published ${dateTime(saved.publishedAt!)}`, color: "var(--pin-ink)" };

  const primary = "btn font-display rounded-full bg-[var(--paper-ink)] px-5 py-2 text-[15px] text-[var(--paper)] hover:bg-[oklch(0.3_0.006_226)] disabled:opacity-50";
  const secondary = "btn font-display rounded-full border border-[var(--paper-rule)] bg-white px-5 py-2 text-[15px] hover:border-[var(--paper-soft)] disabled:opacity-50";
  const link = "text-[var(--pin-ink)] underline decoration-1 underline-offset-[0.2em]";

  return (
    <div className="post-sheet -m-6 min-h-screen px-5 pb-28 pt-6 sm:px-8 lg:pb-16 xl:px-12">
      <div className="mb-8 flex items-center justify-between gap-4">
        <Link href="/admin/blog" className="inline-flex items-center gap-1.5 text-[14px] text-[var(--paper-soft)] hover:text-[var(--paper-ink)]">
          <ArrowLeft className="size-4" aria-hidden="true" /> Blog posts
        </Link>
        <h1 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[var(--paper-soft)]">
          {saved ? "Edit post" : "New post"}
        </h1>
      </div>

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_21rem] xl:gap-12">
        {/* ── Main column ─────────────────────────────── */}
        <form className="min-w-0 space-y-7" onSubmit={(e) => e.preventDefault()}>
          <Field
            label="Title"
            htmlFor="post-title"
            counter={<Counter count={fields.title.length} limit={LIMITS.title} />}
            help="The headline readers see. It is also the search title unless you set one."
          >
            <textarea
              id="post-title"
              rows={1}
              value={fields.title}
              placeholder="What is this post about?"
              onChange={(e) => {
                const title = e.target.value.replace(/[\r\n]+/g, " ");
                setFields((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));
              }}
              className="font-display block w-full resize-none border-0 border-b border-[var(--paper-rule)] bg-transparent pb-2 text-[clamp(2rem,3.4vw,2.4rem)] leading-[1.08] tracking-[-0.015em] [field-sizing:content] placeholder:text-[var(--paper-rule)] focus:border-[var(--pin-ink)] focus:outline-none"
            />
          </Field>

          <Field
            label="Address"
            htmlFor="post-slug"
            counter={<Counter count={fields.slug.length} limit={LIMITS.slug} />}
            help={
              saved?.everPublished
                ? "Changing it keeps the old address working: it redirects here."
                : "Lower-case words and hyphens. Short and keyword-led reads best in search."
            }
          >
            <div className="flex">
              <span className="flex items-center rounded-l-[3px] border border-r-0 border-[var(--paper-rule)] bg-[var(--paper-raised)] px-3 font-mono text-[13px] text-[var(--paper-soft)]">
                {BLOG_PATH}/
              </span>
              <input
                id="post-slug"
                value={fields.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                }}
                onBlur={() => set("slug", slugify(fields.slug))}
                placeholder="made-from-the-title"
                className={`${inputClass} rounded-l-none font-mono text-[13.5px]`}
              />
            </div>
          </Field>

          <Field
            label="Summary"
            htmlFor="post-excerpt"
            counter={<Counter count={fields.excerpt.length} limit={LIMITS.excerpt} target={TARGETS.excerpt} />}
            help="One or two sentences under the headline, and on the blog's index. The search description falls back to it."
          >
            <textarea
              id="post-excerpt"
              rows={2}
              value={fields.excerpt}
              onChange={(e) => set("excerpt", e.target.value)}
              className={`${inputClass} resize-y`}
            />
          </Field>

          <div className="rounded-[3px] border border-dashed border-[var(--paper-rule)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" onClick={() => importPicker.current?.click()} className={secondary}>
                Import a .md file
              </button>
              <p className="min-w-0 flex-1 text-[13px] leading-[1.45] text-[var(--paper-soft)]">
                Fills every field its frontmatter names, and the body. Or drop the file on the body.{" "}
                <button type="button" className={link} onClick={() => download("post-template.md", POST_TEMPLATE)}>
                  Download the template
                </button>
              </p>
              <input
                ref={importPicker}
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importFile(file);
                }}
              />
            </div>
            {importNote && (
              <div className="mt-3 border-t border-[var(--paper-rule)] pt-3 text-[13px] leading-[1.5]" role="status">
                {"error" in importNote ? (
                  <p style={{ color: ERROR }}>
                    {importNote.file}: {importNote.error}
                  </p>
                ) : (
                  <>
                    <p>
                      Filled from {importNote.file}: {importNote.filled.join(", ") || "nothing"}.
                    </p>
                    {importNote.warnings.map((w) => (
                      <p key={w} style={{ color: AMBER }}>
                        {w}
                      </p>
                    ))}
                  </>
                )}
                <p className="mt-1.5 flex gap-4">
                  {"undo" in importNote && (
                    <button type="button" className={link} onClick={undoImport}>
                      Undo the import
                    </button>
                  )}
                  <button type="button" className={link} onClick={() => setImportNote(null)}>
                    Dismiss
                  </button>
                </p>
              </div>
            )}
          </div>

          <MarkdownField
            value={fields.bodyMd}
            onChange={(v) => set("bodyMd", v)}
            title={fields.title}
            excerpt={fields.excerpt}
            rendered={rendered}
            onImportFile={(file) => void importFile(file)}
          />
        </form>

        {/* ── Sidebar ─────────────────────────────────── */}
        <aside className="min-w-0 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto xl:pr-1">
          <section aria-labelledby="publish-title" className="pb-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="publish-title" className="font-display text-[22px]">
                Publish
              </h2>
              {dirty && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--paper-soft)]">
                  <span className="size-1.5 rounded-full" style={{ background: AMBER }} aria-hidden="true" />
                  Unsaved changes
                </span>
              )}
            </div>
            <p className="mt-3 flex items-center gap-2 text-[14px]">
              <span className="h-4 w-1 rounded-full" style={{ background: statusLine.color }} aria-hidden="true" />
              {statusLine.text}
            </p>

            <div className="mt-4 space-y-4">
              <Field
                label="Publish date"
                htmlFor="post-date"
                help="Empty publishes now. A future date schedules it; it goes live on its own. In your computer's time zone."
              >
                {mounted ? (
                  <input
                    id="post-date"
                    type="datetime-local"
                    value={publishLocal}
                    onChange={(e) => {
                      setPublishLocal(e.target.value);
                      setPublishChanged(true);
                    }}
                    className={`${inputClass} tabular`}
                  />
                ) : (
                  <div className={`${inputClass} h-[38px]`} aria-hidden="true" />
                )}
              </Field>

              {isLive && (
                <label className="flex gap-2.5 text-[14px]">
                  <input
                    type="checkbox"
                    checked={markUpdated}
                    onChange={(e) => setMarkUpdated(e.target.checked)}
                    className="mt-1 accent-[var(--pin-ink)]"
                  />
                  <span>
                    Mark as updated today
                    <span className="mt-0.5 block text-[12.5px] leading-[1.45] text-[var(--paper-soft)]">
                      For a real change to what the post says. Readers and search engines see the new date; leave it off for
                      typo fixes.
                    </span>
                  </span>
                </label>
              )}

              <div className="flex flex-wrap gap-2">
                {isLive ? (
                  <>
                    <button type="button" disabled={pending} onClick={() => submit("publish")} className={primary}>
                      {pending ? "Saving…" : "Update"}
                    </button>
                    <button type="button" disabled={pending} onClick={() => submit("unpublish")} className={secondary}>
                      Unpublish
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={pending} onClick={() => submit("publish")} className={primary}>
                      {pending ? "Saving…" : futureDate ? "Schedule" : "Publish"}
                    </button>
                    <button type="button" disabled={pending} onClick={() => submit("save")} className={secondary}>
                      Save draft
                    </button>
                  </>
                )}
              </div>

              {error && (
                <p role="alert" className="text-[13.5px] leading-[1.45]" style={{ color: ERROR }}>
                  {error}
                </p>
              )}

              <p className="text-[12.5px] text-[var(--paper-soft)]">
                {isLive ? "⌘S saves and updates the live post." : "⌘S saves the draft."}
              </p>

              {saved && (
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <a href={`/admin/blog/${saved.id}/preview`} target="_blank" rel="noopener" className={link}>
                    Preview saved version
                  </a>
                  {isPublic(saved) && (
                    <a href={`${BLOG_PATH}/${saved.slug}`} target="_blank" rel="noopener" className={link}>
                      View live
                    </a>
                  )}
                  <button
                    type="button"
                    className={link}
                    onClick={() =>
                      download(
                        `${saved.slug}.md`,
                        postToMarkdown({ ...pickFields(saved), publishedAt: saved.publishedAt, contentUpdatedAt: saved.contentUpdatedAt })
                      )
                    }
                  >
                    Download .md
                  </button>
                </p>
              )}
            </div>
          </section>

          <Panel
            title="Checklist"
            description="What helps a post be found, answered from and quoted. Guidance only: nothing here stops a publish."
            aside={<ChecklistSummary checks={checks} />}
          >
            <Checklist checks={checks} />
          </Panel>

          <Panel title="Search" description="How the post appears in Google and Bing.">
            <GooglePreview title={searchTitle(fields)} description={searchDescription(fields)} slug={fields.slug} />
            <Field
              label="Search title"
              htmlFor="post-seo-title"
              counter={<Counter count={fields.seoTitle.length} limit={LIMITS.seoTitle} target={TARGETS.seoTitle} />}
            >
              <input
                id="post-seo-title"
                className={inputClass}
                value={fields.seoTitle}
                placeholder={`${fields.title || "Title"} · ${SITE_NAME}`}
                onChange={(e) => set("seoTitle", e.target.value)}
              />
            </Field>
            <Field
              label="Search description"
              htmlFor="post-meta-description"
              counter={
                <Counter count={fields.metaDescription.length} limit={LIMITS.metaDescription} target={TARGETS.metaDescription} />
              }
            >
              <textarea
                id="post-meta-description"
                rows={3}
                className={`${inputClass} resize-y`}
                value={fields.metaDescription}
                onChange={(e) => set("metaDescription", e.target.value)}
              />
            </Field>
            <Field label="Focus keyword" htmlFor="post-focus" help="The phrase you most want this post found for.">
              <input id="post-focus" className={inputClass} value={fields.focusKeyword} onChange={(e) => set("focusKeyword", e.target.value)} />
            </Field>
            <Field label="Keywords" htmlFor="post-keywords" help="Separate with commas.">
              <CommaInput id="post-keywords" value={fields.keywords} onChange={(v) => set("keywords", v)} />
            </Field>
          </Panel>

          <Panel
            title="Answer engines"
            description="What Google's answer boxes, voice assistants, ChatGPT and Perplexity quote. Shown at the top and bottom of the post."
          >
            <Field
              label="Short answer"
              htmlFor="post-answer"
              counter={<Counter count={countWords(fields.answer)} target={TARGETS.answerWords} unit="words" />}
              help="The direct answer to the question in the title."
            >
              <textarea
                id="post-answer"
                rows={4}
                className={`${inputClass} resize-y`}
                value={fields.answer}
                onChange={(e) => set("answer", e.target.value)}
              />
            </Field>
            <RowList<string>
              label="Key takeaways"
              rows={fields.takeaways}
              max={LIMITS.takeaways.count}
              blank={() => ""}
              onChange={(rows) => set("takeaways", rows)}
              addLabel="Add a takeaway"
              renderRow={(row, update, i) => (
                <input className={inputClass} aria-label={`Takeaway ${i + 1}`} value={row} onChange={(e) => update(e.target.value)} />
              )}
            />
            <RowList<FaqRow>
              label="Questions"
              rows={fields.faq}
              max={LIMITS.faq.count}
              blank={() => ({ q: "", a: "" })}
              onChange={(rows) => set("faq", rows)}
              addLabel="Add a question"
              renderRow={(row, update, i) => (
                <>
                  <input className={inputClass} aria-label={`Question ${i + 1}`} placeholder="Question" value={row.q} onChange={(e) => update({ ...row, q: e.target.value })} />
                  <textarea className={`${inputClass} resize-y`} rows={3} aria-label={`Answer ${i + 1}`} placeholder="Answer" value={row.a} onChange={(e) => update({ ...row, a: e.target.value })} />
                </>
              )}
            />
            <RowList<StepRow>
              label="Steps"
              rows={fields.steps}
              max={LIMITS.steps.count}
              blank={() => ({ name: "", text: "" })}
              onChange={(rows) => set("steps", rows)}
              addLabel="Add a step"
              renderRow={(row, update, i) => (
                <>
                  <input className={inputClass} aria-label={`Step ${i + 1}`} placeholder="Step" value={row.name} onChange={(e) => update({ ...row, name: e.target.value })} />
                  <textarea className={`${inputClass} resize-y`} rows={2} aria-label={`What to do in step ${i + 1}`} placeholder="What to do" value={row.text} onChange={(e) => update({ ...row, text: e.target.value })} />
                </>
              )}
            />
          </Panel>

          <Panel
            title="Sources"
            description="Where the facts come from. Cited posts are quoted more by generative engines, and readers trust them more."
          >
            <RowList<SourceRow>
              label="Sources"
              rows={fields.sources}
              max={LIMITS.sources.count}
              blank={() => ({ title: "", url: "", publisher: "" })}
              onChange={(rows) => set("sources", rows)}
              addLabel="Add a source"
              renderRow={(row, update, i) => (
                <>
                  <input className={inputClass} aria-label={`Source ${i + 1} title`} placeholder="Title" value={row.title} onChange={(e) => update({ ...row, title: e.target.value })} />
                  <input className={`${inputClass} font-mono text-[13px]`} aria-label={`Source ${i + 1} address`} placeholder="https://" value={row.url} onChange={(e) => update({ ...row, url: e.target.value.trim() })} />
                  <input className={inputClass} aria-label={`Source ${i + 1} publisher`} placeholder="Publisher (optional)" value={row.publisher} onChange={(e) => update({ ...row, publisher: e.target.value })} />
                </>
              )}
            />
          </Panel>

          <Panel title="Images and sharing" description="The cover leads the post. Shares use a generated card unless you set a social image.">
            <Field label="Cover image" htmlFor="post-cover">
              <ImageInput id="post-cover" value={fields.coverUrl} onChange={(v) => set("coverUrl", v)} />
            </Field>
            <Field
              label="Cover description"
              htmlFor="post-cover-alt"
              counter={<Counter count={fields.coverAlt.length} limit={LIMITS.coverAlt} />}
              help="What the image shows, for people who cannot see it. Needed to publish with a cover."
            >
              <input id="post-cover-alt" className={inputClass} value={fields.coverAlt} onChange={(e) => set("coverAlt", e.target.value)} />
            </Field>
            <Field label="Social title" htmlFor="post-og-title" counter={<Counter count={fields.ogTitle.length} limit={LIMITS.ogTitle} />}>
              <input
                id="post-og-title"
                className={inputClass}
                value={fields.ogTitle}
                placeholder={fields.seoTitle || fields.title}
                onChange={(e) => set("ogTitle", e.target.value)}
              />
            </Field>
            <Field
              label="Social description"
              htmlFor="post-og-description"
              counter={<Counter count={fields.ogDescription.length} limit={LIMITS.ogDescription} />}
            >
              <textarea
                id="post-og-description"
                rows={2}
                className={`${inputClass} resize-y`}
                value={fields.ogDescription}
                placeholder={searchDescription(fields)}
                onChange={(e) => set("ogDescription", e.target.value)}
              />
            </Field>
            <Field label="Social image" htmlFor="post-og-image" help="1200 × 630. Leave empty to use the generated card.">
              <ImageInput id="post-og-image" value={fields.ogImageUrl} onChange={(v) => set("ogImageUrl", v)} />
            </Field>
            <SocialPreview
              image={fields.ogImageUrl}
              title={fields.ogTitle || fields.seoTitle || fields.title}
              description={fields.ogDescription || searchDescription(fields)}
              category={fields.category}
            />
          </Panel>

          <Panel
            title="Author and topics"
            description="A named author and clear topics help search engines judge who the advice comes from and what it covers."
          >
            <Field label="Author" htmlFor="post-author">
              <input id="post-author" className={inputClass} value={fields.authorName} onChange={(e) => set("authorName", e.target.value)} />
            </Field>
            <Field label="Author's role" htmlFor="post-author-role">
              <input id="post-author-role" className={inputClass} value={fields.authorRole} onChange={(e) => set("authorRole", e.target.value)} />
            </Field>
            <Field label="Author page" htmlFor="post-author-url">
              <input
                id="post-author-url"
                className={`${inputClass} font-mono text-[13px]`}
                placeholder="https://"
                value={fields.authorUrl}
                onChange={(e) => set("authorUrl", e.target.value.trim())}
              />
            </Field>
            <Field label="Section" htmlFor="post-category" help="One word or two. Shown on the blog's board.">
              <input id="post-category" className={inputClass} value={fields.category} onChange={(e) => set("category", e.target.value)} />
            </Field>
            <Field label="Tags" htmlFor="post-tags" help="Separate with commas. Posts sharing a tag are suggested after each other.">
              <CommaInput id="post-tags" value={fields.tags} onChange={(v) => set("tags", v)} />
            </Field>
            <Field label="Topics" htmlFor="post-about" help="The things the post is about, as a search engine would name them.">
              <CommaInput id="post-about" value={fields.about} onChange={(v) => set("about", v)} />
            </Field>
          </Panel>

          <Panel title="Advanced" description="Usually left as they are." defaultOpen={false}>
            <Field label="Canonical address" htmlFor="post-canonical" help="Only if this post first appeared on another site.">
              <input
                id="post-canonical"
                className={`${inputClass} font-mono text-[13px]`}
                placeholder="https://"
                value={fields.canonicalUrl}
                onChange={(e) => set("canonicalUrl", e.target.value.trim())}
              />
            </Field>
            <label className="flex gap-2.5 text-[14px]">
              <input
                type="checkbox"
                checked={fields.noindex}
                onChange={(e) => set("noindex", e.target.checked)}
                className="mt-1 accent-[var(--pin-ink)]"
              />
              <span>
                Hide from search
                <span className="mt-0.5 block text-[12.5px] text-[var(--paper-soft)]">
                  Keeps the post out of search results, the sitemap and llms.txt. Its links are still followed.
                </span>
              </span>
            </label>
          </Panel>

          {saved?.status === "draft" && (
            <div className="border-t border-[var(--paper-rule)] pt-5">
              <button
                type="button"
                disabled={pending}
                onClick={remove}
                className="btn text-[13.5px] font-medium underline decoration-1 underline-offset-[0.2em] disabled:opacity-50"
                style={{ color: ERROR }}
              >
                Delete draft
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
