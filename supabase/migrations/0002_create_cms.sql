-- Custom admin CMS data store.
--
-- One row holds the entire CMS payload (hero, journals, testimonials,
-- collections, trust, metal prices, products array). Atomic updates use
-- optimistic concurrency via the `version` column — `updateCms` retries
-- on version mismatch so two concurrent writers can't silently overwrite
-- each other.
--
-- A version-history table mirrors every successful write for the audit-log
-- workstream in Stage 4 (and for the eventual "restore previous version"
-- UI). The history table is append-only; rows are never updated.

create table if not exists public.cms_data (
  id          text primary key default 'singleton',
  data        jsonb not null default '{}'::jsonb,
  version     bigint not null default 0,
  updated_at  timestamptz not null default now(),
  updated_by  text,
  -- Belt + suspenders: there should only ever be one row.
  constraint cms_data_singleton check (id = 'singleton')
);

create table if not exists public.cms_history (
  id          bigserial primary key,
  version     bigint not null,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  created_by  text
);

create index if not exists cms_history_version_idx
  on public.cms_history (version desc);

alter table public.cms_data    enable row level security;
alter table public.cms_history enable row level security;
-- No policies — server-only access via the service role key.
-- Anon / authenticated callers from the browser get zero rows by default.
