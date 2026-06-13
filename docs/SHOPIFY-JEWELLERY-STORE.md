# Shopify Setup — Aneira Jewellery Store

Jewellery-specific Shopify configuration. Read this AFTER `docs/SHOPIFY-SETUP.md` (general operator runbook).

## 1. Store profile

**Settings → Store details**

| Field | Value |
|---|---|
| Store name | `Aneira` |
| Account email | `hello@aneira.co` |
| Customer email | `hello@aneira.co` |
| Industry | `Jewelry & accessories` |
| Address | Lalitha Thanga Maaligai, Adambakkam, Chennai 600088 |
| Phone | `+91 90000 00000` |
| Currency | **INR (Indian Rupee)** — locked, do not change later |
| Default weight unit | `gram` |
| Time zone | `(GMT+05:30) Chennai, Kolkata, Mumbai, New Delhi` |

**Why INR locked:** all prices on the storefront render via `inr()` formatter assuming rupees. Changing the store currency post-launch breaks every PDP.

## 2. Markets + tax

**Settings → Taxes and duties**

- India region → enable `Charge tax on products`.
- Add **GST 3%** (jewellery slab) as default tax rate. Lab-grown diamonds same slab.
- Optionally enable digital invoice generation (Shopify → Apps → KhataBook or Vyapar).

**Settings → Markets**

- Primary market: **India** only.
- Disable international markets at launch (return logistics + customs paperwork too complex for v1).

## 3. Catalog structure

### Product types

Use Shopify `Product type` field consistently. These power filter URLs.

| product_type | Examples |
|---|---|
| Ring | Engagement, eternity band, classic |
| Necklace | Pendant + chain |
| Chain | Standalone chain |
| Earring | Stud, hoop, chandelier |
| Bangle | Single, set |
| Bracelet | Chain bracelet, link |
| Pendant | Standalone pendant |
| Set | Bridal set (necklace + earrings + bangles) |

### Vendor

`Vendor = "Aneira"` for every product. Reserved if you ever resell partner pieces.

### Collections (mandatory)

Create exactly these 4 manual collections. **Shopify handles MUST match the right column below** — they are mapped to internal frontend keys via `lib/shopify/adapter.ts:KEY_TO_SHOPIFY_HANDLE` (single source of truth). If you change a Shopify handle, update that constant; nothing else in the app needs to know.

| Internal key (frontend) | Shopify handle (actual) | Title | Filter rule |
|---|---|---|---|
| `everyday-gold` | `everyday-gold` | Everyday Gold | Manual — daily-wear, lightweight gold |
| `bridal-gold` | `bridal-lightweight` | Bridal Lightweight | Manual — bridal-grade gold, kasu mala, vaddanam |
| `lab-diamond` | `lab-grown-diamonds` | Lab-Grown Diamonds | Manual — anything with lab-grown stones |
| `silver` | `92-5-silver` | 92.5 Silver | Manual — sterling silver pieces |

> **Important** (updated 2026-06-12): handles were remapped by Raghu's PR #9/#10 to match this dev store's actual collection handles. Storefront routes still use the internal keys (`/shop/silver`, `/shop/bridal-gold`), but the Shopify API queries translate them via the constant above.

### Smart collections (optional)

Auto-built sub-collections via product tags. Useful for editorial landings.

| Collection | Auto-rule |
|---|---|
| `new-arrivals` | Tag = `new` (last 30 days, manually managed) |
| `signature` | Tag = `signature` (homepage spotlight) |
| `under-25k` | Price < ₹25,000 |
| `gifts-50k` | Price ₹25,000–50,000 |

## 4. Per-product setup (jewellery checklist)

For EVERY product:

### Title

Short luxury copy. Pattern: `<piece name>` or `<piece name> · <hero detail>`.

- `Ila Stack Trio`
- `Soumya Pendant — 18kt`
- `Ananya Bridal Set`

NO ALL-CAPS. NO sale text in title (use Compare-at-price field).

### Description (HTML allowed)

3 paragraphs minimum:

1. **Story** — one sentence on the inspiration / motif.
2. **Craft** — what it is, hand-finished by master artisans, how long it takes.
3. **Wear** — when/how to wear, styling note.

Allowed HTML tags (storefront sanitizes the rest): `<em>`, `<strong>`, `<br>`, `<p>`, `<ul>`, `<li>`. Italics on key phrases for editorial feel.

### Media (CRITICAL)

