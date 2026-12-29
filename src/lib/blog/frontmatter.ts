import { parse, stringify, YAMLParseError } from "yaml";
import { FIELD_LABELS, FIELD_ORDER, slugify, type PostFields } from "./schema";

/**
 * Reading and writing posts as `.md` files with YAML frontmatter.
 *
 * Frontmatter is parsed with `yaml`, never `gray-matter`: gray-matter runs
 * `---js` frontmatter as JavaScript, which would be code execution from an
 * uploaded file. Only a plain `---` fence opens frontmatter here.
 *
 * Pure: used by the browser editor and by the server's bulk import.
 */

export const MAX_FILE_BYTES = 200 * 1024;

const FRONTMATTER = /^﻿?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

type FieldKey = keyof PostFields;
type Reader = (value: unknown, out: Draft) => string | void;

/** What a file sets. Fields it leaves out stay as they were in the editor. */
export type ImportedPost = {
  fields: Partial<PostFields>;
  /** ISO, or null when the file names no date. */
  publishedAt: string | null;
  updatedAt: string | null;
  /** Editor labels of every field filled, in editor order. */
  filled: string[];
  warnings: string[];
};

export type ParseResult = ({ ok: true } & ImportedPost) | { ok: false; error: string };

type Draft = {
  fields: Partial<PostFields>;
  publishedAt: string | null;
  updatedAt: string | null;
};

// ── value readers ─────────────────────────────────────────

function asText(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return null;
}

/** A YAML list, or a comma-separated line. */
function asList(value: unknown): string[] | null {
  if (Array.isArray(value)) {
    const items = value.map(asText);
    return items.every((v) => v !== null) ? (items as string[]).filter(Boolean) : null;
  }
  const single = asText(value);
  if (single === null) return null;
  return single
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["true", "yes", "on", "1"].includes(v)) return true;
    if (["false", "no", "off", "0", ""].includes(v)) return false;
  }
  return null;
}

function asDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const raw = asText(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function pick(row: Record<string, unknown>, names: string[]): string {
  for (const name of names) {
    const v = asText(row[name]);
    if (v) return v;
  }
  return "";
}

function rows(value: unknown): Record<string, unknown>[] | string[] | null {
  if (!Array.isArray(value)) return null;
  return value as Record<string, unknown>[] | string[];
}

function normaliseKeys(row: unknown): Record<string, unknown> {
  if (!row || typeof row !== "object" || Array.isArray(row)) return {};
  return Object.fromEntries(
    Object.entries(row as Record<string, unknown>).map(([k, v]) => [normaliseKey(k), v])
  );
}

function normaliseKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

const setText =
  (field: FieldKey): Reader =>
  (value, out) => {
    const v = asText(value);
    if (v === null) return "could not be read as text";
    (out.fields as Record<string, unknown>)[field] = v;
  };

const setList =
  (field: FieldKey): Reader =>
  (value, out) => {
    const v = asList(value);
    if (v === null) return "could not be read as a list";
    (out.fields as Record<string, unknown>)[field] = v;
  };

const setUrl =
  (field: FieldKey): Reader =>
  (value, out) => {
    const row = normaliseKeys(value);
    const v = typeof value === "object" && value ? pick(row, ["url", "src", "href"]) : asText(value);
    if (v === null) return "could not be read as an address";
    (out.fields as Record<string, unknown>)[field] = v;
  };

const readers: Record<string, Reader> = {
  title: setText("title"),
  slug: (value, out) => {
    const v = asText(value);
    if (v === null) return "could not be read as text";
    // A permalink like /blog/x/ keeps its last segment.
    const segment = v.split("/").filter(Boolean).pop() ?? "";
    out.fields.slug = slugify(segment) || segment.toLowerCase();
  },
  excerpt: setText("excerpt"),
  seo_title: setText("seoTitle"),
  meta_description: setText("metaDescription"),
  focus_keyword: setText("focusKeyword"),
  keywords: setList("keywords"),
  canonical: setUrl("canonicalUrl"),
  noindex: (value, out) => {
    const v = asBoolean(value);
    if (v === null) return "could not be read as true or false";
    out.fields.noindex = v;
  },
  og_title: setText("ogTitle"),
  og_description: setText("ogDescription"),
  og_image: setUrl("ogImageUrl"),
  cover: (value, out) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const row = normaliseKeys(value);
      out.fields.coverUrl = pick(row, ["src", "url", "href"]);
      const alt = pick(row, ["alt", "cover_alt", "description"]);
      if (alt) out.fields.coverAlt = alt;
      return;
    }
    const v = asText(value);
    if (v === null) return "could not be read as an address";
    out.fields.coverUrl = v;
  },
  cover_alt: setText("coverAlt"),
  answer: setText("answer"),
  takeaways: setList("takeaways"),
  faq: (value, out) => {
    const list = rows(value);
    if (!list) return "should be a list of questions";
    out.fields.faq = list.map((row) => {
      const r = normaliseKeys(row);
      return { q: pick(r, ["q", "question", "name"]), a: pick(r, ["a", "answer", "text"]) };
    });
  },
  steps: (value, out) => {
    const list = rows(value);
    if (!list) return "should be a list of steps";
    out.fields.steps = list.map((row, i) => {
      if (typeof row === "string") return { name: `Step ${i + 1}`, text: row.trim() };
      const r = normaliseKeys(row);
      return {
        name: pick(r, ["name", "title", "step"]),
        text: pick(r, ["text", "description", "body"]),
      };
    });
  },
  sources: (value, out) => {
    const list = rows(value);
    if (!list) return "should be a list of sources";
    out.fields.sources = list.map((row) => {
      if (typeof row === "string") {
        const url = row.trim();
        let title = url;
        try {
          title = new URL(url).hostname.replace(/^www\./, "");
        } catch {
          /* left for validation to report */
        }
        return { title, url, publisher: "" };
      }
      const r = normaliseKeys(row);
      return {
        title: pick(r, ["title", "name"]),
        url: pick(r, ["url", "link", "href"]),
        publisher: pick(r, ["publisher", "site", "source"]),
      };
    });
  },
  about: setList("about"),
  author: (value, out) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const r = normaliseKeys(value);
      const name = pick(r, ["name"]);
      const role = pick(r, ["role", "title", "job_title"]);
      const url = pick(r, ["url", "link", "website"]);
      if (name) out.fields.authorName = name;
      if (role) out.fields.authorRole = role;
      if (url) out.fields.authorUrl = url;
      return;
    }
    const v = asText(value);
    if (v === null) return "could not be read as a name";
    out.fields.authorName = v;
  },
  author_role: setText("authorRole"),
  author_url: setText("authorUrl"),
  category: (value, out) => {
    if (Array.isArray(value)) {
      const first = asText(value[0]);
      if (first === null) return "could not be read as text";
      out.fields.category = first;
      return;
    }
    return setText("category")(value, out);
  },
  tags: setList("tags"),
  date: (value, out) => {
    const v = asDate(value);
    if (!v) return `could not be read as a date (“${String(value)}”), so it was left out`;
    out.publishedAt = v;
  },
  updated: (value, out) => {
    const v = asDate(value);
    if (!v) return `could not be read as a date (“${String(value)}”), so it was left out`;
    out.updatedAt = v;
  },
};

/** Every key the importer accepts, after lower-casing and turning spaces and "-" into "_". */
const ALIASES: Record<string, keyof typeof readers> = {
  title: "title",
  slug: "slug",
  excerpt: "excerpt",
  summary: "excerpt",
  dek: "excerpt",
  subtitle: "excerpt",
  lede: "excerpt",
  seo_title: "seo_title",
  meta_title: "seo_title",
  metatitle: "seo_title",
  description: "meta_description",
  meta_description: "meta_description",
  metadescription: "meta_description",
  seo_description: "meta_description",
  focus_keyword: "focus_keyword",
  focus_keyphrase: "focus_keyword",
  keyphrase: "focus_keyword",
  keyword: "focus_keyword",
  keywords: "keywords",
  canonical: "canonical",
  canonical_url: "canonical",
  canonicalurl: "canonical",
  noindex: "noindex",
  og_title: "og_title",
  social_title: "og_title",
  og_description: "og_description",
  social_description: "og_description",
  og_image: "og_image",
  social_image: "og_image",
  cover: "cover",
  cover_image: "cover",
  image: "cover",
  featured_image: "cover",
  hero: "cover",
  hero_image: "cover",
  cover_alt: "cover_alt",
  image_alt: "cover_alt",
  alt: "cover_alt",
  answer: "answer",
  short_answer: "answer",
  tldr: "answer",
  tl_dr: "answer",
  takeaways: "takeaways",
  key_takeaways: "takeaways",
  highlights: "takeaways",
  faq: "faq",
  faqs: "faq",
  questions: "faq",
  steps: "steps",
  howto: "steps",
  how_to: "steps",
  sources: "sources",
  references: "sources",
  citations: "sources",
  about: "about",
  entities: "about",
  topics: "about",
  author: "author",
  author_name: "author",
  author_role: "author_role",
  author_title: "author_role",
  author_url: "author_url",
  category: "category",
  section: "category",
  categories: "category",
  tags: "tags",
  date: "date",
  published: "date",
  published_at: "date",
  publishdate: "date",
  publish_date: "date",
  pubdate: "date",
  updated: "updated",
  updated_at: "updated",
  lastmod: "updated",
  last_modified: "updated",
  modified: "updated",
};

