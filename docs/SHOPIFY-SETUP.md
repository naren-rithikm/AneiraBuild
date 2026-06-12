# Shopify Setup — Operator Guide

This guide is for the operator who has just activated a Shopify Basic plan and needs to wire it to the Aneira Next.js storefront. Follow it once per environment (dev, preview, production).

## 1. Create a Custom App in Shopify Admin

1. Log in to `https://<shop>.myshopify.com/admin`.
2. **Settings → Apps and sales channels → Develop apps → Create app**.
   - App name: `Aneira Storefront`.
   - App developer: yourself.
3. Click **Configure Storefront API scopes** and enable:
   - `unauthenticated_read_product_listings`
   - `unauthenticated_read_product_inventory`
   - `unauthenticated_read_product_tags`
   - `unauthenticated_read_collection_listings`
   - `unauthenticated_write_checkouts`
   - `unauthenticated_read_customers` (optional, for cart buyer attribution)
4. Click **Configure Customer Account API**:
   - Application type: `Web`
   - Application URLs:
     - Callback URL: `https://<vercel-domain>/api/auth/callback`
     - JavaScript origins: `https://<vercel-domain>`
   - Save and grab the Client ID.
5. **Install app**. Confirm the install prompt.
6. Reveal the **Storefront API access token**. Copy it.
7. Reveal the **Customer Account API client ID** and **Customer Account API URL** (looks like `https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql`).

## 2. Set environment variables

### Local development (`.env.local`)

```bash
SHOPIFY_STORE_DOMAIN=<shop>.myshopify.com
SHOPIFY_STOREFRONT_API_TOKEN=<token>
SHOPIFY_STOREFRONT_API_VERSION=2026-04

SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID=<client-id>
SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=http://localhost:3000/api/auth/callback
SHOPIFY_CUSTOMER_ACCOUNT_API_URL=https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql

SHOPIFY_WEBHOOK_SECRET=<set after webhook config>

NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=<shop>.myshopify.com
```

### Vercel (Project → Settings → Environment Variables)

Same set as above. Per environment:

- **Production**: `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=https://aneira.co/api/auth/callback`
- **Preview**: `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=https://<preview-domain>/api/auth/callback`

Remove `SKIP_ENV_VALIDATION=1` once real tokens are in. Vercel build will then validate env at build time.

## 3. Map collections

The storefront uses stable **internal keys** in its routes (`/shop/<key>`),
types and CMS. Those keys are translated to this store's real Shopify
collection handles in ONE place: `KEY_TO_SHOPIFY_HANDLE` in
`lib/shopify/adapter.ts`.

Current mapping (the live `aneira-2` store uses Shopify's default handles):

| Internal key (routes/UI) | Shopify collection handle | Type |
|---|---|---|
| `everyday-gold` | `everyday-gold` | Manual |
| `bridal-gold` | `bridal-lightweight` | Manual |
| `lab-diamond` | `lab-grown-diamonds` | Manual |
| `silver` | `92-5-silver` | Manual |

If you rename a Shopify collection handle, update **only** the right-hand side
of `KEY_TO_SHOPIFY_HANDLE` — nothing else in the app needs to change.

## 4. Add products

For each product:

1. **Title** — short luxury copy (e.g. "Ila Stack Trio").
2. **Description** — HTML allowed; storefront sanitizes via `cleanCmsHtml`.
3. **Media** — upload 3–5 high-res (1400×1400 min, square crop) JPEG or WEBP. Order matters; first image is the PDP cover.
4. **Pricing** — set in INR. Aneira shop currency must be INR.
5. **Inventory** — set stock per variant. Enable "Track quantity".
6. **Variants** — at least one. For sized rings: `Option name = Size`, values `5,6,7,8,9,10`. For metals: `Option name = Metal`, values `18kt Yellow Gold`, `22kt Yellow Gold`, etc.
7. **Tags** — add `signature` to feature on homepage. Add collection handles for redundancy: `everyday-gold`, `lab-diamond`.
8. **Collections** — assign to one of the 4 collections above.
9. **SEO** — title + meta description.

## 5. Configure webhooks

**Settings → Notifications → Webhooks**. Create one webhook per event:

| Event | URL | Format |
|---|---|---|
| Product update | `https://<vercel-url>/api/webhooks/shopify` | JSON |
| Product deletion | same | JSON |
| Inventory levels update | same | JSON |
| Order creation | same | JSON |
| Order update | same | JSON |
| Order fulfillment | same | JSON |
| Order cancellation | same | JSON |
| App uninstalled | same | JSON |

After saving the first webhook, Shopify displays a webhook signing secret. Copy and set as `SHOPIFY_WEBHOOK_SECRET` in Vercel + `.env.local`.

> **Verify HMAC.** Hit "Send test notification" on each webhook and check Vercel logs for `webhook: HMAC verified`. A mismatch means `SHOPIFY_WEBHOOK_SECRET` is wrong.

## 6. Smoke test the storefront

```bash
# locally
npm run dev
```

Open `http://localhost:3000`. Verify:

- [ ] `/shop` shows products fetched from Shopify (check Network tab → `<shop>.myshopify.com/api/2026-04/graphql.json` request).
- [ ] `/shop/bridal-gold` shows only products in the `bridal-gold` collection.
- [ ] `/product/<handle>` shows real Shopify title, price, description.
- [ ] Variant selector populates from Shopify `options[].values[]`.
- [ ] "Add to Cart" creates a Shopify cart (covered fully in Stage S2).
- [ ] "Proceed to Checkout" redirects to `<shop>.myshopify.com/cart/...` (Stage S2).
- [ ] Customer Account Sign-in redirects to `shopify.com/authentication/...` (Stage S3).

If `/shop` still shows the static seed products (e.g. "Slim Rope Chain"), it means the catalog adapter is in fallback mode. Check:

```bash
node -e 'console.log(process.env.SHOPIFY_STOREFRONT_API_TOKEN?.slice(0,5))'
```

If it logs `stub_`, the real token isn't set. If it logs nothing, the env file isn't loading.

## 7. Token rotation

When rotating the Storefront API token:

1. Generate a new one in Shopify admin (do not delete the old one yet).
2. Update Vercel env var + redeploy (Vercel does atomic env swap on next deploy).
3. Confirm new token works.
4. Delete the old token from Shopify admin.

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `/shop` shows seed products | `stub_` token still set | Update env, redeploy |
| 401 on Storefront API | Token revoked or wrong shop domain | Re-issue token, check `SHOPIFY_STORE_DOMAIN` |
| 403 on Customer Account | Callback URL mismatch | Match `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI` to the URL configured in Shopify admin |
| Webhook 401 | HMAC mismatch | Set correct `SHOPIFY_WEBHOOK_SECRET` |
| Webhook spam (replay) | Idempotency dedupe failed | Check Upstash Redis config (logs show `webhook: Redis dedupe failed, allowing dispatch`) |
| Cart drawer doesn't persist | Cart-id cookie issue | Stage S2 — verify `cartCookieName` middleware |

## 9. References

- [Shopify Storefront API](https://shopify.dev/docs/api/storefront)
- [Customer Account API](https://shopify.dev/docs/api/customer)
- [Webhook delivery](https://shopify.dev/docs/apps/webhooks/configuration/https)
- Aneira architecture notes: `docs/superpowers/plans/2026-06-10-aneira-pre-shopify-completion.md` (this plan)
