import createMarkdownIt, { type MarkdownIt, type Token } from "markdown-it";
import { SITE_HOST, WORDS_PER_MINUTE } from "./config";
import { countWords, isHttpsUrl, slugify } from "./schema";

/**
 * Markdown to HTML, safe by construction rather than cleaned afterwards:
 * raw HTML is escaped (`html: false`), links are limited to safe schemes and
 * images to https. The output can only contain what this renderer emits, so
 * pages insert it directly.
 *
 * The same parse reports what the editor's checklist needs: headings, links,
 * images, words, reading time and the first paragraph.
 *
 * Pure: the editor's preview runs this exact code.
 */

export type TocItem = { level: 2 | 3; id: string; text: string };

export type RenderedPost = {
  html: string;
  toc: TocItem[];
  headings: { level: number; text: string }[];
  words: number;
  readingMinutes: number;
  firstParagraph: string;
  links: { href: string; internal: boolean }[];
  images: { src: string; alt: string }[];
};

type Collected = Omit<RenderedPost, "html" | "words" | "readingMinutes" | "firstParagraph"> & {
  ids: Set<string>;
  text: string[];
  firstParagraph: string | null;
};

const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i;

export function isInternalHref(href: string): boolean {
  if (href.startsWith("/") && !href.startsWith("//")) return true;
  try {
    return new URL(href).hostname.replace(/^www\./, "") === SITE_HOST;
  } catch {
    return false;
  }
}

/** Readable text of an inline run: words, inline code, and line breaks as spaces. */
function inlineText(children: Token[]): string {
  return children
    .map((c) =>
      c.type === "text" || c.type === "code_inline"
        ? c.content
        : c.type === "softbreak" || c.type === "hardbreak"
          ? " "
          : ""
    )
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function createRenderer(): MarkdownIt {
  const md = createMarkdownIt({ html: false, linkify: true, typographer: true });
  md.validateLink = (url: string) => SAFE_LINK.test(url.trim());

  md.core.ruler.push("post_structure", (state) => {
    const env = state.env as Collected;
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];

      if (token.type === "heading_open") {
        const level = Number(token.tag.slice(1));
        const label = inlineText(tokens[i + 1]?.children ?? []);
        env.headings.push({ level, text: label });
        if (level === 2 || level === 3) {
          const base = slugify(label, 60) || "section";
          let id = base;
          for (let n = 2; env.ids.has(id); n += 1) id = `${base}-${n}`;
          env.ids.add(id);
          token.attrSet("id", id);
          env.toc.push({ level, id, text: label });
        }
      }

      if (token.type === "paragraph_open") {
        const inline = tokens[i + 1];
        const children = inline?.children ?? [];
        const onlyImage = children.length === 1 && children[0].type === "image";
        if (onlyImage && tokens[i + 2]?.type === "paragraph_close") {
          token.tag = "figure";
          tokens[i + 2].tag = "figure";
          children[0].meta = { ...(children[0].meta ?? {}), figure: true };
        } else if (env.firstParagraph === null && inline?.type === "inline") {
          const paragraph = inlineText(children);
          if (paragraph) env.firstParagraph = paragraph;
        }
      }

      if (token.type === "inline") {
        for (const child of token.children ?? []) {
          if (child.type === "text" || child.type === "code_inline") env.text.push(child.content);
        }
      }
      if (token.type === "fence" || token.type === "code_block") env.text.push(token.content);
    }
  });

  const defaultLinkOpen =
    md.renderer.rules.link_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = String(token.attrGet("href") ?? "");
    const internal = isInternalHref(href);
    if (!href.startsWith("#")) (env as Collected).links.push({ href, internal });
    if (!internal && /^https?:/i.test(href)) token.attrSet("rel", "noopener");
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const src = String(token.attrGet("src") ?? "");
    const alt = self.renderInlineAsText(token.children ?? [], options, env);
    const title = String(token.attrGet("title") ?? "");
    const escapedAlt = md.utils.escapeHtml(alt);
    if (!isHttpsUrl(src)) return escapedAlt;
    (env as Collected).images.push({ src, alt });
    const img = `<img src="${md.utils.escapeHtml(src)}" alt="${escapedAlt}" loading="lazy" decoding="async">`;
    if (token.meta?.figure && title) return `${img}<figcaption>${md.utils.escapeHtml(title)}</figcaption>`;
    return title ? img.replace("<img ", `<img title="${md.utils.escapeHtml(title)}" `) : img;
  };

  md.renderer.rules.table_open = () => '<div class="post-table"><table>\n';
  md.renderer.rules.table_close = () => "</table></div>\n";
  return md;
}

let renderer: MarkdownIt | null = null;

/** Always a fresh, fully shaped env: the core rule writes into it. */
const freshEnv = (): Collected => ({
  toc: [],
  headings: [],
  ids: new Set(),
  text: [],
  firstParagraph: null,
  links: [],
  images: [],
});

export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function renderMarkdown(source: string): RenderedPost {
  renderer ??= createRenderer();
  const env = freshEnv();
  const html = renderer.render(source, env);
  const words = countWords(env.text.join(" "));
  return {
    html,
    toc: env.toc,
    headings: env.headings,
    words,
    readingMinutes: readingMinutes(words),
    firstParagraph: env.firstParagraph ?? "",
    links: env.links,
    images: env.images,
  };
}

/** Plain text, for summaries; trimmed at a word with an ellipsis. */
export function plainText(source: string, max = Infinity): string {
  renderer ??= createRenderer();
  const parts = renderer
    .parse(source, freshEnv())
    .filter((t) => t.type === "inline")
    .map((t) => inlineText(t.children ?? []));
  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  if (joined.length <= max) return joined;
  const cut = joined.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).trimEnd()}…`;
}
