/**
 * @jest-environment node
 */

// Must be hoisted before any import so the proxy module receives the mock
// when it calls NextAuth(authConfig) at module-evaluation time.
// The real next-auth is ESM and would break the Jest CJS runner, so we never
// load it. Our shim makes auth() invoke the callback synchronously with
// whatever req object we pass in — enough to test the redirect logic.
jest.mock("next-auth", () => ({
  __esModule: true,
  default: () => ({
    auth: (callback: (req: unknown) => unknown) =>
      (req: unknown) =>
        callback(req),
  }),
}));

// The blog's one lookup; the database is never touched.
const resolvePublicSlug = jest.fn();
jest.mock("@/lib/blog/posts", () => ({
  __esModule: true,
  resolveSlugForProxy: (slug: string) => resolvePublicSlug(slug),
}));

import proxyExport, { config } from "../../src/proxy";
const middleware = proxyExport as unknown as (req: unknown) => unknown;
const proxy = proxyExport as unknown as (req: unknown) => Promise<Response>;
import { NextRequest, NextResponse } from "next/server";

// ── helpers ───────────────────────────────────────────────

type FakeReq = {
  auth: unknown;
  nextUrl: { pathname: string; origin: string };
};

function fakeReq(
  pathname: string,
  auth: unknown = null,
  origin = "http://localhost:3000"
): FakeReq {
  return { auth, nextUrl: { pathname, origin } };
}

// ── setup ─────────────────────────────────────────────────

let redirectSpy: jest.SpyInstance;

beforeEach(() => {
  redirectSpy = jest
    .spyOn(NextResponse, "redirect")
    .mockReturnValue(new Response(null, { status: 307 }) as never);
});

afterEach(() => {
  redirectSpy.mockRestore();
});

// ── tests ─────────────────────────────────────────────────

describe("proxy config", () => {
  it("matches the admin and one segment under /blog", () => {
    expect(config.matcher).toEqual(["/admin/:path*", "/blog/:slug"]);
  });
});

describe("unauthenticated requests", () => {
  it("redirects /admin to <origin>/portal", () => {
    middleware(fakeReq("/admin"));

    expect(redirectSpy).toHaveBeenCalledTimes(1);
    const url: URL = redirectSpy.mock.calls[0][0];
    expect(url.toString()).toBe("http://localhost:3000/portal");
  });

  it("redirects /admin/orders to <origin>/portal (covers :path*)", () => {
    middleware(fakeReq("/admin/orders"));

    expect(redirectSpy).toHaveBeenCalledTimes(1);
    const url: URL = redirectSpy.mock.calls[0][0];
    expect(url.toString()).toBe("http://localhost:3000/portal");
  });
});

describe("authenticated requests", () => {
  it("does NOT redirect /admin", () => {
    middleware(fakeReq("/admin", { user: { email: "admin@test.com" } }));

    expect(redirectSpy).not.toHaveBeenCalled();
  });

  it("does NOT redirect /admin/pricing", () => {
    middleware(fakeReq("/admin/pricing", { user: {} }));

    expect(redirectSpy).not.toHaveBeenCalled();
  });
});

describe("non-admin paths", () => {
  it("does not redirect /portal even with no auth", () => {
    // In production the matcher ["/admin/:path*", "/blog/:slug"] keeps the proxy from
    // running for /portal entirely. Even when called directly, the
    // pathname.startsWith("/admin") guard inside the callback means no redirect
    // is issued — both layers exclude non-admin paths.
    middleware(fakeReq("/portal"));

    expect(redirectSpy).not.toHaveBeenCalled();
  });
});

describe("redirect URL", () => {
  it("uses req.nextUrl.origin as the base — not a hardcoded host", () => {
    const origin = "https://example.com";
    middleware(fakeReq("/admin", null, origin));

    const url: URL = redirectSpy.mock.calls[0][0];
    expect(url.toString()).toBe(`${origin}/portal`);
  });
});

// ── blog posts ────────────────────────────────────────────

describe("blog post status", () => {
  const req = (path: string) => new NextRequest(new URL(path, "https://www.de-signplus.com"));

  beforeEach(() => {
    redirectSpy.mockRestore();
    resolvePublicSlug.mockReset();
  });

  it("passes a live post to the page without touching the session", async () => {
    resolvePublicSlug.mockResolvedValue({ kind: "live" });
    const request = req("/blog/gift-guide");
    const res = await proxy(request);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(resolvePublicSlug).toHaveBeenCalledWith("gift-guide");
  });

  it("gives a draft, a scheduled post or an unknown address the ordinary 404", async () => {
    resolvePublicSlug.mockResolvedValue({ kind: "missing" });
    const res = await proxy(req("/blog/not-yet"));
    expect(res.headers.get("x-middleware-rewrite")).toBe("https://www.de-signplus.com/_nowhere/404");
  });

  it("sends a former address to where the post lives now with a 308, keeping the query", async () => {
    resolvePublicSlug.mockResolvedValue({ kind: "moved", slug: "new-name" });
    const res = await proxy(req("/blog/old-name?ref=mail"));
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://www.de-signplus.com/blog/new-name?ref=mail");
  });

  it("sends an address typed with capitals to its lower-case form", async () => {
    resolvePublicSlug.mockResolvedValue({ kind: "live" });
    const res = await proxy(req("/blog/Gift-Guide"));
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://www.de-signplus.com/blog/gift-guide");
  });

  it("leaves it to the page when the database cannot answer", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    resolvePublicSlug.mockRejectedValue(new Error("connection refused"));
    const res = await proxy(req("/blog/gift-guide"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    error.mockRestore();
  });

  it("passes the feed and the Markdown copies on to their own routes", async () => {
    for (const path of ["/blog/rss.xml", "/blog/gift-guide.md"]) {
      const res = await proxy(req(path));
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
    expect(resolvePublicSlug).not.toHaveBeenCalled();
  });

  it("gives an address that can never be a slug a 404 without a lookup", async () => {
    const res = await proxy(req("/blog/no_such--thing"));
    expect(res.headers.get("x-middleware-rewrite")).toBe("https://www.de-signplus.com/_nowhere/404");
    expect(resolvePublicSlug).not.toHaveBeenCalled();
  });
});
