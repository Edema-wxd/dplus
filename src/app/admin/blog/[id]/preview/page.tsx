import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Article from "@/components/blog/Article";
import { renderMarkdown } from "@/lib/blog/markdown";
import { getPostById } from "@/lib/blog/posts";
import { postState } from "@/lib/blog/schema";
import { currentStaffId } from "@/lib/blog/staff";

export const metadata: Metadata = { title: "Post preview", robots: { index: false, follow: false } };

const MESSAGES = {
  draft: "Preview of a draft. Readers cannot see it.",
  scheduled: "Preview of a scheduled post. Readers cannot see it yet.",
  published: "Preview of the saved post. It is live.",
};

/** The saved post, drawn by the public Article component, whatever its state. */
export default async function PostPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaffId())) notFound();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const post = await getPostById(Number(id));
  if (!post) notFound();

  return (
    <div className="-m-6">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-[oklch(0.86_0.12_85)] px-5 py-2.5 text-sm text-[#1a1a1a] sm:px-8">
        <p className="font-medium">{MESSAGES[postState(post)]}</p>
        <Link href={`/admin/blog/${post.id}`} className="underline underline-offset-4">
          Back to the editor
        </Link>
      </div>
      <Article post={post} rendered={renderMarkdown(post.bodyMd)} />
    </div>
  );
}
