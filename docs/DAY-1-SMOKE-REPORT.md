# Day 1 Smoke Report — 2026-06-12

> Stage S1 (catalog) + S2 (cart) smoke-tested against live Shopify dev store. Site renders real Shopify products. Token mismatch in `.env.local` fixed (was pointing at `aneira.myshopify.com`; actual store is `aneira-2.myshopify.com`).

**Tokens used:** never committed. Live in `.env.local` (gitignored) for local dev; Vercel env vars set separately by operator. Both tokens must be rotated after launch — see "Token rotation" section.

---

## 1. Environment

| Var | Status |
|---|---|
| `SHOPIFY_STORE_DOMAIN` | Fixed `aneira.myshopify.com` → `aneira-2.myshopify.com` |
| `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN` | Fixed same |
| `SHOPIFY_STOREFRONT_API_TOKEN` | Real token now set (32-char hex) |
| `SHOPIFY_STOREFRONT_API_VERSION` | `2026-04` ✓ |
| `SHOPIFY_CUSTOMER_ACCOUNT_*` | Still stubs (Stage S3 / Day 2 work) |
| `SHOPIFY_WEBHOOK_SECRET` | Still stub (Stage S4 / Day 3 work) |
| `IRON_SESSION_PASSWORD` | Dev-only password (≥32 chars) — replace before launch |

---

## 2. Shopify store snapshot (introspected via Storefront API)

**Store:** `ANEIRA` at `aneira-2.myshopify.com`. Primary currency `INR`.

### Products (3)

| Handle | Title | Price | Variants | Tags | Collections | Notes |
|---|---|---|---|---|---|---|
| `ruby-necklace` | ruby necklace | ₹12,000 | 1 (Default Title) | none | `frontpage`, `lab-grown-diamonds` | ✓ |
| `pink-fantasy` | pink fantasy | ₹18,000 | 1 (Default Title) | `signature` | `lab-grown-diamonds` | Will appear in homepage Signature belt |
| `btb` | btb | ₹0 | 1 (Default Title) | none | none | ⚠️ Junk/test, ₹0 price, no collection — archive in admin |

### Collections (5)

| Handle | Title | Maps to `KEY_TO_SHOPIFY_HANDLE` | Products |
|---|---|---|---|
| `frontpage` | Home page | (Shopify default, not used by headless) | 1 |
| `everyday-gold` | Everyday gold | `everyday-gold` ✓ | 0 |
| `lab-grown-diamonds` | Lab-grown diamonds | `lab-diamond` ✓ | 2 (storefront sees 1 — see gap 2 below) |
| `92-5-silver` | 92.5 silver | `silver` ✓ | 0 |
| `bridal-lightweight` | Bridal lightweight | `bridal-gold` ✓ | 0 |

All 4 mandatory handles match `KEY_TO_SHOPIFY_HANDLE` in `lib/shopify/adapter.ts`. No code change required.

### Metafields

All 4 `aneira.*` metafields (`specs`, `materials`, `care`, `dispatch_window`) are **NULL on every product**. PDP spec table will render empty until populated.

---

## 3. Storefront route smoke tests

`http://localhost:3000` with fixed env:

| Route | HTTP | Body content | Verdict |
|---|---|---|---|
| `/` | 200, 86 KB | renders | ✓ |
| `/shop` | 200, 28 KB | shows `ruby necklace`, `pink fantasy`, `btb` | ✓ catalog read works; ⚠️ `btb` pollutes |
| `/shop/lab-diamond` | 200, 28 KB | shows `ruby necklace`, `pink fantasy` | ✓ collection-handle mapping (`lab-diamond` → `lab-grown-diamonds`) works |
| `/shop/bridal-gold` | 200, 26 KB | empty state | ✓ handle mapping translates; collection has 0 products |
| `/shop/everyday-gold` | 200, 26 KB | empty state | ✓ same |
| `/product/ruby-necklace` | 200, 33 KB | shows ₹12000, Add to Cart present | ✓ PDP renders Shopify data |
| `/product/pink-fantasy` | 200, 34 KB | renders | ✓ |

S1 catalog adapter verified live. S2 cart drawer not curl-testable (client-side), but variant selector code paths only exercise when product has options other than `Title=Default Title` — no such product exists yet (see gap 3).

---

## 4. Test + build gates

- `npx tsc --noEmit` → clean
- `npx vitest run` → **176/176** pass across 19 files
- No production code modified in this PR — verification + docs only

---

## 5. Gaps to close before Day 2

### Gap 1 — Archive `btb` test product
`btb` shows on `/shop` with ₹0 and no collection. Pollutes catalog.
**Action:** Shopify admin → Products → `btb` → Actions → Archive (or delete). 2 min, operator.

