import { z } from "zod";

/**
 * The post's fields, their limits and the rules for saving and publishing.
 *
 * Pure: the browser editor validates with exactly the schema the server saves
 * with, so the two can never disagree.
 */

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Hard limits refuse a save; targets only guide the counters and checklist. */
export const LIMITS = {
  title: 120,
  slug: 80,
  excerpt: 300,
  bodyMd: 200_000,
  seoTitle: 70,
  metaDescription: 200,
  focusKeyword: 80,
  url: 500,
  ogTitle: 120,
  ogDescription: 300,
  coverAlt: 200,
  answer: 800,
  authorName: 80,
  authorRole: 120,
  category: 60,
  keywords: { item: 60, count: 12 },
  takeaways: { item: 240, count: 7 },
  about: { item: 80, count: 10 },
  tags: { item: 40, count: 12 },
  faq: { count: 12, q: 200, a: 1500 },
  steps: { count: 15, name: 120, text: 1000 },
  sources: { count: 20, title: 200, publisher: 120 },
} as const;

export const TARGETS = {
  excerpt: [80, 220],
  seoTitle: [30, 60],
  metaDescription: [70, 160],
  answerWords: [40, 60],
  takeaways: [3, 5],
  faq: 2,
  sources: 1,
  words: 600,
} as const;

