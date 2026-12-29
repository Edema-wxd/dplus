import { NextResponse, type NextRequest } from "next/server";
import { BLOG_PATH } from "@/lib/blog/config";
import { postAsMarkdown } from "@/lib/blog/feeds";
import { getPublicPost, resolvePublicSlug } from "@/lib/blog/posts";
import { SLUG_PATTERN } from "@/lib/blog/schema";
import { canonicalUrl } from "@/lib/blog/seo";

export const dynamic = "force-dynamic";

/** The post as clean Markdown, served at `/blog/<slug>.md` through a rewrite. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const notFound = () => new NextResponse("Not found\n", { status: 404, headers: { "Content-Type": "text/plain" } });
  if (!SLUG_PATTERN.test(slug)) return notFound();

  try {
    const status = await resolvePublicSlug(slug);
    if (status.kind === "missing") return notFound();
    if (status.kind === "moved") {
      return NextResponse.redirect(new URL(`${BLOG_PATH}/${status.slug}.md`, request.url), 308);
    }
    const post = await getPublicPost(slug);
    if (!post) return notFound();

    return new NextResponse(postAsMarkdown(post), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        // The copy must never compete with the page in search.
        "X-Robots-Tag": "noindex",
        Link: `<${canonicalUrl(post)}>; rel="canonical"`,
        "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("[blog] markdown copy failed:", error);
    return new NextResponse("The post could not be loaded just now.\n", {
      status: 503,
      headers: { "Content-Type": "text/plain", "Retry-After": "60" },
    });
  }
}
