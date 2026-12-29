/* eslint-disable @next/next/no-img-element -- next/image does not apply inside ImageResponse */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { SITE_HOST, SITE_NAME } from "@/lib/blog/config";
import { getPublicPost } from "@/lib/blog/posts";
import { SLUG_PATTERN } from "@/lib/blog/schema";

export const dynamic = "force-dynamic";

// Read from public/, which is deployed with the build (src/ is not).
const assets = Promise.all([
  readFile(path.join(process.cwd(), "public/fonts/sarlotte-regular.otf")).catch(() => null),
  readFile(path.join(process.cwd(), "public/logo-b.svg"), "utf8").catch(() => null),
]);

const PAPER = "#FBFAF6";
const INK = "#1a1a1a";
const CHALK = "#f6f5f0";
const CHALK_SOFT = "#bdbbb4";
const ACCENT = "#f0c04a";

/** Shorter titles set larger. */
function titleSize(title: string): number {
  if (title.length <= 36) return 76;
  if (title.length <= 60) return 64;
  if (title.length <= 85) return 54;
  return 46;
}

/**
 * The 1200×630 card shared when a post has no social image of its own: the
 * brand mark on paper at the left, the post on ink at the right. A route
 * rather than the opengraph-image convention, so a post's own image wins.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const post = SLUG_PATTERN.test(slug) ? await getPublicPost(slug).catch(() => null) : null;
  if (!post) return new Response("Not found", { status: 404 });

  const [font, logo] = await assets;
  const logoSrc = logo ? `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}` : null;
  const display = font ? "Sarlotte" : "sans-serif";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", fontFamily: "sans-serif" }}>
        <div
          style={{
            width: 400,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: PAPER,
            gap: 28,
          }}
        >
          {logoSrc ? (
            <img src={logoSrc} width={260} height={138} alt="" />
          ) : (
            <div style={{ fontSize: 44, color: INK, fontFamily: display }}>{SITE_NAME}</div>
          )}
          <div style={{ fontSize: 22, color: "#55585b", letterSpacing: "0.02em" }}>{`${SITE_HOST}/blog`}</div>
        </div>

        <div
          style={{
            flex: 1,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: INK,
            padding: "64px 72px",
          }}
        >
          <div style={{ display: "flex", fontSize: 26, color: ACCENT, letterSpacing: "0.02em" }}>
            {post.category || "Blog"}
          </div>
          <div
            style={{
              display: "flex",
              fontFamily: display,
              fontSize: titleSize(post.title),
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: CHALK,
            }}
          >
            {post.title}
          </div>
          <div style={{ display: "flex", fontSize: 24, color: CHALK_SOFT }}>
            {post.authorName ? `${post.authorName}, ${SITE_NAME}` : SITE_NAME}
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: font ? [{ name: "Sarlotte", data: font, weight: 400, style: "normal" }] : undefined,
      // Safe to cache: the URL carries ?v=, which changes with every save.
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
    }
  );
}
