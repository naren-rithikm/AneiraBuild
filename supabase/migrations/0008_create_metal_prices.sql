-- Dynamic metal pricing.
--
-- Aneira's source-of-truth for gold/silver/platinum/diamond rates that
-- drive product-variant prices in Shopify. The admin sets a single
-- per-morning rate per metal; the recompute job walks every Shopify
-- variant, reads its metafields (metal_type, weight, carats,
-- making_charges), and writes the computed final price back to the
-- variant via the Shopify Admin API. Shopify remains the source of
-- truth for cart/checkout pricing — no client-side multiply that could
-- diverge at checkout.
--
-- Rate units:
--   - gold_*  / silver_925 / rose_gold / platinum  → INR per GRAM
--   - lab_diamond_per_carat                         → INR per CARAT

create table if not exists public.metal_prices (
  metal_type   text primary key
               check (metal_type in (
                 'gold_22k', 'gold_18k', 'gold_14k',
                 'silver_925', 'rose_gold', 'platinum',
                 'lab_diamond_per_carat'
               )),
  rate_inr     numeric(12, 2) not null check (rate_inr >= 0),
  updated_at   timestamptz not null default now(),
  updated_by   text -- admin username from session; null for seeds
);

-- Seed all seven metals with rate = 0 so the table has a complete row
-- set on a fresh deploy. A row with rate_inr = 0 is treated by the
-- recompute job as "rate not set yet" — the products using that metal
-- are skipped rather than priced at zero.
insert into public.metal_prices (metal_type, rate_inr)
values
  ('gold_22k', 0),
  ('gold_18k', 0),
  ('gold_14k', 0),
  ('silver_925', 0),
  ('rose_gold', 0),
  ('platinum', 0),
  ('lab_diamond_per_carat', 0)
on conflict (metal_type) do nothing;

alter table public.metal_prices enable row level security;
-- No policies — server-only via the Supabase service-role key. The
-- admin pricing page reads/writes through actions/pricing.ts which
-- runs under the service role; never exposed to the customer client.

-- Pricing recompute runs: one row per recompute invocation. Provides
-- the admin a history of when rates changed and how many variants were
-- updated, plus a forensics trail if a recompute writes a wrong price.
create table if not exists public.pricing_recompute_runs (
  id                 bigserial primary key,
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  status             text not null
                     check (status in ('running', 'completed', 'failed'))
                     default 'running',
  -- Snapshot of every rate used by this run. Lets us replay computation
  -- later (e.g. "why was this product priced X on Tuesday morning?").
  rates              jsonb not null,
  initiated_by       text, -- admin username
  products_total     int,
  products_updated   int,
  products_skipped   int,
  products_failed    int,
  errors             jsonb -- per-variant failure detail; null on success
);

create index if not exists pricing_recompute_runs_started_idx
  on public.pricing_recompute_runs (started_at desc);

alter table public.pricing_recompute_runs enable row level security;
-- Server-only.
