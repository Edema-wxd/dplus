import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { cached, invalidateCachePrefix } from "@/lib/cache";
import { redis } from "@/lib/redis";
import { BLOG_PATH } from "./config";
import { renderMarkdown } from "./markdown";
import {
  FIELD_ORDER,
  isPublic,
  type FaqRow,
  type Post,
  type PostFields,
  type PostStatus,
  type SourceRow,
  type StepRow,
} from "./schema";

/**
 * All of the blog's SQL: public reads (cached), staff reads and writes, slug
 * history and the audit trail.
 *
 * Public reads cache every published post, scheduled ones included, and apply
 * the public predicate (`published_at <= now`) at read time. That keeps the
 * cache shared across server processes while scheduled posts still go live
 * on the minute, with no job to run.
 */

// ── rows ──────────────────────────────────────────────────

type PostRow = {
  id: string;
  slug: string;
  status: PostStatus;
  title: string;
  excerpt: string;
  body_md: string;
  seo_title: string | null;
  meta_description: string | null;
  focus_keyword: string | null;
  keywords: string[];
  canonical_url: string | null;
  noindex: boolean;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  cover_url: string | null;
  cover_alt: string | null;
  answer: string | null;
  takeaways: string[];
  faq: FaqRow[];
  steps: StepRow[];
  sources: SourceRow[];
  about: string[];
  author_name: string | null;
  author_role: string | null;
  author_url: string | null;
  category: string | null;
  tags: string[];
  published_at: Date | null;
  ever_published: boolean;
  content_updated_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `id, slug, status, title, excerpt, body_md, seo_title, meta_description,
  focus_keyword, keywords, canonical_url, noindex, og_title, og_description,
  og_image_url, cover_url, cover_alt, answer, takeaways, faq, steps, sources, about,
  author_name, author_role, author_url, category, tags, published_at, ever_published,
  content_updated_at, created_at, updated_at`;

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

/** Optional text is null in the database and "" in the app; mapped here, once. */
function rowToPost(row: PostRow): Post {
  return {
    id: Number(row.id),
    slug: row.slug,
    status: row.status,
    title: row.title,
    excerpt: row.excerpt,
    bodyMd: row.body_md,
    seoTitle: row.seo_title ?? "",
    metaDescription: row.meta_description ?? "",
    focusKeyword: row.focus_keyword ?? "",
    keywords: row.keywords ?? [],
    canonicalUrl: row.canonical_url ?? "",
    noindex: row.noindex,
    ogTitle: row.og_title ?? "",
    ogDescription: row.og_description ?? "",
    ogImageUrl: row.og_image_url ?? "",
    coverUrl: row.cover_url ?? "",
    coverAlt: row.cover_alt ?? "",
    answer: row.answer ?? "",
    takeaways: row.takeaways ?? [],
    faq: (row.faq ?? []).map((f) => ({ q: f.q, a: f.a })),
    steps: (row.steps ?? []).map((s) => ({ name: s.name, text: s.text })),
    sources: (row.sources ?? []).map((s) => ({ title: s.title, url: s.url, publisher: s.publisher ?? "" })),
    about: row.about ?? [],
    authorName: row.author_name ?? "",
    authorRole: row.author_role ?? "",
    authorUrl: row.author_url ?? "",
    category: row.category ?? "",
    tags: row.tags ?? [],
    publishedAt: iso(row.published_at),
    everPublished: row.ever_published,
    contentUpdatedAt: iso(row.content_updated_at),
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  };
}

const orNull = (v: string) => (v === "" ? null : v);

/** Column → value, in a fixed order, for inserts and updates. */
function fieldValues(f: PostFields): [string, unknown][] {
  return [
    ["slug", f.slug],
    ["title", f.title],
    ["excerpt", f.excerpt],
    ["body_md", f.bodyMd],
    ["seo_title", orNull(f.seoTitle)],
    ["meta_description", orNull(f.metaDescription)],
    ["focus_keyword", orNull(f.focusKeyword)],
    ["keywords", f.keywords],
    ["canonical_url", orNull(f.canonicalUrl)],
    ["noindex", f.noindex],
    ["og_title", orNull(f.ogTitle)],
    ["og_description", orNull(f.ogDescription)],
    ["og_image_url", orNull(f.ogImageUrl)],
    ["cover_url", orNull(f.coverUrl)],
    ["cover_alt", orNull(f.coverAlt)],
    ["answer", orNull(f.answer)],
    ["takeaways", f.takeaways],
    ["faq", JSON.stringify(f.faq)],
    ["steps", JSON.stringify(f.steps)],
    ["sources", JSON.stringify(f.sources)],
    ["about", f.about],
    ["author_name", orNull(f.authorName)],
    ["author_role", orNull(f.authorRole)],
    ["author_url", orNull(f.authorUrl)],
    ["category", orNull(f.category)],
    ["tags", f.tags],
  ];
}

// ── public reads ──────────────────────────────────────────

/** What the index, feed, sitemap, llms.txt and "Keep reading" need. */
export type PostSummary = {
  id: number;
  slug: string;
  status: PostStatus;
  title: string;
  excerpt: string;
  metaDescription: string;
  category: string;
  tags: string[];
  coverUrl: string;
  noindex: boolean;
  canonicalUrl: string;
  authorName: string;
  publishedAt: string | null;
  contentUpdatedAt: string | null;
  updatedAt: string;
  readingMinutes: number;
};

type SummaryRow = Pick<
  PostRow,
  | "id"
  | "slug"
  | "status"
  | "title"
  | "excerpt"
  | "meta_description"
  | "category"
  | "tags"
  | "cover_url"
  | "noindex"
  | "canonical_url"
  | "author_name"
  | "published_at"
  | "content_updated_at"
  | "updated_at"
> & Pick<PostRow, "body_md">;

const CACHE_PREFIX = "blog:";
// Every write clears the cache, so the TTL is only a backstop.
const CACHE_TTL_SECONDS = 24 * 60 * 60;

/** Every published post, scheduled ones included, newest first. Cached. */
async function publishedSummaries(): Promise<PostSummary[]> {
  return cached(`${CACHE_PREFIX}published`, CACHE_TTL_SECONDS, async () => {
    const { rows } = await pool.query<SummaryRow>(
      `select id, slug, status, title, excerpt, meta_description, category, tags,
              cover_url, noindex, canonical_url, author_name, published_at,
              content_updated_at, updated_at, body_md
       from blog_posts
       where status = 'published'
       order by published_at desc, id desc`
    );
    return rows.map((row) => ({
      id: Number(row.id),
      slug: row.slug,
      status: row.status,
      title: row.title,
      excerpt: row.excerpt,
      metaDescription: row.meta_description ?? "",
      category: row.category ?? "",
      tags: row.tags ?? [],
      coverUrl: row.cover_url ?? "",
      noindex: row.noindex,
      canonicalUrl: row.canonical_url ?? "",
      authorName: row.author_name ?? "",
      publishedAt: iso(row.published_at),
      contentUpdatedAt: iso(row.content_updated_at),
      updatedAt: iso(row.updated_at)!,
      // Counted the way the post page counts, so the two never disagree.
      // Only the number is cached, not the body.
      readingMinutes: renderMarkdown(row.body_md).readingMinutes,
    }));
  });
}

/** Public posts, newest first. */
export async function listPublicPosts(limit = Infinity): Promise<PostSummary[]> {
  const now = new Date();
  return (await publishedSummaries()).filter((p) => isPublic(p, now)).slice(0, limit);
}

/** Old addresses of published posts → where they live now. Cached. */
async function movedSlugs(): Promise<Record<string, string>> {
  return cached(`${CACHE_PREFIX}moved`, CACHE_TTL_SECONDS, async () => {
    const { rows } = await pool.query<{ old: string; current: string }>(
      `select s.slug as old, p.slug as current
       from blog_post_slugs s join blog_posts p on p.id = s.post_id
       where p.status = 'published'`
    );
    return Object.fromEntries(rows.map((r) => [r.old, r.current]));
  });
}

export type SlugStatus = { kind: "live" } | { kind: "moved"; slug: string } | { kind: "missing" };

/** Live, moved (renamed, answer with a 308) or missing (404). */
export async function resolvePublicSlug(slug: string): Promise<SlugStatus> {
  const now = new Date();
  const posts = await publishedSummaries();
  const find = (s: string) => posts.find((p) => p.slug === s && isPublic(p, now));
  if (find(slug)) return { kind: "live" };
  const target = (await movedSlugs())[slug];
  if (target && find(target)) return { kind: "moved", slug: target };
  return { kind: "missing" };
}

/**
 * The proxy's lookup. The proxy runs as its own module instance, so without
 * Redis it cannot see the app's in-process cache being cleared after an edit;
 * it then asks the database directly, in one indexed query.
 */
export async function resolveSlugForProxy(slug: string): Promise<SlugStatus> {
  if (redis) return resolvePublicSlug(slug);
  const { rows } = await pool.query<{ live: boolean; moved_to: string | null }>(
    `select
       exists (select 1 from blog_posts
               where slug = $1 and status = 'published' and published_at <= now()) as live,
       (select p.slug from blog_post_slugs s join blog_posts p on p.id = s.post_id
        where s.slug = $1 and p.status = 'published' and p.published_at <= now()) as moved_to`,
    [slug]
  );
  if (rows[0]?.live) return { kind: "live" };
  if (rows[0]?.moved_to) return { kind: "moved", slug: rows[0].moved_to };
  return { kind: "missing" };
}

/** A public post by its current address, or null. */
export async function getPublicPost(slug: string): Promise<Post | null> {
  if ((await resolvePublicSlug(slug)).kind !== "live") return null;
  const post = await cached(`${CACHE_PREFIX}post:${slug}`, CACHE_TTL_SECONDS, async () => {
    const { rows } = await pool.query<PostRow>(
      `select ${COLUMNS} from blog_posts where slug = $1 and status = 'published'`,
      [slug]
    );
    return rows.length ? rowToPost(rows[0]) : null;
  });
  return post && isPublic(post) ? post : null;
}

/** Up to three other public posts: most shared tags first, then newest. */
export async function getRelatedPosts(post: Pick<Post, "id" | "tags">, limit = 3): Promise<PostSummary[]> {
  const tags = new Set(post.tags);
  return (await listPublicPosts())
    .filter((p) => p.id !== post.id)
    .map((p, order) => ({ p, order, shared: p.tags.filter((t) => tags.has(t)).length }))
    .sort((a, b) => b.shared - a.shared || a.order - b.order)
    .slice(0, limit)
    .map(({ p }) => p);
}

export async function invalidateBlogCache() {
  await invalidateCachePrefix(CACHE_PREFIX);
}

export function blogPath(slug: string) {
  return `${BLOG_PATH}/${slug}`;
}

// ── staff reads ───────────────────────────────────────────

/** Every post, newest first by publish date, else last edit. */
export async function listAllPosts(): Promise<Post[]> {
  const { rows } = await pool.query<PostRow>(
    `select ${COLUMNS} from blog_posts order by coalesce(published_at, updated_at) desc, id desc`
  );
  return rows.map(rowToPost);
}

export async function getPostById(id: number): Promise<Post | null> {
  const { rows } = await pool.query<PostRow>(`select ${COLUMNS} from blog_posts where id = $1`, [id]);
  return rows.length ? rowToPost(rows[0]) : null;
}

/** The staff member's id, read from the database on every call so revoking access is immediate. */
export async function staffIdForEmail(email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  const { rows } = await pool.query<{ id: string }>("select id from admin_users where email = $1", [
    email.toLowerCase(),
  ]);
  return rows[0]?.id ?? null;
}

// ── writes ────────────────────────────────────────────────

/** A refusal staff can act on, tied to the field it is about. */
export class BlogWriteError extends Error {
  constructor(
    message: string,
    readonly field?: keyof PostFields | "post"
  ) {
    super(message);
  }
}

const gone = () =>
  new BlogWriteError("That post no longer exists. It may have been deleted in another tab.", "post");

async function audit(
  db: Pick<PoolClient, "query">,
  postId: number | null,
  action: string,
  actorId: string | null,
  detail: Record<string, unknown> = {}
) {
  await db.query(`insert into blog_audit (post_id, action, actor_id, detail) values ($1, $2, $3, $4)`, [
    postId,
    action,
    actorId,
    JSON.stringify(detail),
  ]);
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Refuses an address that is another post's former address: it already lives in other people's links. */
async function refuseFormerAddress(db: Pick<PoolClient, "query">, slug: string, postId: number | null) {
  const { rows } = await db.query<{ title: string }>(
    `select p.title from blog_post_slugs s join blog_posts p on p.id = s.post_id
     where s.slug = $1 and ($2::bigint is null or s.post_id <> $2)`,
    [slug, postId]
  );
  if (rows.length) {
    throw new BlogWriteError(
      `${BLOG_PATH}/${slug} redirects to “${rows[0].title}”. Choose another address.`,
      "slug"
    );
  }
}

/** A clash on the unique index becomes a message; checking first would race. */
function slugClash(error: unknown, slug: string): never {
  const pg = error as { code?: string; constraint?: string };
  if (pg?.code === "23505" && pg.constraint === "blog_posts_slug_key") {
    throw new BlogWriteError(
      `Another post already lives at ${BLOG_PATH}/${slug}. Choose another address.`,
      "slug"
    );
  }
  throw error;
}

/** Creates a draft. A date (from an import, or set in the editor) is kept for when it is published. */
export async function createPost(
  fields: PostFields,
  actorId: string | null,
  {
    publishedAt = null,
    contentUpdatedAt = null,
    action = "create",
  }: { publishedAt?: string | null; contentUpdatedAt?: string | null; action?: "create" | "import" } = {}
): Promise<Post> {
  try {
    return await inTransaction(async (db) => {
      await refuseFormerAddress(db, fields.slug, null);
      const values = fieldValues(fields);
      const columns = [...values.map(([c]) => c), "published_at", "content_updated_at", "created_by", "updated_by"];
      const params = [...values.map(([, v]) => v), publishedAt, contentUpdatedAt, actorId, actorId];
      const { rows } = await db.query<PostRow>(
        `insert into blog_posts (${columns.join(", ")})
         values (${params.map((_, i) => `$${i + 1}`).join(", ")})
         returning ${COLUMNS}`,
        params
      );
      const post = rowToPost(rows[0]);
      await audit(db, post.id, action, actorId, { slug: post.slug, title: post.title });
      return post;
    });
  } catch (error) {
    if (error instanceof BlogWriteError) throw error;
    slugClash(error, fields.slug);
  } finally {
    await invalidateBlogCache();
  }
}

/** Before/after for each changed field; the body is summarised by length. */
function diff(before: Post, after: PostFields): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of FIELD_ORDER) {
    const a = before[key];
    const b = after[key];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    changes[key] =
      key === "bodyMd"
        ? { from: `${String(a).length} characters`, to: `${String(b).length} characters` }
        : { from: a, to: b };
  }
  return changes;
}

