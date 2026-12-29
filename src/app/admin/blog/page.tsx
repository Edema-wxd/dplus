import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { BLOG_PATH } from "@/lib/blog/config";
import { dateTime } from "@/lib/blog/dates";
import { renderMarkdown } from "@/lib/blog/markdown";
import { listAllPosts } from "@/lib/blog/posts";
import { postState, STATE_LABELS, type PostState } from "@/lib/blog/schema";
import { auditPost } from "@/lib/blog/seo";
import { currentStaffId } from "@/lib/blog/staff";
import { ImportPosts, ListFlash } from "./_components/ImportPosts";

export const metadata: Metadata = { title: "Blog posts" };

const STATE_STYLES: Record<PostState, string> = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-dsp-yellow/15 text-dsp-yellow",
  published: "bg-dsp-green/15 text-dsp-green",
};

export default async function BlogPostsPage({ searchParams }: { searchParams: Promise<{ flash?: string }> }) {
  if (!(await currentStaffId())) notFound();
  const { flash } = await searchParams;
  const posts = await listAllPosts();
  const now = new Date();

  const rows = posts.map((post) => {
    const rendered = renderMarkdown(post.bodyMd);
    const checks = auditPost(post, rendered);
    return {
      post,
      state: postState(post, now),
      words: rendered.words,
      passing: checks.filter((c) => c.pass).length,
      total: checks.length,
    };
  });

  return (
    <div className="space-y-6">
      <ListFlash flash={flash} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Blog posts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Guides at{" "}
            <a href={BLOG_PATH} target="_blank" rel="noopener" className="underline underline-offset-4">
              {BLOG_PATH}
            </a>
            , written in Markdown.
          </p>
        </div>
        <Link
          href="/admin/blog/new"
          className="inline-flex items-center gap-2 self-start rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background hover:bg-foreground/90 active:scale-[0.97] transition-transform"
        >
          <Plus className="size-4" aria-hidden="true" /> New post
        </Link>
      </div>

      <ImportPosts />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-background py-16 text-center">
          <p className="text-sm text-muted-foreground">No posts yet. Start one, or import a .md file.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-background">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3">Post</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Publish date</th>
                <th className="px-4 py-3">Last edit</th>
                <th className="px-4 py-3 text-right">Words</th>
                <th className="px-4 py-3 text-right">Checklist</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ post, state, words, passing, total }) => (
                <tr key={post.id} className="border-b border-border last:border-b-0 hover:bg-muted/40">
                  <td className="max-w-md px-4 py-3">
                    <Link href={`/admin/blog/${post.id}`} className="font-medium text-foreground hover:underline">
                      {post.title}
                    </Link>
                    <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
                      {BLOG_PATH}/{post.slug}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATE_STYLES[state])}>
                      {STATE_LABELS[state]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                    {post.publishedAt ? dateTime(post.publishedAt) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">{dateTime(post.updatedAt)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{words.toLocaleString("en-GB")}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted-foreground">
                    {passing} of {total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
