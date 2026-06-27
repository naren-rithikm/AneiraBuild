# Cashfree checkout gap — what's broken, what's shipped, what's next

**Status as of PR #49 (2026-06-22):** Cashfree-backed `/checkout` route is **deliberately bypassed**. Cart drawer "Proceed to Checkout" and PDP "Buy It Now" now both route to Shopify's hosted checkout. The `/checkout` page + `/api/checkout/cashfree` route + `lib/cashfree/client.ts` remain in the tree but are unreachable from any UI.

## What was broken

The Cashfree-backed checkout took payment but **never created a Shopify order**. End-to-end:

```
1. Cart drawer → router.push('/checkout')
2. /checkout renders CheckoutView, POST /api/checkout/cashfree
3. createOrder() at Cashfree → payment_session_id
4. Cashfree JS SDK opens hosted payment page
5. Customer pays
6. Cashfree redirects to /checkout/status?order_id=ANE-<uuid>
7. CheckoutStatusView polls GET /api/checkout/cashfree
8. Cashfree confirms PAID
9. Cart cleared locally + "Payment received" screen shown
10. <NOTHING>
```

There is no step that creates a Shopify Order from the Cashfree PAID confirmation. As a result:

- **No `orders/paid` webhook fires** → invoice pipeline never runs → no Tax Invoice email + no PDF.
- **No Shiprocket pipeline runs** → no shipment row, no AWB, no label, no manifest.
- **No `/account/orders` entry** → customer can't see their order or download an invoice.
- **No record in Shopify Admin** → operator can't see the sale; finance can't reconcile against Cashfree settlement.

**Net effect:** Cashfree has the money. We have nothing. Customer waits for an invoice that never arrives.

## What ships in PR #49

A surgical re-route — no Cashfree code deleted (to keep the option open for later):

1. **`components/Drawers.tsx`** — cart drawer "Proceed to Checkout" button now navigates to `useStore().checkoutUrl` (Shopify cart's hosted checkout URL). Falls back to a soft "Checkout unavailable" toast when the URL is null (stub env). The button is disabled when `checkoutUrl` is null.

2. **`components/PDPView.tsx`** — Buy It Now now `addToCart()`s the variant, polls briefly for the Shopify cart sync to populate `checkoutUrl`, then redirects to it. Same hosted-checkout path. Existing `setBuyNow()` localStorage write is kept so any bookmarked `/checkout?mode=buynow` URL is harmless.

Both paths now produce a real Shopify order on payment success. The downstream invoice + Shiprocket pipelines pick it up automatically — no other changes needed.

## What "Shopify hosted checkout" gives you

- Razorpay-backed payment (the standard Shopify Payments India integration)
- 3D Secure / OTP / UPI / wallets handled by Shopify
- GST tax calculation at line + invoice level
- Real shipping rates (Shiprocket or Shopify's regional)
- Customer Account API session continuity (signed-in customers see their saved addresses)
- `orders/paid` webhook → fully wired into invoice + Shiprocket
- Refund handling via Shopify Admin → fires `orders/cancelled` (also wired)

## What's lost

- Custom-branded /checkout page Aneira styling (the page exists in the tree but is unreachable)
- Direct Cashfree integration (if Cashfree was preferred for non-Shopify-Payments reasons)
- The pincode-check + form-prefill flow on /checkout

## What's needed to bring Cashfree back

Two options:

### Option A — Build the Cashfree → Shopify Admin API bridge

1. Re-add `SHOPIFY_ADMIN_API_TOKEN` env (partner removed in PR #34).
2. On Cashfree PAID confirmation (GET `/api/checkout/cashfree`), call the Shopify Admin GraphQL `orderCreate` mutation to create a Shopify order from the persisted cart + payment metadata.
3. Set `financial_status: 'paid'` so `orders/paid` fires immediately.
4. Tag with Cashfree transaction id for reconciliation.
5. Add `/api/webhooks/cashfree` to catch payment-status updates the customer might miss (browser crash, network).
6. Add refund hook — Cashfree refund → Shopify refund (or the inverse).

Estimated effort: 8-12 hours + careful test. Risk: bridge edge cases (partial fulfillment, taxes, idempotency between Cashfree webhook + status poll).

### Option B — Stay on Shopify hosted checkout permanently

Delete `/checkout` + `/api/checkout/cashfree` + `lib/cashfree/client.ts`. Use Shopify's branding controls to skin the hosted checkout in Aneira's palette (cream/navy/gold + Cormorant). Shopify Plus offers more checkout customization; standard plan offers logo + colors.

Estimated effort: 30 min to delete + a few hours of operator-side Shopify Admin branding tweaks.

## Recommendation

**Ship PR #49 as-is for launch.** It removes the money-loss bug without deleting code that might be wanted later. After launch, decide between Option A or B based on customer feedback + brand requirements.

If Cashfree was specifically chosen for transaction fees or settlement cycle reasons, Option A is the path. Otherwise Option B is simpler and lower-risk.