/** Recognised, then ignored on purpose: an import is always a draft. */
const IGNORED = new Set(["draft", "status", "layout", "type"]);

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Compares headings and titles the way a reader would. */
function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}

/** Reads a `.md` file into post fields. Never throws. */
export function parsePostFile(source: string): ParseResult {
  if (byteLength(source) > MAX_FILE_BYTES) {
    return { ok: false, error: `The file is larger than ${MAX_FILE_BYTES / 1024} KB.` };
  }

  const draft: Draft = { fields: {}, publishedAt: null, updatedAt: null };
  const warnings: string[] = [];
  let body = source.replace(/^﻿/, "");

  const match = FRONTMATTER.exec(source);
  if (match) {
    body = source.slice(match[0].length);
    let data: unknown;
    try {
      data = parse(match[1] ?? "", { maxAliasCount: 50 });
    } catch (error) {
      if (error instanceof YAMLParseError) {
        // The opening --- is line 1 of the file.
        const line = (error.linePos?.[0]?.line ?? 0) + 1;
        const reason = error.message.split("\n")[0].replace(/ at line \d+, column \d+:?$/, "");
        return { ok: false, error: `The frontmatter on line ${line} is not valid YAML: ${reason}` };
      }
      return { ok: false, error: "The frontmatter could not be read." };
    }

    if (data !== null && data !== undefined) {
      if (typeof data !== "object" || Array.isArray(data)) {
        return { ok: false, error: "The frontmatter must be a list of `key: value` lines." };
      }
      const unused: string[] = [];
      for (const [rawKey, value] of Object.entries(data as Record<string, unknown>)) {
        const key = normaliseKey(rawKey);
        if (IGNORED.has(key)) continue;
        const target = ALIASES[key];
        if (!target) {
          unused.push(rawKey);
          continue;
        }
        if (value === null || value === undefined) continue;
        const problem = readers[target](value, draft);
        if (problem) warnings.push(`${rawKey} ${problem}.`);
      }
      if (unused.length) warnings.unshift(`Not used: ${unused.join(", ")}.`);
    }
  }

  // A description with no summary fills both.
  if (draft.fields.metaDescription && draft.fields.excerpt === undefined) {
    draft.fields.excerpt = draft.fields.metaDescription;
  }

  // A leading "# Title" is the title when none is named, and is dropped when
  // it repeats the title: the page already has its one H1.
  const heading = /^\s*#[ \t]+(.+?)[ \t#]*(?:\r?\n|$)/.exec(body);
  if (heading) {
    const text = heading[1].trim();
    if (!draft.fields.title) {
      draft.fields.title = text;
      body = body.slice(heading[0].length);
    } else if (sameText(draft.fields.title, text)) {
      body = body.slice(heading[0].length);
    }
  }

  body = body.replace(/^\s*\n/, "").replace(/\s+$/, "");
  if (body) draft.fields.bodyMd = `${body}\n`;

  const filled = FIELD_ORDER.filter((key) => {
    const v = draft.fields[key];
    if (v === undefined) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "string") return v !== "";
    return true;
  }).map((key) => FIELD_LABELS[key]);
  if (draft.publishedAt) filled.push("Publish date");
  if (draft.updatedAt) filled.push("Updated date");

  return { ok: true, ...draft, filled, warnings };
}