/** A URL-safe slug: lower case, accents folded, "&" as "and", trimmed at a word boundary. */
export function slugify(text: string, max = 80): string {
  const base = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= max) return base;
  const cut = base.slice(0, max + 1);
  const lastHyphen = cut.lastIndexOf("-");
  return (lastHyphen > 0 ? cut.slice(0, lastHyphen) : base.slice(0, max)).replace(/-+$/g, "");
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** Words the way a reader counts them: tokens containing a letter or digit. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`);
const httpsUrl = text(LIMITS.url).refine((v) => v === "" || isHttpsUrl(v), {
  message: "Use a full address starting with https://",
});

/** Blanks dropped, repeats removed ignoring case, then capped. */
const stringList = (itemMax: number, count: number, lowerCase = false) =>
  z
    .array(z.string())
    .transform((items) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of items) {
        const item = lowerCase ? raw.trim().toLowerCase() : raw.trim();
        const key = item.toLowerCase();
        if (!item || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
      return out;
    })
    .pipe(
      z
        .array(z.string().max(itemMax, `Keep each one under ${itemMax} characters.`))
        .max(count, `Up to ${count}.`)
    );

function withoutBlankRows(rows: unknown): unknown {
  if (!Array.isArray(rows)) return rows;
  return rows.filter(
    (row) =>
      row &&
      typeof row === "object" &&
      Object.values(row).some((v) => typeof v === "string" && v.trim() !== "")
  );
}

export const postFieldsSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Give the post an address.")
    .max(LIMITS.slug, `Keep it under ${LIMITS.slug} characters.`)
    .regex(SLUG_PATTERN, "Use lower-case letters, numbers and single hyphens only."),
  title: text(LIMITS.title).min(1, "Give the post a title."),
  excerpt: text(LIMITS.excerpt),
  bodyMd: z.string().max(LIMITS.bodyMd, "The post is too long to save in one piece."),
  seoTitle: text(LIMITS.seoTitle),
  metaDescription: text(LIMITS.metaDescription),
  focusKeyword: text(LIMITS.focusKeyword),
  keywords: stringList(LIMITS.keywords.item, LIMITS.keywords.count),
  canonicalUrl: httpsUrl,
  noindex: z.boolean(),
  ogTitle: text(LIMITS.ogTitle),
  ogDescription: text(LIMITS.ogDescription),
  ogImageUrl: httpsUrl,
  coverUrl: httpsUrl,
  coverAlt: text(LIMITS.coverAlt),
  answer: text(LIMITS.answer),
  takeaways: stringList(LIMITS.takeaways.item, LIMITS.takeaways.count),
  faq: z.preprocess(
    withoutBlankRows,
    z
      .array(
        z.object({
          q: text(LIMITS.faq.q).min(1, "Each question needs its question."),
          a: text(LIMITS.faq.a).min(1, "Each question needs an answer."),
        })
      )
      .max(LIMITS.faq.count, `Up to ${LIMITS.faq.count}.`)
  ),
  steps: z.preprocess(
    withoutBlankRows,
    z
      .array(
        z.object({
          name: text(LIMITS.steps.name).min(1, "Each step needs a name."),
          text: text(LIMITS.steps.text).min(1, "Each step needs its instructions."),
        })
      )
      .max(LIMITS.steps.count, `Up to ${LIMITS.steps.count}.`)
  ),
  sources: z.preprocess(
    withoutBlankRows,
    z
      .array(
        z.object({
          title: text(LIMITS.sources.title).min(1, "Each source needs a title."),
          url: httpsUrl.refine((v) => v !== "", { message: "Each source needs its address." }),
          publisher: text(LIMITS.sources.publisher).default(""),
        })
      )
      .max(LIMITS.sources.count, `Up to ${LIMITS.sources.count}.`)
  ),
  about: stringList(LIMITS.about.item, LIMITS.about.count),
  authorName: text(LIMITS.authorName),
  authorRole: text(LIMITS.authorRole),
  authorUrl: httpsUrl,
  category: text(LIMITS.category),
  tags: stringList(LIMITS.tags.item, LIMITS.tags.count, true),
});

/** What publishing needs on top: a cover must be described. (The body check is in the action.) */
export const postSchema = postFieldsSchema.superRefine((post, ctx) => {
  if (post.coverUrl && !post.coverAlt) {
    ctx.addIssue({
      code: "custom",
      path: ["coverAlt"],
      message: "Describe the cover image for people who cannot see it.",
    });
  }
});

export type FaqRow = { q: string; a: string };
export type StepRow = { name: string; text: string };
export type SourceRow = { title: string; url: string; publisher: string };

/** Every editable field. Optional text is "" here and null in the database. */
export type PostFields = z.output<typeof postFieldsSchema>;

export type PostStatus = "draft" | "published";
export type PostState = "draft" | "scheduled" | "published";

/** A post as the app sees it: fields plus its publishing state. Dates are ISO strings. */
export type Post = PostFields & {
  id: number;
  status: PostStatus;
  publishedAt: string | null;
  everPublished: boolean;
  contentUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function emptyPost(): PostFields {
  return {
    slug: "",
    title: "",
    excerpt: "",
    bodyMd: "",
    seoTitle: "",
    metaDescription: "",
    focusKeyword: "",
    keywords: [],
    canonicalUrl: "",
    noindex: false,
    ogTitle: "",
    ogDescription: "",
    ogImageUrl: "",
    coverUrl: "",
    coverAlt: "",
    answer: "",
    takeaways: [],
    faq: [],
    steps: [],
    sources: [],
    about: [],
    authorName: "",
    authorRole: "",
    authorUrl: "",
    category: "",
    tags: [],
  };
}

/** The editor's own labels, in the order the editor shows them. */
export const FIELD_LABELS: Record<keyof PostFields, string> = {
  title: "Title",
  slug: "Address",
  excerpt: "Summary",
  bodyMd: "Body",
  seoTitle: "Search title",
  metaDescription: "Search description",
  focusKeyword: "Focus keyword",
  keywords: "Keywords",
  answer: "Short answer",
  takeaways: "Key takeaways",
  faq: "Questions",
  steps: "Steps",
  sources: "Sources",
  coverUrl: "Cover image",
  coverAlt: "Cover description",
  ogTitle: "Social title",
  ogDescription: "Social description",
  ogImageUrl: "Social image",
  authorName: "Author",
  authorRole: "Author's role",
  authorUrl: "Author page",
  category: "Section",
  tags: "Tags",
  about: "Topics",
  canonicalUrl: "Canonical address",
  noindex: "Hide from search",
};

export const FIELD_ORDER = Object.keys(FIELD_LABELS) as (keyof PostFields)[];

/** The first problem, in the editor's words: "Questions 2: Each question needs an answer." */
export function firstPostIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Something in the post could not be saved.";
  const [field, row] = issue.path;
  const label = FIELD_LABELS[field as keyof PostFields] ?? String(field ?? "Post");
  const where = typeof row === "number" ? `${label} ${row + 1}` : label;
  return `${where}: ${issue.message}`;
}

/** The one public predicate: published, and its date has come. */
export function isPublic(
  post: { status: PostStatus; publishedAt: string | null },
  now: Date = new Date()
): boolean {
  return (
    post.status === "published" &&
    post.publishedAt !== null &&
    new Date(post.publishedAt).getTime() <= now.getTime()
  );
}

export function postState(
  post: { status: PostStatus; publishedAt: string | null },
  now: Date = new Date()
): PostState {
  if (post.status === "draft") return "draft";
  return isPublic(post, now) ? "published" : "scheduled";
}

export const STATE_LABELS: Record<PostState, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
};
