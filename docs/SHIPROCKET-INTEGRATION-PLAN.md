# Shiprocket integration plan

Drafted 2026-06-22 (T-3 days). Extends existing pincode serviceability
into a full fulfillment pipeline: order created in Shiprocket on paid,
AWB assigned, label generated, customer can track from /account/orders.

## Already shipped (do NOT redo)

- `lib/shiprocket/client.ts` — auth token cache, 401 retry, GET wrapper
- `lib/shiprocket/pincode.ts` — pincode serviceability w/ 1h cache
- `components/PincodeCheck.tsx` — PDP / cart UI
- `app/api/pincode/route.ts` — public serviceability endpoint

## Build order (this PR)

### Phase 3 — Order creation on Shopify orders/paid

Goal: when a customer pays, an order auto-creates in Shiprocket with
the buyer + items + GST invoice number. No manual data entry by
operator.

**3.1 Extend client with POST wrapper** — same 401-retry shape as
`shiprocketGet`. Used for every write endpoint.

**3.2 Migration 0012 — shipments table**

```sql
create table public.shipments (
  id              uuid primary key default gen_random_uuid(),
  order_id        text unique not null,             -- Shopify numeric id
  order_name      text not null,                    -- "#1042"
  invoice_number  text,                             -- "ANE/2026-27/0001"

  shiprocket_order_id text,                         -- numeric
  shiprocket_shipment_id text,                      -- numeric
  awb_code        text,                             -- assigned AWB
  courier_company_id integer,
  courier_name    text,

  -- Customer-facing tracking + label URLs.
  tracking_url    text,
  label_url       text,
  manifest_url    text,

  -- Status pulled from Shiprocket webhooks.
  status          text not null default 'pending'
                  check (status in (
                    'pending',           -- claim row, before order create
                    'order-created',     -- Shiprocket order made, no AWB yet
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
  error           text,
  webhook_payload jsonb,                            -- last Shiprocket webhook seen

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index shipments_customer_lookup
  on public.shipments (order_id);
```

**3.3 `lib/shiprocket/orders.ts` — `createShiprocketOrder(payload)`**

Pure function. Maps an `InvoicePayload` (shipped by invoice pipeline)
+ raw Shopify order payload → Shiprocket `Create Adhoc Order` payload.
Required fields (per Shiprocket Adhoc API):

```
order_id, order_date, pickup_location, channel_id?, comment?,
billing_customer_name, billing_last_name, billing_address,
billing_city, billing_pincode, billing_state, billing_country,
billing_email, billing_phone,
shipping_is_billing: true | …,
order_items: [{ name, sku, units, selling_price }],
payment_method: 'Prepaid' | 'COD',
sub_total, length, breadth, height, weight
```

Dimensions + weight: jewellery pieces are tiny + light. Default
6×6×4 cm + 0.05 kg per item. Operator can override per product via
metafields later.

Pickup location: configurable env `SHIPROCKET_PICKUP_LOCATION` (e.g.
`"Aneira HQ"`). Must match a location pre-registered in Shiprocket
operator UI.

**3.4 `lib/shiprocket/orchestrate.ts` — `createShipmentForOrder(orderId)`**

Pipeline (all idempotent, same shape as invoice orchestrator):

1. INSERT into shipments row, status='pending' (UNIQUE on order_id)
2. Fetch the invoice row (must exist + be sent — proves we have the
   webhook payload + invoice number)
3. Map webhook payload + invoice → Shiprocket payload
4. POST `/orders/create/adhoc` → store `shiprocket_order_id` +
   `shiprocket_shipment_id`, status='order-created'
5. POST `/courier/serviceability` → pick best courier for the buyer
   pincode (rated by AWB success + cost + ETA)
6. POST `/courier/assign/awb` → store `awb_code` + `courier_*`,
   status='awb-assigned'
7. POST `/courier/generate/label` → store `label_url`
8. POST `/manifests/generate` → store `manifest_url`
9. Tracking URL composed deterministically:
   `https://shiprocket.co/tracking/<awb_code>`
10. Persist + close

Errors marked `status='failed'` w/ message — operator can replay
from admin UI same as invoice replay.