/**
 * Saves the fields. A rename of a post that was ever live keeps the old
 * address answering with a 308; renaming back to an old address removes it
 * from the redirect list.
 */
export async function updatePost(
  id: number,
  fields: PostFields,
  actorId: string | null,
  {
    publishAt,
    markUpdated = false,
  }: {
    /** Left out: unchanged. A date: set (a future one schedules). Null: cleared, on drafts only. */
    publishAt?: string | null;
    markUpdated?: boolean;
  } = {}
): Promise<Post> {
  try {
    return await inTransaction(async (db) => {
      const { rows: current } = await db.query<PostRow>(
        `select ${COLUMNS} from blog_posts where id = $1 for update`,
        [id]
      );
      if (!current.length) throw gone();
      const before = rowToPost(current[0]);

      if (fields.slug !== before.slug) {
        await refuseFormerAddress(db, fields.slug, id);
        await db.query(`delete from blog_post_slugs where slug = $1 and post_id = $2`, [fields.slug, id]);
        if (before.everPublished) {
          await db.query(
            `insert into blog_post_slugs (slug, post_id) values ($1, $2)
             on conflict (slug) do update set post_id = excluded.post_id, created_at = now()`,
            [before.slug, id]
          );
        }
      }

      const values = fieldValues(fields);
      const sets = values.map(([column], i) => `${column} = $${i + 1}`);
      const params: unknown[] = values.map(([, v]) => v);
      params.push(actorId);
      sets.push(`updated_by = $${params.length}`, "updated_at = now()");
      if (publishAt) {
        params.push(publishAt);
        sets.push(`published_at = $${params.length}::timestamptz`);
      } else if (publishAt === null && before.status === "draft") {
        sets.push("published_at = null");
      }
      if (markUpdated && before.status === "published") sets.push("content_updated_at = now()");
      params.push(id);

      const { rows } = await db.query<PostRow>(
        `update blog_posts set ${sets.join(", ")} where id = $${params.length} returning ${COLUMNS}`,
        params
      );
      const after = rowToPost(rows[0]);
      const changes = diff(before, fields);
      if (after.publishedAt !== before.publishedAt) {
        changes.publishedAt = { from: before.publishedAt, to: after.publishedAt };
      }
      if (markUpdated && before.status === "published") {
        changes.contentUpdatedAt = { from: before.contentUpdatedAt, to: after.contentUpdatedAt };
      }
      if (Object.keys(changes).length) await audit(db, id, "update", actorId, { changes });
      return after;
    });
  } catch (error) {
    if (error instanceof BlogWriteError) throw error;
    slugClash(error, fields.slug);
  } finally {
    await invalidateBlogCache();
  }
}

