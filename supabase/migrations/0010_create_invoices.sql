-- GST Tax Invoices issued on Shopify `orders/paid`.
--
-- One row per Shopify order. The `order_id` UNIQUE constraint is the
-- idempotency anchor: webhook retries (Shopify retries for up to 48 h)
-- and our `after()` callback running twice both collapse to a single
-- row. The orchestrator INSERTs first with status='pending' and bails
-- if the row already exists.
--
-- Invoice numbers (CGST Rule 46(b)) are allocated AFTER the PDF
-- renders successfully so a render crash never burns a number. The
-- counter is in a separate table (`invoice_counters`) updated with
-- `UPDATE … SET next_number = next_number + 1 … RETURNING` so two
-- concurrent webhooks can never get the same number (single-statement
-- atomic in Postgres).
--
-- Money is stored as paise (INTEGER) everywhere. Floats accumulate
-- 1-paise drift on jewellery GST splits; the breakup table on the
-- photo invoice rounds to two decimals only at presentation.

create table if not exists public.invoices (
  id              uuid primary key default gen_random_uuid(),
  -- Shopify order GID; we use the numeric id as a string to keep
  -- consistent with the rest of the order_mirror tables.
  order_id        text unique not null,
  order_name      text not null,                          -- "#1042"

  customer_email  text not null,
  customer_name   text not null,

  -- Allocated only after the PDF renders. NULL while pending so a
  -- failed render does not leave a gap in the sequence.
  invoice_number  text unique,
  fiscal_year     text not null,                          -- "2026-27"

  -- Money in paise (₹ × 100). Subtotal = sum(line.taxableValue).
  subtotal_paise  bigint not null check (subtotal_paise >= 0),
  cgst_paise      bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise      bigint not null default 0 check (sgst_paise >= 0),
  igst_paise      bigint not null default 0 check (igst_paise >= 0),
  shipping_paise  bigint not null default 0 check (shipping_paise >= 0),
  total_paise     bigint not null check (total_paise >= 0),

  -- Storage path: <bucket>/<order_id>.pdf. The bucket name lives in
  -- INVOICE_STORAGE_BUCKET env. NULL until upload completes.
  pdf_path        text,

  status          text not null default 'pending'
                  check (status in ('pending','rendered','sent','failed')),
  error           text,

  created_at      timestamptz not null default now(),
  rendered_at     timestamptz,
  sent_at         timestamptz
);

-- Per-customer history fetch on /account/orders/[id].
create index if not exists invoices_customer_email_idx
  on public.invoices (customer_email, created_at desc);

-- Atomic next-number allocator. One row per fiscal year. Counter
-- starts at 1; the orchestrator calls the `allocate_invoice_number`
-- RPC below which encapsulates the INSERT-or-UPDATE-and-return idiom
-- in a single statement so two concurrent webhooks can never observe
-- the same next_number.
create table if not exists public.invoice_counters (
  fiscal_year   text primary key,
  next_number   integer not null default 1 check (next_number >= 1)
);

-- Atomic allocator: return the assigned (pre-increment) value and
-- advance the counter, in one transaction. Handles the "first invoice
-- of FY" case via INSERT … ON CONFLICT DO UPDATE so the first call for
-- a new FY returns 1, subsequent calls return 2, 3, ....
create or replace function public.allocate_invoice_number(p_fiscal_year text)
returns integer
language plpgsql
as $$
declare
  assigned integer;
begin
  insert into public.invoice_counters (fiscal_year, next_number)
    values (p_fiscal_year, 2)
    on conflict (fiscal_year) do update
      set next_number = invoice_counters.next_number + 1
    returning next_number - 1 into assigned;
  return assigned;
end;
$$;
