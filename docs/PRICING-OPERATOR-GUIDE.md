# Dynamic Pricing — Operator Guide

This is for the LTM admin who sets the daily gold/silver/platinum/diamond
rates and pushes them live to every product on the storefront.

The flow takes about 90 seconds once per morning. Recompute does not run
automatically — you choose when to apply it.

---

## One-time setup (do this once before launch)

### 1. Create a Shopify "Aneira Pricing" custom app

1. Open Shopify Admin → **Apps** → **Develop apps**.
2. **Create an app** → name it `Aneira Pricing`.
3. **Configure Admin API scopes**: check `read_products` and
   `write_products`. No other scopes.
4. **Save** → **Install app**.
5. Open **API credentials** → **Admin API access token** → reveal and
   copy. (You can only view this once.)
6. Send the token securely to the developer. They will set
   `SHOPIFY_ADMIN_API_TOKEN` in Vercel → Environment Variables. The
   value never appears in code or in any chat history.

> ⚠️ This token can rewrite any product's price. Treat it like a
> banking password. If you suspect it has leaked, return to the same
> Shopify admin panel, **Revoke** the token, and re-issue a new one.

### 2. Add four metafield definitions per variant

Shopify Admin → **Settings** → **Custom data** → **Variants** → **Add
definition**. Repeat for all four:

| Name                 | Namespace.key                 | Type                  |
|----------------------|-------------------------------|-----------------------|
| Metal type           | `aneira.metal_type`           | Single line text      |
| Metal weight (grams) | `aneira.metal_weight_grams`   | Decimal number        |
| Diamond carats       | `aneira.diamond_carats`       | Decimal number        |
| Making charges (₹)   | `aneira.making_charges_inr`   | Integer               |

Allowed values for `metal_type`:

    gold_22k   gold_18k   gold_14k   silver_925   rose_gold   platinum

Use exactly these strings (lowercase, underscore). A typo like
`Gold-22k` causes the product to be skipped during recompute with
"invalid metal type" so it stays at its current price — you'll see it
in the dry-run report.

### 3. Populate metafields on every existing product

For each product variant in **Products** → click the variant → scroll to
**Metafields**:

- **Metal type**: e.g. `gold_22k`
- **Metal weight (grams)**: e.g. `12.5`
- **Diamond carats**: `0` if no stone, or e.g. `0.3`
- **Making charges (₹)**: the LTM flat-fee per piece, e.g. `15000`

> Bulk fastest path: Shopify → **Products** → **Export** → edit the CSV
> in Google Sheets → **Import** to push all four metafields at once.
> About 30 minutes for 100 products.

A variant with even one of these fields missing is **skipped** during
recompute (keeps its current Shopify price). The dry-run report lists
every skipped variant so you know what to fix.

---

## Daily morning flow (every shop day)

1. Open `https://aneira-build.vercel.app/admin/metal-prices` (or your
   live domain). Log in with the admin password.
2. Type today's rates into the seven boxes. Press **Save rates**.
3. Press **Dry-run preview**. Wait a few seconds.
4. Read the summary:
    - "**N** will be updated" — that's the count of price changes.
    - "**N** skipped — price unchanged" — these products didn't move
      meaningfully (less than ₹1).
    - "**N** skipped — missing metafields" — these products are
      misconfigured. Click the list, open the products in Shopify, add
      the missing data, come back and dry-run again.
    - "**N** skipped — rate not set" — you left one of the seven rate
      boxes at 0. If that metal type isn't sold today, that's fine.
5. Review the **Changes** table. Scan the largest deltas — does it look
   right? (A 10% jump on every gold piece on a day when gold barely
   moved is a sign you typed `7,200` as `72,000`.)
6. Press **Apply recompute**. Confirm the dialog. Wait 10–30 seconds.
7. Read the result card:
    - **Updated**, **Skipped**, **Failed** counts.
    - If anything **Failed**, copy the error list and send to the dev.
      The failed products kept their old prices — nothing was corrupted.
8. Optionally open one product on the public site to spot-check the new
   price.

That's it. The cached pages are refreshed automatically as part of the
recompute — customers loading the site immediately after see the new
prices.

---

## Safety guarantees (what cannot go wrong)

- A product with bad / missing metafields **keeps its current Shopify
  price**. Recompute never writes ₹0 or NaN or partial values.
- A failed Admin API call on one product **does not abort** the rest of
  the run — the others still get their new prices.
- Every save and every recompute is **logged in the audit trail**
  (`/admin/audit`) with timestamp, operator name, and what changed.
- The "Apply recompute" button is **owner-only**. A standard editor
  login can view rates but cannot push them.
- If you accidentally apply with wrong rates, just save the correct
  rates and recompute again. No partial state to clean up.

## Failure modes (what to do if something looks wrong)

| Symptom                                          | What to check                                                                 |
|--------------------------------------------------|-------------------------------------------------------------------------------|
| "Shopify Admin API token not configured"         | Token expired or removed in Vercel env vars. Re-issue in Shopify custom app.  |
| "Too many recompute runs, slow down"             | Wait 5 minutes (rate limit). Or you really fat-fingered something.            |
| Dry-run shows ALL products as "missing metafields" | Probably the custom-data definitions aren't published. Re-check namespace/key. |
| Live site still shows old price after recompute  | Hard refresh once. Vercel/ISR usually updates within seconds.                  |
| "Owner role required"                            | Your account isn't in `ADMIN_OWNERS`. Ask the dev to add you.                  |
