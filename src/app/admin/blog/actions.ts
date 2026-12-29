"use server";

import { revalidatePath } from "next/cache";
import { BLOG_PATH } from "@/lib/blog/config";
import { dateTime } from "@/lib/blog/dates";
import { MAX_FILE_BYTES, parsePostFile } from "@/lib/blog/frontmatter";
import {
  BlogWriteError,
  createPost,
  deletePost,
  getPostById,
  publishPost,
  unpublishPost,
  updatePost,
} from "@/lib/blog/posts";
import {
  emptyPost,
  firstPostIssue,
  isPublic,
  postFieldsSchema,
  postSchema,
  postState,
  slugify,
  type Post,
  type PostFields,
} from "@/lib/blog/schema";
import { currentStaffId } from "@/lib/blog/staff";

// Server-action files may only export async functions: shared types and
// constants live in src/lib/blog.

type Intent = "save" | "publish" | "unpublish";

export type SaveResult =
  | { ok: true; post: Post; message: string; redirect?: string }
  | { ok: false; error: string };

const ONLY_STAFF = "Only staff can do that.";

function refresh(...slugs: (string | undefined)[]) {
  revalidatePath(BLOG_PATH);
  for (const slug of new Set(slugs)) if (slug) revalidatePath(`${BLOG_PATH}/${slug}`);
  revalidatePath("/admin/blog");
  revalidatePath("/admin/blog/[id]", "page");
  revalidatePath("/sitemap.xml");
}

function describe(error: unknown): string {
  if (error instanceof BlogWriteError) {
    return error.field === "slug" ? `Address: ${error.message}` : error.message;
  }
  console.error("[blog] save failed:", error);
  return "The post could not be saved just now. Try again in a minute.";
}

/** Publishing needs more than saving: a body, and a description for any cover. */
function publishProblem(fields: PostFields): string | null {
  const strict = postSchema.safeParse(fields);
  if (!strict.success) return firstPostIssue(strict.error);
  if (!fields.bodyMd.trim()) return "Body: write the post before publishing it.";
  return null;
}

function validIso(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) return undefined;
  return new Date(value).toISOString();
}

/** Saves the editor's post: create, save, publish (or schedule), update or unpublish. */
export async function savePostAction(input: {
  id?: number;
  post: unknown;
  intent: Intent;
  /** Sent only when staff changed the date: ISO, or null for empty. */
  publishAt?: string | null;
  markUpdated?: boolean;
}): Promise<SaveResult> {
  const actor = await currentStaffId();
  if (!actor) return { ok: false, error: ONLY_STAFF };
  if (!["save", "publish", "unpublish"].includes(input.intent)) {
    return { ok: false, error: "That action is not recognised." };
  }

  const parsed = postFieldsSchema.safeParse(input.post);
  if (!parsed.success) return { ok: false, error: firstPostIssue(parsed.error) };
  const fields = parsed.data;
  const publishAt = validIso(input.publishAt);

  try {
    // ── a new post ──
    if (!input.id) {
      if (input.intent === "publish") {
        const problem = publishProblem(fields);
        if (problem) return { ok: false, error: problem };
      }
      let post = await createPost(fields, actor, { publishedAt: publishAt ?? null });
      let flash = "created";
      if (input.intent === "publish") {
        post = await publishPost(post.id, actor);
        flash = isPublic(post) ? "published" : "scheduled";
      }
      refresh(post.slug);
      return { ok: true, post, message: "", redirect: `/admin/blog/${post.id}?flash=${flash}` };
    }

    // ── an existing post ──
    const before = await getPostById(input.id);
    if (!before) return { ok: false, error: "That post no longer exists. It may have been deleted in another tab." };

    // A live or scheduled post must stay publishable, whatever button saved it.
    if (input.intent === "publish" || (input.intent === "save" && before.status === "published")) {
      const problem = publishProblem(fields);
      if (problem) return { ok: false, error: problem };
    }

    let post = await updatePost(input.id, fields, actor, {
      publishAt,
      markUpdated: Boolean(input.markUpdated),
    });

    let message: string;
    if (input.intent === "unpublish") {
      post = await unpublishPost(post.id, actor);
      message = "Unpublished. It is a draft again, and its address shows the site's 404.";
    } else if (input.intent === "publish" && before.status === "draft") {
      post = await publishPost(post.id, actor);
      message = isPublic(post)
        ? `Published. It is live at ${BLOG_PATH}/${post.slug}.`
        : `Scheduled. It goes live ${dateTime(post.publishedAt!)}.`;
    } else if (input.intent === "publish") {
      message =
        postState(post) === "scheduled"
          ? `Scheduled. It goes live ${dateTime(post.publishedAt!)}.`
          : `Updated. The live post at ${BLOG_PATH}/${post.slug} shows the changes.`;
    } else {
      const state = postState(post);
      message =
        state === "published"
          ? "Saved. The live post shows the changes."
          : state === "scheduled"
            ? "Saved. It is still scheduled."
            : "Saved.";
    }

    refresh(before.slug, post.slug);
    return { ok: true, post, message };
  } catch (error) {
    return { ok: false, error: describe(error) };
  }
}

