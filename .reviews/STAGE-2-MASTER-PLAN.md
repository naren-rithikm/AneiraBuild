# Stage 2 Master Plan — Luxury Storefront + Architecture Upgrade

**Date:** 2026-06-10
**Driven by:** `.reviews/STAGE-2-UI-AUDIT.md` (UI score 20.5/30) + user feedback ("doesn't look like a real luxury jewellery brand, still looks like a personal project, no space for banners") + competitive benchmark against Tiffany, Cartier, Bulgari, Van Cleef, Mejuri, Catbird, Aurate, Tanishq, Mia by Tanishq.

**Headline diagnosis (from audit + benchmark):**

The editorial layer is genuinely luxurious. The commerce + merchandising layers are not. Five compound gaps create the "personal project" feel:

1. Zero merchandising surfaces. No banner, announcement bar, campaign slot, or seasonal scaffolding anywhere.
2. Account scaffold ships unstyled (BLOCK-1, BLOCK-2 in audit).
3. Drawer + modal a11y absent. Focus leaks. SR users cannot complete primary actions.
4. Real luxury jewellery sites have an editorial library, an atelier provenance page, store-locator, customer reviews, gift services, founder story, press wall, bridal services. Aneira ships exactly zero of these.
5. The site reads like an editor's portfolio: gorgeous typography, no commerce muscle.

---

## What real luxury brands do that Aneira does not

Reference benchmark distilled from Tiffany & Co., Cartier, Bulgari, Van Cleef & Arpels, Mejuri, Catbird, Aurate, Tanishq, Mia by Tanishq:

