import type { Metadata } from "next";
import Link from "next/link";
import "@/components/blog/blog.css";
import { BLOG_PATH, EMPTY_STATE, INDEX_HEADLINE, INDEX_LEDE } from "@/lib/blog/config";
import { boardDate } from "@/lib/blog/dates";
import { listPublicPosts, type PostSummary } from "@/lib/blog/posts";
import { indexJsonLd, indexMetadata, jsonLdScript, RSS_URL } from "@/lib/blog/seo";

// Read per request (from the shared cache), never at build time, so a
// scheduled post appears the minute its date comes.
export const dynamic = "force-dynamic";

export const metadata: Metadata = indexMetadata();

async function load(): Promise<PostSummary[] | null> {
  try {
    return await listPublicPosts();
  } catch (error) {
    console.error("[blog] index read failed:", error);
    return null;
  }
}

export default async function BlogIndexPage() {
  const posts = await load();
  const now = new Date();

  return (
    <div className="blog-ink min-h-[70vh]">
      {posts && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(indexJsonLd(posts)) }}
        />
      )}

      <div className="blog-frame pb-20 pt-12 lg:pb-28 lg:pt-20">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display max-w-[16ch] text-balance text-[clamp(2.75rem,7vw,5.25rem)] leading-[0.94] tracking-[-0.02em]">
              {INDEX_HEADLINE}
            </h1>
            <p className="mt-6 max-w-[46ch] text-[17px] leading-[1.6] text-[var(--chalk-soft)]">{INDEX_LEDE}</p>
          </div>
          <a
            href={RSS_URL}
            className="shrink-0 text-[15px] text-[var(--chalk-soft)] underline decoration-1 underline-offset-[0.2em] hover:text-[var(--chalk)]"
          >
            Follow with RSS
          </a>
        </header>

        <div className="mt-12 bg-[var(--board)] lg:mt-16">
          {posts === null ? (
            <div className="px-5 py-16 sm:px-8">
              <p className="font-display text-[1.6rem]">The posts could not be loaded just now.</p>
              <p className="mt-2 text-[var(--chalk-soft)]">Reload the page in a minute.</p>
            </div>
          ) : posts.length === 0 ? (
            <div className="px-5 py-16 sm:px-8">
              <p className="font-display text-[1.6rem]">{EMPTY_STATE.title}</p>
              <p className="mt-2 text-[var(--chalk-soft)]">
                The first guide is on its way. In the meantime,{" "}
                <Link href={EMPTY_STATE.link.href} className="text-[var(--chalk)] underline decoration-1 underline-offset-[0.2em]">
                  {EMPTY_STATE.link.label}
                </Link>
                .
              </p>
            </div>
          ) : (
            <>
              <div
                aria-hidden="true"
                className="hidden grid-cols-[6.5rem_1fr_9rem_4.5rem] gap-x-6 border-b border-[var(--board-rule)] px-8 py-3 text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--chalk-muted)] sm:grid"
              >
                <span>Posted</span>
                <span>Article</span>
                <span>Section</span>
                <span className="text-right">Read</span>
              </div>
              <ol>
                {posts.map((post, i) => {
                  const date = boardDate(post.publishedAt!, now);
                  return (
                    <li key={post.id} className="border-b border-[var(--board-rule)] last:border-b-0">
                      <Link
                        href={`${BLOG_PATH}/${post.slug}`}
                        className="blog-row grid grid-cols-[5.25rem_1fr] gap-x-4 px-5 py-6 sm:grid-cols-[6.5rem_1fr_9rem_4.5rem] sm:gap-x-6 sm:px-8"
                      >
                        <time
                          dateTime={post.publishedAt!}
                          className={`tabular block pt-1 text-[14px] font-medium tracking-[0.06em] text-[var(--chalk-soft)] ${i < 8 ? "blog-stamp" : ""}`}
                          style={i < 8 ? ({ "--row": i } as React.CSSProperties) : undefined}
                        >
                          {date.day} {date.month}
                          {date.year && <span className="block text-[var(--chalk-muted)]">{date.year}</span>}
                        </time>
                        <span className="min-w-0">
                          <span className="blog-row-title font-display block text-[1.65rem] leading-[1.12] tracking-[-0.01em]">
                            {post.title}
                          </span>
                          {post.excerpt && (
                            <span className="mt-2 block max-w-[62ch] text-[15px] leading-[1.55] text-[var(--chalk-muted)]">
                              {post.excerpt}
                            </span>
                          )}
                          <span className="tabular mt-3 block text-[13px] text-[var(--chalk-muted)] sm:hidden">
                            {[post.category, `${post.readingMinutes} min`].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="hidden pt-1 text-[15px] text-[var(--chalk-soft)] sm:block">{post.category}</span>
                        <span className="tabular hidden pt-1 text-right text-[15px] text-[var(--chalk-soft)] sm:block">
                          {post.readingMinutes} min
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
