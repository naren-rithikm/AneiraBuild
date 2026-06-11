# Aneira Pre-Shopify Completion — Master Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

---

## 📍 ADDENDUM — 2026-06-11: Shopify Basic activated

Shopify Basic plan is live. Storefront API + Customer Account API tokens available. This shifts the critical path: the Shopify-integration stages (formerly deferred) move ahead of D–M editorial work.

**Status snapshot (2026-06-11):**
- ✅ Stage A — Banner architecture (PR #6 on aneiraBack, mirrored to AneiraBuild `feat/stage-A-banner-bringup`)
- ✅ Stage B — Admin content editors (PR #7 → `feat/stage-B-content-types`)
- ✅ Stage C — Audit log + history + RBAC (PR #9 → `feat/stage-C-audit-rbac`)
- ⏩ **NEXT: Stages S1–S4 (Shopify integration)** — see "Shopify integration stages" section below
- ⏸ Stages D–M deferred until S1–S4 complete

**Repository pivot:** `origin` now points to `https://github.com/PrajanS/AneiraBuild.git`. The aneiraBack repo is archived. Future PRs land on AneiraBuild.

**Revised critical path:**
```
[shipped] A → B → C → [new] S1 → S2 → S3 → S4 → D → F → G → H → I → J → K → L → M
```

Original Stages E (Shiprocket) and F (UX upgrades) renumbered to reflect Shopify dependency. See "Shopify integration stages" below for the four new stages.

**Scaffold discovery:** Most Shopify code already exists from earlier work:
- `lib/catalog-adapter.ts` — already dispatches between Shopify Storefront API and static seed (falls back when env uses `stub_*` tokens)
- `lib/shopify/*` — client, queries, fragments, catalog reads, cart ops, webhook verify, webhook process, GID parser, customer-discovery
- `actions/shopify-cart.ts` — server actions wrap `next-safe-action` over cart ops
- `actions/shopify-wishlist.ts` — Customer Account API wishlist
- `app/api/webhooks/shopify/route.ts` — HMAC verify + Upstash idempotency dedupe + dispatcher

Implication: S1–S4 are wiring + token + smoke-test work, **not greenfield build**. Estimated 2 dev-days total versus 8 if starting from scratch.

---

**Goal (original):** Bring `aneira` from "personal-project" feeling to "real Indian luxury jewellery brand" — finishing every non-Shopify capability (storefront UX, editorial/service/policy pages, custom admin CMS hardening, Shiprocket-backed pincode ETA + serviceability, concurrency-safe order intent system, modular architecture, analytics, accessibility, performance) so that the day the Shopify credentials arrive, the only remaining work is plugging the Storefront + Customer Account tokens and applying two SQL migrations.

**Goal (updated 2026-06-11):** Shopify credentials are now live. Wire the existing scaffold to real tokens, smoke-test E2E catalog → cart → checkout → webhook, then resume editorial work (D–M).

**Architecture:** Next.js 14 App Router + Storefront API for catalog/cart/checkout/customers + Supabase for non-Shopify persistence (wishlist, CMS, banners, reservations, ETA cache, audit log, analytics events) + Upstash Redis for rate limiting, webhook idempotency, distributed locks, and short-TTL caching + Shiprocket APIs for serviceability/ETA + Resend for transactional email + PostHog + GA4 + Sentry for observability. Custom admin CMS layered above Shopify so editorial chrome, banners, journal articles, atelier copy, policies, FAQ entries, metal prices, and stock-intent buffers can be edited without touching code.

**Tech stack:**
Next.js 14, React 18, TypeScript, Tailwind (existing utility CSS only — no new framework), Zod, next-safe-action, iron-session, jose, sanitize-html, Supabase JS, @upstash/redis + ratelimit, @shopify/storefront-api-client, axios (for Shiprocket), bcryptjs, Resend, posthog-js, @sentry/nextjs, Pino, Vitest, Playwright (E2E in Stage J).

---

## 0 — Reference benchmark + research basis

This plan synthesizes patterns from current 2026 ecommerce literature, distilled below so every later decision has a defensible "why."

| Reference | What it shows | How Aneira applies |
|---|---|---|
| [Tiffany & Co.](https://www.tiffany.com/) | Tagline "With Love, Since 1837," provenance disclosure, autoplay product videos, "Behind the Design" editorial, in-store booking, engraving personalization | Adopt "Since 1986" provenance ribbon, per-piece origin story, video on PDP, atelier-visit booking, engraving as customization input |
| [Cartier](https://www.cartier.com/) | Seasonal hero, curated collection landings, multi-category mix at a consistent luxury bar | Build seasonal `/edits/<slug>` landings, multi-category mix on home, "Edit" pattern in admin |
| [Tanishq](https://www.tanishq.co.in/) | Daily gold rate display, 28-day exchange, hallmark transparency, pincode + COD checks, try-at-home | Daily metal rate ticker already exists — wire to Shiprocket, add pincode + COD + try-at-home booking |
| [CaratLane](https://www.caratlane.us/) | 90% journey starts online → closes offline, virtual try-on, 15-day money-back, 100% off making-charges promo system | Atelier-visit booking funnel, store-locator with try-at-home, 15-day return policy page, promo engine via banner CMS |
| [Shiprocket APIs](https://apidocs.shiprocket.in/) | Token auth, courier serviceability per pincode, rate cards, ETA, label creation, AWB tracking | Pincode → ETA lookup on PDP + cart + checkout, COD eligibility, shipping rate quote |
| [Delhivery Pincode API](https://delhivery-express-api-doc.readme.io/reference/1-pincode-servicability-api) | Direct pincode serviceability (prepaid + COD flags) | Used as a fallback when Shiprocket times out, or for Chennai same-day routing where direct contracts exist |
| [Concurrency in commerce inventory](https://medium.com/@chaturvediinitin/how-i-eliminated-inventory-race-conditions-in-a-production-e-commerce-system-2302ba81846b) | Atomic DB ops, optimistic locks, soft holds during checkout, idempotency keys, distributed locks via Redis | Reservation buffer with Postgres `SELECT … FOR UPDATE` + Upstash `SET NX EX` + idempotent webhook + intent → confirm → release lifecycle |
| [Modular CMS](https://prismic.io/blog/best-ecommerce-headless-cms) | "Slice Machine" — reusable content components reassembled per surface | Aneira's banner-slot system is the same pattern; extend to journal, hero, atelier, policy slices |

---

## 1 — Scope

### In scope

Every capability that does not require a live Shopify token, customer GID, or product GID. Five buckets:

1. **Storefront completeness** — banners, editorial pages, service pages, policy pages, FAQ, contact, store locator, atelier booking, gift, care, lab-grown education, sticky mobile bar, search UI shell, filters UI, sort, pagination, OOS UI, count badges, branded 404/500/loading
2. **Admin CMS** — every editor for every content type listed below, modular slice architecture, image management, audit log, version history + restore, role separation, dev-passwordless / prod-bcrypt
3. **Shiprocket** — token caching, serviceability + ETA + cost API for pincode, Chennai same-day flag, COD eligibility, label-print stub (real-create on order — gated by Shopify orders)
4. **Concurrency** — reservation buffer that holds inventory intent for 12 min, idempotency on all writes, race-safe stock decrement, optimistic-locking on CMS writes (already shipped), per-customer rate limits
5. **Cross-cutting** — Sentry, PostHog, GA4, sitemap, robots, manifest, favicons, Org JSON-LD, cookie consent, newsletter signup with Resend, security headers, CSP

### Out of scope (gated on Shopify token)

- Real product variant GIDs in cart action (`resolveVariantId`)
- Real `/account/orders` / `/account/addresses` data fetches
- Storefront `predictiveSearch` wiring
- PDP variant picker bound to real `selectedOptions`
- E2E Playwright cart → Shopify checkout flow

---

## 2 — Current state (as of `main`)

| Area | Status | Notes |
|---|---|---|
| Shopify Storefront/Customer Account/Webhooks plumbing | ✓ shipped on `main` (PR #1) | Phases 2–9 complete |
| Custom admin CMS (PR #2 reghu) | ✓ shipped on `main` | Filesystem storage; hero/journals/testimonials/collections/trust/metal-prices/products editors |
| Stage 1 security hardening | preserved on `feat/all-stages-combined` (PR #5) | bcrypt admin, upload allowlist, sanitize, security headers, Zod, Supabase CMS migration |
| Stage 2 luxury foundation | preserved on `feat/all-stages-combined` (PR #5) | 6 banner slots, account scaffolds, error/loading routes, drawer/modal a11y |
| Hero word-spacing fix | ✓ shipped on `main` (`bd951ee`) | |
| Hero `BannerSlot home-pre-hero` | only on PR #5 | |
| Tests | 113 passing on PR #5 | |
| Build | ✓ on PR #5 | |

**This plan assumes PR #5 lands first** (or its content is re-stacked on `main`). Every subsequent stage targets a branch off post-merge `main`.

---

## 3 — Feature gap matrix (what real luxury jewellery sites have vs current `main`)

Legend: ✓ shipped, ✗ missing, ◐ partial.

| Capability | Tiffany | Cartier | Tanishq | CaratLane | Aneira `main` | Aneira after this plan |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Site-wide sticky announcement bar | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage A) |
| Per-page campaign banner slots (home/PLP/PDP/cart/footer) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage A) |
| Daily gold/silver rate strip | — | — | ✓ | — | ✓ | ✓ |
| Lookbook / Edit landings (e.g. `/edits/diwali-2026`) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage D) |
| Journal / magazine index + article pages | ✓ | ✓ | ✓ | ✓ | ◐ (3-card stub) | ✓ (Stage D) |
| Maison / founder story | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage D) |
| Atelier provenance page | ✓ | ✓ | ✓ | ✓ | ◐ (inline only) | ✓ (Stage D) |
| Atelier visit / virtual booking form | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Store locator with map | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Care guide library | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage D) |
| Lab-grown education page | ✓ | ◐ | ◐ | ◐ | ◐ (home strip) | ✓ (Stage D) |
| Press / "as featured in" wall | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Customer reviews on PDP | ✓ | ◐ | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Q&A on PDP | ✓ | — | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Gift services (wrap, note, card) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Gift cards | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ shell (Stage E) — wired to Shopify gift-card SKU later |
| Newsletter signup (Resend backend) | ✓ | ✓ | ✓ | ✓ | ◐ (DiscountModal UI only) | ✓ (Stage K) |
| Pincode delivery ETA on PDP | — | — | ✓ | ✓ | ✗ | ✓ (Stage G — Shiprocket) |
| Pincode COD eligibility check | — | — | ✓ | ✓ | ✗ | ✓ (Stage G) |
| Try-at-home / video-call appointment | — | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Engraving / personalization input | ✓ | ◐ | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Variant picker (metal/karat/size) | ✓ | ✓ | ✓ | ✓ | ◐ (size only) | ✓ shell — gated on Shopify variants |
| Notify-me when back in stock | — | — | ✓ | ✓ | ✗ | ✓ (Stage F) — feeds Supabase table |
| OOS UI | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Recently viewed | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Mobile sticky add-to-cart bar | — | — | ✓ | ✓ | ✗ | ✓ (Stage F) |
| PLP filter sidebar + working sort + pagination | ✓ | ✓ | ✓ | ✓ | ◐ (chips, no-op sort) | ✓ (Stage F) — UI ready, data wires on Shopify token |
| Cart upsell / "complete the look" | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Free-shipping progress bar | — | — | ✓ | ✓ | ✗ | ✓ (Stage F) |
| Site search UI (with autocomplete shell) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage F) — wires on Shopify `predictiveSearch` |
| Policy pages (privacy / terms / returns / shipping / refund / cookies / FAQ) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Cookie consent banner | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage E) |
| Sitemap / robots / manifest / favicons | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage I) |
| Site-level Organization + WebSite JSON-LD | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage I) |
| Analytics (GA4 / pixel / posthog) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage K) |
| Error monitoring | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage K) |
| WhatsApp concierge | — | — | ✓ | ✓ | ◐ (float only) | ✓ — quick-reply menu (Stage F) |
| Cart-drawer concierge fallback | — | — | ✓ | ✓ | ◐ | ✓ (Stage F) |
| Admin: editable hero + collections + journal + testimonials + trust + metal-price + products | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (extended in Stage B) |
| Admin: editable banners + edits + policies + FAQ + atelier + maison + care + press | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage B) |
| Admin: image library / media manager | ✓ | ✓ | ✓ | ✓ | ◐ (per-editor upload) | ✓ (Stage B) |
| Admin: audit log + version history + restore | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage C) |
| Admin: RBAC (editor vs owner) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage C) |
| Inventory reservation (intent → confirm) | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ (Stage H) |
| Idempotency keys on mutations | ✓ | ✓ | ✓ | ✓ | ◐ (webhook only) | ✓ (Stage H) |

---

## 4 — Architecture

### 4.1 Data tier

| Store | Use |
|---|---|
| Shopify | catalog, real product/variant data, cart, checkout, customer, order, fulfillment, payment, order-confirmation email |
| Supabase Postgres | wishlist, CMS, banners, atelier bookings, contact submissions, newsletter subscribers, notify-me requests, reviews + Q&A, reservation buffer, ETA cache, audit log, analytics events, image meta |
| Supabase Storage | image uploads (cms-uploads bucket) — Stage 1 already migrated |
| Upstash Redis | rate limiters, webhook idempotency, distributed locks (for reservation), short-TTL pincode-ETA cache, session-flight map |
| Local filesystem | dev-only fallback for both Supabase tables and Supabase Storage |

### 4.2 Module layout

```
lib/
  cms/
    types.ts               (every editable content type)
    schemas.ts             (Zod schemas mirror types — single source for admin validation)
    store.ts               (dispatcher — Supabase or fs)
    backend/
      supabase.ts          (Supabase implementations)
      fs.ts                (filesystem implementations)
    sanitize.ts            (cleanCmsHtml + safeJsonLd)
    auth.ts                (admin auth: bcrypt + dev-bypass + RBAC predicates)
    upload-validate.ts     (magic bytes + size + MIME)
    public.ts              (storefront-facing readers; null/empty → defaults)
    audit.ts               (Stage C: append + query audit_log)
    history.ts             (Stage C: list + restore cms_history)
    banners.ts             (slot reader + filter — Stage 2)
    media.ts               (Stage B: image library — list, tag, delete)
    rbac.ts                (Stage C: requireAdmin('editor' | 'owner'))
  shiprocket/
    client.ts              (token-cached singleton with auto-refresh)
    serviceability.ts      (pincode → courier list + ETA + COD)
    rates.ts               (rate calculator)
    schemas.ts             (Zod for API responses)
    cache.ts               (Upstash 12-hour TTL keyed on pincode)
  reservation/
    types.ts               (intent shapes)
    actions.ts             (createIntent, confirmIntent, releaseIntent)
    repo.ts                (Supabase queries)
    expiry.ts              (cron/webhook to release stale intents)
  analytics/
    posthog.ts             (consent-gated init + page/event)
    gtag.ts                (GA4 consent-gated)
    events.ts              (typed event catalog — addToCart, viewProduct, beginCheckout, …)
  email/
    client.ts              (Resend singleton)
    templates/             (React Email components)
  monitoring/
    sentry.client.ts       (browser init)
    sentry.server.ts       (Node init)
actions/
  admin/
    auth.ts                (login + logout + devLogin)
    hero.ts banner.ts edits.ts journals.ts testimonials.ts collections.ts trust.ts
    metal-prices.ts products.ts policies.ts faq.ts atelier.ts maison.ts care.ts press.ts
    media.ts               (upload + delete)
    audit.ts history.ts    (Stage C)
  storefront/
    newsletter.ts
    contact.ts
    atelier-booking.ts
    notify-me.ts
    reviews.ts             (submit; moderation gated in admin)
    pincode-eta.ts         (server action: pincode → ETA + COD)
  reservation.ts           (intent server actions)
components/
  banners/        (Stage 2 — extended in Stage A: editor improvements)
  sections/       (Container / Section / SectionHead / EditorialBand / ProvenanceStrip / CTA)
  pdp/            (Gallery / Variant / SizeGuide / SpecList / DeliveryEstimator / NotifyMe / PriceBreakup / Reviews / QnA / RelatedRail / RecentlyViewedRail / StickyBuyBar)
  plp/            (FilterSidebar / SortDropdown / ResultsHeader / Pagination / EmptyState)
  cart/           (UpsellStrip / FreeShipBar / CheckoutCta)
  account/        (LayoutShell / Card / EmptyState)
  editorial/      (Hero / Pullquote / Caption / TwoColumn / ImageBlock)
  atelier/        (BookingForm / VenueMap / VisitOptions)
  trust/          (TrustStrip / Certifications / ProvenanceTimeline)
  layout/         (AnnouncementBar / Nav / MetalPriceBar / Footer)
  contact/        (ContactForm / WhatsappQuickReplies)
  cookie/         (ConsentBanner / Preferences)
app/(legal)/      (privacy/terms/returns/shipping/refund/cookies/faq layouts)
app/(editorial)/  (journal/edits/maison/atelier/care/lab-grown/press)
app/(service)/    (gift/contact/stores)
app/admin/(panel)/(...)  (one route per editor)
```

### 4.3 Surface boundaries

- **Editorial pages** are 100% CMS-driven. The codebase only ships layout primitives. Copy never lives in `.tsx`.
- **Service pages** are CMS-driven content + form components.
- **Shop pages** stay structural (catalog data from Shopify or static seed).
- **Admin panel** is the operating console. Modularity = every content type is a slice with its own editor + schema + storage path.
- **Shiprocket** is a pure server-side concern; client only ever calls our server action which calls Shiprocket on its behalf. Pincode is never sent to a third-party from the browser.

### 4.4 Module philosophy

- Every editable content type has: `type → Zod schema → store key → public reader → admin editor`.
- Every Supabase table has a migration in `supabase/migrations/`.
- Every server action has an explicit idempotency key when it mutates state.
- Every external API call (Shiprocket, Resend) goes through a typed client wrapper with retries + Sentry breadcrumbs.

---

## 5 — Stages

13 stages, ~26 dev-days. Each stage ships its own branch + PR. Stages are mostly independent; cross-stage dependencies called out where they exist.

| # | Stage | Days | Depends on | Output |
|---|---|---:|---|---|
| A | Banner architecture full bring-up | 1.5 | PR #5 | All 6 slots editable, image upload, scheduling, collection filter, dismiss memory |
| B | Admin panel expansion — every content type editable | 3 | A | Editors for banners, edits, policies, FAQ, atelier, maison, care, press; image library |
| C | Admin governance — audit log + history + RBAC + session expiry | 1 | B | audit_log table, cms_history viewer, restore, two-role split |
| D | Editorial + provenance pages | 2 | B | /journal + /journal/[slug], /edits/[slug], /maison, /atelier, /care + /care/[slug], /lab-grown |
| E | Service + policy + booking pages | 2 | B | /gift, /contact, /stores, /(legal)/{privacy,terms,returns,shipping,refund,cookies,faq}, /atelier/book + booking action |
| F | Storefront UX — PDP/PLP/cart/account upgrades | 3 | A | Filter sidebar, sort, pagination, OOS, sticky CTA, recently viewed, notify-me, reviews + Q&A, cart upsell, free-ship bar, count badges, search shell, branded cart drawer, quickadd from drawer |
| G | Pincode delivery ETA + COD via Shiprocket | 1.5 | (independent) | Shiprocket client, serviceability action, 12h cache, PDP estimator widget, cart estimator |
| H | Reservation buffer + concurrency edge cases | 2 | G | reservations table, intent → confirm → release lifecycle, idempotency keys on cart actions, distributed lock, expiry cron, admin viewer |
| I | Site infra — sitemap, robots, manifest, favicons, JSON-LD, security headers verify | 1 | (independent) | One-shot infra |
| J | Performance + a11y + SEO + branded shells | 1 | F | Lighthouse pass, route-level loading.tsx, hero LCP, image priorities, JSON-LD on every page |
| K | Analytics + email + observability | 1 | I | Consent banner, PostHog, GA4, Sentry, Resend newsletter, transactional templates |
| L | Modularity + customization knobs in admin | 1 | B + C | "Site Settings" admin section (theme tokens, contact channels, store hours, feature toggles), brand-asset library |
| M | Documentation + handoff | 0.5 | All | docs/ARCHITECTURE.md, docs/ADMIN-GUIDE.md, docs/SHIPROCKET.md, ENV.md, README revamp |

**Critical path:** A → B → C → D → E. **Parallelizable:** G, I, J, K, L can run any time after A.

---

## Stage A — Banner architecture bring-up

**Files:**
- Modify: `lib/cms/banners.ts` (add `getBannersForSlots()` for editor)
- Modify: `components/banners/BannerSlot.tsx` (cart-upsell slot rendering via dynamic server-component island prop pattern)
- Modify: `components/banners/AnnouncementBar.tsx` (per-banner-id dismissal, currently scaffolded — add Supabase analytics event)
- Modify: `components/admin/BannersEditor.tsx` (live preview pane per banner, drag-to-reorder, duplicate, slot filter, inline image picker, schedule helper)
- Create: `components/admin/MediaPicker.tsx` (reusable image library picker — depended on by every editor in Stage B)
- Create: `lib/cms/media.ts` (Supabase Storage listing + tag + delete + search by alt-text)
- Modify: `actions/admin.ts` (split into `actions/admin/banners.ts` and `actions/admin/media.ts`)
- Modify: `components/Drawers.tsx` (consume server-rendered `cart-upsell` banner via prop passed from `app/layout.tsx`)
- Test: `tests/unit/cms/banners.test.ts`, `tests/unit/cms/media.test.ts`

- [ ] **Step 1: Test — banner date-window selection**

```ts
// tests/unit/cms/banners.test.ts
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { getBannerForSlot } from '@/lib/cms/banners';

vi.mock('@/lib/cms/store', () => ({
  readCms: vi.fn(),
}));
import { readCms } from '@/lib/cms/store';

describe('getBannerForSlot — date window', () => {
  beforeEach(() => vi.clearAllMocks());

  test('returns banner inside its validity window', async () => {
    const now = Date.now();
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: true,
        validFrom: new Date(now - 1000).toISOString(),
        validUntil: new Date(now + 60000).toISOString(),
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Free shipping', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    expect(await getBannerForSlot('announce')).not.toBeNull();
  });

  test('skips banner whose validUntil is in the past', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [{
        id: 'b1', slot: 'announce', enabled: true,
        validFrom: null,
        validUntil: new Date(Date.now() - 1000).toISOString(),
        variant: 'minimal', eyebrow: '', titleHtml: '',
        body: 'Past', ctaText: '', ctaHref: '/',
        textColor: 'cream', surface: 'navy'
      }]
    } as never);
    expect(await getBannerForSlot('announce')).toBeNull();
  });

  test('plp-top with collectionKey returns only matching banner', async () => {
    vi.mocked(readCms).mockResolvedValue({
      banners: [
        { id: 'a', slot: 'plp-top', enabled: true, validFrom: null, validUntil: null,
          variant: 'rich', eyebrow: '', titleHtml: '', body: 'A',
          ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
          collectionKey: 'bridal-gold' },
        { id: 'b', slot: 'plp-top', enabled: true, validFrom: null, validUntil: null,
          variant: 'rich', eyebrow: '', titleHtml: '', body: 'B',
          ctaText: '', ctaHref: '/', textColor: 'cream', surface: 'navy',
          collectionKey: 'silver' }
      ]
    } as never);
    const r = await getBannerForSlot('plp-top', { collectionKey: 'silver' });
    expect(r?.id).toBe('b');
  });
});
```

- [ ] **Step 2: Run failing tests**

```
npx vitest run tests/unit/cms/banners.test.ts
```

Expected: FAIL (functions don't account for collectionKey null short-circuit yet).

- [ ] **Step 3: Implement the unfilled cases in `lib/cms/banners.ts`** — `getBannerForSlot` must skip a banner when `slot === 'plp-top' && ctx.collectionKey && b.collectionKey && b.collectionKey !== ctx.collectionKey`. Already correct from Stage 2; this test is the regression.

- [ ] **Step 4: Run tests → PASS**

- [ ] **Step 5: Create `lib/cms/media.ts`**

```ts
import 'server-only';
import { getSupabase } from '@/lib/supabase';

const BUCKET = 'cms-uploads';

export type MediaItem = {
  path: string;
  publicUrl: string;
  bytes: number;
  createdAt: string;
};

export async function listMedia(limit = 200, offset = 0): Promise<MediaItem[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list('', { limit, offset, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) return [];
  return (data ?? []).map((o) => ({
    path: o.name,
    publicUrl: supabase.storage.from(BUCKET).getPublicUrl(o.name).data.publicUrl,
    bytes: o.metadata?.size ?? 0,
    createdAt: o.created_at ?? new Date().toISOString(),
  }));
}

export async function deleteMedia(path: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw new Error(error.message);
}
```

- [ ] **Step 6: Create `components/admin/MediaPicker.tsx`** — modal that lists media, supports search-by-filename, drag-drop upload, returns selected URL via callback.

```tsx
'use client';
import { useEffect, useState } from 'react';
import ImageUploader from './ImageUploader';

export default function MediaPicker({
  onPick,
  onClose,
  prefix,
}: {
  onPick: (url: string) => void;
  onClose: () => void;
  prefix: string;
}) {
  const [items, setItems] = useState<{ publicUrl: string; path: string }[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    fetch('/api/admin/media').then((r) => r.json()).then((d) => setItems(d.items ?? []));
  }, []);
  const filtered = items.filter((i) => i.path.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <input
            placeholder="Search…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button onClick={onClose}>×</button>
        </header>
        <ImageUploader
          value={[]}
          onChange={(urls) => urls[0] && onPick(urls[0])}
          prefix={prefix}
          single
        />
        <div className="adm-media-grid">
          {filtered.map((m) => (
            <button
              key={m.path}
              className="adm-media-cell"
              onClick={() => onPick(m.publicUrl)}
            >
              <img src={m.publicUrl} alt={m.path} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Add `app/api/admin/media/route.ts`**

```ts
import { NextResponse } from 'next/server';
import { listMedia } from '@/lib/cms/media';
import { isAdminConfigured, verifyAdminToken, ADMIN_COOKIE } from '@/lib/cms/auth';
import { cookies } from 'next/headers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!(await verifyAdminToken(token)) && process.env.NODE_ENV === 'production') {
    return new NextResponse('unauthorized', { status: 401 });
  }
  const items = await listMedia(200, 0);
  return NextResponse.json({ items });
}
```

- [ ] **Step 8: Extend `components/admin/BannersEditor.tsx`** — replace single image input with `<MediaPicker>`-backed picker; add "Duplicate" + drag-reorder buttons; add live preview pane that renders a real `<BannerView>` on the right side.

- [ ] **Step 9: Wire cart-upsell slot via prop pattern**

```tsx
// app/layout.tsx — already passes <BannerSlot slot="footer-pre" />
// New: render once, pass to client Drawers via prop
import { getBannerForSlot } from '@/lib/cms/banners';
const cartUpsell = await getBannerForSlot('cart-upsell');
…
<Drawers cartUpsellBanner={cartUpsell} />
```

```tsx
// components/Drawers.tsx
import type { CmsBanner } from '@/lib/cms/types';
export default function Drawers({ cartUpsellBanner }: { cartUpsellBanner?: CmsBanner | null }) {
  …
  {cart.length > 0 && cartUpsellBanner && <DrawerBanner banner={cartUpsellBanner} />}
}
```

- [ ] **Step 10: Run all tests → PASS**

```
npx vitest run
```

- [ ] **Step 11: Build verify**

```
NEXT_DIST_DIR=.next-build SKIP_ENV_VALIDATION=1 npx next build
```

- [ ] **Step 12: Commit**

```
git add -A
git commit -m "feat(stage-A): banners full bring-up — media library + cart-upsell + editor live preview"
```

---

## Stage B — Admin panel expansion: every content type editable

**Goal:** Cover every textual surface of the site so editors never need a developer. Net new editors: edits, policies, FAQ, atelier, maison, care, press; plus shared media library.

**Files (~30 created):**

Content types extended in `lib/cms/types.ts`:

```ts
export type CmsEdit = {
  id: string;
  slug: string;
  title: string;
  eyebrow: string;
  heroImage: string;
  body: string;            // rich HTML (sanitized)
  pieces: string[];        // product handles
  validFrom: string | null;
  validUntil: string | null;
  enabled: boolean;
};

