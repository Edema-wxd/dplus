import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Article from "@/components/blog/Article";
import { BLOG_PATH } from "@/lib/blog/config";
import { renderMarkdown } from "@/lib/blog/markdown";
import { getPublicPost, getRelatedPosts, resolvePublicSlug } from "@/lib/blog/posts";
import { jsonLdScript, postJsonLd, postMetadata } from "@/lib/blog/seo";

// Read per request (from the shared cache), never at build time.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublicPost(slug.toLowerCase()).catch(() => null);
  if (!post) return { title: "Post not found", robots: { index: false, follow: true } };
  return postMetadata(post);
}

export default async function BlogPostPage({ params }: Props) {
  const { slug: segment } = await params;
  const slug = segment.toLowerCase();

  // The proxy has already answered 404s and 308s with real status codes;
  // these are the backstop for when it could not reach the database.
  const status = await resolvePublicSlug(slug);
  if (status.kind === "missing") notFound();
  if (status.kind === "moved") permanentRedirect(`${BLOG_PATH}/${status.slug}`);
  if (slug !== segment) permanentRedirect(`${BLOG_PATH}/${slug}`);

  const post = await getPublicPost(slug);
  if (!post) notFound();

  const rendered = renderMarkdown(post.bodyMd);
  const related = await getRelatedPosts(post).catch(() => []);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(postJsonLd(post, rendered)) }}
      />
      <Article post={post} rendered={rendered} related={related} />
    </>
  );
}
