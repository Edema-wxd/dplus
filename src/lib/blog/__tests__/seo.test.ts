/**
 * @jest-environment node
 */
import { buildRss, llmsBlogSection, postAsMarkdown } from "../feeds";
import { applyFormat, insertImage } from "../format";
import { renderMarkdown } from "../markdown";
import { emptyPost, type Post, type PostFields } from "../schema";
import { auditPost, cardUrl, indexJsonLd, jsonLdScript, postJsonLd, postMetadata } from "../seo";

const ORIGIN = "https://www.de-signplus.com";

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    ...emptyPost(),
    id: 1,
    status: "published",
    title: "How far ahead should you order branded gifts?",
    slug: "branded-gift-lead-times",
    excerpt: "Work back from the day the gifts must arrive.",
    bodyMd: "Branded gifts take weeks.\n\n## Branded gifts in December\n\nText with a [link](/hampers).",
    publishedAt: "2026-11-10T09:00:00.000Z",
    everPublished: true,
    contentUpdatedAt: null,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-12T09:00:00.000Z",
    ...overrides,
  };
}

describe("postMetadata", () => {
  it("uses the headline plus the site name when no search title is set, and the search title exactly when one is", () => {
    expect(postMetadata(makePost()).title).toEqual({
      absolute: "How far ahead should you order branded gifts? · De-Sign Plus",
    });
    expect(postMetadata(makePost({ seoTitle: "Gift lead times" })).title).toEqual({ absolute: "Gift lead times" });
  });

  it("points the canonical at the post, or at the original when it ran elsewhere first", () => {
    expect(postMetadata(makePost()).alternates?.canonical).toBe(`${ORIGIN}/blog/branded-gift-lead-times`);
    expect(postMetadata(makePost({ canonicalUrl: "https://medium.com/x" })).alternates?.canonical).toBe("https://medium.com/x");
  });

  it("is indexable with large previews by default; noindex stays out of search but follows links", () => {
    expect(postMetadata(makePost()).robots).toMatchObject({ index: true, googleBot: { "max-image-preview": "large" } });
    expect(postMetadata(makePost({ noindex: true })).robots).toMatchObject({ index: false, follow: true });
  });

  it("shares the generated card, versioned by the last save, unless a social image is set", () => {
    const og = postMetadata(makePost()).openGraph as { images: { url: string }[] };
    expect(og.images[0].url).toBe(cardUrl(makePost()));
    expect(og.images[0].url).toMatch(/\/blog\/branded-gift-lead-times\/card\?v=[a-z0-9]+$/);
    const own = postMetadata(makePost({ ogImageUrl: "https://example.com/og.png" })).openGraph as { images: { url: string }[] };
    expect(own.images[0].url).toBe("https://example.com/og.png");
  });

  it("links the Markdown copy and the feed", () => {
    const types = postMetadata(makePost()).alternates?.types as Record<string, unknown>;
    expect(types["text/markdown"]).toBe(`${ORIGIN}/blog/branded-gift-lead-times.md`);
    expect(types["application/rss+xml"]).toEqual([{ url: `${ORIGIN}/blog/rss.xml`, title: "The De-Sign Plus blog" }]);
  });
});

