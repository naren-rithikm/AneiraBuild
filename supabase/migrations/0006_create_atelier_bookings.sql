-- Atelier visit bookings.
create table if not exists public.atelier_bookings (
  id              bigserial primary key,
  name            text not null,
  email           text not null,
  phone           text not null,
  visit_type      text not null check (visit_type in ('in-store','video-call','home-visit')),
  piece_interest  text,
  preferred_date  timestamptz not null,
  pincode         text,
  notes           text,
  status          text not null default 'new' check (status in ('new','confirmed','completed','cancelled')),
  ip              text,
  created_at      timestamptz not null default now()
);
create unique index if not exists atelier_bookings_dedupe
  on public.atelier_bookings (email, preferred_date);
create index if not exists atelier_bookings_status_idx
  on public.atelier_bookings (status, created_at desc);
alter table public.atelier_bookings enable row level security;
-- No policies — server-only via service role key.

-- Contact messages (for /contact form).
create table if not exists public.contact_messages (
  id          bigserial primary key,
  name        text not null,
  email       text not null,
  phone       text,
  subject     text not null,
  message     text not null,
  ip          text,
  created_at  timestamptz not null default now()
);
create index if not exists contact_messages_created_at_idx
  on public.contact_messages (created_at desc);
alter table public.contact_messages enable row level security;
