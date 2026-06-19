# Aneira — Senior Site Audit (T-7 days to launch)

Date: 2026-06-17.
Auditors: 5 parallel cavecrew-reviewer subagents covering Bugs, UX,
Accessibility, Performance, Functional QA. Cross-checked + deduped.

Aneira positioning: luxury Indian jewellery atelier (heritage 1986).
Comparison set = Mejuri / Cartier / Boucheron, NOT Tanishq / CaratLane.

---

## 🔴 Critical — fix before launch

These are customer-promise breaches, broken flows, or trust signals that
go live wrong. Six findings.

### B1. DiscountModal form sends nowhere
`components/DiscountModal.tsx:157-161` — `onSubmit` only flips
`setStatus('success')`. Modal UI promises *"Your code ANEIRA10 is on its
way to {email}"* but no action call, no Supabase write, no Resend email.
Identical to the bug I fixed in Footer last week — DiscountModal is a
duplicate signup surface that the Footer fix missed. The customer
subscribes via the popup and **never receives the code**.
Fix: wire onSubmit → `subscribeNewsletterAction({ email, source: 'discount-modal' })`, mirror Footer's submitting/error state.

### B2. Buy Now closure captures stale `checkoutUrl`
`components/PDPView.tsx:129-147` — the while-loop reads `checkoutUrl`
from the closure captured at render time. When `addToCart` triggers a
re-render with the populated URL, the running closure never sees it.
Always falls through to the *"Checkout will open once your Shopify
store is live"* fallback toast, even on prod. **Buy Now is broken on
every PDP.**
Fix: use a ref (`checkoutUrlRef.current = checkoutUrl` updated in a
`useEffect`) and read it inside the loop; or refactor to subscribe to
the store-provider event and resolve a promise.

### B3. Footer "Help" + bottom links are `href="#"`
`components/Footer.tsx:38-42` (Help column) and `:135-137` (legal row
bottom). All point to `#`. Real pages exist at `/shipping`, `/returns`,
`/refund`, `/privacy`, `/terms`, `/cookies`. Customer cannot reach
return/shipping policies from the footer despite the pages shipping.
Indian luxury buyers especially read return policy before paying ₹50k+.
Fix: replace every `#` with the real route. 10 minutes.

### B4. Home journal section is unclickable
`app/page.tsx:353` — "All Stories" link has no `href`.
`app/page.tsx:356-369` — journal cards are bare `<div>` not `<Link>`.
Home → journal navigation is dead. SEO loss + content waste.
Fix: wrap each card in `<Link href={`/journal/${j.slug}`}>` and give
"All Stories" `href="/journal"`.

### B5. PDP price ignores selected variant
`components/PDPView.tsx:259` — price renders `inr(product.price)`,
never `selectedVariant.price`. When the customer picks a different
Karat/Metal/Size that carries a different price, the displayed price
stays stale until checkout. **Bait-and-switch at checkout** — worst
possible UX failure on a luxury site.
Fix: `inr(selectedVariant?.price ?? product.price)`.

### B6. PDP "Size guide" is a mailto link
`components/PDPView.tsx:342-344` — clicking opens the user's mail
client to ask LTM for sizing. On a luxury site, expecting the customer
to email the brand to get a sizing chart is friction that kills
ring conversion. Open competitor sites all have an inline size chart.
Fix (light): replace with a small modal/accordion containing the
standard Indian ring size chart. Or link to a static `/sizing` page.
1-2 hours.

---

## 🟡 Important — fix if time allows pre-launch

### F1. PDP back-button hard-reloads on /shop
`components/ShopView.tsx:101` — `window.location.href = '/'`. PDP
itself uses `router.push('/shop/' + collectionKey)` (correct). On the
shop page the back arrow blows up history. Minor.

### F2. Sign-in regression — config-side, not code
`.env.local` + `app/api/auth/login/route.ts:42-48` — `getOpenIdConfig()`
calls `https://aneira-2.myshopify.com/.well-known/openid-configuration`.
If that endpoint returns 404 (dev-store disabled / Customer Account API
not enabled), `auth/login` returns 503 "Login unavailable". Likely
cause of the "sign-in not working" report.
Action: in operator queue — verify Shopify Customer Account API is
enabled on the production store and the redirect URI in Shopify Admin
matches `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI`.

### F3. Search button shows fake toast
`components/Nav.tsx:70` — clicks fire `showToast('Search coming with
the backend')`. False affordance. Either hide the button until search
ships, or make it link to `/shop` as a graceful fallback.

### F4. Chrome saturation (6 sticky / overlay elements on first paint)
`app/layout.tsx:169-200` — MetalPriceBar + AnnouncementBar +
CookieConsent + DiscountModal + WhatsApp float + ScrollProgress.
Luxury sites run with ≤2 chrome elements visible. Mitigation: stagger
dismissal — cookie banner after 800ms (already done), DiscountModal
gated by exit-intent (already done), MetalPriceBar off by default until
admin enables. Acceptable but worth re-examining the layered effect
once real content is in.

### F5. PDP variant pickers + size buttons lack `aria-pressed`
`components/PDPView.tsx` option pills and size pills — they toggle
state but don't announce it to screen readers. WCAG AA boundary.
Fix: add `aria-pressed={isSelected}` to every pill button.

### F6. CookieConsent missing modal a11y baseline
`components/CookieConsent.tsx` — no `aria-modal="true"`, no Esc handler,
no focus trap, no return-focus on close. The DiscountModal has these;
the cookie banner does not.
Fix: copy the DiscountModal pattern.