/** Publishes now, or schedules for a future date. Re-publishing never makes an old post look new. */
export async function publishPost(id: number, actorId: string | null, publishAt: string | null = null): Promise<Post> {
  try {
    return await inTransaction(async (db) => {
      const { rows } = await db.query<PostRow>(
        `update blog_posts
         set status = 'published',
             published_at = coalesce($2::timestamptz, published_at, now()),
             ever_published = true, updated_by = $3, updated_at = now()
         where id = $1 returning ${COLUMNS}`,
        [id, publishAt, actorId]
      );
      if (!rows.length) throw gone();
      const post = rowToPost(rows[0]);
      await audit(db, id, isPublic(post) ? "publish" : "schedule", actorId, { publishedAt: post.publishedAt });
      return post;
    });
  } finally {
    await invalidateBlogCache();
  }
}

/** Back to draft, keeping its date for when it goes out again. Its address then answers 404. */
export async function unpublishPost(id: number, actorId: string | null): Promise<Post> {
  try {
    return await inTransaction(async (db) => {
      const { rows } = await db.query<PostRow>(
        `update blog_posts set status = 'draft', updated_by = $2, updated_at = now()
         where id = $1 returning ${COLUMNS}`,
        [id, actorId]
      );
      if (!rows.length) throw gone();
      await audit(db, id, "unpublish", actorId);
      return rowToPost(rows[0]);
    });
  } finally {
    await invalidateBlogCache();
  }
}

