# De-Sign Plus — Project Status

_Last reviewed: 2026-07-16_

## Overview
"dplus" (De-Sign Plus) is a Next.js 15 (App Router) + React 19 + Tailwind v4 site that has grown from a marketing/portfolio site into a small e-commerce + admin platform: a customer-facing storefront (products, basket, checkout-to-order) backed by Postgres, an Amrod catalogue sync integration, and a password-protected admin dashboard for orders, pricing, Amrod sync, and portfolio content.

Stack: shadcn/ui (Radix), framer-motion, sonner, next-themes, NextAuth v5 (beta, credentials provider), `pg` for Postgres (Neon, moving to the shared server), `@upstash/redis` for caching, custom "Sarlotte" + Raleway fonts.

## Current branch state
- On `main`, working tree clean aside from small in-progress edits.
- The layout restructure noted in earlier reviews (site vs. admin route groups, `/portal` login, pricing/orders/cart systems) is committed. Since then: order status constants moved to their own module, contact form validation/submission, dynamic theme-aware logo loading, and general cleanup passes.
- Admin routes are now rendered with `export const dynamic = "force-dynamic"` on `src/app/admin/layout.tsx` — the whole `/admin` tree is authenticated and DB-backed, so it should never be statically prerendered at build time.

## Routes — implementation status

### Customer site (`src/app/(site)/`)
| Route | Status |
|---|---|
| `/` | ✅ Built — Hero, Services, CTA |
| `/products` | ✅ Built — paginated/searchable listing from Postgres, NGN pricing via `calcPrice()` |
| `/products/[id]` | ✅ Built — colour swatches with per-colour price and stock, sizes, every print position/method with Amrod branding price breaks (setup + per unit, marked up via `calcPrice()`), live estimate, basket integration |
| `/basket` | ✅ Built — cart UI (localStorage + context), per-item logo/artwork upload (`/api/uploads/customerArtwork`, rate limited per IP via Redis) and printer notes, submits to `/api/orders` |
| `/portfolio` | ✅ Built — project listing, DB-backed (`getPublishedPortfolioItems()`), no longer uses mock data |
| `/portfolio/[id]` | ✅ Built — hero image, tags, client, description, additional images, CTA |
| `/contact-us` | ✅ Built — Hero + Contact form with validation and submission handling |
| `/blog`, `/blog/[slug]` | ✅ Built — Markdown guides from `blog_posts` (`docs/blog-schema.sql`, apply with `npm run blog:schema`). Each post also serves `/blog/<slug>.md`, `/blog/<slug>/card` (social card), and appears in `/blog/rss.xml`, `/sitemap.xml` and `/llms.txt`. `src/proxy.ts` answers drafts and scheduled posts with a real 404 and renamed addresses with a 308. Logic lives in `src/lib/blog/` |
| `/services` | ✅ Built |
| `/privacy` | ✅ Built |
| `/terms-of-service` | ✅ Built |

### Admin (`src/app/admin/`, guarded by NextAuth middleware, force-dynamic)
| Route | Status |
|---|---|
| `/admin` | ✅ Built — dashboard: stat cards (new/total orders, catalogue size, contact inquiries), order status breakdown, recent orders table, recent contact inquiries |
| `/admin/orders` | ✅ Built — order list + `/admin/orders/[id]` detail view (print details, artwork links, printer notes, Amrod order sheet with copy/CSV), status transitions via `PATCH /api/admin/orders/[id]/status` incl. "Placed with Amrod" (`ordered`) |
| `/admin/pricing` | ✅ Built — VAT / markup / ZAR→NGN exchange rate config form, shows last-updated-by |
| `/admin/amrod` | ✅ Built — sync status/log UI (per-resource status, record counts, errors, manual trigger) |
| `/admin/content` | ✅ Built — portfolio CRUD UI (create/edit/publish projects, image upload) |
| `/admin/blog` | ✅ Built — post list, bulk `.md` import, Markdown editor with live preview, 18-point search/answer-engine checklist, scheduling, renames that keep old links, audit trail (`blog_audit`) |
| `/portal` | ✅ Built — admin login (credentials), outside `/admin` route group |

