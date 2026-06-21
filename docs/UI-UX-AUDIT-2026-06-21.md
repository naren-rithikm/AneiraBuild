# Aneira UI/UX audit — 2026-06-21 (T-4 days)

Two-front audit:
- **Partner's new surface** since 2026-06-20 (combined filter bar, swatches,
  star-only badge, jewellery-type collections, dropped sort, PDP cleanup).
- **Sluggishness root cause** for the "buttons feel sluggish, 1-3s late"
  complaint — measured first, then code-traced.

Build snapshot: shared First Load JS = 87.5 kB, PDP First Load = 177 kB,
Shop = 174 kB. 11 client components hydrate on every route from
`app/layout.tsx`.

---

## 🔴 Launch-blocking

### S1 — Filter chip "active" state never highlights after navigation
`components/ShopView.tsx:141` compares `filter === f.key`. After
`feat(shop): jewellery-type collections` (52c53cc), `f.key` is now the
**Shopify handle** (e.g. `bridal-lightweight`) but the URL path still
carries the **internal collectionKey** (e.g. `bridal-gold`). The
equality test is always false → no chip ever shows as active. Customer
clicks a filter, page reloads, can't tell which one is active. **Visible
broken state across the whole shop.**

Fix: in ShopView, run the URL filter through `KEY_TO_SHOPIFY_HANDLE`
(or its inverse) before the compare. Or store both `key` and `handle`
on each `ShopFilter` row.

### S2 — Tag filter URLs break with spaces
`lib/catalog-adapter.ts:140` builds tag filter keys as `tag-${rawTag}`.
A Shopify tag like `"best seller"` becomes route `/shop/tag-best seller`
— space in path, Next.js `[filter]` segment fails to match.

Fix: slugify (lowercase + `[\s_]+ → -` + strip non-word). Match the
slug-builder on the consumer side too.

### S3 — `posthog-js` imported at module top of `PostHogProvider`
`components/PostHogProvider.tsx:4` — `import posthog from 'posthog-js'`
at the file scope. This goes into the **shared chunk** that hydrates
on EVERY route. ~20-50 kB gzipped (≈30% of the 87.5 kB shared budget)
before the consent check even runs. Direct contributor to "click does
nothing for 1-3s" on first interaction.

Fix: move the import inside the consent-granted branch of the
`useEffect`:
```ts
useEffect(() => {
  if (!hasAnalyticsConsent()) return;
  (async () => {
    const posthog = (await import('posthog-js')).default;
    posthog.init(KEY, { api_host: HOST });
  })();
}, []);
```
Estimated impact: −200-400 ms hydration delay site-wide.

### S4 — `Reveal.tsx` MutationObserver on `document.body` with `subtree:true`
`components/Reveal.tsx:26` — re-runs `querySelectorAll('.reveal:not(.in)')`
on every DOM mutation site-wide. During hydration React mutates the DOM
thousands of times; the observer fires per-mutation, hammering main
thread → main contributor to "buttons feel late."

Fix: switch to a single root-level `IntersectionObserver` that listens
for entries on the existing reveal nodes (no MutationObserver needed),
OR scope the MutationObserver to the page's main content container
with `subtree: false` + `childList: true`, OR debounce 100 ms.
Estimated impact: −150-300 ms main-thread blocking during hydration.

---

## 🟡 Important

### S5 — Tag + jewellery-type chips force a full server navigation
`components/ShopView.tsx:138-145` — every chip is a `<Link href="/shop/<key>">`.
For collections this is necessary (Shopify query changes). For tags +
types, the full product list is already loaded; an in-page state
update + `history.replaceState` would be near-instant. Today every chip
costs an RSC fetch (~1-2 s on Indian mobile).

Fix: keep `<Link>` for collection chips; switch tag + type chips to
`onClick` with the existing `filterProducts` helper.

### S6 — `useStore()` per ProductCard subscribes every card to the full store
`components/ProductCard.tsx:25` — calls `useStore()` for `isWished` +
`toggleWishlist`. The context value carries 13+ fields; any mutation
(wishlist, cart qty, drawer open, toast, cartBump) re-renders every
card on the grid. 12-card shop = 100+ re-renders per wishlist tap.

Fix: split the StoreProvider context into smaller slices (cart / wishlist /
ui), OR memoize ProductCard with React.memo + pass `isWished` +
`onToggle` as props from a parent that subscribes once.

### S7 — `ScrollProgress` setState on every scroll, no rAF guard
`components/ScrollProgress.tsx:13` — known from earlier audit. Wrap in
`requestAnimationFrame`. −50-100 ms INP spike on first scroll during
the hydration window.

### S8 — All three drawers mounted at all times
`components/Drawers.tsx:148` — Mobile + cart + wishlist drawers all
render their JSX even when closed (~100 LOC each, with `<Image>` and
event handlers). Adds to hydration time on every route.

Fix: conditional render on the `open` flag, OR lazy-load via
`dynamic(() => import('./MobileDrawer'), { ssr: false })`.

### S9 — Filter row visual chaos on mobile
The combined chip bag (collections + tags + types) wraps into 3-4
ragged rows on small viewports. All chips share `.filter-chip` styling
— no visual hierarchy between "Bridal Gold" (a real collection) and
"bestseller" (a tag). Customer can't tell categories apart.

Fix: group + label visually:
- Add a small dimmer subheading or vertical divider between groups
- OR horizontal scroll with `overflow-x: auto` + scroll-snap on
  mobile, instead of multi-row wrap
- OR collapse tags + types into a "Filter by" dropdown below
  collection chips

---

## 🟢 Polish

### S10 — Sort state is dead code
`components/ShopView.tsx:20-37` — `sort` field still in `FilterState`
and URL parse, but the UI control was removed in `df9be6d`. Old
`?sort=price` URLs apply silently. Not a bug, but the dead branch
should go.

### S11 — Buy Now polls 50 ms × up to 600 ms
`components/PDPView.tsx:162-172` (was earlier audit B2). The fix
landed via `checkoutUrlRef`, but the polling pattern is still a
sub-second perceived stall. Replace with a Promise that resolves
when the store provider's `setCheckoutUrl` runs.

### S12 — Hero image `alt=""`
Empty alt on the home hero `<Image>` (`app/page.tsx`). Decorative is
debatable, but a luxury site's hero is content; some text would help
SEO + assistive tech.

### S13 — Tag filter key has duplicate-name risk
A collection labelled "Chains" AND a jewellery type "Chains" would
appear as two visually identical chips with different routes. Operator
risk; not blocking, but worth documenting.

---

## Recommended fix order

| Step | What | Effort | Visible to user? |
|---|---|---|---|
| **1** | S1 + S2 (filter chip active + tag URL slug) | 1 h | YES — fixes broken filter UX |
| **2** | S3 + S4 (posthog dynamic + reveal observer) | 2 h | YES — kills the "feels sluggish" complaint |
| **3** | S5 (tag/type chips in-page) | 1 h | YES — instant filter response |
| **4** | S7 + S8 (rAF + drawer lazy) | 1 h | partial — INP polish |
| **5** | S6 (split store context) | 2 h | YES — grid no longer thrashes on wishlist tap |
| **6** | S9 (filter row mobile design) | 2 h | YES — clarity on mobile |
| Defer | S10-S13 | post-launch | minor |

Total: ~9 h for steps 1-5, doable across 2 PRs over the next 24 h.
Steps 1-3 in one PR (`fix/ui-ux-batch-1`) covers everything the user
will actually feel.
