/**
 * @jest-environment node
 */
import { MAX_FILE_BYTES, parsePostFile, POST_TEMPLATE, postToMarkdown } from "../frontmatter";
import { emptyPost, postSchema, type PostFields } from "../schema";

const ok = (source: string) => {
  const result = parsePostFile(source);
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe("parsePostFile", () => {
  it("reads this blog's own keys", () => {
    const r = ok(`---
title: Hamper guide
slug: hamper-guide
summary: How to choose.
seo_title: Choosing a corporate hamper
description: A guide to hampers.
focus_keyword: corporate hamper
keywords: [hampers, gifts]
category: Hampers
tags: [hampers, christmas]
author:
  name: Ada
  role: Curator
  url: https://example.com/ada
date: 2026-11-10
answer: Pick by recipient.
takeaways:
  - One
faq:
  - q: When?
    a: Early.
steps:
  - name: Choose
    text: Pick one.
sources:
  - title: Report
    url: https://example.com/r
    publisher: Example
about: [Gift basket]
---

Body text.
`);
    expect(r.fields).toMatchObject({
      title: "Hamper guide",
      slug: "hamper-guide",
      excerpt: "How to choose.",
      seoTitle: "Choosing a corporate hamper",
      metaDescription: "A guide to hampers.",
      focusKeyword: "corporate hamper",
      keywords: ["hampers", "gifts"],
      category: "Hampers",
      tags: ["hampers", "christmas"],
      authorName: "Ada",
      authorRole: "Curator",
      authorUrl: "https://example.com/ada",
      answer: "Pick by recipient.",
      takeaways: ["One"],
      faq: [{ q: "When?", a: "Early." }],
      steps: [{ name: "Choose", text: "Pick one." }],
      sources: [{ title: "Report", url: "https://example.com/r", publisher: "Example" }],
      about: ["Gift basket"],
      bodyMd: "Body text.\n",
    });
    expect(r.publishedAt).toBe("2026-11-10T00:00:00.000Z");
    expect(r.warnings).toEqual([]);
  });

  it("maps other site generators' keys", () => {
    const r = ok(`---
title: X
slug: /blog/Hamper-Ideas/
permalink: /blog/x/
meta_title: Meta
tldr: Short.
featured_image: { src: "https://example.com/c.jpg", alt: "A box" }
key_takeaways: one, two
categories: [Guides, Other]
references:
  - https://www.example.org/page
howto:
  - Just do it
pubDate: 2026-01-02
layout: post
draft: true
---
`);
    expect(r.fields).toMatchObject({
      slug: "hamper-ideas",
      seoTitle: "Meta",
      answer: "Short.",
      coverUrl: "https://example.com/c.jpg",
      coverAlt: "A box",
      takeaways: ["one", "two"],
      category: "Guides",
      sources: [{ title: "example.org", url: "https://www.example.org/page", publisher: "" }],
      steps: [{ name: "Step 1", text: "Just do it" }],
    });
    expect(r.publishedAt).toBe("2026-01-02T00:00:00.000Z");
    // permalink is not one of ours; layout and draft are ignored on purpose.
    expect(r.warnings).toEqual(["Not used: permalink."]);
  });

  it("reports the fields filled, in the editor's labels and order", () => {
    const r = ok("---\ntags: [a]\ntitle: T\ndescription: D\n---\nBody");
    expect(r.filled).toEqual(["Title", "Summary", "Body", "Search description", "Tags"]);
  });

  it("imports a file with no frontmatter as the body, its leading # heading as the title", () => {
    const r = ok("# Gifts that last\n\nFirst paragraph.");
    expect(r.fields.title).toBe("Gifts that last");
    expect(r.fields.bodyMd).toBe("First paragraph.\n");
  });

  it("keeps a # heading in the body when the frontmatter names a different title", () => {
    const r = ok("---\ntitle: Something else\n---\n# Gifts that last\n\nText.");
    expect(r.fields.bodyMd).toBe("# Gifts that last\n\nText.\n");
    const same = ok("---\ntitle: Gifts that last\n---\n# Gifts that last\n\nText.");
    expect(same.fields.bodyMd).toBe("Text.\n");
  });

  it("reports the line of bad YAML", () => {
    const r = parsePostFile("---\ntitle: ok\nslug: ok\ntags: [unclosed\n---\nBody");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^The frontmatter on line \d+ is not valid YAML/);
  });

  it("never treats ---js as frontmatter", () => {
    const r = ok("---js\n{ title: require('fs') }\n---\nBody");
    expect(r.fields.title).toBeUndefined();
    expect(r.fields.bodyMd).toContain("---js");
  });

  it("does not end the block at a --- inside a value", () => {
    const r = ok("---\ntitle: Before --- after\nsummary: x\n---\nBody");
    expect(r.fields.title).toBe("Before --- after");
    expect(r.fields.excerpt).toBe("x");
  });

  it("refuses files over the size cap", () => {
    const r = parsePostFile("a".repeat(MAX_FILE_BYTES + 1));
    expect(r.ok).toBe(false);
  });

  it("refuses frontmatter that is not a mapping", () => {
    const r = parsePostFile("---\n- a\n- b\n---\nBody");
    expect(!r.ok && r.error).toBe("The frontmatter must be a list of `key: value` lines.");
  });

  it("warns about an unreadable date rather than guessing", () => {
    const r = ok("---\ntitle: T\ndate: next tuesday\n---\n");
    expect(r.publishedAt).toBeNull();
    expect(r.warnings[0]).toMatch(/^date could not be read as a date/);
  });

  it("strips a byte-order mark", () => {
    const r = ok("﻿---\ntitle: T\n---\nBody");
    expect(r.fields.title).toBe("T");
  });

  it("fills the summary from a description when there is no summary", () => {
    const r = ok("---\ntitle: T\ndescription: Both.\n---\n");
    expect(r.fields.excerpt).toBe("Both.");
    expect(r.fields.metaDescription).toBe("Both.");
  });
});