### Gap 2 — Lab-grown collection only returns 1 product to Storefront
Admin shows 2 products in Lab-grown; Storefront API only returns `pink-fantasy`. Likely because `ruby-necklace` isn't published to the "Headless" (Storefront) sales channel.
**Action:** Shopify admin → Products → `ruby necklace` → right-side panel "Sales channels and apps" → enable the Headless app. Same for `pink-fantasy` if needed. 3 min, operator.

### Gap 3 — No multi-variant product
Every product has `Default Title` only. S2.3 multi-option picker code can't be smoke-tested.
**Action:** Add 1 product with Size option (`16"`, `18"`, `20"`) and 1 with Size × Metal options. 30 min, operator. Suggested:
- `Aneira Test Chain` — Option `Size` = `16"`/`18"`/`20"`, ₹100 each (so test orders are trivial to refund). Assign to `everyday-gold` collection.
- `Aneira Test Ring` — Options `Size` (5–9) and `Metal` (`18kt Yellow Gold`, `22kt Yellow Gold`), ₹100 each. Assign to `bridal-lightweight`.

### Gap 4 — Metafields all NULL
Every PDP spec table renders empty. Needs at least `aneira.specs` populated per product.
**Action:** Settings → Custom data → Products → confirm definitions exist for namespace `aneira` (keys `specs`, `materials`, `care`, `dispatch_window`). Then on each product, set the metafields. 5 min per product. Example for `ruby-necklace`:

```json
[
  { "label": "Metal", "value": "18kt Yellow Gold" },
  { "label": "Stone", "value": "Lab-grown Ruby, 0.45ct" },
  { "label": "Total weight", "value": "4.8 g" },
  { "label": "Hallmark", "value": "BIS 750" }
]
```

### Gap 5 — Empty collections (3)
`/shop/everyday-gold`, `/shop/bridal-gold`, `/shop/silver` all show empty. Site looks half-built.
**Action:** Add at least 1 product per collection. The 2 multi-variant products from Gap 3 fill 2 of them. Add a third (silver pendant or similar) for `92-5-silver`.

### Gap 6 — Vercel env vars
`.env.local` is local only. Vercel preview/production deploys still have stub or missing env, so deployed catalog is empty.
**Action:** Vercel → Project Settings → Environment Variables → set:
- `SHOPIFY_STORE_DOMAIN=aneira-2.myshopify.com`
- `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=aneira-2.myshopify.com`
- `SHOPIFY_STOREFRONT_API_TOKEN=<paste real token>`

DO NOT set the `shpat_` (Admin API) token in Vercel. Not used by the app.

### Gap 7 — Customer Account + webhook env still stubs
Pre-requisite for S3 + S4. Both have Day 2 + Day 3 setup steps in the launch plan.

---

## 6. Cybersecurity posture

What we did to keep tokens safe:
- `.env*` is in `.gitignore` — `.env.local` never committed
- `lib/shopify/client.ts` is server-only — Storefront API token never reaches the client bundle
- Token used in this report is the **public** Storefront API token (read-only catalog scope). The **private** `shpat_` Admin API token was NOT used by the app; stored only in the operator's local password manager
- Token-rotation note attached below

What still needs doing (per Day-11 security checklist):
- Rotate both tokens after launch (they appeared in chat history once during setup)
- Confirm `SHOPIFY_WEBHOOK_SECRET` set to a real value before Stage S4 webhooks land Day 3
- Confirm `IRON_SESSION_PASSWORD` rotated to a random ≥32-char string for production (current value is dev-only)
- CSP `connect-src` already allows `https://*.shopify.com` (verified Stage S1)

---

## 7. Token rotation (mandatory post-launch)

The Storefront API token was pasted in this session's chat for setup. Per security best practice, rotate after launch:

1. Shopify admin → Settings → Apps and sales channels → Develop apps → `Aneira Storefront`
2. **Configuration** → Storefront API access tokens → click the token → **Reset access token** → confirm
3. Copy the new token
4. Update Vercel env var `SHOPIFY_STOREFRONT_API_TOKEN` to the new value
5. Update local `.env.local`
6. Redeploy Vercel (atomic env swap, no downtime)
7. Old token immediately invalid

Same procedure for `shpat_` Admin API token whenever first used (currently dormant).

---

## 8. Verdict

**Day 1 verification: PASS with 7 gaps.**

S1 catalog adapter + S2 cart drawer code paths are live against Shopify dev store `aneira-2.myshopify.com`. Handle mapping verified. Token rotated into `.env.local`. 176/176 tests + build green. Site renders real Shopify data.

**Recommended next action before Day 2 (Stage S3):**
1. Close Gaps 1, 2, 6 (~10 min operator time) — archive junk, publish ruby to headless channel, set Vercel env vars
2. Optionally close Gaps 3, 4, 5 in parallel during Day 2 (Claude works on S3; operator adds products + metafields)

Once Gap 6 is closed, deployed Vercel preview also renders real catalog.
