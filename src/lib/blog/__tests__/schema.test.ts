/**
 * @jest-environment node
 */
import { emptyPost, firstPostIssue, isPublic, postFieldsSchema, postSchema, postState, slugify } from "../schema";

const minimal = () => ({ ...emptyPost(), title: "Gift guide", slug: "gift-guide" });

describe("slugify", () => {
  it("makes a lower-case hyphenated address", () => {
    expect(slugify("Corporate Gifts for 2027")).toBe("corporate-gifts-for-2027");
  });
  it("folds accents, says & as 'and' and drops apostrophes", () => {
    expect(slugify("Café & Crème: Staff's Favourites")).toBe("cafe-and-creme-staffs-favourites");
  });
  it("cuts at a word, never mid-word", () => {
    expect(slugify("branded merchandise ideas", 20)).toBe("branded-merchandise");
    expect(slugify("branded merchandise ideas", 12)).toBe("branded");
  });
});

describe("postFieldsSchema", () => {
  it("accepts a minimal post and lower-cases an address typed with capitals", () => {
    const result = postFieldsSchema.safeParse({ ...minimal(), slug: "Gift-Guide" });
    expect(result.success).toBe(true);
    expect(result.success && result.data.slug).toBe("gift-guide");
  });

  it("takes only https addresses for links and images", () => {
    expect(postFieldsSchema.safeParse({ ...minimal(), coverUrl: "http://example.com/a.jpg" }).success).toBe(false);
    expect(postFieldsSchema.safeParse({ ...minimal(), authorUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(postFieldsSchema.safeParse({ ...minimal(), coverUrl: "https://example.com/a.jpg" }).success).toBe(true);
  });

  it("needs a description for a cover image to publish", () => {
    const result = postSchema.safeParse({ ...minimal(), coverUrl: "https://example.com/a.jpg" });
    expect(result.success).toBe(false);
    expect(!result.success && firstPostIssue(result.error)).toBe(
      "Cover description: Describe the cover image for people who cannot see it."
    );
  });

  it("drops blank FAQ rows and repeated tags, and lower-cases tags", () => {
    const result = postFieldsSchema.parse({
      ...minimal(),
      faq: [{ q: "", a: " " }, { q: "Lead time?", a: "Four weeks." }],
      tags: ["Hampers", "hampers", " ", "Branding"],
    });
    expect(result.faq).toEqual([{ q: "Lead time?", a: "Four weeks." }]);
    expect(result.tags).toEqual(["hampers", "branding"]);
  });

  it("names the field and row of the first problem", () => {
    const result = postFieldsSchema.safeParse({
      ...minimal(),
      faq: [{ q: "One?", a: "Yes." }, { q: "Two?", a: "" }],
    });
    expect(!result.success && firstPostIssue(result.error)).toBe("Questions 2: Each question needs an answer.");
    const long = postFieldsSchema.safeParse({ ...minimal(), seoTitle: "x".repeat(71) });
    expect(!long.success && firstPostIssue(long.error)).toBe("Search title: Keep it under 70 characters.");
  });

  it("caps the number of takeaways", () => {
    const result = postFieldsSchema.safeParse({ ...minimal(), takeaways: Array.from({ length: 8 }, (_, i) => `Point ${i}`) });
    expect(result.success).toBe(false);
  });
});

describe("publishing state", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  it("never makes a draft public, whatever its date", () => {
    expect(isPublic({ status: "draft", publishedAt: "2026-01-01T00:00:00Z" }, now)).toBe(false);
    expect(postState({ status: "draft", publishedAt: "2026-01-01T00:00:00Z" }, now)).toBe("draft");
  });
  it("schedules a published post with a future date", () => {
    expect(postState({ status: "published", publishedAt: "2026-12-16T00:00:00Z" }, now)).toBe("scheduled");
  });
  it("makes a published post public once its date has passed", () => {
    expect(postState({ status: "published", publishedAt: "2026-12-15T11:59:00Z" }, now)).toBe("published");
  });
});