/** Writes a post as a `.md` file that imports back to the same post. Empty fields are left out. */
export function postToMarkdown(
  post: PostFields & { publishedAt?: string | null; contentUpdatedAt?: string | null }
): string {
  const front: Record<string, unknown> = {};
  const put = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "" || value === false) return;
    if (Array.isArray(value) && value.length === 0) return;
    front[key] = value;
  };

  put("title", post.title);
  put("slug", post.slug);
  put("summary", post.excerpt);
  put("seo_title", post.seoTitle);
  put("description", post.metaDescription);
  put("focus_keyword", post.focusKeyword);
  put("keywords", post.keywords);
  put("category", post.category);
  put("tags", post.tags);
  if (post.authorName || post.authorRole || post.authorUrl) {
    const author: Record<string, string> = {};
    if (post.authorName) author.name = post.authorName;
    if (post.authorRole) author.role = post.authorRole;
    if (post.authorUrl) author.url = post.authorUrl;
    front.author = author;
  }
  put("date", post.publishedAt);
  put("updated", post.contentUpdatedAt);
  put("cover", post.coverUrl);
  put("cover_alt", post.coverAlt);
  put("og_title", post.ogTitle);
  put("og_description", post.ogDescription);
  put("og_image", post.ogImageUrl);
  put("canonical", post.canonicalUrl);
  put("noindex", post.noindex);
  put("answer", post.answer);
  put("takeaways", post.takeaways);
  put("faq", post.faq.map((f) => ({ q: f.q, a: f.a })));
  put("steps", post.steps.map((s) => ({ name: s.name, text: s.text })));
  put(
    "sources",
    post.sources.map((s) =>
      s.publisher ? { title: s.title, url: s.url, publisher: s.publisher } : { title: s.title, url: s.url }
    )
  );
  put("about", post.about);

  const yaml = Object.keys(front).length ? stringify(front, { lineWidth: 0 }) : "";
  return `---\n${yaml}---\n\n${post.bodyMd.replace(/\s+$/, "")}\n`;
}

/** The file staff download to start a post outside the editor. */
export const POST_TEMPLATE = `---
# Only the title is required. Everything else can be filled in later in the editor.
title: How far ahead should you order branded corporate gifts?
# The address: <site>/blog/<slug>. Left out, it is made from the title.
slug: how-far-ahead-to-order-branded-corporate-gifts
# One or two sentences under the headline, and on the blog's index.
summary: Sourcing, branding and delivery each take time. Here is how to work back from the day the gifts must arrive.

# --- Search ---
# The title in search results, if it should differ from the headline. Aim for 30 to 60 characters.
seo_title: Lead times for branded corporate gifts in Nigeria
# The description in search results. Aim for 70 to 160 characters.
description: How long branded corporate gifts take to source, brand and deliver in Nigeria, and how to plan the order back from the day they must arrive.
# The phrase you most want this post found for. The checklist looks for it in the title, description, address, first paragraph and a heading.
focus_keyword: branded corporate gifts
keywords: [corporate gifting nigeria, end of year gifts, gift lead time]
category: Planning
tags: [planning, branding]

# --- Who wrote it ---
author:
  name: Your name
  role: Your role
  url: https://example.com/about

# --- Answer engines (Google, ChatGPT, Perplexity, voice assistants) ---
# A direct answer to the question in the title, 40 to 60 words. Shown at the top of the post.
answer: Order branded corporate gifts at least four to six weeks before they must arrive. Stock items with screen printing or embroidery take two to three weeks; imported or engraved items, custom packaging and end-of-year orders need longer, so start eight weeks out for December.
# Three to five points a reader, or a machine, can quote on their own.
takeaways:
  - Work back from the day the gifts must be in people's hands.
  - Branding adds time on top of sourcing the items.
  - December orders need the most notice, so start in October.
faq:
  - q: Can branded gifts be ready in a week?
    a: Sometimes, for items already in stock with a simple one-colour print. Ask before you promise anyone a date.
steps:
  - name: Fix the delivery date
    text: Decide the day the gifts must reach the people receiving them, not the day they leave the workshop.
  - name: Count back the branding and delivery time
    text: Allow for artwork approval, branding, packing and delivery to every address.
# Where the facts in the post come from.
sources:
  - title: The report or page a fact comes from
    url: https://example.com/report
    publisher: Who published it
# What the post is about, as things a search engine knows: products, places, standards.
about: [Corporate gift, Promotional merchandise]

# --- Sharing and advanced (usually left out) ---
# cover: https://...           # an https image address, or upload one in the editor
# cover_alt: What the image shows
# og_title: A different title for social shares
# og_description: A different description for social shares
# canonical: https://...       # only if this post first appeared on another site
# noindex: true                # keep this post out of search results
# date: 2026-11-10             # the publish date, used when you publish
---

Start with the paragraph that answers the question. Search engines and answer
engines read the first paragraph first.

## A heading for each part

Write in plain Markdown. **Bold**, *italic*, [links](https://example.com),
lists, > quotes and tables all work. HTML does not: it shows as text.

![Describe the image for people who cannot see it](https://example.com/image.jpg "An optional caption")
`;
