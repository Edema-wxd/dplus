import { SITE_NAME, SITE_URL } from "@/lib/seo";

/**
 * The blog's per-site settings. Everything else in src/lib/blog is generic:
 * change these to move the blog to another site.
 *
 * Pure: no database or framework import, so the browser editor can use it.
 */

export const SITE_ORIGIN = SITE_URL;

/** Host without `www.`, used to tell internal links from external ones. */
export const SITE_HOST = new URL(SITE_ORIGIN).hostname.replace(/^www\./, "");

export { SITE_NAME };

export const LOGO_URL = `${SITE_ORIGIN}/logo-b.svg`;

export const BLOG_PATH = "/blog";
export const BLOG_URL = `${SITE_ORIGIN}${BLOG_PATH}`;
export const BLOG_NAME = "The De-Sign Plus blog";
export const BLOG_DESCRIPTION =
  "Guides to corporate gifting and branded merchandise in Nigeria: choosing gifts, branding methods, hampers, workwear, budgets and lead times.";

export const LANGUAGE = "en-NG";
export const OG_LOCALE = "en_NG";
export const TIME_ZONE = "Africa/Lagos";

/** Reference material reads slower than prose. */
export const WORDS_PER_MINUTE = 230;

/** The index page's headline: the promise first, then the specifics. */
export const INDEX_HEADLINE = "Corporate gifts people keep";
export const INDEX_LEDE =
  "Choosing gifts, branding methods, hampers, workwear, budgets and lead times for businesses across Nigeria.";

/** The band under every post. */
export const CLOSING_CTA = {
  line: "Tell us who the gifts are for. We will handle the rest.",
  primary: { label: "Start a brief", href: "/contact-us" },
  secondary: { label: "See hampers", href: "/hampers" },
};

export const EMPTY_STATE = {
  title: "Nothing posted yet.",
  body: "The first guide is on its way. In the meantime, browse our hampers.",
  link: { label: "browse our hampers", href: "/hampers" },
};
