-- Shipment pipeline state for Shiprocket integration.
--
-- One row per Shopify order. The `order_id` UNIQUE constraint is the
-- idempotency anchor: webhook retries + manual operator replays both
-- collapse to a single row. Status enum follows the Shiprocket order
-- lifecycle.
--
-- The full last Shiprocket webhook payload is persisted (jsonb) so the
-- operator can debug status mismatches from the admin panel without
-- digging through logs.

create table if not exists public.shipments (
  id                      uuid primary key default gen_random_uuid(),

  -- Shopify side. Same keys as invoices.order_id so cross-joins are
  -- trivial in admin tooling.
  order_id                text unique not null,
  order_name              text not null,
  invoice_number          text,

  -- Shiprocket side.
  shiprocket_order_id     text,
  shiprocket_shipment_id  text,
  awb_code                text,
  courier_company_id      integer,
  courier_name            text,

  -- Customer-facing URLs returned by Shiprocket.
  tracking_url            text,
  label_url               text,
  manifest_url            text,

  status                  text not null default 'pending'
                          check (status in (
                            'pending',           -- claim row, before order create
                            'order-created',     -- Shiprocket order made, no AWB
                            'awb-assigned',      -- AWB allocated
                            'pickup-scheduled',
                            'in-transit',
                            'out-for-delivery',
                            'delivered',
                            'rto-initiated',
                            'rto-delivered',
                            'cancelled',
                            'failed'             -- pipeline error
                          )),
  error                   text,
  webhook_payload         jsonb,

  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- Reverse lookup by AWB for inbound Shiprocket status webhooks.
create index if not exists shipments_awb_idx
  on public.shipments (awb_code)
  where awb_code is not null;
