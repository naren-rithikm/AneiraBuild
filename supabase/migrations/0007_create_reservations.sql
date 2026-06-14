-- Inventory reservation buffer.
--
-- Aneira pieces are unique — each variant has stock = 1. When a customer
-- adds a piece to their cart we acquire a 12-minute hold on that variant
-- so a parallel buyer can't claim the same last piece. The hold lifecycle:
--
--   acquire (status='held')          ← addToCart
--   confirm (status='confirmed')     ← orders/create webhook
--   release (status='released')      ← orders/cancelled webhook OR expiry cron
--
-- Idempotency / safety:
--   - At most ONE active (held|confirmed) row exists per variant_id.
--     Enforced by the partial unique index below. The 'unavailable'
--     outcome surfaces as a 23505 (unique_violation) from the insert.
--   - A retry from the SAME cart for the SAME variant is detected by
--     a pre-insert SELECT on (cart_id, variant_id) — see
--     `lib/inventory/reservations.ts:acquireReservation`. The retry
--     refreshes expires_at instead of inserting.
--   - Released rows can coexist for the same (cart, variant) pair for
--     audit; the partial index ignores them.

create table if not exists public.reservations (
  id               bigserial primary key,
  cart_id          text not null,
  variant_id       text not null,
  quantity         int  not null check (quantity > 0),
  status           text not null default 'held'
                   check (status in ('held','confirmed','released')),
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  confirmed_at     timestamptz,
  released_at      timestamptz,
  shopify_order_id text
);

-- One active (held|confirmed) row per variant. This is the cross-cart
-- contention point: when buyer B tries to add variant V while buyer A
-- already holds it, B's insert fails with 23505 and we return
-- `unavailable`. The Redis variant lock serializes the insert path so
-- this hot constraint hit is rare.
create unique index if not exists reservations_variant_active_unique
  on public.reservations (variant_id)
  where status in ('held', 'confirmed');

create index if not exists reservations_status_expires_idx
  on public.reservations (status, expires_at)
  where status = 'held';

create index if not exists reservations_cart_variant_idx
  on public.reservations (cart_id, variant_id);

create index if not exists reservations_shopify_order_idx
  on public.reservations (shopify_order_id)
  where shopify_order_id is not null;

alter table public.reservations enable row level security;
-- No policies — server-only via service role key.
