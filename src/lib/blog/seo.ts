import type { Metadata } from "next";
import {
  BLOG_DESCRIPTION,
  BLOG_NAME,
  BLOG_PATH,
  BLOG_URL,
  LANGUAGE,
  LOGO_URL,
  OG_LOCALE,
  SITE_NAME,
  SITE_ORIGIN,
} from "./config";
import type { RenderedPost } from "./markdown";
import { slugify, TARGETS, countWords, type PostFields } from "./schema";

/**
 * Everything search engines, answer engines and AI crawlers read about a
 * post: head metadata, JSON-LD and the editor's checklist.
 *
 * Pure: the editor's live previews and checklist run this exact code.
 */

export const ORG_ID = `${SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
export const BLOG_ID = `${BLOG_URL}#blog`;
export const RSS_URL = `${BLOG_URL}/rss.xml`;

/** What the head and structured data need from a post. */
export type SeoPost = PostFields & {
  publishedAt: string | null;
  contentUpdatedAt: string | null;
  updatedAt: string;
};

export function postUrl(slug: string): string {
  return `${BLOG_URL}/${slug}`;
}

export function canonicalUrl(post: Pick<PostFields, "slug" | "canonicalUrl">): string {
  return post.canonicalUrl || postUrl(post.slug);
}

export function searchTitle(post: Pick<PostFields, "title" | "seoTitle">): string {
  return post.seoTitle || `${post.title} · ${SITE_NAME}`;
}

export function searchDescription(post: Pick<PostFields, "metaDescription" | "excerpt">): string {
  return post.metaDescription || post.excerpt;
}

/** The card address carries a version, so platforms refetch the card after an edit. */
export function cardUrl(post: { slug: string; updatedAt: string }): string {
  const version = Math.floor(new Date(post.updatedAt).getTime() / 1000).toString(36);
  return `${postUrl(post.slug)}/card?v=${version}`;
}

export function socialImage(post: Pick<SeoPost, "ogImageUrl" | "coverAlt" | "title" | "slug" | "updatedAt">) {
  if (post.ogImageUrl) return { url: post.ogImageUrl, alt: post.coverAlt || post.title };
  return { url: cardUrl(post), width: 1200, height: 630, alt: post.title };
}

/** The visible "Updated" date: only when it is later than the publish date. */
export function shownUpdate(post: { publishedAt: string | null; contentUpdatedAt: string | null }): string | null {
  if (!post.contentUpdatedAt || !post.publishedAt) return null;
  return new Date(post.contentUpdatedAt) > new Date(post.publishedAt) ? post.contentUpdatedAt : null;
}

const INDEXABLE = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large" as const,
    "max-snippet": -1,
    "max-video-preview": -1,
  },
};

const HIDDEN = { index: false, follow: true, googleBot: { index: false, follow: true } };

/**
 * The whole head for a post. The openGraph object is returned whole: Next
 * merges it shallowly, so a partial one would lose the image.
 */
export function postMetadata(post: SeoPost): Metadata {
  const canonical = canonicalUrl(post);
  const title = searchTitle(post);
  const description = searchDescription(post) || undefined;
  const ogTitle = post.ogTitle || post.seoTitle || post.title;
  const ogDescription = post.ogDescription || description;
  const image = socialImage(post);
  const keywords = [post.focusKeyword, ...post.keywords].filter(Boolean);

  return {
    title: { absolute: title },
    description,
    keywords: keywords.length ? keywords : undefined,
    authors: post.authorName ? [{ name: post.authorName, url: post.authorUrl || undefined }] : undefined,
    category: post.category || undefined,
    alternates: {
      canonical,
      types: {
        "application/rss+xml": [{ url: RSS_URL, title: BLOG_NAME }],
        "text/markdown": `${postUrl(post.slug)}.md`,
      },
    },
    robots: post.noindex ? HIDDEN : INDEXABLE,
    openGraph: {
      type: "article",
      url: canonical,
      siteName: SITE_NAME,
      locale: OG_LOCALE,
      title: ogTitle,
      description: ogDescription,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: (post.contentUpdatedAt ?? post.publishedAt) ?? undefined,
      authors: post.authorName ? [post.authorUrl || post.authorName] : undefined,
      section: post.category || undefined,
      tags: post.tags.length ? post.tags : undefined,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [{ url: image.url, alt: image.alt }],
    },
  };
}

