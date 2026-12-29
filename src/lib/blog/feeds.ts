import { BLOG_DESCRIPTION, BLOG_NAME, BLOG_URL, LANGUAGE, SITE_NAME, SITE_ORIGIN, TIME_ZONE } from "./config";
import { rfc822 } from "./dates";
import { renderMarkdown } from "./markdown";
import type { Post } from "./schema";
import { canonicalUrl, postUrl, RSS_URL, searchDescription } from "./seo";

/**
 * The copies of posts written for machines: the clean Markdown at
 * `/blog/<slug>.md`, the full-text RSS feed and the llms.txt section.
 *
 * Pure: builds strings only; the routes do the reading.
 */

const ymd = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
});

/** Everything a model would quote, and none of the page chrome. */
export function postAsMarkdown(post: Post): string {
  const out: string[] = [`# ${post.title}`, ""];
  if (post.excerpt) out.push(`> ${post.excerpt}`, "");

  const meta: string[] = [];
  if (post.authorName) meta.push(`Author: ${[post.authorName, post.authorRole].filter(Boolean).join(", ")}`);
  if (post.publishedAt) meta.push(`Published: ${ymd.format(new Date(post.publishedAt))}`);
  if (post.contentUpdatedAt) meta.push(`Updated: ${ymd.format(new Date(post.contentUpdatedAt))}`);
  meta.push(`Source: ${canonicalUrl(post)}`);
  out.push(...meta, "");

  if (post.answer) out.push("## Short answer", post.answer, "");
  if (post.takeaways.length) out.push("## Key takeaways", ...post.takeaways.map((t) => `- ${t}`), "");

  out.push(post.bodyMd.trim(), "");

  if (post.steps.length) {
    out.push("## Step by step", ...post.steps.map((s, i) => `${i + 1}. **${s.name}**: ${s.text}`), "");
  }
  if (post.faq.length) {
    out.push("## Questions");
    for (const f of post.faq) out.push(`### ${f.q}`, f.a, "");
  }
  if (post.sources.length) {
    out.push(
      "## Sources",
      ...post.sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})${s.publisher ? `, ${s.publisher}` : ""}`),
      ""
    );
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A CDATA section that survives a `]]>` in the content. */
function cdata(text: string): string {
  return `<![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

/** Relative links and images made absolute, so they work in a feed reader. */
function absolutise(html: string): string {
  return html.replace(/(href|src)="\/(?!\/)/g, `$1="${SITE_ORIGIN}/`);
}

/** RSS 2.0 with the full text: feed readers and AI crawlers quote what they are given. */
export function buildRss(posts: Post[], now: Date = new Date()): string {
  const newest = posts[0]?.publishedAt ?? now.toISOString();
  const items = posts.map((post) => {
    const url = canonicalUrl(post);
    const lead = post.answer ? `<p><strong>In short:</strong> ${escapeXml(post.answer)}</p>\n` : "";
    const html = lead + absolutise(renderMarkdown(post.bodyMd).html);
    const categories = [post.category, ...post.tags].filter(Boolean);
    return [
      "    <item>",
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${escapeXml(url)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
      post.publishedAt ? `      <pubDate>${rfc822(post.publishedAt)}</pubDate>` : null,
      searchDescription(post) ? `      <description>${escapeXml(searchDescription(post))}</description>` : null,
      `      <dc:creator>${escapeXml(post.authorName || SITE_NAME)}</dc:creator>`,
      ...categories.map((c) => `      <category>${escapeXml(c)}</category>`),
      `      <content:encoded>${cdata(html)}</content:encoded>`,
      "    </item>",
    ]
      .filter((line) => line !== null)
      .join("\n");
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(BLOG_NAME)}</title>
    <link>${escapeXml(BLOG_URL)}</link>
    <description>${escapeXml(BLOG_DESCRIPTION)}</description>
    <language>${LANGUAGE.toLowerCase()}</language>
    <copyright>© ${now.getUTCFullYear()} ${escapeXml(SITE_NAME)}</copyright>
    <lastBuildDate>${rfc822(newest)}</lastBuildDate>
    <atom:link href="${escapeXml(RSS_URL)}" rel="self" type="application/rss+xml" />
${items.join("\n")}
  </channel>
</rss>
`;
}

/** The llms.txt section: indexable, self-canonical posts, linked to their Markdown copies. */
export function llmsBlogSection(
  posts: { slug: string; title: string; metaDescription: string; excerpt: string }[]
): string {
  const lines = [
    "## Blog",
    "",
    `Guides from the ${SITE_NAME} team. Each link is the post as plain Markdown; the page itself is the same address without .md.`,
    "",
    ...posts.map((p) => {
      const description = p.metaDescription || p.excerpt;
      return `- [${p.title}](${postUrl(p.slug)}.md)${description ? `: ${description}` : ""}`;
    }),
  ];
  return `${lines.join("\n")}\n`;
}