**3.5 Hook into `lib/shopify/webhook-process.ts`**

orders/paid case currently awaits invoice generation. Append shipment
creation AFTER invoice succeeds. If Shiprocket creds missing → log
+ skip (dev-friendly).

**3.6 Replay endpoint + admin UI**

- `POST /api/admin/shipments/replay/[orderId]` — admin-gated, re-runs
  `createShipmentForOrder`
- `/admin/shipments` page — list latest 100 shipments w/ status,
  AWB, tracking URL, Replay button
- `components/admin/ReplayShipmentButton.tsx` — same pattern as
  invoice replay

### Phase 4 — Inbound Shiprocket webhooks

Shiprocket calls our endpoint when status changes (pickup, in-transit,
delivered, RTO). We update the shipments row + sync to Shopify
fulfillment via existing order-mirror.

**4.1 `/api/webhooks/shiprocket/route.ts`**

- Verify token in header `x-api-key` matches env `SHIPROCKET_WEBHOOK_TOKEN`
- Body: `{ awb, current_status, status_id, … }` (per Shiprocket docs)
- Lookup shipment by awb_code
- Map Shiprocket status code → our enum
- UPDATE shipments.status + webhook_payload (jsonb) + updated_at
- If status='delivered' → trigger Shopify fulfillment via Admin API
  (out of scope this PR — log only for now)

### Phase 5 — Customer tracking on /account/orders

**5.1 Extend account orders page**

For each order: if shipments row exists + has tracking_url + awb_code,
render a "Track shipment" link. Status badge ("In transit", "Out for
delivery", etc.).

```
┌─────────────────────────────────────────┐
│ #1042 · ₹1,48,442 · Delivered          │
│ 1 piece · Nakkas Necklace               │
│ AWB: 12345678901 · BlueDart             │
│ → Track shipment   → Download invoice   │
└─────────────────────────────────────────┘
```

### Phase 6 — env + operator queue

New env vars:

```
SHIPROCKET_PICKUP_LOCATION=Aneira HQ      # must match Shiprocket pickup name
SHIPROCKET_WEBHOOK_TOKEN=<random secret>  # set in Shiprocket dashboard webhook config
SHIPROCKET_DEFAULT_LENGTH_CM=6
SHIPROCKET_DEFAULT_BREADTH_CM=6
SHIPROCKET_DEFAULT_HEIGHT_CM=4
SHIPROCKET_DEFAULT_WEIGHT_KG=0.05
SHIPROCKET_CHANNEL_ID=                    # optional, leave empty for Custom
```

Operator queue:
1. Shiprocket Dashboard → Settings → Pickup Addresses → add Aneira HQ
   (Door 404 MKN Road Alandur Chennai 600016). Note the location name
   exactly.
2. Shiprocket Dashboard → Settings → API → User → enable API access
3. Shiprocket Dashboard → Channels → make sure Custom channel exists
4. Shiprocket Dashboard → Webhooks → add `https://aneira.co/api/webhooks/shiprocket`
   with auth header `x-api-key: <token>`. Note token.
5. Set the 5 env vars above + redeploy
6. Run migration 0012 on prod Supabase

## Out of scope (post-launch)

- Per-product weight/dimension metafields (default 6×6×4×0.05 covers
  >95% of jewellery)
- Multi-piece order box-packing (one shipment per order)
- COD support on checkout — invoice + Shiprocket both support but
  Shopify Payments handles checkout; COD via cashfree integration is
  a separate stream
- Auto-Shopify-fulfillment sync on delivered (requires Admin API
  token — partner deleted in PR #34; would need re-adding)

## Tests

- `tests/unit/shiprocket/orders.test.ts` — pure mapping fn (Shopify
  + invoice payload → Shiprocket payload) with photo-invoice fixture
- `tests/unit/shiprocket/orchestrate-mock.test.ts` — mock fetch + run
  `createShipmentForOrder` end-to-end
- `tests/unit/shiprocket/webhook.test.ts` — token verification +
  status mapping

## Bundle impact

Zero on client First Load JS (all server-only). Adds ~3 KB to
`/api/webhooks/shopify` due to Shiprocket lazy import (same pattern
as invoice orchestrator).