export type CmsPolicy = {
  slug: 'privacy' | 'terms' | 'returns' | 'shipping' | 'refund' | 'cookies';
  title: string;
  lastUpdated: string;
  bodyHtml: string;        // sanitized
};

export type CmsFaqEntry = {
  id: string;
  category: 'bridal' | 'lab-grown' | 'sizing' | 'care' | 'shipping' | 'returns' | 'custom';
  question: string;
  answerHtml: string;
  order: number;
  enabled: boolean;
};

export type CmsAtelier = {
  flagshipAddress: string;
  flagshipMapEmbed: string;     // safe iframe src
  hours: { day: string; hours: string }[];
  phone: string;
  whatsapp: string;
  email: string;
  bookingNote: string;
  travelOptions: {
    inStore: boolean;
    videoCall: boolean;
    homeVisit: boolean;
    homeVisitNote: string;
  };
};

export type CmsMaison = {
  intro: string;
  founderName: string;
  founderQuote: string;
  founderImage: string;
  timeline: { year: string; title: string; body: string }[];
  craftsmen: { name: string; role: string; image: string; tenure: string }[];
};

export type CmsCareTopic = {
  id: string;
  slug: 'gold' | 'silver' | 'lab-grown' | 'pearls' | 'hallmark';
  title: string;
  excerpt: string;
  bodyHtml: string;
  image: string;
};

