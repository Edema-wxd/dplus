import { llmsBlogSection } from "@/lib/blog/feeds";
import { listPublicPosts } from "@/lib/blog/posts";
import { SERVICES, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** The site for language models (llmstxt.org): what it is, its main pages, and the blog. */
export async function GET() {
  const intro = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Services",
    "",
    ...SERVICES.map((s) => `- [${s.name}](${SITE_URL}/services): ${s.description}`),
    "",
    "## Pages",
    "",
    `- [Hampers](${SITE_URL}/hampers): Curated corporate gift hampers, branded and delivered across Nigeria.`,
    `- [Portfolio](${SITE_URL}/portfolio): Projects delivered for clients.`,
    `- [Brochures](${SITE_URL}/brochures): Catalogues to browse or download.`,
    `- [About](${SITE_URL}/about-us)`,
    `- [Contact](${SITE_URL}/contact-us): Send a brief.`,
    "",
    "## Contact",
    "",
    "- Email: support@de-signplus.com",
    "- Phone: +234 912 512 0020",
    `- Blog: ${SITE_URL}/blog`,
    "",
  ].join("\n");

  // A failed read serves the file without the blog section.
  let blog = "";
  try {
    const posts = (await listPublicPosts())
      .filter((p) => !p.noindex && !p.canonicalUrl)
      .slice(0, 20);
    if (posts.length) blog = `\n${llmsBlogSection(posts)}`;
  } catch (error) {
    console.error("[llms.txt] blog read failed:", error);
  }

  return new Response(`${intro}${blog}`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