### F7. Wishlist drawer empty for out-of-seed Shopify products
`components/Drawers.tsx:429-431` — drawer resolves saved wishlist IDs
via `getProduct(id)` from the static PRODUCTS seed only. If a customer
saves a live Shopify handle that isn't in the seed, header shows
"1 saved" but body is empty.
Fix: hydrate wishlist items from the live catalog via the Shopify
adapter, not the seed.

### F8. Reservation hold is invisible to customer
`lib/inventory/reservations.ts:7` — 12-minute hold is server-only; no
PDP / cart / drawer indicator. Customer doesn't know they're on a
clock. Adds confusion if they abandon and come back.
Fix: cart toast on add-to-cart "Held for you for 12 minutes" and a
small ticking pill in the cart drawer.

### F9. Rate-bar 12px gold-on-navy contrast risk
`components/MetalPriceBar.tsx` + globals — gold (`#C9A961`) on navy
(`#0F1A2C`) at 12px is borderline 4.5:1 (WCAG AA small-text). Should
be measured.
Fix: bump rate-bar text to 13px OR lighten the gold to
`var(--gold-soft)`.

### F10. HoverZoomStage aria-label may lie
`components/HoverZoomStage.tsx:56` — aria-label says "click to open
full-size gallery" but if the click → lightbox is intentionally
disabled per recent revert, the announcement misleads screen-reader
users.
Fix: condition the label on whether onClick is provided, or strip
"click to open" when it isn't.

### F11. Hero CTAs lack visual hierarchy
`app/page.tsx:94-100` — two equal-weight buttons. Default eye doesn't
know which is primary.
Fix: outline-style the secondary; or add arrow only to the primary;
or reorder so the primary visually dominates.

### F12. Bestseller + Sold-out badges collide
`components/ProductCard.tsx:46-64` — when both apply, layered badges
hide each other.
Fix: when sold-out is true, drop the bestseller badge.

---

## 🟢 Polish — post-launch if time

### P1. ImageLightbox statically imported on PDP
`components/PDPView.tsx:9` — lightbox component is in the PDP First
Load JS even though it renders only on click. ~2-3 KB.
Fix: `const ImageLightbox = dynamic(() => import('./ImageLightbox'), { ssr: false })`.

### P2. PostHogProvider posthog-js loaded at module top
`components/PostHogProvider.tsx:4` — posthog-js bloats First Load JS
on every route before the consent check runs.
Fix: dynamic import inside the useEffect, after consent is granted.

### P3. CSS bloat on routes that don't need it
`app/layout.tsx:5-6` — `editorial.css` (626 LOC) + `cinema.css`
(536 LOC) ship on every route but are used only by journal/home.
Fix: move to route-specific imports (e.g. import in `app/journal/layout.tsx`).

### P4. ScrollProgress sets state on every scroll event
`components/ScrollProgress.tsx:9-13` — unthrottled. Causes TBT on
low-end mobile.
Fix: rAF guard (match HeroParallax pattern).

### P5. Reveal MutationObserver re-runs querySelectorAll site-wide
`components/Reveal.tsx:25-26` — `subtree:true` on document.body.
Fix: scope to specific sections or debounce.

### P6. loadProductByHandle called twice per PDP
`app/product/[id]/page.tsx:35-52` — once in `generateMetadata`, once
in the body. Shopify SDK dedupes but React `cache()` would be cleaner.

### P7. globals.css inline base64 logos (~28KB)
Move logos to next/image or external SVG files.

### P8. CookieConsent forces `window.location.reload()` on accept
Reloads the page to re-init PostHog. Disruptive — cart re-sync, scroll
lost, animations reset. Re-init PostHog without reload.

### P9. Wishlist account page is a placeholder
`app/account/wishlist/page.tsx:29` — *"Rich wishlist grid ships when
storefront resolves variant GIDs."* Currently shows count only. Drawer
heart still works. Polish post-launch.

### P10. PDP Enquire CTA is visually de-emphasized
`components/PDPView.tsx:419-425` — small link at bottom. For luxury
positioning, Enquire is often equally prominent (custom design /
private viewing pathway).

---

## Fix plan (priorities + branches)

Sequence each as its own branch + PR so you can review individually.

| PR | Findings closed | Effort |
|----|-----------------|--------|
| `fix/launch-blockers-batch-1` | B1 (discount modal), B3 (footer #), B4 (journal nav) | 1h |
| `fix/pdp-variant-price` | B5 (live variant price) | 30m |
| `fix/pdp-buy-now-race` | B2 (Buy Now closure) | 1h |
| `fix/pdp-size-guide` | B6 (inline size chart) | 2h |
| `fix/launch-blockers-batch-2` | F1, F3, F5, F6, F10 | 2h |
| `fix/a11y-modal-baseline` | F6 + F10 + a11y polish | 2h |
| `perf/launch-batch` (P1, P2, P4, P5) | post-launch optional | 3-4h |

If only six hours available before Day 14: ship `fix/launch-blockers-batch-1` + `fix/pdp-variant-price` + `fix/pdp-buy-now-race` + `fix/pdp-size-guide` + `fix/launch-blockers-batch-2`. Defer perf to Week 1 post-launch.

---

## Verified strengths (do not regress)

- ✓ Empty cart + wishlist drawer copy ("Your cart is quiet for now")
- ✓ Discount modal trigger logic (10s + 65% scroll + exit intent)
- ✓ Legal pages are substantive CMS-driven, not boilerplate
- ✓ Brand 404 + brand error boundary
- ✓ Newsletter copy + 10% off offer
- ✓ Empty collection fallback message
- ✓ Trust accordion on PDP (BIS, insured shipping, 15-day policy)
- ✓ Footer heritage line "Master artisans since 1986"