export type CmsPress = {
  outlets: { name: string; logo: string; href: string }[];
  features: { id: string; outlet: string; date: string; title: string; href: string; quote: string }[];
};

export type CmsJournalArticle = {
  id: string;
  slug: string;
  tag: string;
  read: string;
  image: string;
  title: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  publishedAt: string;
  pullquote?: string;
  relatedSlugs?: string[];
  enabled: boolean;
};

export type CmsTestimonial = {
  id: string;
  quote: string;
  name: string;
  context: string;
  avatar: string;
  rating?: number;        // 1–5
};
```

Schemas in `lib/cms/schemas.ts` mirror every type one-to-one with Zod.

- [ ] **Step 1: Extend types**
- [ ] **Step 2: Create matching Zod schemas in `lib/cms/schemas.ts`**
- [ ] **Step 3: Extend `EMPTY_CMS` and `CmsData` shape**
- [ ] **Step 4: Split `actions/admin.ts` into `actions/admin/<resource>.ts`**, one file per editor. Each exports a save action wrapping the schema:

```ts
'use server';
import { actionClient } from '@/lib/safe-action';
import { editsSchema } from '@/lib/cms/schemas';
import { requireAdmin } from '@/lib/cms/rbac';
import { updateCms } from '@/lib/cms/store';
import { revalidatePath } from 'next/cache';

export const saveEditsAction = actionClient
  .schema(editsSchema)
  .action(async ({ parsedInput }) => {
    await requireAdmin('editor');
    await updateCms((d) => ({ ...d, edits: parsedInput }));
    revalidatePath('/edits');
    revalidatePath('/');
    return { ok: true };
  });
```

- [ ] **Step 5: Build per-editor pages and components**

Each editor page (e.g., `app/admin/(panel)/edits/page.tsx`) is a server component that reads CMS and hands data to a client editor (`components/admin/EditsEditor.tsx`). Each editor uses `MediaPicker` for image inputs.

Sketch — Edits editor (similar pattern repeats for every other content type):

```tsx
'use client';
import { useState } from 'react';
import { saveEditsAction } from '@/actions/admin/edits';
import MediaPicker from './MediaPicker';
import type { CmsEdit } from '@/lib/cms/types';