export function indexMetadata(): Metadata {
  const title = `Blog · ${SITE_NAME}`;
  return {
    title: { absolute: title },
    description: BLOG_DESCRIPTION,
    alternates: {
      canonical: BLOG_PATH,
      types: { "application/rss+xml": [{ url: RSS_URL, title: BLOG_NAME }] },
    },
    robots: INDEXABLE,
    openGraph: {
      type: "website",
      url: BLOG_URL,
      siteName: SITE_NAME,
      locale: OG_LOCALE,
      title,
      description: BLOG_DESCRIPTION,
      images: [{ url: `${SITE_ORIGIN}/opengraph-image`, width: 1200, height: 630, alt: BLOG_NAME }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: BLOG_DESCRIPTION,
      images: [`${SITE_ORIGIN}/opengraph-image`],
    },
  };
}

// ── JSON-LD ───────────────────────────────────────────────

type Json = Record<string, unknown>;

/** Drops empty values, so a node states only what is known. */
export function compact<T extends Json>(node: T): T {
  return Object.fromEntries(
    Object.entries(node).filter(([, v]) => {
      if (v === undefined || v === null || v === "") return false;
      if (Array.isArray(v) && v.length === 0) return false;
      return true;
    })
  ) as T;
}

/** `<` escaped, so a title containing `</script>` cannot close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function siteNodes(): Json[] {
  return [
    compact({ "@type": "Organization", "@id": ORG_ID, name: SITE_NAME, url: SITE_ORIGIN, logo: LOGO_URL }),
    compact({
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: SITE_ORIGIN,
      name: SITE_NAME,
      inLanguage: LANGUAGE,
      publisher: { "@id": ORG_ID },
    }),
  ];
}

function blogNode(extra: Json = {}): Json {
  return compact({
    "@type": "Blog",
    "@id": BLOG_ID,
    name: BLOG_NAME,
    url: BLOG_URL,
    description: BLOG_DESCRIPTION,
    inLanguage: LANGUAGE,
    publisher: { "@id": ORG_ID },
    isPartOf: { "@id": WEBSITE_ID },
    ...extra,
  });
}

function breadcrumbs(trail: { name: string; url: string }[]): Json {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

export function postJsonLd(
  post: SeoPost,
  rendered: Pick<RenderedPost, "words" | "readingMinutes">
): Json {
  const url = postUrl(post.slug);
  const speakable = [
    post.answer ? "#short-answer" : null,
    post.takeaways.length ? "#key-takeaways" : null,
  ].filter((v): v is string => v !== null);

  const article = compact({
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title.slice(0, 110),
    name: post.title,
    description: searchDescription(post) || undefined,
    abstract: post.answer || undefined,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    image: [post.coverUrl, socialImage(post).url]
      .filter(Boolean)
      .filter((v, i, all) => all.indexOf(v) === i),
    datePublished: post.publishedAt ?? undefined,
    dateModified: (post.contentUpdatedAt ?? post.publishedAt) ?? undefined,
    author: post.authorName
      ? compact({
          "@type": "Person",
          name: post.authorName,
          jobTitle: post.authorRole || undefined,
          url: post.authorUrl || undefined,
          worksFor: { "@id": ORG_ID },
        })
      : { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    isPartOf: { "@id": BLOG_ID },
    articleSection: post.category || undefined,
    keywords: [post.focusKeyword, ...post.keywords].filter(Boolean).join(", ") || undefined,
    about: post.about.map((name) => ({ "@type": "Thing", name })),
    citation: post.sources.map((s) =>
      compact({
        "@type": "CreativeWork",
        name: s.title,
        url: s.url,
        publisher: s.publisher ? { "@type": "Organization", name: s.publisher } : undefined,
      })
    ),
    wordCount: rendered.words,
    timeRequired: `PT${rendered.readingMinutes}M`,
    inLanguage: LANGUAGE,
    speakable: speakable.length
      ? { "@type": "SpeakableSpecification", cssSelector: speakable }
      : undefined,
  });

  const graph: Json[] = [
    ...siteNodes(),
    blogNode(),
    article,
    breadcrumbs([
      { name: SITE_NAME, url: SITE_ORIGIN },
      { name: "Blog", url: BLOG_URL },
      { name: post.title, url },
    ]),
  ];

  if (post.faq.length) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntity: post.faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
  }

  if (post.steps.length) {
    graph.push(
      compact({
        "@type": "HowTo",
        "@id": `${url}#howto`,
        name: post.title,
        description: post.answer || searchDescription(post) || undefined,
        step: post.steps.map((s, i) => ({
          "@type": "HowToStep",
          position: i + 1,
          name: s.name,
          text: s.text,
          url: `${url}#step-${i + 1}`,
        })),
      })
    );
  }

  return { "@context": "https://schema.org", "@graph": graph };
}

export type IndexEntry = { slug: string; title: string; publishedAt: string | null };

export function indexJsonLd(posts: IndexEntry[]): Json {
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...siteNodes(),
      blogNode({
        blogPost: posts.map((p) =>
          compact({
            "@type": "BlogPosting",
            "@id": `${postUrl(p.slug)}#article`,
            headline: p.title.slice(0, 110),
            url: postUrl(p.slug),
            datePublished: p.publishedAt ?? undefined,
          })
        ),
      }),
      {
        "@type": "ItemList",
        itemListElement: posts.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: postUrl(p.slug),
          name: p.title,
        })),
      },
      breadcrumbs([
        { name: SITE_NAME, url: SITE_ORIGIN },
        { name: "Blog", url: BLOG_URL },
      ]),
    ],
  };
}

// ── The editor's checklist ────────────────────────────────

export type CheckGroup = "Search" | "Answer engines" | "Readers";
export type Check = { id: string; group: CheckGroup; label: string; pass: boolean; detail: string };

export const CHECK_GROUPS: CheckGroup[] = ["Search", "Answer engines", "Readers"];

function norm(text: string): string {
  return text.toLowerCase().replace(/['’]/g, "").replace(/\s+/g, " ").trim();
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * 18 checks for being found, answered from and quoted. Guidance only: a
 * short news post can rightly fail the length check, so nothing here blocks
 * a save or a publish.
 */
export function auditPost(
  post: PostFields,
  rendered: Pick<RenderedPost, "headings" | "links" | "images" | "words" | "readingMinutes" | "firstParagraph">
): Check[] {
  const checks: Check[] = [];
  const add = (group: CheckGroup, id: string, label: string, pass: boolean, detail: string) =>
    checks.push({ id, group, label, pass, detail });

  const title = searchTitle(post);
  const description = searchDescription(post);
  const keyword = norm(post.focusKeyword);
  const subheadings = rendered.headings.filter((h) => h.level === 2 || h.level === 3);
  const noKeyword = "Set a focus keyword first.";

  add(
    "Search",
    "title-length",
    `Search title is ${TARGETS.seoTitle[0]}–${TARGETS.seoTitle[1]} characters`,
    title.length >= TARGETS.seoTitle[0] && title.length <= TARGETS.seoTitle[1],
    plural(title.length, "character")
  );
  add(
    "Search",
    "description-length",
    `Search description is ${TARGETS.metaDescription[0]}–${TARGETS.metaDescription[1]} characters`,
    description.length >= TARGETS.metaDescription[0] && description.length <= TARGETS.metaDescription[1],
    description ? plural(description.length, "character") : "None yet. The summary is used when this is empty."
  );
  add(
    "Search",
    "keyword-set",
    "A focus keyword is set",
    keyword !== "",
    keyword ? post.focusKeyword : "The phrase you most want this post found for."
  );

  const inTitle = keyword !== "" && norm(title).includes(keyword);
  add("Search", "keyword-title", "Focus keyword is in the search title", inTitle, !keyword ? noKeyword : inTitle ? "Found" : "Not found");

  const inDescription = keyword !== "" && norm(description).includes(keyword);
  add(
    "Search",
    "keyword-description",
    "Focus keyword is in the search description",
    inDescription,
    !keyword ? noKeyword : inDescription ? "Found" : "Not found"
  );

  const keywordSlug = slugify(post.focusKeyword);
  const inSlug = keywordSlug !== "" && post.slug.includes(keywordSlug);
  add("Search", "keyword-slug", "Focus keyword is in the address", inSlug, !keyword ? noKeyword : `${BLOG_PATH}/${post.slug}`);

  const inFirst = keyword !== "" && norm(rendered.firstParagraph).includes(keyword);
  add(
    "Search",
    "keyword-first-paragraph",
    "Focus keyword is in the first paragraph",
    inFirst,
    !keyword ? noKeyword : !rendered.firstParagraph ? "The body has no paragraph yet." : inFirst ? "Found" : "Not found"
  );

  const inHeading = keyword !== "" && subheadings.some((h) => norm(h.text).includes(keyword));
  add(
    "Search",
    "keyword-heading",
    "Focus keyword is in a subheading",
    inHeading,
    !keyword ? noKeyword : inHeading ? "Found" : plural(subheadings.length, "subheading")
  );

  const internal = rendered.links.filter((l) => l.internal).length;
  add(
    "Search",
    "internal-link",
    "Links to another page on this site",
    internal > 0,
    internal > 0 ? plural(internal, "link") : "Link to a related post, /hampers, or the home page."
  );

  const missingAlt =
    rendered.images.filter((img) => !img.alt.trim()).length + (post.coverUrl && !post.coverAlt ? 1 : 0);
  const imageCount = rendered.images.length + (post.coverUrl ? 1 : 0);
  add(
    "Search",
    "image-alt",
    "Every image is described",
    missingAlt === 0,
    missingAlt ? `${missingAlt} missing a description` : imageCount ? plural(imageCount, "image") : "No images yet"
  );

  const answerWords = countWords(post.answer);
  add(
    "Answer engines",
    "answer-length",
    `Short answer is ${TARGETS.answerWords[0]}–${TARGETS.answerWords[1]} words`,
    answerWords >= TARGETS.answerWords[0] && answerWords <= TARGETS.answerWords[1],
    answerWords ? plural(answerWords, "word") : "The direct answer to the question in the title."
  );

  const takeaways = post.takeaways.filter((t) => t.trim()).length;
  add(
    "Answer engines",
    "takeaways",
    `${TARGETS.takeaways[0]} to ${TARGETS.takeaways[1]} key takeaways`,
    takeaways >= TARGETS.takeaways[0] && takeaways <= TARGETS.takeaways[1],
    `${takeaways} so far`
  );

  const questions = post.faq.filter((f) => f.q.trim() && f.a.trim()).length;
  add("Answer engines", "faq", `At least ${TARGETS.faq} questions answered`, questions >= TARGETS.faq, `${questions} so far`);

  const sources = post.sources.filter((s) => s.title.trim() && s.url.trim()).length;
  add(
    "Answer engines",
    "sources",
    "Cites at least one source",
    sources >= TARGETS.sources,
    sources ? plural(sources, "source") : "Where the facts in the post come from."
  );

  add(
    "Readers",
    "length",
    `At least ${TARGETS.words} words`,
    rendered.words >= TARGETS.words,
    `${plural(rendered.words, "word")}, ${rendered.readingMinutes} min read`
  );

  const bodyH1 = rendered.headings.some((h) => h.level === 1);
  add(
    "Readers",
    "no-h1",
    "No second headline in the body",
    !bodyH1,
    bodyH1 ? "Use ## for sections. The title is already the page's one # heading." : "Sections start at ##"
  );

  let previous = 1;
  let skipped = false;
  for (const h of rendered.headings) {
    if (h.level > previous + 1) skipped = true;
    previous = h.level;
  }
  add(
    "Readers",
    "heading-order",
    "Heading levels run in order",
    !skipped,
    skipped ? "A heading skips a level, such as ## then ####." : plural(rendered.headings.length, "heading")
  );

  add(
    "Readers",
    "author",
    "Names its author",
    post.authorName.trim() !== "",
    post.authorName.trim() || "A named author makes advice easier to trust."
  );

  return checks;
}