- **Minimum 5 images per piece**. Square crop, 2000×2000 px, JPEG or WEBP.
- **First image = cover** (PDP hero + grid card). Hand-on-model or studio close-up.
- Image 2: alternate angle.
- Image 3: scale shot (on hand / on neck).
- Image 4: lifestyle (in styled context).
- Image 5: hallmark / certification close-up.
- Optional: 1 video (MP4 ≤ 50MB) for rotation/sparkle.

Alt text for each: `<piece name> – <view>` (e.g. `Ila Stack Trio – top-down`).

### Pricing

- **Price** — in INR, including 3% GST (set tax-inclusive in store settings).
- **Compare-at price** — only if running a launch / festival discount. Aneira positioning is luxury, NOT discount — leave blank by default.
- **Cost per item** — internal margin tracking (private, never shown).

**Daily gold rate adjustment** — the storefront shows a daily gold rate ticker (powered by `cms.metalPrices` in admin CMS, NOT Shopify). Product prices in Shopify are FIXED. Rationale: customers see today's rate as context, but the listed product price is what they pay (locks weight × rate at the time of listing + making charges).

### Variants

Aneira variants typically fall into these patterns:

#### Single-option products (most rings, earrings, pendants)

Option name: `Size`

| Piece | Size values |
|---|---|
| Ring | `5`, `6`, `7`, `8`, `9`, `10`, `11`, `12` (Indian US scale, equivalent) |
| Bangle | `2.4`, `2.6`, `2.8` (inches inner diameter) |
| Chain | `16"`, `18"`, `20"`, `22"` |
| Earring | usually no size (single variant) |
| Pendant | usually no size (single variant; the pendant is sized, chain length is separate SKU) |

#### Two-option products (e.g., chain + length + metal)

Option 1: `Size` (or `Length`)
Option 2: `Metal`

| Metal values |
|---|
| `18kt Yellow Gold` |
| `22kt Yellow Gold` |
| `18kt White Gold` |
| `Sterling Silver 925` |

#### Three-option products (bridal sets)

Option 1: `Size`
Option 2: `Metal`
Option 3: `Karat` (only for gold) — `18kt`, `22kt`, `24kt`

### Inventory

- Enable "Track quantity" on every variant.
- **Set actual stock**. Aneira pieces are often single-piece-only. Set `quantity = 1` for one-off pieces.
- Enable "Continue selling when out of stock" = **OFF** (luxury inventory: never oversell).

### Tags

Comma-separated. Used by smart collections + filter pills:

- Collection redundancy: `everyday-gold`, `bridal-gold`, `lab-diamond`, `silver`
- Featured: `signature` → homepage spotlight
- Recency: `new` → /shop sort
- Editorial: `monsoon-2026`, `bridal-2026` → links from `/edits/<slug>`
- Material: `gold-22kt`, `gold-18kt`, `silver-925`, `lab-diamond-0.5ct`, `pearl-akoya`
- Occasion: `bridal`, `everyday`, `gifting`, `traditional`, `modern`

### SEO

- Page title: `<piece name> – Aneira` (auto via theme — manual override only if shortening needed).
- Meta description: 140–155 chars, first sentence of product description.
- URL handle: lowercase-hyphenated (`ila-stack-trio`).

### Aneira metafields (REQUIRED for full PDP)

The PDP renders 4 metafields via `lib/shopify/adapter.ts:parseSpecsMetafield`. Configure in **Settings → Custom data → Products**.

| Namespace | Key | Type | Purpose |
|---|---|---|---|
| `aneira` | `specs` | JSON | Spec table on PDP |
| `aneira` | `materials` | Single line text | Material disclosure copy |
| `aneira` | `care` | Multi-line text | Care + cleaning guidance |
| `aneira` | `dispatch_window` | Single line text | "Ships in 3–5 days" / "Made to order, 4 weeks" |

`specs` value format (JSON array):

```json
[
  { "label": "Metal", "value": "18kt Yellow Gold" },
  { "label": "Total weight", "value": "4.2 grams" },
  { "label": "Stones", "value": "Lab-grown Diamond (E-VS1, 0.30ct)" },
  { "label": "Hallmark", "value": "BIS 750" },
  { "label": "Finish", "value": "Hand-polished" }
]
```

For bridal sets, add `Gold purity`, `Stone count`, `Necklace length` rows.

## 5. Payments

**Settings → Payments**

- **Shopify Payments** — enabled. Default rate 2.0% per transaction for Basic plan.
- **UPI / Razorpay / PayU** — add as alternate gateways. Indian customers prefer UPI for ≥30% of orders.
- **Wallets** — enable Paytm, PhonePe, Google Pay (via Razorpay gateway).
- **EMI** — enable Razorpay EMI (3/6/9/12 months for ₹50,000+ orders).
- **COD (Cash on Delivery)** — gated by pincode (wired in Stage G via Shiprocket). Default disabled in payments config — Shiprocket serviceability check enables it per pincode at checkout.

