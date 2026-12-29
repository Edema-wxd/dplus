import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel now only hosts the dev site (VERCEL_ENV is set on every Vercel
  // deployment, never on the cPanel server), so keep it out of search results.
  async headers() {
    if (!process.env.VERCEL_ENV) return [];
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  // Each blog post as plain Markdown, at the post's address plus .md.
  async rewrites() {
    return [{ source: "/blog/:slug.md", destination: "/blog/:slug/md" }];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "amrcdn.amrod.co.za" },
      // Uploaded brochure, hamper and portfolio images (see src/lib/uploads.ts).
      { protocol: "https", hostname: "www.de-signplus.com", pathname: "/uploads/**" },
      { protocol: "https", hostname: "de-signplus.com", pathname: "/uploads/**" },
    ],
  },
};

export default nextConfig;