### API routes (`src/app/api/`)
| Route | Status |
|---|---|
| `/api/auth/[...nextauth]` | ✅ NextAuth credentials provider, `admin_users` table |
| `/api/orders` (POST) | ✅ Validates + persists order (JSONB items) |
| `/api/products` | ✅ Product fetch for listing/detail |
| `/api/contact` | ✅ Contact form submission |
| `/api/admin/orders`, `/api/admin/orders/[id]/status` | ✅ Order list + status-update endpoint (with tests) |
| `/api/admin/pricing` (GET/PATCH) | ✅ Read/update pricing config, Redis-cached, auth-protected |
| `/api/admin/pricing/preview` | ✅ Preview pricing calc against config changes |
| `/api/admin/portfolio` | ✅ Portfolio CRUD backing `/admin/content` |
| `/api/cron/amrod-daily`, `/api/cron/amrod-weekly` | ✅ Scheduled Amrod sync jobs |

## Data layer
- **Postgres** (`src/lib/db.ts` — `pg` pool; Neon until the move in `docs/moving-off-vercel-and-neon.md`). Tables: `products`, `brands`, `categories`, `product_prices`, `product_stock` (via Amrod sync), `orders` (JSONB items + status), `pricing_config` (single-row, see `docs/pricing-schema.sql`), `admin_users`, `portfolio_items` (see `docs/portfolio-schema.sql`), `contact_submissions`.
- `src/lib/products.ts` — `getProducts()`, `getProductDetail()`, `getRelatedProducts()`, `getBrandOptions()`, `getTopCategoryOptions()`.
- `src/lib/orders.ts` — `createOrder()`, `getOrders()`, `getOrderStats()`, `getRecentOrders()`, `getNewOrderCount()`; status enum lives in `src/lib/order-constants.ts`.
- `src/lib/pricing.ts` — `getPricingConfig()`, `updatePricingConfig()`, `calcPrice()` (ZAR ex-VAT → inc-VAT → +markup → NGN), `getPricingPreview()`.
- `src/lib/portfolio.ts` — `getPortfolioItems()`, `getPublishedPortfolioItems()`, `getPortfolioItemById()`.
- `src/lib/redis.ts` — Upstash Redis client, used to cache pricing config.
- `src/lib/amrod/` — Amrod API auth + catalogue sync (brands, categories, products, stock), with sync log table backing `/admin/amrod`.
- `src/lib/email.ts` + `src/lib/email-templates.ts` — order receipt/alert and contact-form emails, via Resend (`RESEND_API_KEY`) with SMTP/nodemailer fallback; no-ops (logs only) if neither is configured.
- Uploads (artwork, brochure and hamper pages and PDFs, portfolio images) go through `/api/uploads/[slot]` (`src/lib/upload-slots.ts`, `src/lib/uploads.ts`) and are saved to `UPLOADS_DIR` on the server's disk. UploadThing is no longer used.
- `src/context/cart-context.tsx` — client cart: `addItem`/`removeItem`/`updateQuantity`/`clear`, localStorage-persisted, computes `count`/`total`.

## Known issues / operational notes
- **Neon DB connectivity from local dev machine is flaky** — DNS lookups and/or TCP connects to the Neon Postgres host intermittently time out from this machine's network, which broke `next build` static prerendering for DB-backed pages (`/portfolio`, formerly `/admin`). `/admin/*`, `/products`, `/portfolio`, `/brochures` and `/hampers` are now `force-dynamic`, so `next build` no longer queries the database (the sitemap catches its own DB errors).

- **Neon compute hours** - the free plan's CU-hour allowance was exhausted because uncached catalogue pages (`/products`, `/products/[id]`) queried Neon on every request and crawlers walked the whole catalogue, so the compute never scaled to zero. Fixed by ISR on public pages, a Redis read-through cache for catalogue queries (`src/lib/cache.ts`), and `Disallow: /products/` in `robots.ts`. Make sure only one deployment (and no local `next dev`) points at the production database; use a Neon branch for development.

## Likely next steps
- **Move off Vercel and Neon** — follow `docs/moving-off-vercel-and-neon.md` once Neon is reachable to copy the data out.
0. **Amrod cart automation** — Amrod's Vendor API (v2.0.11) is catalogue-only, with no cart/order endpoint, so orders reach Amrod via the admin order sheet. If Amrod (api.support@amrod.co.za) grants an ordering API, submit from `src/lib/amrod-order-sheet.ts` rows.
1. **Payment integration** — orders are currently created as "new" with no payment step; decide on a provider (Stripe/PayFast/etc.) if checkout needs to be self-service rather than manual-review.
2. **Verify email transport is configured in production** — `sendEmail()` silently no-ops if neither `RESEND_API_KEY` nor `SMTP_HOST` is set; confirm one is set in the deploy environment so order receipts/alerts and contact form emails actually send.
