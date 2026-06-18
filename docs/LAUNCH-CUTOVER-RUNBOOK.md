# Aneira Launch Cutover Runbook

For the prod cutover on 2026-06-25 (and any future re-cutover).

Follow in order. Skip nothing. Each step has a verification command — if
the verify fails, fix before moving on.

---

## T-72 hours (2026-06-22) — Operator prep

### 1. Buy + verify the production domain

- Domain registered (e.g. `aneira.com` via Namecheap / Google Domains).
- WHOIS unlocked enough to add DNS records.
- TXT records cleared of stale verification entries.

### 2. Provision third-party accounts (if not already done)

| Service           | Action                                                                                                     | Env vars                                                                |
|-------------------|------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------|
| Shopify           | Real store, payment gateway configured, tax rules set, ships-from address set, real legal/return policy URLs | (storefront token + customer-account-api already in env)               |
| Shopify Admin App | `Aneira Pricing` custom app w/ `read_products`+`write_products` scopes                                     | `SHOPIFY_ADMIN_API_TOKEN`                                              |
| Supabase          | Production project (already provisioned)                                                                   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                            |
| Upstash Redis     | Production database                                                                                        | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                   |
| Resend (optional) | Domain verified, sending key                                                                               | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_NOTIFY_TO`                       |
| PostHog (optional)| Project, project API key                                                                                   | `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`                  |
| Shiprocket (opt)  | Account, API enabled                                                                                       | `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`                              |

### 3. Run all Supabase migrations against prod

```
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0001_create_wishlist.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0002_create_cms.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0003_create_cms_storage.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0004_create_admin_audit.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0005_create_orders.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0006_create_atelier_bookings.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0007_create_reservations.sql
psql "$SUPABASE_DIRECT_URL" -f supabase/migrations/0008_create_metal_prices.sql
```

Verify:

```sql
SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;
-- expect: admin_audit, atelier_bookings, banners, cms_pages, contact_messages,
--         metal_prices, orders, pricing_recompute_runs, reservations,
--         wishlist_items, ...

SELECT indexname FROM pg_indexes WHERE tablename='reservations';
-- must contain: reservations_variant_active_unique
```

### 4. Define Shopify variant metafields

Shopify Admin → Settings → Custom data → Variants → Add definition (4×):

| Namespace.key                | Type             | Description                              |
|------------------------------|------------------|------------------------------------------|
| `aneira.metal_type`          | Single line text | Allowed: gold_22k gold_18k gold_14k silver_925 rose_gold platinum |
| `aneira.metal_weight_grams`  | Decimal number   | Grams                                    |
| `aneira.diamond_carats`      | Decimal number   | 0 if no stone                            |
| `aneira.making_charges_inr`  | Integer          | Flat per piece, INR                      |

Populate per variant. CSV bulk import recommended (~30 min for 100 products).

---

## T-48 hours (2026-06-23) — DNS + Vercel domain

### 5. Add domain to Vercel

Vercel → Project → Settings → Domains → **Add** `aneira.com` AND `www.aneira.com`.

Vercel returns DNS instructions:

```
A     @     76.76.21.21
CNAME www   cname.vercel-dns.com.
```

### 6. Set DNS at registrar

Add the two records exactly as Vercel shows them. Set TTL to **300 seconds**
during the cutover window so changes propagate fast; lift to 3600 after launch.

Verify propagation:

```
dig +short aneira.com
# expect 76.76.21.21

dig +short www.aneira.com
# expect cname.vercel-dns.com.
```

(Outside Linux: use `nslookup` or https://dnschecker.org.)

### 7. SSL provisions

Vercel issues a Let's Encrypt cert automatically. Wait until the Vercel
domain status shows **Valid Configuration** and **Certificate Issued**
(~5–30 min).

### 8. Update environment variables in Vercel (Production scope)

| Variable                                  | Pre-launch value                                              | Cutover value                                              |
|-------------------------------------------|---------------------------------------------------------------|-----------------------------------------------------------|
| `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI`   | `https://aneira-build.vercel.app/api/auth/callback`           | `https://aneira.com/api/auth/callback`                    |
| `SERVER_ACTIONS_ALLOWED_ORIGINS`          | `aneira-build.vercel.app`                                     | `aneira.com,www.aneira.com`                               |
| `NEXT_PUBLIC_SITE_URL`                    | `https://aneira-build.vercel.app` (default if unset)           | `https://aneira.com`                                       |
| (everything else)                         | unchanged                                                     | unchanged                                                  |

> ⚠️  `NEXT_PUBLIC_SITE_URL` drives every URL in `/sitemap.xml` and the
> `Sitemap:` line in `/robots.txt`. If you skip this swap, Google
> re-crawls the old vercel.app URLs and the real domain stays out of
> the index. Verify post-swap via `curl https://aneira.com/sitemap.xml`
> — every URL inside should start with `https://aneira.com`.

