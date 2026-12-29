import { buildRss } from "@/lib/blog/feeds";
import { getPublicPost, listPublicPosts } from "@/lib/blog/posts";
import type { Post } from "@/lib/blog/schema";

export const dynamic = "force-dynamic";

const FEED_SIZE = 20;

/** RSS 2.0 with full content. A failed read gives a valid, empty feed. */
export async function GET() {
  let posts: Post[] = [];
  try {
    const latest = await listPublicPosts(FEED_SIZE);
    posts = (await Promise.all(latest.map((p) => getPublicPost(p.slug)))).filter((p): p is Post => p !== null);
  } catch (error) {
    console.error("[blog] feed read failed:", error);
  }

  return new Response(buildRss(posts), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
    },
  });
}
