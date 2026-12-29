/* eslint-disable @next/next/no-img-element -- images from other hosts are plain <img>; our own uploads go through next/image */
import Image from "next/image";
import Link from "next/link";
import "./blog.css";
import { BLOG_PATH, CLOSING_CTA, SITE_NAME } from "@/lib/blog/config";
import { longDate } from "@/lib/blog/dates";
import type { RenderedPost, TocItem } from "@/lib/blog/markdown";
import type { PostSummary } from "@/lib/blog/posts";
import type { Post } from "@/lib/blog/schema";
import { shownUpdate } from "@/lib/blog/seo";
import { UPLOADS_URL } from "@/lib/upload-slots";

type Props = {
  post: Post;
  rendered: RenderedPost;
  related?: PostSummary[];
};

function Plus() {
  return (
    <svg className="plus size-4 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.25" fill="none" />
    </svg>
  );
}

function Contents({ items }: { items: TocItem[] }) {
  return (
    <ol className="space-y-2 text-[15px] leading-snug">
      {items.map((item) => (
        <li key={item.id} className={item.level === 3 ? "pl-4 text-[14px]" : undefined}>
          <a
            href={`#${item.id}`}
            className="text-[var(--paper-soft)] underline-offset-[0.2em] hover:text-[var(--paper-ink)] hover:underline"
          >
            {item.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

function Cover({ url, alt }: { url: string; alt: string }) {
  const ours = url.startsWith(`${UPLOADS_URL}/`);
  return (
    <figure className="mt-10">
      {ours ? (
        <Image
          src={url}
          alt={alt}
          width={1472}
          height={828}
          priority
          sizes="(min-width:1024px) 46rem, 100vw"
          className="block h-auto w-full"
        />
      ) : (
        <img src={url} alt={alt} fetchPriority="high" decoding="async" className="block h-auto w-full" />
      )}
    </figure>
  );
}

function SectionHeading({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-display scroll-mt-24 text-[1.6rem] leading-tight tracking-[-0.01em]">
      {children}
    </h2>
  );
}

/**
 * A post, in the order readers and answer engines want it: what it is, who
 * wrote it and when, the answer, the takeaways, the body, then the steps,
 * questions and sources. Used by the public page and the staff preview.
 */
export default function Article({ post, rendered, related = [] }: Props) {
  const updated = shownUpdate(post);
  const extraToc: TocItem[] = [
    ...(post.steps.length ? [{ level: 2 as const, id: "steps", text: "Step by step" }] : []),
    ...(post.faq.length ? [{ level: 2 as const, id: "faq", text: "Questions" }] : []),
    ...(post.sources.length ? [{ level: 2 as const, id: "sources", text: "Sources" }] : []),
  ];
  const toc = [...rendered.toc, ...extraToc];

  return (
    <>
      <article className="post-sheet">
        <div className="blog-frame pb-16 pt-10 lg:pb-24 lg:pt-16">
          <div className="lg:grid lg:grid-cols-[13rem_minmax(0,46rem)] lg:gap-x-14 xl:grid-cols-[15rem_minmax(0,46rem)] xl:gap-x-20">
            <nav
              aria-label="Breadcrumb"
              className="post-chrome text-[14px] text-[var(--paper-soft)] lg:col-start-1 lg:row-start-1 lg:pt-3"
            >
              <ol className="flex flex-wrap gap-x-2">
                <li>
                  <Link href={BLOG_PATH} className="underline-offset-[0.2em] hover:text-[var(--paper-ink)] hover:underline">
                    Blog
                  </Link>
                </li>
                {post.category && (
                  <li className="flex gap-x-2">
                    <span aria-hidden="true">/</span>
                    <span>{post.category}</span>
                  </li>
                )}
              </ol>
            </nav>

            <header className="mt-5 lg:col-start-2 lg:row-start-1 lg:mt-0">
              <h1 className="font-display max-w-[22ch] text-balance text-[clamp(2.4rem,5.4vw,4rem)] leading-[0.98] tracking-[-0.02em]">
                {post.title}
              </h1>
              {post.excerpt && (
                <p className="mt-5 max-w-[46ch] text-[19px] leading-[1.55] text-[var(--paper-soft)]">{post.excerpt}</p>
              )}

              <dl className="mt-9 grid grid-cols-2 border-y border-[var(--paper-rule)] text-[15px] sm:grid-cols-4">
                <div className="border-[var(--paper-rule)] py-3 pr-4">
                  <dt className="text-[13px] text-[var(--paper-soft)]">{post.authorName ? "Written by" : "Published by"}</dt>
                  <dd className="mt-1 font-medium">
                    {post.authorName ? (
                      post.authorUrl ? (
                        <a href={post.authorUrl} rel="author noopener" className="underline-offset-[0.2em] hover:underline">
                          {post.authorName}
                        </a>
                      ) : (
                        post.authorName
                      )
                    ) : (
                      SITE_NAME
                    )}
                    {post.authorRole && (
                      <span className="mt-0.5 block text-[13px] font-normal text-[var(--paper-soft)]">{post.authorRole}</span>
                    )}
                  </dd>
                </div>
                {post.publishedAt && (
                  <div className="py-3 pr-4">
                    <dt className="text-[13px] text-[var(--paper-soft)]">Published</dt>
                    <dd className="tabular mt-1 font-medium">
                      <time dateTime={post.publishedAt}>{longDate(post.publishedAt)}</time>
                    </dd>
                  </div>
                )}
                {updated && (
                  <div className="py-3 pr-4">
                    <dt className="text-[13px] text-[var(--paper-soft)]">Updated</dt>
                    <dd className="tabular mt-1 font-medium">
                      <time dateTime={updated}>{longDate(updated)}</time>
                    </dd>
                  </div>
                )}
                <div className="py-3 pr-4">
                  <dt className="text-[13px] text-[var(--paper-soft)]">Reading time</dt>
                  <dd className="tabular mt-1 font-medium">
                    {rendered.readingMinutes} {rendered.readingMinutes === 1 ? "minute" : "minutes"}
                  </dd>
                </div>
              </dl>

              {post.coverUrl && <Cover url={post.coverUrl} alt={post.coverAlt} />}
            </header>

            {toc.length > 0 && (
              <aside className="post-chrome hidden lg:col-start-1 lg:row-start-2 lg:block">
                <nav aria-label="On this page" className="sticky top-28 mt-14">
                  <p className="font-display mb-4 text-[17px]">On this page</p>
                  <Contents items={toc} />
                </nav>
              </aside>
            )}

            <div className="lg:col-start-2 lg:row-start-2">
              {toc.length > 0 && (
                <details className="toc-disclosure post-chrome mt-10 border-b border-[var(--paper-rule)] lg:hidden">
                  <summary className="flex items-center justify-between py-3">
                    <span className="font-display text-[17px]">On this page</span>
                    <Plus />
                  </summary>
                  <nav aria-label="On this page" className="pb-5">
                    <Contents items={toc} />
                  </nav>
                </details>
              )}

              {post.answer && (
                <section id="short-answer" aria-labelledby="short-answer-title" className="mt-12 border-t border-[var(--paper-ink)] pt-5">
                  <SectionHeading id="short-answer-title">In short</SectionHeading>
                  <p className="mt-3 max-w-[60ch] text-[19px] leading-[1.6]">{post.answer}</p>
                </section>
              )}

              {post.takeaways.length > 0 && (
                <section id="key-takeaways" aria-labelledby="key-takeaways-title" className="mt-12 border-t border-[var(--paper-ink)] pt-5">
                  <SectionHeading id="key-takeaways-title">Key takeaways</SectionHeading>
                  <ul className="mt-3">
                    {post.takeaways.map((t) => (
                      <li key={t} className="border-b border-[var(--paper-rule)] py-3 text-[17px] leading-[1.55] last:border-b-0">
                        {t}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="post-body mt-12" dangerouslySetInnerHTML={{ __html: rendered.html }} />

              {post.steps.length > 0 && (
                <section aria-labelledby="steps" className="mt-16 border-t border-[var(--paper-ink)] pt-5">
                  <SectionHeading id="steps">Step by step</SectionHeading>
                  <ol className="post-steps mt-3">
                    {post.steps.map((step, i) => (
                      <li
                        key={i}
                        id={`step-${i + 1}`}
                        className="grid grid-cols-[2.75rem_1fr] border-b border-[var(--paper-rule)] py-4 last:border-b-0"
                      >
                        <span className="font-display tabular text-[1.6rem] leading-none" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div>
                          <p className="text-[17px] font-semibold leading-snug">{step.name}</p>
                          <p className="mt-1 text-[16px] leading-[1.6] text-[var(--paper-soft)]">{step.text}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {post.faq.length > 0 && (
                <section id="faq" aria-labelledby="faq-title" className="mt-16 scroll-mt-24 border-t border-[var(--paper-ink)] pt-5">
                  <SectionHeading id="faq-title">Questions</SectionHeading>
                  <div className="mt-3">
                    {post.faq.map((f, i) => (
                      <details key={i} className="faq border-b border-[var(--paper-rule)] last:border-b-0">
                        <summary className="flex items-start justify-between gap-6 py-4 text-[17px] font-medium leading-snug">
                          <h3>{f.q}</h3>
                          <span className="mt-1">
                            <Plus />
                          </span>
                        </summary>
                        <p className="max-w-[62ch] pb-5 text-[16px] leading-[1.65] text-[var(--paper-soft)]">{f.a}</p>
                      </details>
                    ))}
                  </div>
                </section>
              )}

              {post.sources.length > 0 && (
                <section id="sources" aria-labelledby="sources-title" className="mt-16 scroll-mt-24 border-t border-[var(--paper-ink)] pt-5">
                  <SectionHeading id="sources-title">Sources</SectionHeading>
                  <ol className="mt-3">
                    {post.sources.map((s, i) => (
                      <li
                        key={i}
                        className="grid grid-cols-[2rem_1fr] border-b border-[var(--paper-rule)] py-3 text-[16px] leading-[1.5] last:border-b-0"
                      >
                        <span className="tabular text-[var(--paper-soft)]">{i + 1}</span>
                        <span>
                          <a
                            href={s.url}
                            rel="noopener"
                            className="text-[var(--pin-ink)] underline decoration-1 underline-offset-[0.2em]"
                          >
                            {s.title}
                          </a>
                          {s.publisher && <span className="text-[var(--paper-soft)]">, {s.publisher}</span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section aria-labelledby="keep-reading" className="post-chrome border-t border-[var(--paper-rule)]">
            <div className="blog-frame py-12 lg:grid lg:grid-cols-[13rem_minmax(0,46rem)] lg:gap-x-14 xl:grid-cols-[15rem_minmax(0,46rem)] xl:gap-x-20">
              <h2 id="keep-reading" className="font-display text-[1.6rem] leading-tight">
                Keep reading
              </h2>
              <ul className="mt-4 border-t border-[var(--paper-ink)] lg:mt-0">
                {related.map((p) => (
                  <li key={p.id} className="border-b border-[var(--paper-rule)]">
                    <Link
                      href={`${BLOG_PATH}/${p.slug}`}
                      className="group flex items-baseline justify-between gap-6 py-4"
                    >
                      <span className="font-display text-[1.3rem] leading-snug group-hover:underline group-hover:decoration-1 group-hover:underline-offset-[0.18em]">
                        {p.title}
                      </span>
                      <span className="tabular shrink-0 text-[14px] text-[var(--paper-soft)]">{p.readingMinutes} min</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </article>

      <section className="blog-ink post-chrome border-t border-[var(--board-rule)]">
        <div className="blog-frame flex flex-col gap-8 py-14 lg:flex-row lg:items-end lg:justify-between lg:py-20">
          <p className="font-display max-w-[24ch] text-balance text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.02]">
            {CLOSING_CTA.line}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={CLOSING_CTA.primary.href}
              className="btn font-display rounded-full bg-[var(--accent)] px-6 py-3 text-[17px] text-[var(--accent-ink)] hover:bg-[#f5cf6f]"
            >
              {CLOSING_CTA.primary.label}
            </Link>
            <Link
              href={CLOSING_CTA.secondary.href}
              className="btn font-display rounded-full border border-[var(--board-rule)] px-6 py-3 text-[17px] hover:border-[var(--chalk-muted)]"
            >
              {CLOSING_CTA.secondary.label}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
