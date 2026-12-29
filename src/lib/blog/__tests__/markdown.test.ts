/**
 * @jest-environment node
 */
import { plainText, renderMarkdown } from "../markdown";

describe("renderMarkdown", () => {
  it("escapes raw HTML instead of rendering it", () => {
    const { html } = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
  });

  it("drops javascript: and data: links, leaving the text", () => {
    const { html } = renderMarkdown("[click](javascript:alert(1)) and [data](data:text/html;base64,xx)");
    expect(html).not.toContain("href=");
    expect(html).toContain("[click](javascript:alert(1))");
  });

  it("keeps http(s), mailto:, tel:, site-relative and anchor links", () => {
    const { html } = renderMarkdown(
      "[a](https://example.com) [b](mailto:x@example.com) [c](tel:+2341) [d](/hampers) [e](#top)"
    );
    for (const href of ["https://example.com", "mailto:x@example.com", "tel:+2341", "/hampers", "#top"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("refuses protocol-relative links", () => {
    expect(renderMarkdown("[x](//evil.example)").html).not.toContain("href=");
  });

  it("renders only https images; anything else becomes its alt text", () => {
    const { html, images } = renderMarkdown("![ok](https://cdn.example/a.png) ![nope](http://cdn.example/b.png)");
    expect(html).toContain('<img src="https://cdn.example/a.png" alt="ok" loading="lazy" decoding="async">');
    expect(html).not.toContain("http://cdn.example");
    expect(html).toContain("nope");
    expect(images).toEqual([{ src: "https://cdn.example/a.png", alt: "ok" }]);
  });

  it("gives h2 and h3 unique ids and builds the contents", () => {
    const { html, toc } = renderMarkdown("## Gift ideas\n\n### Pens\n\n## Gift ideas");
    expect(html).toContain('<h2 id="gift-ideas">');
    expect(html).toContain('<h2 id="gift-ideas-2">');
    expect(toc).toEqual([
      { level: 2, id: "gift-ideas", text: "Gift ideas" },
      { level: 3, id: "pens", text: "Pens" },
      { level: 2, id: "gift-ideas-2", text: "Gift ideas" },
    ]);
  });

  it("reads heading text through emphasis, code and links", () => {
    const { toc } = renderMarkdown("## The **best** `pen` for [gifts](/hampers)");
    expect(toc[0].text).toBe("The best pen for gifts");
  });

  it("records every heading level, including an h1", () => {
    const { headings } = renderMarkdown("# One\n\n## Two\n\n#### Four");
    expect(headings.map((h) => h.level)).toEqual([1, 2, 4]);
  });

  it("marks external links noopener and counts internal ones", () => {
    const { html, links } = renderMarkdown("[ext](https://example.com) [int](/hampers) [own](https://www.de-signplus.com/x)");
    expect(html).toContain('<a href="https://example.com" rel="noopener">');
    expect(html).toContain('<a href="/hampers">');
    expect(links.filter((l) => l.internal)).toHaveLength(2);
  });

  it("turns a lone image into a figure, with its title as the caption", () => {
    const { html } = renderMarkdown('![A hamper](https://cdn.example/h.jpg "Our Christmas hamper")');
    expect(html).toContain("<figure>");
    expect(html).toContain("<figcaption>Our Christmas hamper</figcaption>");
  });

  it("wraps tables so wide ones scroll", () => {
    expect(renderMarkdown("| a | b |\n| - | - |\n| 1 | 2 |").html).toContain('<div class="post-table"><table>');
  });

  it("finds the first paragraph, joining wrapped lines with a space", () => {
    const { firstParagraph } = renderMarkdown("## Heading\n\nFirst line\nsecond line.\n\nLater.");
    expect(firstParagraph).toBe("First line second line.");
  });

  it("counts words and reading time, never under a minute", () => {
    expect(renderMarkdown("Three short words").readingMinutes).toBe(1);
    const long = renderMarkdown(Array.from({ length: 690 }, () => "word").join(" "));
    expect(long.words).toBe(690);
    expect(long.readingMinutes).toBe(3);
  });
});

describe("plainText", () => {
  it("strips the Markdown and trims at a word", () => {
    expect(plainText("## Title\n\nSome **bold** text here")).toBe("Title Some bold text here");
    expect(plainText("one two three four", 12)).toBe("one two…");
  });
});
