import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { resolveSlugForProxy, type SlugStatus } from "@/lib/blog/posts";
import { SLUG_PATTERN } from "@/lib/blog/schema";

const { auth } = NextAuth(authConfig);

/** Signed-out visitors to the admin go to the sign-in page. */
const guard = auth((req) => {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/admin") && !req.auth) {
    const url = new URL("/portal", req.nextUrl.origin);
    return NextResponse.redirect(url);
  }
});

const BLOG_POST = /^\/blog\/([^/]+)$/;
// The feed and the .md copies have their own routes.
const BLOG_FILE = /\.(md|xml)$/;
// A path no route serves, so it gets the site's ordinary 404.
const NOWHERE = "/_nowhere/404";
// When the database is slow, let the page decide rather than hold the request.
const LOOKUP_TIMEOUT_MS = 1500;

async function lookup(slug: string): Promise<SlugStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      resolveSlugForProxy(slug),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("blog slug lookup timed out")), LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Decides a post's status before the page streams. A streamed page has already
 * sent 200 by the time it can call notFound() or redirect, which would make
 * drafts soft 404s and renamed posts meta refreshes. The page keeps its own
 * checks as a backstop.
 */
async function blogPostStatus(request: NextRequest, segment: string) {
  if (BLOG_FILE.test(segment)) return NextResponse.next();

  const slug = segment.toLowerCase();
  if (!SLUG_PATTERN.test(slug)) return NextResponse.rewrite(new URL(NOWHERE, request.url));

  try {
    const found = await lookup(slug);
    if (found.kind === "missing") return NextResponse.rewrite(new URL(NOWHERE, request.url));
    const target = found.kind === "moved" ? found.slug : slug;
    if (target !== segment) {
      // An absolute URL: a relative Location throws.
      const moved = request.nextUrl.clone();
      moved.pathname = `/blog/${target}`;
      return NextResponse.redirect(moved, 308);
    }
  } catch (error) {
    console.error("[proxy] blog post lookup failed; leaving it to the page", error);
  }
  return NextResponse.next();
}

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  // Posts are public: decided first, with no session work.
  const post = BLOG_POST.exec(request.nextUrl.pathname);
  if (post) return blogPostStatus(request, post[1]);
  return (guard as unknown as (req: NextRequest, event: NextFetchEvent) => Promise<Response | void>)(
    request,
    event
  );
}

export const config = {
  matcher: ["/admin/:path*", "/blog/:slug"],
};