## 6. Shipping

**Settings → Shipping and delivery**

| Zone | Method | Rate | Carrier |
|---|---|---|---|
| India (all pincodes) | Insured ground (Shiprocket) | Free above ₹50,000, ₹150 below | Shiprocket → Delhivery / Bluedart / DTDC |
| Chennai (600001–600130) | Same-day local courier | ₹250 flat | Internal hand-delivery (manual) |

Set "Free shipping" threshold = ₹50,000 (matches Aneira brand voice; storefront banner reflects this).

**Insurance**: every order auto-insured for full declared value via Shiprocket. Mandatory for jewellery.

## 7. Returns + refunds

**Settings → Policies** → editable from Shopify admin (also editable from Aneira admin `/admin/policies`).

| Policy | Aneira default |
|---|---|
| Return window | 15 days from delivery |
| Condition | Unused, in original box with all tags + hallmark intact |
| Exchange | Yes, within 15 days, same or higher value |
| Custom orders | Non-returnable (engraving, custom-sized) |
| Refund method | Original payment method, 7–10 business days |

Sync these with Aneira admin's `/admin/policies` page (which writes to Supabase). Shopify policy is the legal one; Aneira CMS policy is what storefront renders. Keep both identical.

## 8. Webhooks (already in `docs/SHOPIFY-SETUP.md`)

Eight webhooks required. See main setup doc.

## 9. Test products

Before going live, create 3 test products to verify the integration:

| Test product | Why |
|---|---|
| Single-option ring (Size only) | Validates one-option picker |
| Two-option chain (Size + Metal) | Validates two-option pickers |
| Single SKU pendant (no options) | Validates default-variant flow |

Set each to ₹100 INR (so test orders are cheap to refund). Mark as `Draft` after testing — never publish test products.

## 10. Production cutover checklist

- [ ] Real product catalog uploaded (minimum 12 products to fill grid)
- [ ] All 4 mandatory collections populated
- [ ] Aneira metafields (`specs`, `materials`, `care`, `dispatch_window`) set on every product
- [ ] Daily gold rate set in Aneira admin (`/admin/metal-prices`)
- [ ] Tax (3% GST) configured + verified on test order
- [ ] Shipping rates configured + free-shipping threshold matches CMS banner
- [ ] Payment methods enabled (Shopify Payments + Razorpay)
- [ ] All 8 webhooks created and HMAC verified
- [ ] Policies synced between Shopify admin and Aneira `/admin/policies`
- [ ] At least 1 real test order completed end-to-end (browse → cart → pay → fulfill → cancel + refund)
- [ ] Shiprocket connected (Stage G) — pincode serviceability working
- [ ] Customer Account API tested with a real customer email

## 11. Operating cadence (after launch)

| Task | Owner | Frequency |
|---|---|---|
| Update daily gold rate in `/admin/metal-prices` | Operations | Daily before 10am |
| Add new pieces to Shopify catalog | Catalog manager | Weekly |
| Curate `/edits/<slug>` campaigns in Aneira admin | Marketing | Bi-weekly |
| Review audit log (`/admin/audit`) | Owner | Weekly |
| Review history versions (`/admin/history`) | Owner | Before major changes only |
| Refund/return processing | Operations | Daily |
| Customer enquiries | Support | Within 4 hours during business hours |

## 12. Things NOT to do

- **Don't** change store currency after launch — breaks all prices.
- **Don't** publish products without `aneira.specs` metafield — PDP spec table renders empty.
- **Don't** delete a product that has an order against it — Shopify will block. Archive instead.
- **Don't** edit prices on Shopify while a customer is in checkout — Shopify caches; race condition possible.
- **Don't** use Shopify's editorial blog — Aneira CMS owns the journal/edits/care/atelier content. Shopify blog stays empty.
- **Don't** add `noindex` to product pages — SEO matters.
- **Don't** bulk-import via CSV without validating the metafields — Shopify CSV doesn't round-trip metafields cleanly.

## 13. References

- Shopify Jewellery Store guide: https://help.shopify.com/en/manual/sell-online/jewelry
- Indian GST on jewellery: 3% on gold, 0.25% on rough diamonds, 3% on cut/polished
- BIS Hallmarking: mandatory since 2021 for ≥14kt gold
- Aneira architecture: `docs/superpowers/plans/2026-06-10-aneira-pre-shopify-completion.md`
- Aneira general setup: `docs/SHOPIFY-SETUP.md`
