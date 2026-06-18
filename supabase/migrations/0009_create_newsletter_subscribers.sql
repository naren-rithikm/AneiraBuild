-- Newsletter subscribers — captured from the footer signup form.
--
-- One row per email. A repeat signup updates `last_signup_at` and
-- (when previously unsubscribed) clears `unsubscribed_at`, so the
-- public action is idempotent and "I already gave you my email" never
-- 500s.

create table if not exists public.newsletter_subscribers (
  email            text primary key,
  source           text not null default 'footer' check (length(source) <= 40),
  subscribed_at    timestamptz not null default now(),
  last_signup_at   timestamptz not null default now(),
  unsubscribed_at  timestamptz,
  -- For rate-limit forensics + abuse triage. NULL when request had no
  -- usable IP (local dev, proxy misconfig).
  ip               text,
  ua               text
);

create index if not exists newsletter_subscribers_subscribed_idx
  on public.newsletter_subscribers (subscribed_at desc);

create index if not exists newsletter_subscribers_active_idx
  on public.newsletter_subscribers (email)
  where unsubscribed_at is null;

alter table public.newsletter_subscribers enable row level security;
-- Server-only via service-role key. The newsletter signup action runs
-- under it; the customer client never reads or writes this table.
