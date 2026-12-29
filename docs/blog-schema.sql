-- Blog schema (Postgres). Safe to re-run: everything is `if not exists`.
-- Apply with `npm run blog:schema`. Posts are Markdown, edited at /admin/blog
-- and served at /blog/<slug>. Uploaded images live in UPLOADS_DIR.

create table if not exists blog_posts (
  id                  bigserial    primary key,
  slug                text         not null,
  status              text         not null default 'draft',
  title               text         not null,
  -- The dek: the sentence under the headline, and the fallback description.
  excerpt             text         not null default '',
  body_md             text         not null default '',

  -- Search. Each falls back to the field above it when null.
  seo_title           text,
  meta_description    text,
  focus_keyword       text,
  keywords            text[]       not null default '{}',
  -- Set only when the post first appeared elsewhere; otherwise the post's own URL.
  canonical_url       text,
  noindex             boolean      not null default false,

  -- Sharing.
  og_title            text,
  og_description      text,
  og_image_url        text,
  cover_url           text,
  cover_alt           text,

  -- Answer and generative engines.
  answer              text,
  takeaways           text[]       not null default '{}',
  faq                 jsonb        not null default '[]',   -- [{ q, a }]
  steps               jsonb        not null default '[]',   -- [{ name, text }]
  sources             jsonb        not null default '[]',   -- [{ title, url, publisher }]
  about               text[]       not null default '{}',

  author_name         text,
  author_role         text,
  author_url          text,

  category            text,
  tags                text[]       not null default '{}',

  -- In the future means scheduled. A draft can carry one (from an import).
  published_at        timestamptz,
  -- Set on the first publish and never cleared: only an address that was once
  -- live is worth redirecting when the slug changes.
  ever_published      boolean      not null default false,
  -- The visible "Updated" date. Set only when staff mark a change substantive.
  content_updated_at  timestamptz,
  created_at          timestamptz  not null default now(),
  updated_at          timestamptz  not null default now(),
  created_by          uuid         references admin_users (id) on delete set null,
  updated_by          uuid         references admin_users (id) on delete set null,

  constraint blog_posts_slug_key unique (slug),
  constraint blog_posts_slug_check
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint blog_posts_status_check check (status in ('draft', 'published')),
  constraint blog_posts_published_check
    check (status = 'draft' or published_at is not null),
  constraint blog_posts_faq_check check (jsonb_typeof(faq) = 'array'),
  constraint blog_posts_steps_check check (jsonb_typeof(steps) = 'array'),
  constraint blog_posts_sources_check check (jsonb_typeof(sources) = 'array')
);

-- The public list, newest first: index, feed, sitemap.
create index if not exists blog_posts_public_idx
  on blog_posts (published_at desc) where status = 'published';

-- Related posts are the ones sharing a tag.
create index if not exists blog_posts_tags_idx on blog_posts using gin (tags);

-- Old addresses of renamed posts, answered with a 308 to the current one.
create table if not exists blog_post_slugs (
  slug        text         primary key,
  post_id     bigint       not null references blog_posts (id) on delete cascade,
  created_at  timestamptz  not null default now()
);
create index if not exists blog_post_slugs_post_idx on blog_post_slugs (post_id);

-- Uploaded images. A table of its own so no "unreferenced upload" sweep ever
-- deletes a post's cover.
create table if not exists blog_images (
  id           bigserial    primary key,
  file_key     text         not null,
  url          text         not null,
  name         text         not null,
  mime_type    text         not null,
  size_bytes   integer      not null,
  uploaded_by  uuid         references admin_users (id) on delete set null,
  created_at   timestamptz  not null default now(),
  constraint blog_images_file_key_key unique (file_key)
);

-- Who changed what, and when. post_id is kept (not a foreign key) so the
-- history of a deleted draft survives it.
create table if not exists blog_audit (
  id          bigserial    primary key,
  post_id     bigint,
  action      text         not null,  -- create, update, publish, schedule, unpublish, delete, import
  actor_id    uuid         references admin_users (id) on delete set null,
  detail      jsonb        not null default '{}',
  created_at  timestamptz  not null default now()
);
create index if not exists blog_audit_post_idx on blog_audit (post_id, created_at desc);
