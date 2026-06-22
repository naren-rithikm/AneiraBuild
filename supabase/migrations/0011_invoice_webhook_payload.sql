-- Persist the original Shopify `orders/paid` webhook payload alongside
-- the invoice row so a failed render can be re-driven without
-- re-fetching the order from Shopify. Keeps the invoice pipeline
-- truly idempotent: same input → same output → same invoice number,
-- regardless of how many times the operator re-fires.
--
-- The column is `jsonb` so we can query individual fields (e.g.
-- `webhook_payload->>'email'`) from admin tooling without parsing.

alter table public.invoices
  add column if not exists webhook_payload jsonb;