| Feature | Tiffany | Cartier | Bulgari | Mejuri | Catbird | Tanishq | **Aneira current** |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Top announcement bar (campaigns, free-ship, store hours) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Hero with editorial CTA + secondary CTA | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Below-hero campaign banner row | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Editable lookbook landing pages (`/lookbook/...`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Journal / Editorial / Magazine | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | partial (3-card stub) |
| Founder / Maison / Heritage page | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Atelier / Workshop provenance | ✓ | ✓ | ✓ | — | ✓ | ✓ | inline-only |
| Press / "As featured in" carousel | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Customer reviews per product | ✓ | partial | partial | ✓ | ✓ | ✓ | ✗ |
| Verified-purchase badge on reviews | ✓ | — | — | ✓ | ✓ | ✓ | ✗ |
| Q&A on PDP | ✓ | — | — | — | ✓ | ✓ | ✗ |
| Gift services (wrap, note, card) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Gift card e-commerce | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Store locator with map | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Book-an-appointment in-store | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | mailto-only |
| Virtual consultation booking | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| WhatsApp concierge (India staple) | — | — | — | — | — | ✓ | ✗ |
| Bridal consultation booking | — | ✓ | ✓ | — | — | ✓ | ✗ |
| Newsletter with first-purchase gift | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | DiscountModal (intrusive) |
| Cart-drawer "complete the look" upsell | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Free-shipping progress bar in cart | — | — | — | ✓ | ✓ | ✓ | ✗ |
| PDP variant picker (metal/karat/size) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | size only |
| PDP related products | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PDP recently viewed | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Inventory badge (in stock / low / out) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Notify-me when back in stock | — | — | — | ✓ | ✓ | ✓ | ✗ |
| Mobile sticky add-to-cart bar | — | — | — | ✓ | ✓ | ✓ | ✗ |
| PLP filter sidebar | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | chips only |
| PLP sort dropdown that works | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | partial (no-op for newest/featured) |
| PLP pagination / load more | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ (`first: 100`) |
| Care guide library | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Lab-grown diamond education | ✓ | partial | partial | partial | ✓ | partial | ✓ (homepage section) |
| Metal-price ticker (India staple) | — | — | — | — | — | ✓ | partial (admin-editable) |
| Currency selector (₹ / $ / £) | ✓ | ✓ | ✓ | ✓ | — | — | ✗ |
| Language selector (en / regional) | ✓ | ✓ | ✓ | — | — | partial | ✗ |
| Account: orders / addresses / wishlist / preferences | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | scaffold-only (3 of 4 404) |
| Policy pages (privacy, returns, shipping, T&C, refund, cookie) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| FAQ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Cookie consent banner | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| 404 / 500 / loading branded | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Sitemap.xml / robots.txt | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Site-level Organization JSON-LD | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | partial (PDP only) |
| Analytics + Pixel + Sentry | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |

**Verdict:** Aneira ships 8 of the 40+ commerce-grade features the reference set ship. The editorial pillar (typography, hero choreography, palette) outscores most of the reference set. Stage 2 closes the commerce + merchandising gap.

---

## Stage 2 Sub-stages (sequenced)

12 sub-stages, ~10–14 dev days. Each ships as its own commit on `feat/stage-2-luxury-storefront`.

### Stage 2.0 — Foundation: design tokens + section primitives (0.5 day)

Land the architectural primitives every later stage depends on.

- `lib/design/tokens.ts` — TS export of every CSS custom property so server code can render inline styles using the same palette and scale.
- `components/sections/` — extract every page-section pattern into `Section`, `SectionHead`, `ContainerNarrow`, `ContainerWide`, `Hero`, `Strip`, `EditorialBand` primitives. Replace inline `style={{}}` overrides on `app/page.tsx` (FLAG-4, FLAG-5).
- Add design tokens for:
  - `--danger`, `--success`, `--warn` (replaces FLAG-16 raw `#c0392b`)
  - `--surface-1` (cream), `--surface-2` (ivory), `--surface-3` (navy), `--surface-4` (navy-deep)
  - `--radius-card`, `--radius-pill` (storefront stays sharp; admin uses `--radius-card`)
- Update `app/account/page.tsx` to use tokens instead of inline padding.

### Stage 2.1 — Account scaffold completion (BLOCK-1, BLOCK-2 · 0.5 day)

- Add `.account-nav` + `.account-nav-item` CSS to `enhancements.css` with brand styling.
- Create stub branded pages:
  - `app/account/orders/page.tsx` ("Your orders will appear here once your first piece is on its way.")
  - `app/account/wishlist/page.tsx` ("Saved pieces show up here. Tap the heart on any piece to begin.")
  - `app/account/addresses/page.tsx` ("Add a shipping address to speed up checkout.")
  - `app/account/profile/page.tsx` (placeholder)
- All four marked `// TODO(shopify):` for real data wiring in Phase 10.
- `app/account/layout.tsx` already guards via `getCustomerAccessTokenReadOnly` — verified.

### Stage 2.2 — Branded error / loading / 404 / 500 (BLOCK / FLAG-9 · 0.5 day)

- `app/not-found.tsx` — branded 404 with Cormorant headline, link to `/shop` + `/`.
- `app/error.tsx` (client) — branded error boundary with "Something quiet went wrong" copy.
- `app/global-error.tsx` — app-shell-level error.
- `app/loading.tsx` — brand-styled skeleton with `ProductCard` placeholders.
- Per-route loading: `app/shop/loading.tsx`, `app/product/[id]/loading.tsx`, `app/account/loading.tsx`.

### Stage 2.3 — Accessibility hardening (BLOCK-3, BLOCK-4, BLOCK-5 · 0.5 day)

- `Drawers.tsx`:
  - `aria-hidden={drawer !== name}` and `inert={drawer !== name}` on each `<aside>`.
  - `useRef` to focus the close button on open; restore opener focus on close.
  - Track opener trigger in `StoreProvider`.
- `DiscountModal.tsx`:
  - ESC binding to call `dismiss()`.
  - `useEffect` to focus first input on `status === 'visible'`.
  - Wrap email/tel with `<label className="sr-only">` (and `Footer.tsx:69`).
- `Toast.tsx`: add `role="status" aria-live="polite"`.
- Gold-on-cream contrast (BLOCK-5):
  - `globals.css:395 .pdp-offer` → `color: var(--navy)`.
  - `DiscountModal.tsx:146` success `<span class="label">` → `color: var(--navy)`.
  - Keep decorative `::before` accents (they don't convey content).
- Nav account icon (FLAG-7) → real `<Link href="/account">` not toast.

### Stage 2.4 — Banner architecture (BLOCK-6 · 1.5 days · **THE BIG ONE**)

Ships the merchandising scaffolding the site has never had. This is the single most important Stage 2 deliverable per the user's complaint.

**Concept:** A generic `<BannerSlot id="...">` component that reads from CMS, scheduled with `validFrom` / `validUntil`, with 6 named insertion points the site renders by default.

**CMS extension** (extends `lib/cms/types.ts`):

```ts
export type CmsBanner = {
  id: string;
  slot: BannerSlot;
  enabled: boolean;
  validFrom: string | null;   // ISO
  validUntil: string | null;  // ISO
  variant: 'minimal' | 'rich' | 'image';
  eyebrow: string;
  titleHtml: string;
  body: string;
  ctaText: string;
  ctaHref: string;
  image?: string;             // for 'image' variant
  textColor: 'navy' | 'cream' | 'gold-soft';
  bgColor: 'cream' | 'ivory' | 'navy' | 'navy-deep' | 'gold';
};

export type BannerSlot =
  | 'announce'         // sticky top of every page
  | 'home-pre-hero'    // above the hero
  | 'plp-top'          // above PLP grid (per collection)
  | 'pdp-mid'          // between specs and shipping accordion
  | 'cart-upsell'      // inside cart drawer below lines
  | 'footer-pre';      // pre-footer campaign card
```

**Insertion points (visual placement):**

```
┌──────────────────────────────────────────────────────────────┐
│ [announce]  ✦ Free insured shipping on orders over ₹50,000 ✦│ ← sticky, dismissible
├──────────────────────────────────────────────────────────────┤
│                                                              │
│             ┌──[home-pre-hero]──────────────────┐            │
│             │ NEW · Bridal Lightweight 2026     │            │
│             │ ──────                            │            │
│             │ Hand-finished, ready Diwali       │            │
│             │ Discover →                        │            │
│             └───────────────────────────────────┘            │
│                                                              │
│                 [ HERO SECTION ]                             │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  Shop > Everyday Gold                                        │
│             ┌──[plp-top]────────────────────────┐            │
│             │ FROM THE WORKSHOP                  │            │
│             │ The Ila stack — three bands,       │            │
│             │ infinite combinations.             │            │
│             │ See the trio →                     │            │
│             └────────────────────────────────────┘            │
│  [PRODUCT GRID]                                              │
├──────────────────────────────────────────────────────────────┤
│  [PDP gallery]   │  [PDP info]                              │
│                  │  ...                                      │
│                  │  ┌──[pdp-mid]──────────────────┐         │
│                  │  │ Crafted to order in 14 days  │         │
│                  │  │ Includes BIS hallmark, GIA   │         │
│                  │  │ certification, gift box.     │         │
│                  │  └──────────────────────────────┘         │
│                  │  [shipping accordion]                     │
├──────────────────────────────────────────────────────────────┤
│ Cart drawer                                                  │
│  [cart lines]                                                │
│  ──────                                                      │
│  [cart-upsell] "Complete the look — Ila Stack at ₹54,800"   │
│  [subtotal + checkout]                                       │
├──────────────────────────────────────────────────────────────┤
│  [pre-footer-banner]                                         │
│  ──────                                                      │
│  COMING THIS DIWALI · Bridal 2026                            │
│  Lightweight, lasting, yours.                                │
│  Reserve a preview →                                         │
│                                                              │
│  [FOOTER]                                                    │
└──────────────────────────────────────────────────────────────┘
```

**Implementation:**
- `lib/cms/banners.ts` — public reader.
- `app/admin/(panel)/banners/page.tsx` — admin editor.
- `components/banners/BannerSlot.tsx` — single rendering component, picks variant.
- `components/banners/AnnouncementBar.tsx` — special — sticky, dismissible via cookie.
- Insertions wired into `app/page.tsx`, `app/shop/[filter]/page.tsx`, `app/product/[id]/page.tsx`, `components/Drawers.tsx`, `components/Footer.tsx`, `app/layout.tsx` (announce).

### Stage 2.5 — Editorial + provenance pages (1.5 days)

Real luxury brands have editorial library + heritage story. Aneira ships them.

- `app/journal/page.tsx` — magazine index, reads `cms.journals` extended (full articles).
- `app/journal/[slug]/page.tsx` — long-form article layout (drop cap, pullquote, images, related posts).
- Extend CMS:
  ```ts
  export type CmsJournalArticle = {
    id: string;
    slug: string;
    tag: string;
    read: string;
    image: string;
    title: string;
    excerpt: string;
    bodyHtml: string;           // sanitized
    author: string;
    publishedAt: string;
    pullquote?: string;
    relatedSlugs?: string[];
  };
  ```
- `app/maison/page.tsx` — Aneira heritage (since 1986), founder story, workshop pictures, master craftsmen names + portraits.
- `app/atelier/page.tsx` — flagship store provenance, Chennai address, hours, map embed, in-person booking CTA.
- `app/atelier/book/page.tsx` — appointment booking form (consultation type, date, name, email, phone, preference notes) → Resend email + Supabase row.
- `app/care/page.tsx` — care guide library (cards: gold, silver, lab-grown, pearls, hallmark verification).
- `app/care/[topic]/page.tsx` — long-form care article.
- `app/lab-grown/page.tsx` — full education page (the homepage strip is great, the full page is missing).

### Stage 2.6 — Service pages: gift, store, contact, FAQ, press (1 day)

- `app/gift/page.tsx` — gift wrap, personalized note, gift card (placeholder for Phase-10 Shopify gift card SKU).
- `app/contact/page.tsx` — store contacts, WhatsApp deep-link, phone, email, hours, atelier map.
- `app/stores/page.tsx` — store locator (Chennai flagship + future locations).
- `app/faq/page.tsx` — CMS-editable FAQ groups (Bridal, Lab-Grown, Sizing, Care, Shipping, Returns, Custom Orders).
- `app/press/page.tsx` — press wall (logo carousel + featured story cards). CMS-editable.

### Stage 2.7 — Policy pages + cookie consent (0.5 day)

- `app/(legal)/privacy/page.tsx`
- `app/(legal)/terms/page.tsx`
- `app/(legal)/returns/page.tsx`
- `app/(legal)/shipping/page.tsx`
- `app/(legal)/refund/page.tsx`
- `app/(legal)/cookies/page.tsx`
- `app/(legal)/layout.tsx` — shared minimal-chrome layout.
- All sourced from `cms.legal.{slug}.bodyHtml` (sanitized) with default placeholder copy (India-specific GST + consumer protection).
- `components/CookieConsent.tsx` — branded ribbon, localStorage + cookie persist, three-state choice (Accept / Necessary only / Customize). Blocks GA4 / PostHog until consent.

### Stage 2.8 — Sitemap, robots, manifest, favicons, site-level JSON-LD (0.5 day)

- `app/sitemap.ts` — enumerate static + CMS catalog + journal slugs.
- `app/robots.ts` — allow `/`, block `/admin`, `/api/auth/*`, `/account`.
- `app/manifest.ts` — Aneira PWA manifest.
- `app/icon.tsx` + `app/apple-icon.tsx` — SVG-generated favicons.
- `app/layout.tsx` — inject Organization + WebSite JSON-LD via `safeJsonLd`.

### Stage 2.9 — Storefront UX upgrades (1.5 days)

**Nav:**
- Search → real `predictiveSearch` UI (Storefront query placeholder; UI ready).
- Account icon → `<Link href="/account">` (FLAG-7).
- Add cart count badge from `cartCount` store value (already exposed).
- Add wishlist count badge.
- WhatsApp concierge button (sticky bottom-right on mobile).

**PLP (`ShopView`):**
- Filter sidebar (collection, price range, metal, in-stock toggle).
- Sort dropdown that actually works (newest / price asc / price desc) — wire `loadProductsByCollection` to accept sort.
- "Load more" pagination via Storefront `pageInfo.endCursor`.
- Top banner slot wired.
- "View as: grid / list" toggle (optional).

**PDP:**
- Variant picker for metal/karat (currently size-only) — read from `product.variants[].selectedOptions` for real Shopify; synthesize for static.
- Mobile sticky add-to-cart bar (`position: sticky; bottom: 0` < 768px).
- Recently viewed strip (localStorage-backed).
- "Notify me when back in stock" UI (Phase-10 wiring).
- Real PDP zoom lightbox (FLAG-2).
- Reviews section (CMS-driven placeholder; Phase-10 import from Shopify Reviews app).

**Cart drawer:**
- "Complete the look" upsell strip (cart-upsell banner slot).
- Free-shipping progress bar (₹X to free shipping).
- Move "Reserve via WhatsApp" CTA when checkoutUrl unavailable (FLAG-3).

**Footer:**
- 4-column layout (Shop / Service / Atelier / Connect).
- Newsletter signup (Stage 3 wiring).

### Stage 2.10 — Architecture refactors (1 day)

Per audit findings on coupling + missing abstractions:

- Split `actions/admin.ts` (350+ lines) into:
  - `actions/admin/auth.ts`
  - `actions/admin/products.ts`
  - `actions/admin/site-content.ts` (hero, journals, testimonials, collections, trust, metalPrices)
  - `actions/admin/uploads.ts`
  - `actions/admin/banners.ts` (new)
- Extract `lib/cms/store.ts` Supabase + filesystem backends into `lib/cms/backend/supabase.ts` and `lib/cms/backend/fs.ts`. `store.ts` becomes thin dispatcher.
- Move `inr()` from `lib/products.ts` to `lib/format/money.ts`.
- Move variant helpers (`resolveVariantId`, `stubVariantId`, `isStubVariantId`) to `lib/cart/variant.ts`.
- `lib/products.ts` becomes pure static seed (no behaviors).
- Branded variant type: `type VariantId = string & { __brand: 'VariantId' }`.
- `lib/catalog-adapter.ts` merge logic into pure function `mergeCmsOverShopify(shopify, cms)` for testability.
- `components/StoreProvider.tsx` decomposed:
  - `useCart()` hook (lines, count, addToCart, change, remove, checkoutUrl)
  - `useWishlist()` hook (set, toggle)
  - `useDrawer()` hook (drawer name, openDrawer, closeDrawers)
  - `useToast()` hook (message, showToast)
  - `StoreProvider` becomes thin composer.
- New `docs/`:
  - `CONTEXT.md` — top-level domain glossary
  - `docs/domain.md` — Product, Variant, Cart, Customer, Order, CMS Document, Banner
  - `docs/decisions/` — ADRs (one per major decision, esp. CMS-over-Shopify merge, Supabase-vs-filesystem dispatch)

### Stage 2.11 — Analytics + observability + newsletter (0.5 day)

- `lib/analytics/posthog.ts` — PostHog client init, consent-gated.
- `lib/analytics/gtag.ts` — GA4 init, consent-gated.
- `lib/sentry.ts` — server + client.
- Update CSP in `next.config.mjs` for PostHog + Sentry + GA4 hosts.
- `lib/email.ts` — recreate Resend wrapper.
- `actions/newsletter.ts` — subscribe action + Supabase `newsletter_subscribers` migration.
- Footer + DiscountModal newsletter forms wired.

### Stage 2.12 — Lighthouse + brand integrity pass (0.5 day)

- Run Lighthouse on home, PDP, PLP, account drawers-open. Fix every Critical/Serious finding.
- Verify italic `<em>` brand rule across all new pages.
- Verify gold-on-dark vs navy-on-light contrast everywhere.
- Mobile pass at 360px viewport.
- Touch targets ≥ 44×44 px.

---

## Definition of Done

- [ ] All 6 BLOCK findings from STAGE-2-UI-AUDIT closed.
- [ ] All 20 FLAG findings addressed or explicitly deferred with phase tag.
- [ ] 6 banner insertion points live + CMS-editable.
- [ ] 4 account sub-routes branded (orders / wishlist / addresses / profile).
- [ ] 4 error/loading routes branded (`not-found.tsx`, `error.tsx`, `global-error.tsx`, `loading.tsx`).
- [ ] Editorial + provenance: journal index + article, maison, atelier, atelier booking, care guide, lab-grown education page.
- [ ] Service: gift, contact, stores, FAQ, press.
- [ ] Policy: privacy, terms, returns, shipping, refund, cookies + consent banner.
- [ ] Site infra: sitemap, robots, manifest, favicons, Org JSON-LD.
- [ ] Storefront UX: variant picker, mobile sticky CTA, recently viewed, real PDP zoom, filter sidebar, real sort, pagination, count badges, WhatsApp concierge.
- [ ] Architecture refactors landed.
- [ ] Analytics + Sentry + Newsletter live.
- [ ] Lighthouse: Performance ≥ 90, A11y ≥ 95, SEO ≥ 95, Best Practices ≥ 95 on home + PDP.
- [ ] `npm run build` ✓ · `tsc --noEmit` clean · 130+ tests pass.

---

## Effort estimate

| Stage | Day count |
|---|---:|
| 2.0 — Design tokens + section primitives | 0.5 |
| 2.1 — Account scaffold | 0.5 |
| 2.2 — Error / loading / 404 | 0.5 |
| 2.3 — A11y (drawer, modal, contrast) | 0.5 |
| 2.4 — Banner architecture | 1.5 |
| 2.5 — Editorial + provenance pages | 1.5 |
| 2.6 — Service pages | 1.0 |
| 2.7 — Policy pages + cookie consent | 0.5 |
| 2.8 — Site infra | 0.5 |
| 2.9 — Storefront UX | 1.5 |
| 2.10 — Architecture refactors | 1.0 |
| 2.11 — Analytics + Sentry + Newsletter | 0.5 |
| 2.12 — Lighthouse + brand pass | 0.5 |
| **Total** | **10.0** |

---

## Execution start: Stages 2.0 → 2.4 in this PR

Sub-stages 2.0 (tokens), 2.1 (account scaffold), 2.2 (error/loading), 2.3 (a11y), 2.4 (banners) ship in this first PR — they close all six BLOCK findings plus the user's banner complaint, which is the highest-leverage chunk.

Stages 2.5 → 2.12 ship in follow-up PRs.