After saving, **Redeploy** the latest commit (Vercel → Deployments → ⋯ →
Redeploy) so the new env vars take effect.

### 9. Update Shopify Customer Account API redirect URI

Shopify Admin → Settings → Apps → Customer Account API → **Headless** →
**Application setup**:

- Callback URI(s): `https://aneira.com/api/auth/callback`
- (Optional during transition) leave the vercel.app URI too so existing
  test cookies still work.

### 10. Update Shopify webhook URLs

Shopify Admin → Settings → Notifications → Webhooks. For each of these
topics, change the URL from `aneira-build.vercel.app` to `aneira.com`:

```
products/update
products/create
products/delete
collections/update
collections/create
collections/delete
inventory_levels/update
orders/create
orders/updated
orders/fulfilled
orders/cancelled
app/uninstalled
```

HMAC secret stays the same (`SHOPIFY_WEBHOOK_SECRET`). Shopify retries for
48h on failure, so brief gap during URL swap is recoverable.

Verify by sending a test webhook from each row → expect **HTTP 200** in
Vercel logs.

---

## T-24 hours (2026-06-24) — Smoke + content lock

### 11. Run prod smoke against the real domain

```
SMOKE_BASE_URL=https://aneira.com npm run smoke:prod
```

Expect: **41/41 passed. 0 failed.**

If any fail, do not proceed.

### 12. Sentry cleanup

- Sentry.io UI → delete the `aneira` project (revokes the leaked DSN).
- Vercel env vars → remove `NEXT_PUBLIC_SENTRY_DSN` + `SENTRY_AUTH_TOKEN`.
- Redeploy.

### 13. Content lock

- Run dynamic pricing recompute one final time (today's rates).
- Confirm catalog + journal copy + atelier copy + policy pages match
  legal-approved versions.
- Take a Vercel deployment snapshot (the deploy ID is the rollback point).

### 14. Place ONE real end-to-end test order

- Add cheapest piece to cart.
- Checkout with a real card. Use a discount code for ₹1, or refund yourself
  via Shopify Admin immediately after.
- Verify:
  - Order appears in Shopify Admin within 30s.
  - `orders` table in Supabase has a mirrored row within 60s
    (`SELECT * FROM orders ORDER BY created_at DESC LIMIT 1;`).
  - Order confirmation email arrives.
  - `/account/orders` shows the order after Shopify login.
  - `reservations` row went from `held` → `confirmed`
    (`SELECT status FROM reservations ORDER BY id DESC LIMIT 1;`).
- Then refund or cancel the order; verify `reservations` flips to `released`.

---

## Launch day (2026-06-25)

### 15. Final pre-launch checks (T-2 hours)

```
SMOKE_BASE_URL=https://aneira.com npm run smoke:prod
# expect 41/41
```

Open https://aneira.com in incognito. Verify:

- Home renders, no console errors.
- Featured products show real prices (post-recompute).
- Footer policy links work.
- Cart drawer opens.

### 16. Go live

Currently the site is already live on the prod domain. "Launch" is just
the public announcement window — no code action.

Do:

1. Post the announcement on whatever channels (Instagram, WhatsApp business,
   email blast).
2. Watch the Vercel logs tab for the next 60 minutes.
3. Watch Shopify Orders feed.
4. Acknowledge inbound contact form messages within 1h.

### 17. Immediately after first 3 real orders

- Confirm each order mirrored to Supabase (`SELECT count(*) FROM orders;`
  matches Shopify Admin's order count).
- Confirm each order's `reservations` row is `confirmed`.
- Spot-check email delivery — open the customer email in your phone too.

---

## Rollback (if something is on fire)

Vercel → Deployments → previous green deploy → **Promote to Production**.

DNS rolls back instantly. Catalog stays intact (Shopify is unchanged).
Take a breath, investigate, fix, redeploy.

If catalog prices look wrong post-recompute:

1. Stop receiving traffic by toggling Shopify to maintenance mode (Sales
   Channels → Online Store → Disable).
2. Open `/admin/metal-prices`, type the previous morning's rates, click
   **Save rates** → **Dry-run** → **Apply recompute**. ~15 seconds.
3. Re-enable Shopify storefront.

---

## Post-launch (within 7 days)

- Sentry replacement decision (Highlight / LogTail / Vercel Speed Insights).
- PostHog dashboards: product-view → add-to-cart → checkout → purchase funnel.
- Lighthouse re-audit on the real domain.
- Reservation expiry cron monitoring (12-min holds should release on
  cancelled/abandoned carts — confirm via `SELECT count(*) FROM reservations
  WHERE status='held' AND expires_at < now();` returning 0 most of the time).
- Plan Next 15/16 + React 19 migration (closes Day-11 residual RSC CVEs).