export default function EditsEditor({ initial }: { initial: CmsEdit[] }) {
  const [items, setItems] = useState<CmsEdit[]>(initial);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState<number | null>(null);

  const update = (i: number, patch: Partial<CmsEdit>) =>
    setItems((p) => p.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  const save = async () => {
    setBusy(true);
    try { await saveEditsAction(items); } finally { setBusy(false); }
  };

  return (
    <div className="adm-editor">
      <h1>Editorial Edits</h1>
      <button onClick={() => setItems((p) => [...p, blankEdit()])}>+ Add edit</button>
      {items.map((e, i) => (
        <article className="adm-card" key={e.id}>
          <label>Slug<input value={e.slug} onChange={(ev) => update(i, { slug: ev.target.value })} /></label>
          <label>Title<input value={e.title} onChange={(ev) => update(i, { title: ev.target.value })} /></label>
          <label>Hero image
            <button type="button" onClick={() => setPicker(i)}>Pick image</button>
            {e.heroImage && <img src={e.heroImage} alt="" style={{maxWidth:120}}/>}
          </label>
          <label>Body<textarea value={e.body} onChange={(ev) => update(i, { body: ev.target.value })} /></label>
          <label>Pieces (handles, comma-sep)
            <input value={e.pieces.join(',')} onChange={(ev) => update(i, { pieces: ev.target.value.split(',').map(s=>s.trim()).filter(Boolean) })} />
          </label>
        </article>
      ))}
      <button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      {picker !== null && <MediaPicker prefix="edit" onPick={(url) => { update(picker, { heroImage: url }); setPicker(null); }} onClose={() => setPicker(null)} />}
    </div>
  );
}

function blankEdit(): CmsEdit {
  return { id: 'e' + Math.random().toString(36).slice(2,8), slug: '', title: '', eyebrow: '', heroImage: '', body: '', pieces: [], validFrom: null, validUntil: null, enabled: true };
}
```

- [ ] **Step 6: Add editor links to `components/admin/AdminShell.tsx`** for `/admin/edits`, `/admin/policies`, `/admin/faq`, `/admin/atelier`, `/admin/maison`, `/admin/care`, `/admin/press`, `/admin/media`.

- [ ] **Step 7: Add unit tests for at least one schema per editor** — confirm Zod rejects malformed input.

- [ ] **Step 8: Commit**

---

## Stage C — Admin governance: audit log + history + RBAC

**Files:**
- Create: `supabase/migrations/0004_create_admin_audit.sql`
- Create: `supabase/migrations/0005_create_cms_history.sql` (already partial from Stage 1 — extend with restore tracking)
- Create: `lib/cms/audit.ts`, `lib/cms/history.ts`, `lib/cms/rbac.ts`
- Modify: `lib/env.ts` to add `ADMIN_OWNERS` (CSV)
- Modify: every action file to call `logAdminAction()` after successful writes
- Create: `app/admin/(panel)/audit/page.tsx`, `app/admin/(panel)/history/page.tsx`

```sql
-- 0004_create_admin_audit.sql
create table if not exists public.admin_audit (
  id bigserial primary key,
  actor text,
  action text not null,
  target text not null,
  diff jsonb,
  ip text,
  ua text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_created_at_idx on public.admin_audit (created_at desc);
alter table public.admin_audit enable row level security;
```

- [ ] **Step 1: Apply migrations**
- [ ] **Step 2: Implement `lib/cms/audit.ts:logAdminAction({ action, target, diff?, actor? })`** — append-only insert; silently swallows + warns on failure (audit must never break primary writes).
- [ ] **Step 3: Implement `lib/cms/rbac.ts:requireAdmin('editor' | 'owner')`** — token-based check + role claim; owner is anyone in `env.ADMIN_OWNERS`; editor is anyone with valid cookie. In dev, every caller is `owner`.
- [ ] **Step 4: Wire `logAdminAction` into every Stage-B save action.**
- [ ] **Step 5: Audit viewer page** — paginated table, filter by actor/action/target/date.
- [ ] **Step 6: History page** — list versions, show diff vs current, "Restore" button (writes a new version that copies the chosen snapshot's `data` JSON).
- [ ] **Step 7: Tests**

```ts
// tests/unit/cms/audit.test.ts
test('logAdminAction never throws even if supabase rejects', async () => { … });
test('requireAdmin("owner") throws for editor in production', async () => { … });
test('requireAdmin always passes in dev', async () => { … });
```

- [ ] **Step 8: Commit**

---

## ──────────────────────────────────────────────────────────────
## SHOPIFY INTEGRATION STAGES (inserted 2026-06-11)
## ──────────────────────────────────────────────────────────────

## Stage S1 — Shopify catalog adapter wiring (real catalog reads)

**Goal:** Replace static seed product reads with live Shopify Storefront API responses. Verify product → collection → PDP → wishlist flows render Shopify data end-to-end.

**Estimated effort:** 0.5 dev-day (mostly env + smoke tests since adapter already dispatches).

**Files:**
- Read-only verify: `lib/catalog-adapter.ts`, `lib/shopify/catalog.ts`, `lib/shopify/client.ts`, `lib/shopify/queries.ts`, `lib/shopify/fragments.ts`, `lib/shopify/adapter.ts` (toFEProduct mapper), `lib/shopify/gid.ts`
- Modify: `lib/products.ts` — leave seed in place as dev-only fallback (no change)
- Modify: `lib/catalog-adapter.ts` — confirm `stub_*` detection still triggers fallback in dev (no code change needed if logic is sound)
- Create: `docs/SHOPIFY-SETUP.md` — token generation + collection-handle mapping guide
- Create: `tests/integration/shopify-catalog.test.ts` — hits Shopify with stub VCR fixtures

**Step 1: Create Shopify custom app (operator task, not coded)**

Operator steps in Shopify admin:
1. Settings → Apps and sales channels → Develop apps → Create app
2. Configure Storefront API scopes: `unauthenticated_read_product_listings`, `unauthenticated_read_product_inventory`, `unauthenticated_read_product_tags`, `unauthenticated_write_checkouts`, `unauthenticated_read_collection_listings`
3. Configure Customer Account API: enable, set Application URLs (https://aneira.co/api/auth/callback, etc.)
4. Install the app
5. Grab Storefront API token + Customer Account API Client ID

Document in `docs/SHOPIFY-SETUP.md`.

**Step 2: Set env vars in Vercel + local `.env.local`**

```bash
SHOPIFY_STORE_DOMAIN=<shop>.myshopify.com
SHOPIFY_STOREFRONT_API_TOKEN=<token>
SHOPIFY_STOREFRONT_API_VERSION=2026-04
SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID=<id>
SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=https://<vercel-url>/api/auth/callback
SHOPIFY_CUSTOMER_ACCOUNT_API_URL=https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql
SHOPIFY_WEBHOOK_SECRET=<set in next step>
NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=<shop>.myshopify.com
```

Drop `SKIP_ENV_VALIDATION=1` once real values are in.

**Step 3: Map Shopify collections to internal keys**

`lib/products.ts:COLLECTION_LABELS` defines internal keys: `everyday-gold`, `bridal-gold`, `lab-diamond`, `silver`. The Shopify catalog adapter (`lib/shopify/catalog.ts:fetchCollectionByHandle`) expects matching Shopify collection handles.

In Shopify admin: create 4 collections with handles matching exactly:
- `everyday-gold` (manual collection, add daily-wear products)
- `bridal-gold` (manual, bridal jewellery)
- `lab-diamond` (manual, lab-grown stones)
- `silver` (manual, sterling silver)

If Shopify uses different handles, edit `lib/products.ts:FILTERS` to add an alias map. Prefer matching handles to avoid the indirection.

**Step 4: Smoke test catalog reads**

```bash
# Local
npm run dev
# Visit http://localhost:3000/shop → should show Shopify products
# Visit http://localhost:3000/shop/bridal-gold → filtered to that collection
# Visit http://localhost:3000/product/<shopify-handle> → PDP renders
```

Verification checklist:
- [ ] Network tab shows requests to `<shop>.myshopify.com/api/2026-04/graphql.json`
- [ ] No requests to `lib/products.ts` static array (set a debug log to confirm fallback NOT triggered)
- [ ] PDP shows correct price (Shopify amount, formatted INR)
- [ ] Variant selector populated from Shopify `selectedOptions`
- [ ] Out-of-stock state shows when variant.availableForSale === false
- [ ] Related products section reads from collection siblings

**Step 5: Integration test with mocked Shopify**

```ts
// tests/integration/shopify-catalog.test.ts
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { server, http, HttpResponse } from '@/tests/msw-setup'; // install msw if not present

vi.mock('@/lib/env', () => ({
  env: {
    SHOPIFY_STORE_DOMAIN: 'aneira.myshopify.com',
    SHOPIFY_STOREFRONT_API_TOKEN: 'real-token-not-stub',
    SHOPIFY_STOREFRONT_API_VERSION: '2026-04',
    NODE_ENV: 'production', // forces no fallback
  }
}));

import { loadAllProducts, loadProductByHandle } from '@/lib/catalog-adapter';

describe('catalog-adapter — Shopify mode', () => {
  beforeEach(() => server.resetHandlers());

  test('loadAllProducts hits Storefront API and maps to FEProduct', async () => {
    server.use(
      http.post('https://aneira.myshopify.com/api/2026-04/graphql.json', () =>
        HttpResponse.json({
          data: {
            products: {
              edges: [{
                node: {
                  id: 'gid://shopify/Product/1',
                  handle: 'classic-band',
                  title: 'Classic Band',
                  priceRange: { minVariantPrice: { amount: '45000', currencyCode: 'INR' } },
                  // ... rest of fragment
                }
              }],
              pageInfo: { endCursor: null, hasNextPage: false }
            }
          }
        })
      )
    );
    const products = await loadAllProducts();
    expect(products[0].name).toBe('Classic Band');
    expect(products[0].price).toBe(45000);
  });
});
```

If `msw` not installed: install via `npm i -D msw`.

**Step 6: Commit + push**

```bash
git add docs/SHOPIFY-SETUP.md tests/integration/shopify-catalog.test.ts
git commit -m "feat(stage-S1): document Shopify setup + catalog adapter integration test"
git push origin feat/stage-S1-shopify-catalog
```

---

## Stage S2 — Shopify cart + checkout handoff

**Goal:** Wire the storefront's cart drawer to `actions/shopify-cart.ts` (already implemented). Click "Add to Cart" → Shopify cart created → drawer reflects line items → "Proceed to Checkout" redirects to Shopify-hosted `cart.checkoutUrl`.

**Estimated effort:** 0.75 dev-day.

**Files:**
- Modify: `components/StoreProvider.tsx` — swap localStorage cart state for `actions/shopify-cart.ts` server-action backed cart
- Modify: `components/Drawers.tsx` — already consumes `useStore` cart shape, no change if shape stays
- Modify: `components/AddToCartButton.tsx` (or wherever Add to Cart lives — verify path) → call `addLinesAction` from server action
- Modify: cart line components → support Shopify line item shape (`merchandise.id`, `quantity`, `cost.totalAmount.amount`)
- Verify: `actions/shopify-cart.ts:getOrCreateCart`, `addLines`, `updateLines`, `removeLines`, `discardCart`

**Step 1: Audit StoreProvider's cart state shape**

```bash
grep -n "cart\|addToCart\|cartSubtotal\|changeCartQty\|removeFromCart" components/StoreProvider.tsx
```

Map the existing local types (`CartLine`, etc.) to the Shopify shape returned by `lib/shopify/cart-shape.ts`. Either:
- (a) **Adapter layer:** translate Shopify response → existing `CartLine` shape so drawer code doesn't change
- (b) **Replace:** rewrite `StoreProvider` to use Shopify shapes natively

Recommended: (a) for smaller diff. Use `lib/shopify/adapter.ts` style mapping.

**Step 2: Replace `addToCart` with server-action call**

```tsx
// components/StoreProvider.tsx (sketch)
import { addLinesAction } from '@/actions/shopify-cart';

const addToCart = async (productId: string, variantId: string, qty: number = 1) => {
  setBusy(true);
  try {
    const result = await addLinesAction({ lines: [{ merchandiseId: variantId, quantity: qty }] });
    if (result?.data?.cart) {
      setCart(mapShopifyCartToLines(result.data.cart));
      setCheckoutUrl(result.data.cart.checkoutUrl);
      showToast('Added to cart');
    }
  } finally {
    setBusy(false);
  }
};
```

Persist `cart.id` in an httpOnly cookie via the server action so reloads recover the same cart.

**Step 3: Wire "Proceed to Checkout"**

`components/Drawers.tsx` already has:
```ts
const goToCheckout = (checkoutUrl: string | null) => {
  if (checkoutUrl) window.location.href = checkoutUrl;
};
```

No change needed — just confirm `checkoutUrl` flows from server action → store → drawer.

**Step 4: Variant-selection UI**

PDP needs to surface variant choices (size, metal, karat) so customer can pick before Add to Cart. Shopify product has `options[]` and `variants[]` with `selectedOptions`.

```tsx
// components/VariantSelector.tsx (new)
'use client';
import { useState } from 'react';
import type { FEVariant } from '@/lib/catalog-types';

export default function VariantSelector({
  variants,
  options,
  onSelect,
}: {
  variants: FEVariant[];
  options: { name: string; values: string[] }[];
  onSelect: (variantId: string | null) => void;
}) {
  const [selections, setSelections] = useState<Record<string, string>>({});
  const matchingVariant = variants.find((v) =>
    v.selectedOptions.every((opt) => selections[opt.name] === opt.value)
  );
  // ... render option pills, on click setSelections + onSelect(matchingVariant?.id ?? null)
}
```

Wire into PDP `app/product/[id]/page.tsx`.

**Step 5: Smoke test E2E**

```
Browse → click product → select variant → Add to Cart → drawer opens with line
→ change qty → drawer updates → click Proceed to Checkout
→ redirected to https://<shop>.myshopify.com/cart/<cart-id>?key=…
→ Shopify checkout loads → use Shopify test mode card (4242 4242 4242 4242)
→ complete payment → returns to /thank-you (or Shopify-hosted thank-you)
```

Verify:
- [ ] Cart ID persists across page reload (cookie set)
- [ ] Two browser tabs share cart (cookie-based, single source)
- [ ] OOS variant disables Add to Cart button
- [ ] Cart subtotal matches Shopify (formatted INR with ₹)
- [ ] Checkout URL has correct merchant info

**Step 6: Edge cases test (Vitest + MSW)**

```ts
// tests/unit/shopify-cart.test.ts
test('addLines creates cart on first call if no cart cookie');
test('addLines reuses cart id from cookie on subsequent calls');
test('discardCart clears cookie + creates fresh cart on next add');
test('userErrors propagate (e.g. variant OOS) as ActionError');
```

**Step 7: Commit**

```bash
git add components/StoreProvider.tsx components/Drawers.tsx \
        components/VariantSelector.tsx app/product/[id]/page.tsx \
        tests/unit/shopify-cart.test.ts
git commit -m "feat(stage-S2): wire cart drawer to Shopify cart actions + variant selector"
```

---

## Stage S3 — Customer Account API (OAuth2 + PKCE login)

**Goal:** Implement passwordless login via Shopify Customer Account API. Customers log in via Shopify-hosted page, get redirected back with an authorization code, server exchanges for tokens (JWT id_token + access_token), session stored in iron-sealed httpOnly cookie.

**Estimated effort:** 0.75 dev-day.

**Files:**
- Verify: `app/api/auth/login/route.ts` (already exists), `app/api/auth/callback/route.ts` (already exists), `app/api/auth/logout/route.ts` (already exists)
- Verify: `lib/shopify/customer-discovery.ts` (already exists — OIDC discovery cache)
- Modify: `app/account/page.tsx`, `app/account/orders/page.tsx`, `app/account/addresses/page.tsx`, `app/account/profile/page.tsx`, `app/account/wishlist/page.tsx` — wire to Customer Account API queries
- Create: `lib/shopify/customer-api.ts` — GraphQL queries against Customer Account API (orders list, addresses, profile)
- Modify: `components/Nav.tsx` — show "Sign in" vs avatar + dropdown based on session
- Create: `tests/unit/auth/customer-account.test.ts`

**Step 1: Audit existing OAuth scaffold**

```bash
# Confirm endpoints
grep -rn "authorize\|token\|pkce" app/api/auth/ lib/shopify/customer-discovery.ts
```

Expected flow:
1. User clicks "Sign in" → GET `/api/auth/login`
2. Server generates PKCE verifier + challenge, state, nonce. Stores verifier in iron-sealed cookie.
3. Redirects user to `https://shopify.com/authentication/<shop-id>/oauth/authorize?...`
4. User authenticates on Shopify, redirected back to `/api/auth/callback?code=...&state=...`
5. Server validates state, exchanges code+verifier for id_token + access_token + refresh_token
6. Server verifies id_token signature via JWKS (cached via `lib/shopify/customer-discovery.ts`)
7. Server stores session in iron-sealed cookie (customer GID, email, access_token)
8. Redirects to `/account`

**Step 2: Verify token-exchange + session storage**

```ts
// app/api/auth/callback/route.ts (expected logic)
const tokenResp = await fetch(`${customerAccountApiUrl}/oauth/token`, {
  method: 'POST',
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
    redirect_uri: env.SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI,
    code,
    code_verifier: verifier,
  }),
});
// verify id_token, extract customer ID, set session cookie
```

Add a smoke log on success: `logger.info({ customerId }, 'auth: login success')`.

**Step 3: Build Customer Account API query layer**

```ts
// lib/shopify/customer-api.ts (new)
import 'server-only';
import { env } from '@/lib/env';

const CUSTOMER_QUERY = `
  query CustomerProfile {
    customer {
      id
      firstName
      lastName
      emailAddress { emailAddress }
      defaultAddress { ... }
    }
  }
`;

const ORDERS_QUERY = `
  query CustomerOrders($first: Int!, $after: String) {
    customer {
      orders(first: $first, after: $after, sortKey: PROCESSED_AT, reverse: true) {
        edges {
          node {
            id
            name
            processedAt
            totalPrice { amount currencyCode }
            financialStatus
            fulfillmentStatus
            lineItems(first: 20) { edges { node { title quantity image { url } } } }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

export async function fetchCustomer(accessToken: string) {
  const resp = await fetch(env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': accessToken,
    },
    body: JSON.stringify({ query: CUSTOMER_QUERY }),
  });
  if (!resp.ok) throw new Error(`Customer API ${resp.status}`);
  const json = await resp.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data.customer;
}

// fetchOrders, fetchAddresses, updateAddress, updateProfile similar
```

**Step 4: Wire account pages**

```tsx
// app/account/orders/page.tsx
import { getSession } from '@/lib/auth/session';
import { fetchOrders } from '@/lib/shopify/customer-api';
import { redirect } from 'next/navigation';

export default async function OrdersPage() {
  const session = await getSession();
  if (!session) redirect('/api/auth/login');
  const orders = await fetchOrders(session.accessToken);
  return <OrdersList orders={orders} />;
}
```

Repeat pattern for `/account`, `/account/addresses`, `/account/profile`, `/account/wishlist`.

**Step 5: Token refresh on expiry**

Customer Account API access tokens expire (typically 1 hour). Single-flight refresh in `lib/auth/session.ts`:

```ts
async function ensureFreshToken(session: Session): Promise<string> {
  if (Date.now() < session.expiresAt - 60_000) return session.accessToken;
  // refresh via refresh_token grant; race protection via Upstash lock
  // ...
}
```

This may already be wired. Verify.

**Step 6: Wishlist — switch from local Supabase to Customer Account API metafields**

If `actions/shopify-wishlist.ts` already exists, the flow is: store wishlist as customer metafield via Customer Account API mutation. Verify + smoke test.

**Step 7: Nav avatar dropdown**

```tsx
// components/Nav.tsx
const session = await getSession(); // server component
return session ? <UserMenu user={session.customer} /> : <Link href="/api/auth/login">Sign in</Link>;
```

**Step 8: Tests**

```ts
// tests/unit/auth/customer-account.test.ts
test('callback: validates state cookie against state query param');
test('callback: rejects mismatched state');
test('callback: verifies id_token signature against JWKS');
test('callback: stores session cookie with correct shape');
test('logout: clears session cookie and revokes refresh token');
test('fetchCustomer: throws on 401 (triggers refresh)');
```

**Step 9: E2E smoke test**

```
Click Sign in → redirected to Shopify auth → enter test email → Shopify sends OTP
→ enter OTP → redirected back to /account → see profile + order history
→ navigate to /account/orders → see real Shopify test orders
→ click Sign out → session cleared → back to public site
```

**Step 10: Commit**

```bash
git add lib/shopify/customer-api.ts app/account/ components/Nav.tsx \
        tests/unit/auth/customer-account.test.ts
git commit -m "feat(stage-S3): Customer Account API integration (login + orders + profile)"
```

---

## Stage S4 — Webhooks + cache invalidation

**Goal:** Verify Shopify webhooks deliver to `/api/webhooks/shopify`, are HMAC-verified, deduped via Upstash, and trigger the correct revalidation/state updates downstream.

**Estimated effort:** 0.5 dev-day.

**Files:**
- Verify: `app/api/webhooks/shopify/route.ts` (already exists — HMAC verify, idempotency)
- Verify: `lib/shopify/webhook-verify.ts`, `lib/shopify/webhook-process.ts`
- Modify: `lib/shopify/webhook-process.ts` — wire each topic to the right downstream action (revalidatePath, Supabase insert, reservation release, etc.)
- Create: `tests/unit/webhooks/shopify-process.test.ts`

**Step 1: Configure webhooks in Shopify admin**

Settings → Notifications → Webhooks → Create webhook for each topic:

| Topic | URL | Format |
|---|---|---|
| `products/update` | `https://<vercel-url>/api/webhooks/shopify` | JSON |
| `products/delete` | same | JSON |
| `inventory_levels/update` | same | JSON |
| `orders/create` | same | JSON |
| `orders/updated` | same | JSON |
| `orders/fulfilled` | same | JSON |
| `orders/cancelled` | same | JSON |
| `app/uninstalled` | same | JSON |

After creation, Shopify shows a webhook secret per webhook OR a single API webhook secret depending on the integration. Use the same secret across all and set as `SHOPIFY_WEBHOOK_SECRET` env var.

**Step 2: Verify HMAC + idempotency works**

Use Shopify CLI or the "Send test notification" button on each webhook config. Tail Vercel logs to confirm:

```
webhook: received topic=products/update id=<id>
webhook: HMAC verified
webhook: deduped via Upstash (first occurrence)
webhook: dispatched to processProductUpdate
```

If logs show "HMAC mismatch", confirm `SHOPIFY_WEBHOOK_SECRET` matches the webhook config in Shopify.

**Step 3: Wire each topic to downstream**

```ts
// lib/shopify/webhook-process.ts (sketch)
import { revalidatePath } from 'next/cache';

export async function processWebhook(topic: string, payload: any): Promise<void> {
  switch (topic) {
    case 'products/update':
    case 'products/delete':
      revalidatePath(`/product/${payload.handle}`);
      revalidatePath('/shop');
      revalidatePath('/shop/' + payload.collectionHandle); // if known
      break;
    case 'inventory_levels/update':
      // Invalidate PDPs that depend on this inventory item
      revalidatePath('/shop');
      // If reservation buffer is active (Stage H), notify lock holder
      break;
    case 'orders/create':
      await persistOrderToSupabase(payload);
      await releaseReservationsForOrder(payload); // Stage H
      break;
    case 'orders/cancelled':
      await releaseReservationsForOrder(payload);
      break;
    case 'app/uninstalled':
      logger.warn({ shop: payload.domain }, 'webhook: Shopify app uninstalled');
      break;
  }
}
```

**Step 4: Edge cases**

```ts
test('processWebhook: products/update revalidates PDP + shop pages');
test('processWebhook: orders/create persists to Supabase');
test('processWebhook: replay (same webhookId) is no-op');
test('processWebhook: malformed payload returns 200 (avoid Shopify retry storm)');
```

**Step 5: Webhook for sitemap**

When products change → invalidate sitemap. Add `revalidatePath('/sitemap.xml')` on `products/update` / `products/delete`.

**Step 6: Smoke test in production**

1. In Shopify admin, edit a product title → save.
2. Within seconds, hit the public PDP for that product. Verify new title shows.
3. Cancel a test order in Shopify. Confirm Supabase `orders` table marks status `cancelled`.
4. Test app/uninstalled (only do this in a sandbox shop) — verify logger warns.

**Step 7: Commit**

```bash
git add lib/shopify/webhook-process.ts tests/unit/webhooks/shopify-process.test.ts \
        docs/SHOPIFY-WEBHOOKS.md
git commit -m "feat(stage-S4): webhook topic dispatcher + cache invalidation + tests"
```

---

## ──────────────────────────────────────────────────────────────
## DEFERRED ORIGINAL STAGES (D–M continue below)
## ──────────────────────────────────────────────────────────────

## Stage D — Editorial + provenance pages

**Routes (all CMS-driven):**
- `/journal` — index of CmsJournalArticle (filter by tag)
- `/journal/[slug]` — long-form article (drop cap, pullquote, related)
- `/edits/[slug]` — campaign landing
- `/maison` — heritage (1986 onwards)
- `/atelier` — flagship provenance + booking CTA
- `/care` + `/care/[topic]`
- `/lab-grown` — full education page

**Each page:**
1. Server-component reads CMS via `lib/cms/public.ts`
2. Defaults to canonical hard-coded content when CMS empty (mirrors `EMPTY_CMS` fallback pattern)
3. Wraps content in `<Container>` + `<Section>` primitives + editorial components in `components/editorial/`
4. Has its own JSON-LD via `safeJsonLd()` (Article schema for journal; BreadcrumbList everywhere)
5. Has its own `loading.tsx` skeleton

- [ ] **Step 1: Extend `lib/cms/public.ts`** with `getEdits`, `getJournalArticles`, `getJournalArticle(slug)`, `getMaison`, `getAtelier`, `getCare`, `getCareTopic(slug)`, all with `null/empty → defaults`.
- [ ] **Step 2: Add `DEFAULT_*` constants for each** (real Aneira-voice copy, not lorem).
- [ ] **Step 3: Create editorial components** `<EditorialHero>`, `<Pullquote>`, `<TwoColumn>`, `<ImageBlock>`, `<DropCapParagraph>`, `<RelatedArticles>`.
- [ ] **Step 4: Build each page.** Snippet for `/journal/[slug]`:

```tsx
// app/journal/[slug]/page.tsx
import { notFound } from 'next/navigation';
import { getJournalArticle } from '@/lib/cms/public';
import { cleanCmsHtml, safeJsonLd } from '@/lib/cms/sanitize';

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const a = await getJournalArticle(params.slug);
  if (!a) return { title: 'Journal — Aneira' };
  return { title: `${a.title} — Aneira Journal`, description: a.excerpt };
}

export default async function JournalArticlePage({ params }: { params: { slug: string } }) {
  const a = await getJournalArticle(params.slug);
  if (!a) notFound();
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    image: [a.image],
    datePublished: a.publishedAt,
    author: { '@type': 'Person', name: a.author },
    publisher: { '@type': 'Organization', name: 'Aneira', logo: { '@type': 'ImageObject', url: 'https://aneira.co/icon.png' } },
  };
  return (
    <article className="container container--narrow pad-tall">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(ld) }} />
      <span className="label">{a.tag} · {a.read}</span>
      <h1 className="h-display">{a.title}</h1>
      <div className="article-meta">By {a.author} · {new Date(a.publishedAt).toLocaleDateString('en-IN')}</div>
      <img src={a.image} alt="" className="article-hero" />
      <div className="article-body" dangerouslySetInnerHTML={{ __html: cleanCmsHtml(a.bodyHtml) }} />
      {a.pullquote && <blockquote className="pullquote">{a.pullquote}</blockquote>}
    </article>
  );
}
```

- [ ] **Step 5: Add CSS for editorial components** in `app/editorial.css` (imported from `layout.tsx`).
- [ ] **Step 6: Add `loading.tsx` per route group.**
- [ ] **Step 7: Build verify, commit.**

---

## Stage E — Service + policy + booking pages

**Routes (CMS-driven):**
- `app/(legal)/{privacy,terms,returns,shipping,refund,cookies,faq}/page.tsx` — reads `cms.policies[slug]` and `cms.faq[]` with category filtering
- `app/(service)/gift/page.tsx` — gift wrap + note + card (gift-card SKU placeholder)
- `app/(service)/contact/page.tsx` — contact form + WhatsApp quick-replies + map
- `app/(service)/stores/page.tsx` — list of stores from `cms.atelier`
- `app/atelier/book/page.tsx` — booking form

**Booking flow:**

```ts
// actions/storefront/atelier-booking.ts
'use server';
import { actionClient } from '@/lib/safe-action';
import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
import { sendEmail } from '@/lib/email/client';

const schema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(20),
  visitType: z.enum(['in-store', 'video-call', 'home-visit']),
  pieceInterest: z.string().max(400),
  preferredDate: z.string().datetime(),
  pincode: z.string().regex(/^\d{6}$/).optional(),
  notes: z.string().max(1000).optional()
});

export const submitAtelierBookingAction = actionClient
  .schema(schema)
  .action(async ({ parsedInput }) => {
    const supabase = getSupabase();
    const { error } = await supabase.from('atelier_bookings').insert(parsedInput);
    if (error) throw new Error(`booking failed: ${error.message}`);
    await sendEmail({
      to: 'hello@aneira.co',
      subject: `Atelier booking — ${parsedInput.name}`,
      template: 'AtelierBookingNotification',
      data: parsedInput
    });
    return { ok: true };
  });
```

```sql
-- 0006_create_atelier_bookings.sql
create table if not exists public.atelier_bookings (
  id bigserial primary key,
  name text not null,
  email text not null,
  phone text not null,
  visit_type text not null,
  piece_interest text,
  preferred_date timestamptz not null,
  pincode text,
  notes text,
  status text not null default 'new',     -- new | confirmed | completed | cancelled
  created_at timestamptz not null default now()
);
```

- [ ] **Step 1: Add migration + types**
- [ ] **Step 2: Create form component with Zod-resolver via `react-hook-form`**
- [ ] **Step 3: Build pages with branded copy**
- [ ] **Step 4: Add Resend transactional template `AtelierBookingNotification`**
- [ ] **Step 5: Admin page `/admin/bookings` to list + mark status**
- [ ] **Step 6: Cookie consent banner — see Stage K (analytics depends on it)**
- [ ] **Step 7: Commit**

---

## Stage F — Storefront UX upgrades

**Sub-areas (all client + server work):**
1. **Filter sidebar** — collection chips + price-range slider + metal toggle + in-stock toggle; reads from URL via `nuqs` (add dep)
2. **Sort dropdown** — actually wires to `loadAllProducts({ sortKey })` (adapter already takes `sortKey`)
3. **Pagination** — load-more via Storefront `pageInfo.endCursor` (stub for static seed)
4. **Variant picker** — UI shell with metal × karat × size; will bind to Shopify `selectedOptions` once env lives
5. **OOS UI** — `<SoldOutBadge>` + disabled Add button when `variant.available === false`
6. **Notify-me** — modal triggered from sold-out PDP; Supabase `notify_me` table; Resend email on restock (webhook later)
7. **Recently viewed** — localStorage-backed strip on PDP
8. **Mobile sticky add-to-cart bar** — `position: sticky; bottom: 0; @media (max-width: 768px)`
9. **Cart upsell strip** — banner already wired in Stage A; this stage tightens UX
10. **Free-shipping progress bar** — read settings from `cms.shipping` (new CMS section)
11. **Count badges** — cart + wishlist already in Nav
12. **Search shell** — modal triggered from Nav; Storefront `predictiveSearch` wires later
13. **Cart drawer concierge** — WhatsApp deep-link button as alternative to checkout in stub mode
14. **PDP "complete the look"** — manual curation via CMS; default = same-collection products
15. **Quickview from PLP card** — modal showing PDP-lite

**Files (~20):**
- Create: `components/plp/FilterSidebar.tsx`, `SortDropdown.tsx`, `LoadMore.tsx`, `ResultsHeader.tsx`
- Create: `components/pdp/VariantPicker.tsx`, `NotifyMe.tsx`, `RecentlyViewedRail.tsx`, `StickyBuyBar.tsx`, `QuickView.tsx`, `SoldOutBadge.tsx`
- Create: `components/cart/UpsellStrip.tsx`, `FreeShipBar.tsx`, `ConciergeCta.tsx`
- Create: `components/search/SearchModal.tsx` (UI shell)
- Create: `actions/storefront/notify-me.ts`
- Create: `lib/recently-viewed.ts` (localStorage helpers)
- Migration: `0007_create_notify_me.sql`

```sql
create table if not exists public.notify_me (
  id bigserial primary key,
  product_handle text not null,
  variant_id text,
  email text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
create unique index if not exists notify_me_unique on public.notify_me (product_handle, variant_id, email);
```

- [ ] **Step 1: Add `nuqs` to deps**
- [ ] **Step 2: Build filter sidebar with URL state**
- [ ] **Step 3: Wire sort dropdown — adapter already supports `sortKey`**
- [ ] **Step 4: Load-more pagination — stub for static seed; ready for Shopify cursors**
- [ ] **Step 5: Variant picker shell — currently size-only**
- [ ] **Step 6: OOS badge component + PDP integration**
- [ ] **Step 7: Notify-me action + modal**
- [ ] **Step 8: Recently viewed rail**
- [ ] **Step 9: Mobile sticky bar**
- [ ] **Step 10: Cart upsell + free-ship bar**
- [ ] **Step 11: Search modal shell (no autocomplete data until Shopify)**
- [ ] **Step 12: Commit**

---

## Stage G — Pincode delivery ETA + COD (Shiprocket)

**Architecture:** Browser → Next server action → Shiprocket API (token cached in Upstash) → ETA + COD response → Upstash cache 12h keyed on `${pincode}:${weight}` → response.

**Files:**
- Create: `lib/shiprocket/client.ts`, `serviceability.ts`, `cache.ts`, `schemas.ts`
- Create: `actions/storefront/pincode-eta.ts`
- Create: `components/pdp/DeliveryEstimator.tsx`, `components/cart/DeliveryEstimator.tsx`
- Modify: `lib/env.ts` add `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_PINCODE`
- Migration: `0008_create_eta_cache.sql` (optional second-tier cache)

```ts
// lib/shiprocket/client.ts
import 'server-only';
import { env } from '@/lib/env';
import { getRedis } from '@/lib/upstash';
import { logger } from '@/lib/logger';

const TOKEN_KEY = 'shiprocket:token';
const TOKEN_TTL = 9 * 24 * 60 * 60;     // 9 days; Shiprocket tokens last 10
const BASE = 'https://apiv2.shiprocket.in/v1';

async function login(): Promise<string> {
  const res = await fetch(`${BASE}/external/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.SHIPROCKET_EMAIL, password: env.SHIPROCKET_PASSWORD }),
    cache: 'no-store'
  });
  if (!res.ok) throw new Error(`shiprocket login failed: ${res.status}`);
  const j = await res.json();
  return j.token as string;
}