/** Drafts only: a live post must be unpublished first. */
export async function deletePost(id: number, actorId: string | null): Promise<{ slug: string } | null> {
  try {
    return await inTransaction(async (db) => {
      const { rows } = await db.query<{ id: string; slug: string; title: string }>(
        `delete from blog_posts where id = $1 and status = 'draft' returning id, slug, title`,
        [id]
      );
      if (!rows.length) return null;
      await audit(db, id, "delete", actorId, { slug: rows[0].slug, title: rows[0].title });
      return { slug: rows[0].slug };
    });
  } finally {
    await invalidateBlogCache();
  }
}

/** True when the address is free: no post lives there and none used to. */
export async function slugIsFree(slug: string): Promise<boolean> {
  const { rows } = await pool.query(
    `select 1 from blog_posts where slug = $1 union all select 1 from blog_post_slugs where slug = $1 limit 1`,
    [slug]
  );
  return rows.length === 0;
}

/** Records an uploaded image so no sweep of unreferenced uploads ever removes it. */
export async function recordBlogImage(
  file: { key: string; url: string; name: string; size: number },
  mimeType: string,
  actorId: string | null
) {
  await pool.query(
    `insert into blog_images (file_key, url, name, mime_type, size_bytes, uploaded_by)
     values ($1, $2, $3, $4, $5, $6)`,
    [file.key, file.url, file.name, mimeType, file.size, actorId]
  );
}
