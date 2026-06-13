-- Shopify order mirror.
--
-- Webhook `orders/create` writes here so storefront-side analytics +
-- admin dashboards have an indexed, joinable view of orders without
-- hammering Shopify's Admin API on every query.
--
-- We DON'T mirror PII the customer didn't give us — only what Shopify
-- sends in the webhook payload (which the customer agreed to at checkout).
-- The `data` column holds the full raw payload (jsonb) for forensics +
-- replays; flat columns are extracted for hot-path queries.
--
-- Append-only: `orders/updated` and `orders/cancelled` webhooks insert
-- new rows (not UPDATE) so we keep an audit trail of every order
-- transition. Queries `ORDER BY shopify_updated_at DESC LIMIT 1` to get
-- the latest snapshot per order.

create table if not exists public.orders (
  id                     bigserial primary key,
  shopify_id             text not null,
  shopify_order_number   text,
  shopify_name           text,
  shopify_topic          text not null,           -- 'orders/create', 'orders/updated', 'orders/fulfilled', 'orders/cancelled'
  shopify_created_at     timestamptz,
  shopify_updated_at     timestamptz,
  shopify_processed_at   timestamptz,
  shopify_cancelled_at   timestamptz,
  financial_status       text,
  fulfillment_status     text,
  total_price_amount     numeric(14, 2),
  total_price_currency   text,
  customer_id            text,
  customer_email         text,
  data                   jsonb not null,          -- full webhook payload, for forensics
  created_at             timestamptz not null default now()
);

create index if not exists orders_shopify_id_idx        on public.orders (shopify_id, shopify_updated_at desc);
create index if not exists orders_topic_idx             on public.orders (shopify_topic);
create index if not exists orders_created_at_idx        on public.orders (created_at desc);
create index if not exists orders_customer_email_idx    on public.orders (customer_email);
create index if not exists orders_financial_status_idx  on public.orders (financial_status);

alter table public.orders enable row level security;
-- No policies — server-only access via service role key.
