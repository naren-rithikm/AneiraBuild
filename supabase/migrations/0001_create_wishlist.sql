-- Wishlist for Shopify-customer-id-keyed favorites.
--
-- Aneira's Shopify migration retains Supabase only for non-commerce
-- persistence: wishlist, enquiry forms, atelier bookings. Shopify owns
-- catalog / cart / checkout / customers / orders.
--
-- Access pattern: server-only via the service-role key
-- (lib/supabase.ts). RLS is enabled so any anon-key path would be
-- denied by default — defense-in-depth in case the anon key ever
-- escapes to the client.

create table if not exists public.wishlist (
  customer_id text not null,
  variant_id  text not null,
  created_at  timestamptz not null default now(),
  primary key (customer_id, variant_id)
);

create index if not exists wishlist_customer_id_created_at_idx
  on public.wishlist (customer_id, created_at desc);

alter table public.wishlist enable row level security;
-- Intentionally no policies — service role bypasses RLS; any non-service
-- caller (anon, authenticated) gets zero rows. Server-only by design.