describe("postJsonLd", () => {
  const graphOf = (post: Post) =>
    (postJsonLd(post, renderMarkdown(post.bodyMd)) as { "@graph": Record<string, unknown>[] })["@graph"];
  const node = (post: Post, type: string) => graphOf(post).find((n) => n["@type"] === type);

  it("carries dates, author and publisher, falling back to the organisation as author", () => {
    const article = node(makePost(), "BlogPosting")!;
    expect(article.datePublished).toBe("2026-11-10T09:00:00.000Z");
    expect(article.dateModified).toBe("2026-11-10T09:00:00.000Z");
    expect(article.author).toEqual({ "@id": `${ORIGIN}/#organization` });
    expect(article.publisher).toEqual({ "@id": `${ORIGIN}/#organization` });
    const named = node(makePost({ authorName: "Ada", authorRole: "Curator" }), "BlogPosting")!;
    expect(named.author).toMatchObject({ "@type": "Person", name: "Ada", jobTitle: "Curator" });
  });

  it("uses the substantive-update date as dateModified", () => {
    const article = node(makePost({ contentUpdatedAt: "2026-12-01T00:00:00.000Z" }), "BlogPosting")!;
    expect(article.dateModified).toBe("2026-12-01T00:00:00.000Z");
  });

  it("adds FAQPage and HowTo only when the post has them", () => {
    expect(node(makePost(), "FAQPage")).toBeUndefined();
    expect(node(makePost(), "HowTo")).toBeUndefined();
    const full = makePost({ faq: [{ q: "When?", a: "Early." }], steps: [{ name: "Choose", text: "Pick." }] });
    expect(node(full, "FAQPage")).toBeDefined();
    expect((node(full, "HowTo")!.step as { url: string }[])[0].url).toBe(`${ORIGIN}/blog/branded-gift-lead-times#step-1`);
  });

  it("carries the short answer, sources and topics for answer and generative engines", () => {
    const article = node(
      makePost({
        answer: "Four to six weeks.",
        takeaways: ["One"],
        about: ["Corporate gift"],
        sources: [{ title: "Report", url: "https://example.com/r", publisher: "Example" }],
      }),
      "BlogPosting"
    )!;
    expect(article.abstract).toBe("Four to six weeks.");
    expect(article.speakable).toEqual({ "@type": "SpeakableSpecification", cssSelector: ["#short-answer", "#key-takeaways"] });
    expect(article.about).toEqual([{ "@type": "Thing", name: "Corporate gift" }]);
    expect(article.citation).toEqual([
      { "@type": "CreativeWork", name: "Report", url: "https://example.com/r", publisher: { "@type": "Organization", name: "Example" } },
    ]);
  });

  it("leaves missing values out rather than writing them empty", () => {
    const article = node(makePost(), "BlogPosting")!;
    for (const key of ["abstract", "articleSection", "keywords", "about", "citation", "speakable"]) {
      expect(article).not.toHaveProperty(key);
    }
  });

  it("lists the index's posts in order", () => {
    const graph = (indexJsonLd([
      { slug: "a", title: "A", publishedAt: "2026-11-02T00:00:00Z" },
      { slug: "b", title: "B", publishedAt: "2026-11-01T00:00:00Z" },
    ]) as { "@graph": Record<string, unknown>[] })["@graph"];
    const list = graph.find((n) => n["@type"] === "ItemList")!;
    expect((list.itemListElement as { name: string }[]).map((i) => i.name)).toEqual(["A", "B"]);
  });

  it("escapes <, so a title cannot close the script tag", () => {
    expect(jsonLdScript({ title: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("auditPost", () => {
  const audit = (fields: Partial<PostFields>) => {
    const post = { ...emptyPost(), title: "T", slug: "t", ...fields };
    return Object.fromEntries(auditPost(post, renderMarkdown(post.bodyMd)).map((c) => [c.id, c]));
  };

  it("passes a post set up to be found and quoted", () => {
    const words = Array.from({ length: 600 }, () => "word").join(" ");
    const checks = audit({
      title: "Branded gift lead times",
      slug: "branded-gift-lead-times",
      seoTitle: "Branded gift lead times for Nigerian businesses",
      metaDescription: "How long branded gift orders take in Nigeria, from sourcing and branding to delivery, and how to plan back from the date.",
      focusKeyword: "branded gift",
      bodyMd: `Every branded gift order starts with a date.\n\n## Branded gift timing\n\n${words} [hampers](/hampers)\n\n![A box](https://example.com/b.jpg)`,
      answer: Array.from({ length: 45 }, () => "word").join(" "),
      takeaways: ["One", "Two", "Three"],
      faq: [{ q: "A?", a: "B." }, { q: "C?", a: "D." }],
      sources: [{ title: "S", url: "https://example.com", publisher: "" }],
      authorName: "Ada",
    });
    const failing = Object.values(checks).filter((c) => !c.pass);
    expect(failing).toEqual([]);
    expect(Object.keys(checks)).toHaveLength(18);
  });

  it("flags a body h1, a skipped heading level and a missing image description", () => {
    const checks = audit({ bodyMd: "# Again\n\n## Two\n\n#### Four\n\n![](https://example.com/a.png)" });
    expect(checks["no-h1"].pass).toBe(false);
    expect(checks["heading-order"].pass).toBe(false);
    expect(checks["image-alt"].detail).toBe("1 missing a description");
    expect(audit({ coverUrl: "https://example.com/c.jpg" })["image-alt"].pass).toBe(false);
  });

  it("asks for a keyword on every keyword check when none is set", () => {
    const checks = audit({ bodyMd: "Text." });
    for (const id of ["keyword-title", "keyword-description", "keyword-slug", "keyword-first-paragraph", "keyword-heading"]) {
      expect(checks[id]).toMatchObject({ pass: false, detail: "Set a focus keyword first." });
    }
  });

  it("matches the keyword in the address by its slug form", () => {
    expect(audit({ focusKeyword: "Staff's Gifts & Hampers", slug: "best-staffs-gifts-and-hampers" })["keyword-slug"].pass).toBe(true);
  });
});

describe("machine-readable copies", () => {
  it("writes the Markdown copy with its answer, steps, questions and sources", () => {
    const md = postAsMarkdown(
      makePost({
        authorName: "Ada",
        authorRole: "Curator",
        answer: "Four weeks.",
        steps: [{ name: "Choose", text: "Pick." }],
        faq: [{ q: "When?", a: "Early." }],
        sources: [{ title: "Report", url: "https://example.com/r", publisher: "Example" }],
      })
    );
    expect(md).toContain("# How far ahead should you order branded gifts?\n\n> Work back");
    expect(md).toContain("Author: Ada, Curator\nPublished: 2026-11-10\nSource: https://www.de-signplus.com/blog/branded-gift-lead-times");
    expect(md).toContain("## Short answer\nFour weeks.");
    expect(md).toContain("1. **Choose**: Pick.");
    expect(md).toContain("### When?\nEarly.");
    expect(md).toContain("1. [Report](https://example.com/r), Example");
  });

  it("builds a full-text feed with absolute links and a safe CDATA section", () => {
    const rss = buildRss([makePost({ answer: "Soon & <early>", bodyMd: "See [hampers](/hampers). Code: `]]>`" })]);
    expect(rss).toContain(`<link>${ORIGIN}/blog/branded-gift-lead-times</link>`);
    expect(rss).toContain(`href="${ORIGIN}/hampers"`);
    expect(rss).toContain("<p><strong>In short:</strong> Soon &amp; &lt;early&gt;</p>");
    // The only ]]> is the one that closes the section.
    expect(rss.split("]]>")).toHaveLength(2);
    expect(rss.match(/<item>/g)).toHaveLength(1);
  });

  it("lists posts for llms.txt, linked to their Markdown copies", () => {
    expect(llmsBlogSection([{ slug: "a", title: "A", metaDescription: "", excerpt: "Ex." }])).toContain(
      `- [A](${ORIGIN}/blog/a.md): Ex.`
    );
  });
});

describe("toolbar formats", () => {
  it("wraps a selection in bold, or inserts a placeholder and selects it", () => {
    expect(applyFormat("a word b", { start: 2, end: 6 }, "bold")).toEqual({ value: "a **word** b", selection: { start: 4, end: 8 } });
    expect(applyFormat("", { start: 0, end: 0 }, "italic")).toEqual({ value: "_italic text_", selection: { start: 1, end: 12 } });
  });

  it("selects the https:// of a new link", () => {
    expect(applyFormat("go", { start: 0, end: 2 }, "link")).toEqual({ value: "[go](https://)", selection: { start: 5, end: 13 } });
  });

  it("prefixes every selected line, replacing other prefixes, and removes a marker every line has", () => {
    expect(applyFormat("one\ntwo", { start: 0, end: 7 }, "numbered").value).toBe("1. one\n2. two");
    expect(applyFormat("- one\n- two", { start: 0, end: 11 }, "quote").value).toBe("> one\n> two");
    expect(applyFormat("## one", { start: 3, end: 3 }, "h2").value).toBe("one");
  });

  it("puts an uploaded image on its own line with the alt text selected", () => {
    const edit = insertImage("Text", 4, "https://x/a.png");
    expect(edit.value).toBe("Text\n\n![Describe the image](https://x/a.png)\n");
    expect(edit.value.slice(edit.selection.start, edit.selection.end)).toBe("Describe the image");
  });
});