/** Deletes a draft. A live post must be unpublished first. */
export async function deletePostAction(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await currentStaffId();
  if (!actor) return { ok: false, error: ONLY_STAFF };
  try {
    const deleted = await deletePost(id, actor);
    if (!deleted) {
      const post = await getPostById(id);
      return {
        ok: false,
        error: post
          ? "Only drafts can be deleted. Unpublish the post first."
          : "That post no longer exists. It may have been deleted in another tab.",
      };
    }
    refresh(deleted.slug);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describe(error) };
  }
}

export type ImportFileResult =
  | { name: string; ok: true; id: number; title: string; slug: string; note?: string }
  | { name: string; ok: false; error: string };

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 900 * 1024;

/** Imports up to ten `.md` files, each as a draft. Taken addresses get -2 to -5. */
export async function importPostsAction(
  files: { name: string; text: string }[]
): Promise<{ ok: true; results: ImportFileResult[] } | { ok: false; error: string }> {
  const actor = await currentStaffId();
  if (!actor) return { ok: false, error: ONLY_STAFF };
  if (!Array.isArray(files) || files.length === 0) return { ok: false, error: "Choose at least one file." };
  if (files.length > MAX_FILES) return { ok: false, error: `Import up to ${MAX_FILES} files at once.` };
  const total = files.reduce((n, f) => n + new TextEncoder().encode(String(f.text)).length, 0);
  if (total > MAX_TOTAL_BYTES) return { ok: false, error: "Those files are too large to import together. Try fewer at a time." };

  const results: ImportFileResult[] = [];
  for (const file of files) {
    const name = String(file.name).slice(0, 200);
    if (new TextEncoder().encode(String(file.text)).length > MAX_FILE_BYTES) {
      results.push({ name, ok: false, error: `It is larger than ${MAX_FILE_BYTES / 1024} KB.` });
      continue;
    }
    const parsed = parsePostFile(String(file.text));
    if (!parsed.ok) {
      results.push({ name, ok: false, error: parsed.error });
      continue;
    }

    const base = name.replace(/\.(md|markdown|txt)$/i, "");
    const title = parsed.fields.title || base.replace(/[-_]+/g, " ").trim() || "Untitled post";
    const slug = parsed.fields.slug || slugify(title) || slugify(base) || "post";
    const check = postFieldsSchema.safeParse({ ...emptyPost(), ...parsed.fields, title, slug });
    if (!check.success) {
      results.push({ name, ok: false, error: firstPostIssue(check.error) });
      continue;
    }

    let created: Post | null = null;
    let error = "";
    for (let n = 1; n <= 5 && !created; n += 1) {
      const attempt = n === 1 ? slug : `${slug.slice(0, 77)}-${n}`;
      try {
        created = await createPost({ ...check.data, slug: attempt }, actor, {
          publishedAt: parsed.publishedAt,
          contentUpdatedAt: parsed.updatedAt,
          action: "import",
        });
      } catch (e) {
        if (e instanceof BlogWriteError && e.field === "slug") {
          error = e.message;
          continue;
        }
        error = describe(e);
        break;
      }
    }

    if (!created) {
      results.push({ name, ok: false, error: error || "It could not be imported." });
      continue;
    }
    results.push({
      name,
      ok: true,
      id: created.id,
      title: created.title,
      slug: created.slug,
      note:
        created.slug !== slug
          ? `${BLOG_PATH}/${slug} was taken, so it is at ${BLOG_PATH}/${created.slug}.`
          : undefined,
    });
  }

  if (results.some((r) => r.ok)) refresh();
  return { ok: true, results };
}