describe("postToMarkdown", () => {
  const post: PostFields = {
    ...emptyPost(),
    title: "Hamper guide",
    slug: "hamper-guide",
    excerpt: "How to choose: a guide.",
    bodyMd: "## Start\n\nText with a [link](/hampers).\n",
    seoTitle: "Choosing a hamper",
    metaDescription: "A guide.",
    focusKeyword: "hamper",
    keywords: ["hampers"],
    category: "Hampers",
    tags: ["hampers"],
    authorName: "Ada",
    authorUrl: "https://example.com/ada",
    coverUrl: "https://example.com/c.jpg",
    coverAlt: "A box",
    noindex: true,
    answer: "Pick by recipient.",
    takeaways: ["One", "Two"],
    faq: [{ q: "When?", a: "Early." }],
    steps: [{ name: "Choose", text: "Pick one." }],
    sources: [
      { title: "Report", url: "https://example.com/r", publisher: "" },
      { title: "Other", url: "https://example.com/o", publisher: "Pub" },
    ],
    about: ["Gift basket"],
  };

  it("round-trips: reading the file back gives the same post", () => {
    const file = postToMarkdown({ ...post, publishedAt: "2026-11-10T09:30:00.000Z", contentUpdatedAt: null });
    const r = ok(file);
    expect({ ...emptyPost(), ...r.fields }).toEqual(post);
    expect(r.publishedAt).toBe("2026-11-10T09:30:00.000Z");
  });

  it("leaves empty fields out", () => {
    const file = postToMarkdown({ ...emptyPost(), title: "T", slug: "t", bodyMd: "Hi" });
    expect(file).toBe("---\ntitle: T\nslug: t\n---\n\nHi\n");
  });

  it("writes a source with no publisher as title and url only", () => {
    expect(postToMarkdown(post)).toContain("  - title: Report\n    url: https://example.com/r\n  - title: Other");
  });
});

describe("POST_TEMPLATE", () => {
  it("parses and validates as a post", () => {
    const r = ok(POST_TEMPLATE);
    expect(r.warnings).toEqual([]);
    const result = postSchema.safeParse({ ...emptyPost(), ...r.fields });
    expect(result.success).toBe(true);
  });
});