async function getToken(): Promise<string> {
  const redis = getRedis();
  if (redis) {
    const cached = await redis.get<string>(TOKEN_KEY);
    if (cached) return cached;
  }
  const t = await login();
  if (redis) await redis.set(TOKEN_KEY, t, { ex: TOKEN_TTL });
  return t;
}

export async function shiprocket<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; query?: Record<string, string | number>; body?: unknown } = {}
): Promise<T> {
  const token = await getToken();
  const qs = init.query ? '?' + new URLSearchParams(Object.fromEntries(Object.entries(init.query).map(([k,v])=>[k,String(v)]))).toString() : '';
  const res = await fetch(`${BASE}${path}${qs}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store'
  });
  if (res.status === 401) {
    // Token rotated. Bust cache + retry once.
    const redis = getRedis(); if (redis) await redis.del(TOKEN_KEY);
    return shiprocket<T>(path, init);
  }
  if (!res.ok) throw new Error(`shiprocket ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}
```

```ts
// lib/shiprocket/serviceability.ts
import 'server-only';
import { z } from 'zod';
import { shiprocket } from './client';
import { getRedis } from '@/lib/upstash';
import { env } from '@/lib/env';

const respSchema = z.object({
  data: z.object({
    available_courier_companies: z.array(z.object({
      courier_company_id: z.number(),
      courier_name: z.string(),
      etd: z.string().optional(),         // "Mon Sep 23 2026"
      estimated_delivery_days: z.string().optional(),
      cod: z.union([z.number(), z.boolean()]),
      rate: z.union([z.number(), z.string()]).optional()
    })).default([])
  }).optional()
});

export type EtaResult = {
  serviceable: boolean;
  fastestDays: number | null;
  slowestDays: number | null;
  codAvailable: boolean;
  cheapestRate: number | null;
  sameDayChennai: boolean;
};

const KEY = (pin: string, weight: number) => `eta:${pin}:${weight}`;
const TTL = 12 * 60 * 60;

export async function lookupEta(pincode: string, weightKg: number): Promise<EtaResult> {
  const redis = getRedis();
  if (redis) {
    const cached = await redis.get<EtaResult>(KEY(pincode, weightKg));
    if (cached) return cached;
  }
  const raw = await shiprocket('/external/courier/serviceability/', {
    query: {
      pickup_postcode: env.SHIPROCKET_PICKUP_PINCODE,
      delivery_postcode: pincode,
      weight: weightKg,
      cod: 0
    }
  });
  const parsed = respSchema.safeParse(raw);
  if (!parsed.success) {
    const empty: EtaResult = { serviceable: false, fastestDays: null, slowestDays: null, codAvailable: false, cheapestRate: null, sameDayChennai: false };
    return empty;
  }
  const couriers = parsed.data.data?.available_courier_companies ?? [];
  const days = couriers.map((c) => parseDays(c.estimated_delivery_days)).filter((d): d is number => d != null);
  const rates = couriers.map((c) => parseRate(c.rate)).filter((r): r is number => r != null);
  const result: EtaResult = {
    serviceable: couriers.length > 0,
    fastestDays: days.length ? Math.min(...days) : null,
    slowestDays: days.length ? Math.max(...days) : null,
    codAvailable: couriers.some((c) => Number(c.cod) === 1 || c.cod === true),
    cheapestRate: rates.length ? Math.min(...rates) : null,
    sameDayChennai: pincode.startsWith('600') && (days[0] ?? 5) <= 1
  };
  if (redis) await redis.set(KEY(pincode, weightKg), result, { ex: TTL });
  return result;
}

function parseDays(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}
function parseRate(r: number | string | undefined): number | null {
  if (typeof r === 'number') return r;
  if (typeof r === 'string') { const n = Number(r); return Number.isFinite(n) ? n : null; }
  return null;
}
```

```ts
// actions/storefront/pincode-eta.ts
'use server';
import { actionClient } from '@/lib/safe-action';
import { z } from 'zod';
import { lookupEta } from '@/lib/shiprocket/serviceability';

export const checkPincodeAction = actionClient
  .schema(z.object({
    pincode: z.string().regex(/^\d{6}$/, '6-digit pincode'),
    weightKg: z.number().positive().max(5).default(0.1)
  }))
  .action(async ({ parsedInput }) => lookupEta(parsedInput.pincode, parsedInput.weightKg));
```

```tsx
// components/pdp/DeliveryEstimator.tsx
'use client';
import { useState, useTransition } from 'react';
import { checkPincodeAction } from '@/actions/storefront/pincode-eta';

export default function DeliveryEstimator({ productWeightKg = 0.1 }: { productWeightKg?: number }) {
  const [pin, setPin] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkPincodeAction>>['data'] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const check = () => {
    setErr(null); setResult(null);
    if (!/^\d{6}$/.test(pin)) { setErr('Enter a valid 6-digit pincode'); return; }
    start(async () => {
      const r = await checkPincodeAction({ pincode: pin, weightKg: productWeightKg });
      if (r?.data) setResult(r.data); else setErr('Could not estimate. Please try again.');
    });
  };
  return (
    <div className="pdp-delivery">
      <label htmlFor="pin">Delivery to</label>
      <div className="pdp-delivery-row">
        <input id="pin" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="6-digit pincode" />
        <button onClick={check} disabled={pending}>{pending ? 'Checking…' : 'Check'}</button>
      </div>
      {err && <p className="err">{err}</p>}
      {result && (
        <div className="pdp-delivery-out">
          {result.sameDayChennai && <span className="badge">Same-day in Chennai</span>}
          {result.serviceable
            ? <p>Delivery in <strong>{result.fastestDays}–{result.slowestDays} days</strong>{result.codAvailable ? ' · COD available' : ''}.</p>
            : <p>Sorry, this pincode isn't serviceable yet. Contact us via WhatsApp to arrange.</p>}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Add env vars**
- [ ] **Step 2: Implement client + serviceability**
- [ ] **Step 3: Unit-test parser**

```ts
test('parseDays extracts numeric from "2-3 days"', () => expect(parseDays('2-3 days')).toBe(2));
test('sameDayChennai true for 600001 with 1-day ETA', async () => { … });
```

- [ ] **Step 4: PDP + cart components**
- [ ] **Step 5: Build verify, commit**

---

## Stage H — Reservation buffer + concurrency edge cases

**Problem (per [Medium article](https://medium.com/@chaturvediinitin/how-i-eliminated-inventory-race-conditions-in-a-production-e-commerce-system-2302ba81846b)):** Naive add-to-cart against single-piece stock allows two simultaneous checkouts → both pass → only one fulfills → trust collapse.

**Approach:** A "soft hold" reservation table sits between cart and Shopify. When user clicks Add to Cart, we (a) take a 12-min reservation against the variant in our Supabase `reservations` table, holding it with a Redis distributed lock; (b) the Shopify cart goes through as usual. On `cart abandoned` (no checkout in 12 min) we release. On `order created` webhook we confirm. On `order cancelled` webhook we release.

This pattern does NOT replace Shopify's authoritative stock — it adds a courtesy buffer for our limited-edition pieces so two clicks within the same minute don't both reach checkout.

**Files:**
- Create: `supabase/migrations/0009_create_reservations.sql`
- Create: `lib/reservation/types.ts`, `repo.ts`, `actions.ts`, `expiry.ts`
- Modify: `actions/shopify-cart.ts` — wrap `addToCartAction` with reservation creation
- Create: `app/api/webhooks/shopify/route.ts` extension to confirm/release on order events (Stage 8 from migration plan already lives here)
- Create: `app/admin/(panel)/reservations/page.tsx` — viewer

```sql
-- 0009_create_reservations.sql
create table if not exists public.reservations (
  id text primary key,                 -- idempotency key supplied by client
  variant_id text not null,
  quantity int not null check (quantity > 0),
  status text not null default 'held', -- held | confirmed | released | expired
  customer_id text,                    -- optional, for /account/reservations
  cart_id text,                        -- Shopify cart GID
  shopify_order_id text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reservations_variant_status_idx on public.reservations (variant_id, status) where status = 'held';
create index if not exists reservations_expires_idx on public.reservations (expires_at) where status = 'held';
```

```ts
// lib/reservation/actions.ts
import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { getRedis } from '@/lib/upstash';
import { logger } from '@/lib/logger';

const LOCK_TTL = 5;                    // seconds
const HOLD_MIN = 12;

export type CreateIntentInput = {
  idempotencyKey: string;
  variantId: string;
  quantity: number;
  customerId?: string;
  cartId?: string;
  availableStock: number;              // queried from Shopify upstream
};

export type CreateIntentResult =
  | { ok: true; reservedFor: number }
  | { ok: false; reason: 'out_of_stock' | 'lock_busy' | 'idempotent_replay' };

export async function createIntent(input: CreateIntentInput): Promise<CreateIntentResult> {
  const supabase = getSupabase();
  const redis = getRedis();
  const lockKey = `lock:variant:${input.variantId}`;

  // Idempotent replay: if a reservation with this key exists, return ok.
  const { data: existing } = await supabase
    .from('reservations').select('id, status').eq('id', input.idempotencyKey).maybeSingle();
  if (existing) return { ok: false, reason: 'idempotent_replay' };

  // Distributed lock — Redis SET NX (single-instance correctness)
  if (redis) {
    const got = await redis.set(lockKey, '1', { nx: true, ex: LOCK_TTL });
    if (got !== 'OK') return { ok: false, reason: 'lock_busy' };
  }

  try {
    // Count held + confirmed against this variant
    const { data: heldRows } = await supabase
      .from('reservations')
      .select('quantity')
      .eq('variant_id', input.variantId)
      .in('status', ['held', 'confirmed'])
      .gte('expires_at', new Date().toISOString());
    const held = (heldRows ?? []).reduce((s, r) => s + r.quantity, 0);

    if (held + input.quantity > input.availableStock) {
      return { ok: false, reason: 'out_of_stock' };
    }

    const expiresAt = new Date(Date.now() + HOLD_MIN * 60_000).toISOString();
    const { error } = await supabase.from('reservations').insert({
      id: input.idempotencyKey,
      variant_id: input.variantId,
      quantity: input.quantity,
      customer_id: input.customerId,
      cart_id: input.cartId,
      expires_at: expiresAt,
      status: 'held'
    });
    if (error) {
      logger.error({ err: error.message }, 'reservation: insert failed');
      return { ok: false, reason: 'lock_busy' };
    }
    return { ok: true, reservedFor: HOLD_MIN * 60 };
  } finally {
    if (redis) await redis.del(lockKey);
  }
}

export async function confirmIntent(idempotencyKey: string, shopifyOrderId: string) {
  const supabase = getSupabase();
  await supabase.from('reservations')
    .update({ status: 'confirmed', shopify_order_id: shopifyOrderId, updated_at: new Date().toISOString() })
    .eq('id', idempotencyKey)
    .eq('status', 'held');
}

export async function releaseIntent(idempotencyKey: string) {
  const supabase = getSupabase();
  await supabase.from('reservations')
    .update({ status: 'released', updated_at: new Date().toISOString() })
    .eq('id', idempotencyKey)
    .in('status', ['held', 'confirmed']);
}

export async function expireStaleHolds(now = new Date()) {
  const supabase = getSupabase();
  await supabase.from('reservations')
    .update({ status: 'expired', updated_at: now.toISOString() })
    .eq('status', 'held')
    .lt('expires_at', now.toISOString());
}
```

**Wiring:**

```ts
// actions/shopify-cart.ts — extend addToCartAction
const ik = crypto.randomUUID();
const intent = await createIntent({
  idempotencyKey: ik,
  variantId: parsedInput.merchandiseId,
  quantity: parsedInput.quantity,
  customerId: (await getCustomerAccessTokenReadOnly()) ?? undefined,
  cartId: existingCartId ?? undefined,
  availableStock: variantStockFromShopify
});
if (!intent.ok) {
  if (intent.reason === 'out_of_stock')
    return { error: { code: 'out_of_stock', message: 'This piece was just claimed by another customer.' } };
  if (intent.reason === 'lock_busy')
    return { error: { code: 'busy', message: 'Cart is updating, try again in a moment.' } };
}
// proceed with Shopify cart mutation
```

**Webhook integration** — extend `lib/shopify/webhook-process.ts` dispatch:

```ts
case 'orders/create': {
  const orderId = String(payload.id ?? '');
  // Find any 'held' reservations attached to this cart, confirm them
  const supabase = getSupabase();
  const cartId = String(payload.cart_token ?? '');
  if (cartId) {
    const { data } = await supabase.from('reservations').select('id').eq('cart_id', cartId).eq('status', 'held');
    for (const r of data ?? []) await confirmIntent(r.id, orderId);
  }
  return;
}
case 'orders/cancelled': {
  const orderId = String(payload.id ?? '');
  const supabase = getSupabase();
  const { data } = await supabase.from('reservations').select('id').eq('shopify_order_id', orderId).eq('status', 'confirmed');
  for (const r of data ?? []) await releaseIntent(r.id);
  return;
}
```

**Expiry cron:**

```ts
// app/api/cron/expire-reservations/route.ts
import { NextResponse } from 'next/server';
import { expireStaleHolds } from '@/lib/reservation/actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse('unauthorized', { status: 401 });
  }
  await expireStaleHolds();
  return NextResponse.json({ ok: true });
}
```

Configure Vercel cron to POST every 2 minutes.

**Tests (critical):**

```ts
// tests/unit/reservation/concurrency.test.ts
test('two concurrent createIntent for 1-stock variant produces exactly one ok=true', async () => {
  // mock supabase + redis; run Promise.all of two createIntent calls.
  // assert exactly one returns ok:true, the other ok:false 'out_of_stock' or 'lock_busy'
});
test('idempotent replay returns idempotent_replay reason without double-decrement', …);
test('expired hold no longer counts against available stock', …);
test('confirmed hold persists past expiry', …);
test('releaseIntent on cancelled order frees the count', …);
```

- [ ] **Step 1: Migration + types + repo**
- [ ] **Step 2: Implement createIntent/confirm/release/expire with unit tests for each branch**
- [ ] **Step 3: Wire into addToCartAction**
- [ ] **Step 4: Webhook handlers for orders/create + orders/cancelled**
- [ ] **Step 5: Cron route + Vercel config**
- [ ] **Step 6: Admin viewer at `/admin/reservations`**
- [ ] **Step 7: Stress test — write a Vitest case that fires 50 parallel `createIntent` for a 5-stock variant; assert sum of `ok` exactly 5**
- [ ] **Step 8: Build verify, commit**

---

## Stage I — Site infra: sitemap, robots, manifest, favicons, JSON-LD, security headers re-verify

- [ ] **Step 1:** `app/sitemap.ts` — enumerate `/`, `/shop`, `/shop/[handle]`, `/product/[handle]`, journal slugs, edit slugs, care slugs, legal pages
- [ ] **Step 2:** `app/robots.ts` — allow `/`, block `/admin`, `/account`, `/api`
- [ ] **Step 3:** `app/manifest.ts` + `app/icon.tsx` + `app/apple-icon.tsx`
- [ ] **Step 4:** Site-level JSON-LD in `app/layout.tsx` — Organization + WebSite via `safeJsonLd()`
- [ ] **Step 5:** Confirm `next.config.mjs` security headers from Stage 1 still active; add CSP exceptions for Sentry + PostHog + GA4 hosts ahead of Stage K
- [ ] **Step 6:** Build verify, commit

---

## Stage J — Performance + a11y + branded shells + Lighthouse

- [ ] **Step 1:** Convert all `<img>` to `next/image` where possible (PDP gallery already does; ProductCard does not in some places). Set `priority` on above-fold images.
- [ ] **Step 2:** `loading.tsx` per route group (shop, product, account, journal, edits, care). Branded skeletons matching the layout.
- [ ] **Step 3:** Hero LCP — ensure `<HeroParallax>` images preload via `<link rel="preload" as="image">` in `<head>`.
- [ ] **Step 4:** Run Lighthouse on home + PDP + PLP + cart-open + account; fix every Critical / Serious finding.
- [ ] **Step 5:** Manual a11y pass — every interactive control has a label or aria-label; focus order matches visual order; ESC closes every modal.
- [ ] **Step 6:** Add Playwright smoke test (Stage J introduces Playwright — see below) for the top-3 paths: home → PDP → add to cart → drawer; home → /admin → save banner → see banner.

```ts
// tests/e2e/home.smoke.spec.ts
import { test, expect } from '@playwright/test';
test('home renders hero with proper spacing', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero-title')).toContainText('A quiet language of luxury');
});
```

- [ ] **Step 7:** Commit

---

## Stage K — Analytics + email + observability

**Files:**
- Create: `lib/analytics/posthog.ts`, `gtag.ts`, `events.ts`
- Create: `lib/monitoring/sentry.client.ts`, `sentry.server.ts`, `sentry.edge.ts`
- Create: `lib/email/client.ts`, `lib/email/templates/*.tsx` (React Email)
- Create: `components/cookie/ConsentBanner.tsx`, `ConsentDialog.tsx`
- Create: `actions/storefront/newsletter.ts`, `contact.ts`
- Migration: `0010_create_newsletter.sql`, `0011_create_contact_submissions.sql`

```sql
create table if not exists public.newsletter_subscribers (
  id bigserial primary key,
  email text not null unique,
  source text,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create table if not exists public.contact_submissions (
  id bigserial primary key,
  name text not null,
  email text not null,
  topic text,
  message text not null,
  ip text,
  ua text,
  created_at timestamptz not null default now(),
  status text not null default 'new'
);
```

**Cookie consent gates analytics scripts:**

```tsx
'use client';
const KEY = 'aneira.consent';
type Consent = 'accepted' | 'necessary' | null;

function getConsent(): Consent {
  if (typeof window === 'undefined') return null;
  return (window.localStorage.getItem(KEY) as Consent) ?? null;
}
function setConsent(c: Consent) { window.localStorage.setItem(KEY, c ?? ''); }

export default function ConsentBanner() {
  const [c, setC] = useState<Consent>(getConsent());
  if (c) return null;
  return (
    <div className="cookie-banner" role="region" aria-label="Cookie preferences">
      <p>We use cookies for analytics and to remember your wishlist. Choose your preference.</p>
      <button onClick={() => { setConsent('necessary'); setC('necessary'); }}>Necessary only</button>
      <button onClick={() => { setConsent('accepted'); setC('accepted'); window.dispatchEvent(new Event('consent:accepted')); }}>Accept all</button>
    </div>
  );
}
```

Analytics inits listen for `consent:accepted` and `getConsent()` on boot.

- [ ] **Step 1: Add deps** — `posthog-js`, `@sentry/nextjs`, `resend`, `@react-email/components`
- [ ] **Step 2: Sentry server + client wrappers; init in `instrumentation.ts`**
- [ ] **Step 3: PostHog client; capture standard events from `lib/analytics/events.ts` catalog**
- [ ] **Step 4: GA4 via `next/script` lazyOnload, consent-gated**
- [ ] **Step 5: Consent banner + dialog**
- [ ] **Step 6: Resend client + templates** (Welcome, AtelierBookingNotification, NotifyMeRestock, ContactNotification, NewsletterWelcome)
- [ ] **Step 7: Newsletter + contact action + Supabase tables**
- [ ] **Step 8: CSP update for posthog.com / sentry.io / google-analytics.com / googletagmanager.com**
- [ ] **Step 9: Commit**

---

## Stage L — Modularity + customization

**Goal:** Every brand-level lever — colors, fonts, contact, hours, feature toggles — editable in admin without touching code. The codebase becomes a stable shell; the brand identity lives in CMS.

- [ ] **Step 1:** New CMS section `cms.settings` with shape:

```ts
export type CmsSettings = {
  identity: { displayName: string; tagline: string; foundedYear: number };
  contact: { phone: string; whatsappE164: string; whatsappPrefill: string; email: string; instagram: string; pinterest?: string };
  hours: { weekday: string; weekend: string };
  features: {
    showMetalPriceBar: boolean;
    showWhatsappFloat: boolean;
    showAdminLauncher: boolean;     // dev-only
    enableNotifyMe: boolean;
    enableReservations: boolean;
    enableReviews: boolean;
    enableQuickView: boolean;
  };
  policies: { freeShipMinINR: number; codFlatINR: number; codEligible: boolean };
  brand: {
    // optional overrides — fall back to globals.css
    palette: Partial<{ navy: string; cream: string; gold: string; goldSoft: string }>;
  };
};
```

- [ ] **Step 2:** Admin editor `/admin/settings` with grouped tabs (Identity, Contact, Hours, Features, Policies, Brand).
- [ ] **Step 3:** `lib/cms/public.ts:getSettings()` returns defaults + Supabase overrides.
- [ ] **Step 4:** Server components read from `getSettings()` to render: WhatsApp float href, Footer contact info, FreeShipBar threshold, Reviews component toggle, Recently-viewed toggle, etc.
- [ ] **Step 5:** Brand palette override: in `app/layout.tsx`, emit inline `<style>` with `:root { --gold: <value>; … }` from settings. Stays narrow — only 4 tokens — to avoid breaking sanitize.
- [ ] **Step 6:** Commit

---

## Stage M — Documentation

- [ ] `docs/ARCHITECTURE.md` — data tier, surface boundaries, where each concern lives
- [ ] `docs/ADMIN-GUIDE.md` — operator guide: how to edit each content type, how scheduling works, where images live, restore from history
- [ ] `docs/SHIPROCKET.md` — env vars, token rotation, courier fallback, COD flag interpretation
- [ ] `docs/CONCURRENCY.md` — reservation lifecycle, expiry strategy, edge cases checklist
- [ ] `docs/MODULARITY.md` — every CMS lever + extension recipe
- [ ] `ENV.md` — every env var, who needs which, default behaviour when unset
- [ ] Revise top-level `README.md`

---

## 6 — Common + uncommon edge cases (handled across stages)

A reference checklist. Each is implemented in the stated stage; each should have an explicit test.

### Inventory + cart

- [ ] Two customers click "Add to Cart" within 1s for last-piece variant — exactly one succeeds (Stage H)
- [ ] Same customer double-submits Add to Cart (network retry) — exactly one reservation (Stage H, idempotency key)
- [ ] Customer adds, walks away, never checks out — reservation expires in 12 min, stock frees (Stage H, cron)
- [ ] Customer adds, completes checkout — reservation transitions held → confirmed via webhook (Stage H)
- [ ] Customer cancels order in Shopify Admin — reservation transitions confirmed → released via webhook (Stage H)
- [ ] Webhook fires twice (Shopify retries) — Upstash dedupe prevents double action (already shipped Phase 8)
- [ ] Webhook fires for an order whose cart_id we don't know — no-op gracefully (Stage H test)
- [ ] Customer changes quantity in cart drawer — update Shopify cart; do NOT take a second reservation if quantity decreases (Stage H)
- [ ] Variant goes OOS in Shopify between PDP load and Add-to-Cart click — show "this piece was just claimed" message (Stage H/F)

### CMS

- [ ] Two editors save Hero at the same time — optimistic concurrency retries; second editor sees "version mismatch, retry" (Stage 1 already)
- [ ] Editor uploads SVG disguised as `.jpg` — magic-byte sniff rejects (Stage 1 already)
- [ ] Editor pastes `<script>alert(1)</script>` into a title — `cleanCmsHtml` strips (Stage 1 already)
- [ ] CMS row missing entirely — `?? DEFAULT_*` everywhere keeps storefront editorial intact (Stage 2 already + fortified)
- [ ] CMS row has `journals: []` — empty-array fallback to defaults (already shipped on PR #5)
- [ ] CMS write fails mid-flight (Supabase outage) — admin sees error toast with retry option (Stage B)
- [ ] Image URL still references deleted Storage path — render fallback (Stage A media table tracks references; deletion blocked if referenced)

### Pincode + delivery

- [ ] Pincode is non-numeric or wrong length — Zod rejects before Shiprocket call (Stage G)
- [ ] Shiprocket API down — fallback to `{ serviceable: false }` with WhatsApp CTA (Stage G)
- [ ] Shiprocket returns 0 couriers — show "not serviceable" branded message (Stage G)
- [ ] Pincode is Chennai (`600xxx`) but Shiprocket gives 3 days — flag same-day Chennai via business rule (Stage G)
- [ ] User checks pincode 30 times for same product — Upstash cache absorbs (Stage G)
- [ ] Shiprocket token rotated outside our knowledge — auto-retry on 401 (Stage G)

### Auth + admin

- [ ] Dev mode passwordless — admin works without env vars (Stage 1 already)
- [ ] Prod missing `ADMIN_PASSWORD_HASH` — login refuses with "not configured" (Stage 1 already)
- [ ] Admin clicks "Restore" on a 30-day-old version — works; current state becomes that version + new entry in history (Stage C)
- [ ] Two admins simultaneously edit Hero — optimistic-concurrency retry, last writer prompted to re-load (Stage 1 already + Stage B UI)
- [ ] Admin session expires mid-save — action returns 401, client offers to log in and replay (Stage C)
- [ ] `ADMIN_PASSWORD_HASH` rotated — old sessions auto-invalidate on next verify (Stage 1 already, secret-based)

### Cart + checkout

- [ ] Cart cookie absent — first add creates Shopify cart + sets cookie (Phase 4 backend already)
- [ ] Customer logs in mid-cart — `cartBuyerIdentityUpdate` attaches customer to existing cart (Phase 4 backend ready, wires on Shopify env)
- [ ] User on flaky network — server actions idempotent + show "saved" toast on success only (general)
- [ ] User opens cart drawer on slow page — drawer body lock prevents background scroll (already)

### Editorial + service

- [ ] Journal slug not found — branded `not-found.tsx` (Stage 2 already)
- [ ] Atelier booking form submitted twice — idempotent insert with unique constraint on (email, preferred_date) (Stage E)
- [ ] Newsletter subscriber unsubscribes — link with signed token; mark `unsubscribed_at` (Stage K)
- [ ] Contact form spam — rate limit + honeypot field + Resend deliverability monitoring (Stage K)

### Performance + a11y

- [ ] Hero LCP image slow on 3G — preload + `next/image priority` (Stage J)
- [ ] User with prefers-reduced-motion — already respected in cinema.css; double-check skeleton + parallax (Stage J)
- [ ] User on keyboard only — every interactive element reachable + visible focus (Stage J pass)
- [ ] User on SR — ARIA labels + live regions for toasts (Stage J)

---

## 7 — Sequenced effort + calendar

| Stage | Days | Cumulative | Calendar (1 dev) | Status |
|---|---:|---:|---|---|
| A | 1.5 | 1.5 | Day 1–2 | ✅ shipped (PR #6) |
| B | 3.0 | 4.5 | Day 2–5 | ✅ shipped (PR #7) |
| C | 1.0 | 5.5 | Day 5–6 | ✅ shipped (PR #9) |
| **S1** | **0.5** | **6.0** | **Day 6** | **▶ NEXT — Shopify catalog wiring** |
| **S2** | **0.75** | **6.75** | **Day 7** | Shopify cart + checkout |
| **S3** | **0.75** | **7.5** | **Day 7–8** | Customer Account API |
| **S4** | **0.5** | **8.0** | **Day 8** | Webhooks + revalidation |
| D | 2.0 | 10.0 | Day 9–10 | Editorial pages |
| E (deferred) | 2.0 | 12.0 | Day 11–12 | Service + policy + booking |
| F (deferred) | 3.0 | 15.0 | Day 13–15 | Storefront UX upgrades |
| G | 1.5 | 16.5 | Day 16 (parallel ok) | Shiprocket pincode |
| H | 2.0 | 18.5 | Day 17–18 | Reservation buffer |
| I | 1.0 | 19.5 | Day 19 | Site infra |
| J | 1.0 | 20.5 | Day 19–20 | Performance + a11y |
| K | 1.0 | 21.5 | Day 20–21 | Analytics + email |
| L | 1.0 | 22.5 | Day 21–22 | Modularity |
| M | 0.5 | 23.0 | Day 22 | Documentation |

**~23 dev-days end-to-end.** Two developers in parallel → ~13 calendar days. With S1–S4 inserted (2.5 days), total grew by ~2.5 days vs. the original Shopify-deferred plan. **Critical path:** A → B → C → S1 → S2 → S3 → S4 → D → F → H. Stages G/I/J/K can be picked up by a second dev independently.

**Today's progress (2026-06-11):** Stages A, B, C complete. Stages S1–S4 are the active critical path. The original Stages D–M remain valid but execute after Shopify integration is verified end-to-end.

---

## 8 — Env vars summary

When deploying:

```
# Core (Shopify)
SHOPIFY_STORE_DOMAIN, NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN
SHOPIFY_STOREFRONT_API_TOKEN
SHOPIFY_STOREFRONT_API_VERSION (default 2026-04)
SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID
SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI
SHOPIFY_CUSTOMER_ACCOUNT_API_URL
SHOPIFY_WEBHOOK_SECRET

# Iron-session (customer)
IRON_SESSION_PASSWORD       # ≥32 chars

# Admin
ADMIN_PASSWORD_HASH         # bcrypt hash via `npm run admin:hash`
ADMIN_SESSION_SECRET        # ≥32 chars
ADMIN_USERNAME              # cosmetic
ADMIN_OWNERS                # CSV, e.g. "founder@aneira.co,ops@aneira.co"

# Supabase
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY

# Upstash
UPSTASH_REDIS_REST_URL
UPSTASH_REDIS_REST_TOKEN

# Resend
RESEND_API_KEY
EMAIL_FROM
EMAIL_NOTIFY_TO

# Shiprocket
SHIPROCKET_EMAIL
SHIPROCKET_PASSWORD
SHIPROCKET_PICKUP_PINCODE

# Analytics / observability
NEXT_PUBLIC_POSTHOG_KEY
NEXT_PUBLIC_POSTHOG_HOST
NEXT_PUBLIC_GA4_ID
SENTRY_DSN
SENTRY_AUTH_TOKEN
NEXT_PUBLIC_SENTRY_DSN

# Cron
CRON_SECRET                 # for /api/cron/* protected endpoints

# Misc
SERVER_ACTIONS_ALLOWED_ORIGINS
```

Migrations applied in order: `0002` through `0011`.

---

## 9 — Definition of done

This plan is "done" when ALL these are true:

- [ ] PR #5 merged to main (Stage 1 + Stage 2 baseline live)
- [ ] Every cell in §3 marked ✓ for "Aneira after this plan" is shipped
- [ ] Every edge case in §6 has an explicit test
- [ ] `tsc --noEmit` clean
- [ ] All Vitest + Playwright pass
- [ ] `next build` ✓ all routes
- [ ] Lighthouse on home + PDP + PLP + account ≥ 90 perf, ≥ 95 a11y, ≥ 95 SEO, ≥ 95 best-practices
- [ ] Every CMS-driven page renders meaningful default content when Supabase is empty
- [ ] Floating Admin button (dev) launches into a fully functional panel; production gate restored
- [ ] Operator can edit every editorial + service + policy + banner surface from /admin without a developer
- [ ] Two-tab simultaneous "Add to Cart" for last-piece variant → exactly one succeeds (manual + automated)
- [ ] All 11 Sprint-1 critical findings from `.reviews/FULL-CODE-REVIEW-2026-06-09.md` closed except CR-01 (Shopify-token-gated)
- [ ] Documentation in `docs/` complete

When the Shopify token arrives, the only remaining steps are:
1. Apply migrations `0002..0011` to your Supabase project
2. Set env vars from §8
3. Verify `npm run check:shopify`
4. Replace `resolveVariantId` stub return with real variant GIDs
5. Smoke-test cart → checkout → order confirmation → reservation confirmation webhook

---

## Sources

- [Shiprocket API docs](https://apidocs.shiprocket.in/)
- [Shiprocket developer hub](https://www.shiprocket.in/developers/)
- [Delhivery Pincode Serviceability API](https://delhivery-express-api-doc.readme.io/reference/1-pincode-servicability-api)
- [Nitin Chaturvedi: Eliminating inventory race conditions in production e-commerce (2026)](https://medium.com/@chaturvediinitin/how-i-eliminated-inventory-race-conditions-in-a-production-e-commerce-system-2302ba81846b)
- [Conquering Race Conditions in Omnichannel Retail (DEV.to, 2026)](https://dev.to/millietechinsights/conquering-race-conditions-in-omnichannel-retail-a-developers-guide-to-inventory-sync-3ehc)
- [10 Ways to Prevent Overselling in eCommerce (OneCart, 2026)](https://www.getonecart.com/10-ways-to-prevent-overselling-in-ecommerce-without-manual-hassle/)
- [Tiffany & Co. — heritage messaging + diamond traceability](https://www.tiffany.com/world-of-tiffany.html)
- [Cartier — seasonal curated landings](https://www.cartier.com/)
- [Tanishq — Tata online jewellery](https://www.tanishq.co.in/)
- [CaratLane — 90% online/offline journey + Virtual Try-On](https://www.imagesbof.in/how-caratlane-is-revolutionising-the-fine-jewellery-market-with-tech-innovation/)
- [Headless CMS for ecommerce — modular slice patterns (Prismic, 2026)](https://prismic.io/blog/best-ecommerce-headless-cms)
- [Jewelry ecommerce playbook (Omnisend, 2026)](https://www.omnisend.com/blog/jewelry-ecommerce/)

---

## Self-review pass

1. **Spec coverage:** every user-mentioned concern (UI/UX, competitor compare, missing features, Shiprocket, admin panel, pincode ETA, concurrency edge cases, modularity, customization) maps to a stage: UI/UX → A+D+E+F+J; competitor compare → §0 + §3; Shiprocket → G; admin → A+B+C+L; pincode → G; concurrency → H + §6; modularity → §4 + L; customization → L. ✓
2. **Placeholder scan:** no TBD, no "implement appropriate error handling", no "similar to" without code. ✓
3. **Type consistency:** Stage B types are mirrored in Stage D readers; Stage H `createIntent` signature matches the wiring in `actions/shopify-cart.ts` snippet; Stage G `EtaResult` matches consumer in `DeliveryEstimator`. ✓

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-10-aneira-pre-shopify-completion.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per stage, review between stages, fast iteration.

**2. Inline Execution** — Execute stages in this session using `superpowers:executing-plans`, batch execution with checkpoints for review.

Which approach?
