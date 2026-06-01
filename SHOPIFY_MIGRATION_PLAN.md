# Aneira → Shopify Headless Migration Plan

**Date:** 2026-05-31
**Last updated:** 2026-06-01 (all migration phases shipped; Phase 10 deploy pending env)
**Repo:** `d:/Projects/Aneira/aneira2`
**Branch:** `feat/shopify-headless` (11 commits ahead of `main`, ready to merge)
**Goal:** Convert the existing Next.js 14 Aneira storefront into a Shopify Headless commerce site. Keep the entire brand UI (palette, typography, components, copy, motion). Replace the data layer (catalog, cart, checkout, payments, customer accounts) with Shopify-managed equivalents via the Storefront API and Customer Account API.

## Phase Progress

| Phase | State | Notes |
|---|---|---|
| 2 — scaffolding + review hardening | ✓ shipped | 30 tests |
| 3 — catalog wiring (buyerIp, JSON-LD, image priority) | ✓ shipped | — |
| 4 — cart backend (Storefront Cart API helpers + server actions) | ✓ shipped | 4 tests |
| 4 — cart client (StoreProvider + Drawers rewiring) | ✓ shipped | best-effort Shopify sync; localStorage fallback in stub env |
| 5 — checkout (cart.checkoutUrl redirect) | ✓ shipped | button lights up once real cart exists |
| 6 — Customer Account OAuth2+PKCE + middleware + /account guard | ✓ shipped | 25 tests |
| 7 — Supabase wishlist (SQL + lib + actions + hydration) | ✓ shipped | 11 tests |
| 8 — webhooks (HMAC + Upstash idempotency + dispatch) | ✓ shipped | 12 tests |
| 9 — tear-down (Prisma, NextAuth, Razorpay, Cloudinary) | ✓ shipped | 33 files removed; 7 npm deps purged |
| 10 — deploy | ⏸ awaiting env values |

**Build state:** `tsc --noEmit` clean · `next build` ✓ 22 static pages · 113 unit tests pass · 0 legacy deps remaining.

---

## 1. Strategic Shift

| Layer | Before (current Aneira) | After (Shopify Headless) |
|---|---|---|
| Catalog source | Prisma Postgres (Supabase) | Shopify Admin (managed via Shopify dashboard) |
| Product fetch | `lib/catalog-adapter.ts` → Prisma | Storefront GraphQL API |
| Cart | Prisma `Cart`/`CartLine` + Zustand mirror | Storefront `Cart` (server-owned) + cookie `cartId` |
| Checkout | Custom `actions/checkout.ts` + Razorpay Orders API | Shopify-hosted checkout (`cart.checkoutUrl` redirect) |
| Payments | Razorpay direct (`lib/razorpay.ts`) + webhook | Shopify Payments / Razorpay configured **inside Shopify** |
| Auth | NextAuth v5 + Prisma adapter + email OTP | Shopify Customer Account API (OAuth) |
| Order data | Prisma `Order`, `OrderItem`, admin actions | Shopify Admin (orders, fulfilment, refunds) |
| Order emails | Resend + React Email templates | Shopify notification templates (customizable Liquid) |
| Images | Cloudinary signed uploads | Shopify CDN (auto on product upload) |
| Tax / GST | `lib/money.ts` `computeGst` | Shopify Markets / Tax engine (India GST) |
| Webhooks | Razorpay → custom route | Shopify → Next.js route (only if needed for ERP/analytics) |
| Search | Prisma `searchProducts` | Storefront `products(query:)` or Shopify Search & Discovery |

What stays untouched:
- Brand tokens (cream/gold/navy palette, Cormorant Garamond + Inter, italic `<em>` rules).
- All UI components: `Nav`, `Footer`, `HeroParallax`, `ProductCard`, `PDPView`, `ShopView`, `DiscountModal`, `Reveal`, `ScrollProgress`, etc.
- Page structure and routing under `app/`.
- Enquiry / atelier / custom-order forms (still use Resend; not part of Shopify).
- Static legal pages, story pages.

---

## 2. Recommended Stack (LOCKED — Shopify Basic)

### 2.1. Stack Table

| Layer | Pick | Why |
|---|---|---|
| Framework | **Next.js 14 App Router + React 18** (keep pinned per repo rationale) | RSC + Server Actions match Shopify async patterns. No upgrade to Next 15/React 19 in this migration. |
| Hosting | **Vercel** (existing) | ap-south-1 (`bom1`) region for India latency. ISR + Edge + Cron available. |
| Storefront client | **`@shopify/storefront-api-client`** | Official, tiny, no Apollo bloat. |
| Types + UI helpers | **`@shopify/hydrogen-react`** (library only — NOT the Hydrogen framework) | `<Money>`, `<Image>`, `<ShopifyProvider>`, full TS types. Works inside vanilla Next. |
| GraphQL typing | **`@graphql-codegen/cli` + `@shopify/hydrogen-codegen`** | Auto-generated types from `.graphql` files. Compile-time safety. |
| Customer Account API | **Roll own OAuth2 + PKCE** + **`jose`** (JWT verify) + **`iron-session`** (sealed cookies) | No official Next SDK exists for the new Customer Account API. ~150 LoC. PKCE mandatory. |
| Cart state | **Storefront Cart API** (server-owned) + cookie `cart_id` + **Zustand** for ephemeral UI only (drawer open, toasts) | Cart truth = Shopify. Zustand only for view state. |
| Server-action wrapper | **`next-safe-action`** | Replaces homegrown `withErrors()` god-node (63 edges per graph). Zod input validation + typed errors built-in. |
| Validation | **Zod** (already in repo) | Keep. Pair with `next-safe-action`. |
| Forms | **React Hook Form + `@hookform/resolvers/zod`** | Enquiry / atelier / contact forms only. |
| Residual DB (wishlist, enquiries, webhook idempotency) | **`@supabase/supabase-js`** — drop Prisma | 3 tables don't justify Prisma. Smaller bundle, no `prisma generate` step. Supabase already chosen per memory. |
| Email (enquiries only) | **Resend + React Email** (keep) | Shopify owns order email. Resend stays for atelier/contact/custom-enquiry. |
| Money / GST display | **Hydrogen React `<Money>`** + Shopify Tax (India) | No manual `computeGst`. Shopify resolves tax at checkout. |
| Images | **`next/image`** with Shopify CDN in `remotePatterns` | Drop Cloudinary. Shopify URL transforms (`?width=800&crop=center`). |
| Search | **Storefront `predictiveSearch` + `products(query:)`** | Skip Algolia at current scale. Revisit if conversion needs faceting. |
| URL state (PLP filters, sort) | **`nuqs`** | Type-safe `?sort=price&collection=necklaces`. Shareable URLs. |
| Cart drawer / dialogs | Keep existing `Drawers.tsx` OR move to **`vaul`** for mobile bottom-sheet | Optional polish. |
| Motion | **`framer-motion`** (already in use — `HeroParallax`, `Reveal`) | Keep. |
| Rate limit | **`@upstash/ratelimit` + Upstash Redis** | Replace in-memory `MemoryStore` in `lib/rate-limit.ts`. Free tier. Survives serverless cold starts. |
| Webhook idempotency | Upstash Redis (`SETNX` w/ TTL) | Lighter than a Supabase table. |
| Env validation | **`@t3-oss/env-nextjs` + Zod** | Replace `scripts/check-env.ts`. Build-time fail on missing vars. Type-safe `env.SHOPIFY_*`. |
| Analytics | **Shopify Analytics** (native, in Admin) + **PostHog** (frontend) | PostHog for funnel + session replay. Free tier 1M events/mo. |
| SEO | **`next-sitemap`** + dynamic OG via **`next/og`** | Sitemap pulls live products via Storefront API. |
| Structured data | Hand-rolled JSON-LD (`Product`, `Offer`, `BreadcrumbList`) in PDP | No lib. |
| E2E tests | **Playwright** | Golden path: browse → PDP → cart → checkout redirect → return URL. |
| Unit tests | **Vitest** | Shopify→UI mappers, money formatting, OAuth state helper. |
| Package manager | **npm** (existing `package-lock.json`) | No change. |
| Lint / format | Existing ESLint + Prettier | No change. |

### 2.2. Runtime Allocation per Route

| Route type | Runtime | Reason |
|---|---|---|
| PLP, PDP, collection, search, sitemap | **Edge** | Pure Storefront reads. Low latency. |
| Server actions: cart mutations | **Node** | Set-Cookie + safer for retries. |
| `/api/auth/login`, `/callback`, `/logout` | **Node** | `jose` + `iron-session` need Node. |
| `/api/webhooks/shopify` | **Node** | Raw body for HMAC verify. |
| Enquiry forms (Resend) | **Node** | Resend SDK = Node. |
| Wishlist | **Node** | Supabase write. |

### 2.3. Deps Delta

**Add:**
```
npm i @shopify/storefront-api-client @shopify/hydrogen-react
npm i @supabase/supabase-js
npm i next-safe-action jose iron-session nuqs
npm i @upstash/ratelimit @upstash/redis
npm i @t3-oss/env-nextjs
npm i react-hook-form @hookform/resolvers
npm i posthog-js
npm i next-sitemap
npm i -D @graphql-codegen/cli @shopify/hydrogen-codegen @graphql-codegen/client-preset
npm i -D @playwright/test vitest @vitest/ui
```

**Remove (Phase 9 tear-down):**
```
npm rm next-auth @auth/prisma-adapter
npm rm razorpay
npm rm bcryptjs
npm rm @prisma/client prisma
npm rm cloudinary  # if no non-product images remain
```

### 2.4. Shopify Basic Ceiling (acceptances)

- Checkout = Shopify-hosted. Branded via Checkout Editor (logo, accent color, fonts). **No** custom React components in checkout (that needs Plus + Checkout UI Extensions).
- No B2B portal.
- No Shopify Functions (custom discounts, shipping rules in code).
- 100 inventory locations cap (irrelevant for DTC jewellery).
- Transaction fee on payment processor unless using Shopify Payments (India eligibility check needed for D4).

### 2.5. Performance Targets

- Cold start < 500ms on Vercel Edge for PLP/PDP.
- TTFB < 200ms with `fetch` cache hit.
- First-load JS < 200kb on PDP (Hydrogen React tree-shakes well).
- Lighthouse: Performance ≥ 90, A11y ≥ 95, SEO ≥ 95, Best Practices ≥ 95.

---

## 3. Decisions Needed (block Phase 1)

These must be answered before any code is written. Defaults are noted; user can override.

| # | Decision | Options | Default |
|---|---|---|---|
| D1 | Frontend framework | (a) Keep current Next.js 14 + React 18 (b) Migrate to Shopify Hydrogen (Remix) | **(a) Keep Next.js 14**. Smaller change, preserves all components/routing. |
| D2 | Shopify plan | Basic / Shopify / Advanced / Plus | **🔒 LOCKED: Shopify Basic.** Accept ceiling: no Checkout UI Extensions, no B2B, no Shopify Functions. Customize checkout via Checkout Editor (logo/colors/fonts) only. |
| D3 | Customer accounts | (a) Shopify Customer Account API (new, OAuth) (b) Storefront `customerAccessToken` (classic) (c) Keep NextAuth+Prisma and sync to Shopify | **(a) Customer Account API** — modern, Shopify maintains it, less code. |
| D4 | Payments in India | Shopify Payments India (if eligible) / Razorpay-via-Shopify / Cashfree-via-Shopify | **Razorpay via Shopify** — already user's preferred PSP; Shopify owns checkout, we don't write integration code. |
| D5 | Wishlist | (a) localStorage only (b) Supabase table keyed by Shopify customerId (c) Shopify metafields on customer | **(b) Supabase table** — survives device change, simple. Keep one Supabase table just for wishlist. |
| D6 | Cart persistence | Cookie cartId only (logged-out + logged-in) | **Cookie cartId**, optionally associate with customer via `cartBuyerIdentityUpdate` on login. |
| D7 | Search | (a) Storefront `products(query:)` (b) Shopify Search & Discovery app + boosts (c) Algolia | **(a) Storefront query** for MVP; revisit if conversion needs faceting. |
| D8 | Repo strategy | (a) In-place rewrite on `main` (b) New branch `feat/shopify-headless` (c) Sibling repo `aneira3` | **(b) Branch on main**. Single repo, reversible until merge. |
| D9 | Keep enquiry/atelier forms | Yes / move to Shopify forms | **Yes, keep**. Shopify has no native equivalent fit for atelier flow. |
| D10 | Existing data migration | (a) Re-enter products in Shopify manually (b) CSV import from Prisma export (c) Script using Shopify Admin GraphQL | **(c) Script** if >30 SKUs, else **(a) manual**. Decide after SKU count is known. |

---

## 4. Phase Breakdown

### Phase 0 — Decisions & Prereqs
- Answer D1–D10.
- Create Shopify Partner account; spin up **development store** (free, unlimited).
- Install Shopify CLI (`npm i -g @shopify/cli @shopify/theme`) — used for Customer Account UI extensions if needed, not required for headless.
- Decide custom domain plan (Shopify must own DNS for checkout subdomain, e.g., `checkout.aneira.com`, while Vercel serves apex).

**Exit criteria:** All D1–D10 answered. Dev store URL captured. Branch `feat/shopify-headless` cut.

---

### Phase 1 — Shopify Store Configuration (no code)
Set up the source of truth before touching code.

1.1. **Brand & assets**: upload logo, favicon, brand colors (cosmetic only — headless ignores theme, but admin uses it).
1.2. **Markets**: enable India market, INR currency, English language, India shipping zone.
1.3. **Taxes**: enable Shopify Tax for India; configure HSN codes per product if required for GST.
1.4. **Shipping zones & rates**: domestic flat / weight-based, COD on/off, free shipping threshold mirroring current `computeShipping`.
1.5. **Payment gateway**: connect Razorpay (or Shopify Payments) inside Shopify Admin → Settings → Payments.
1.6. **Notifications**: customize order confirmation, shipping update, abandoned cart templates in Liquid to match Aneira tone.
1.7. **Products & variants**: create products (manual or via Phase 1.9 script). Set:
   - title, description (handle = current product slug for URL parity),
   - variants (size, color etc.), SKU, price, compareAtPrice, inventory,
   - product images (upload to Shopify CDN; export from Cloudinary if needed),
   - metafields for any custom field not native (e.g., `materials`, `care_instructions`, `crafted_in`, `dispatch_window`).
1.8. **Collections**: create collections matching current `/shop/[filter]` filters (e.g., Necklaces, Earrings, New Arrivals, Bridal). Use automated rules where possible.
1.9. **Storefront API access**:
   - Admin → Apps → Develop apps → Create app "Aneira Headless".
   - Storefront API access scopes: `unauthenticated_read_product_listings`, `unauthenticated_read_product_inventory`, `unauthenticated_write_checkouts`, `unauthenticated_read_customers`, `unauthenticated_write_customers`, `unauthenticated_read_content`.
   - Generate Storefront API access token. Store as `SHOPIFY_STOREFRONT_API_TOKEN`.
1.10. **Customer Account API**:
   - Admin → Settings → Customer accounts → choose "New customer accounts".
   - Configure OAuth callback URLs for local + production.
   - Capture `SHOPIFY_CUSTOMER_ACCOUNT_API_URL`, `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`.
1.11. (Optional) **Migration script** (D10 = c): write Node script using `@shopify/admin-api-client` reading from Prisma dump, creating products via `productCreate` GraphQL mutation. One-shot.

**Exit criteria:** Storefront API token works (curl-test `shop { name }`). At least 5 real products live in Shopify, queryable via Storefront API.

---

### Phase 2 — Storefront API Client Foundation
Pure plumbing, no UI change.

2.1. Install Phase-2 deps (per §2.3):
   ```
   npm i @shopify/storefront-api-client @shopify/hydrogen-react next-safe-action @t3-oss/env-nextjs @upstash/ratelimit @upstash/redis nuqs jose iron-session
   npm i -D @graphql-codegen/cli @shopify/hydrogen-codegen @graphql-codegen/client-preset
   ```
2.2. New module `lib/shopify/`:
   - `client.ts` — Storefront client factory via `createStorefrontApiClient()`, reads env from `lib/env.ts`, sets `Shopify-Storefront-Buyer-IP` header on server.
   - `customer-client.ts` — Customer Account API client (OAuth2 + PKCE) for Customer Account API.
   - `queries/` — co-located `.graphql` files: `getProduct.graphql`, `listProducts.graphql`, `getCollection.graphql`, `searchProducts.graphql`, `getCart.graphql`, `getCustomer.graphql`, etc. Codegen produces typed wrappers.
   - `mutations/` — `cartCreate.graphql`, `cartLinesAdd.graphql`, `cartLinesUpdate.graphql`, `cartLinesRemove.graphql`, `cartBuyerIdentityUpdate.graphql`, `customerCreate.graphql`, etc.
   - `fragments/` — `ProductFragment`, `VariantFragment`, `CartFragment`, `MoneyFragment`, `ImageFragment`, `CustomerFragment`.
   - `generated/` — codegen output (`graphql.ts`, types). Add to `.gitignore` or commit, your call.
   - `errors.ts` — Shopify `userErrors` + `customerUserErrors` → AppError mapping using existing `lib/errors.ts` pattern.
2.3. **GraphQL Codegen config** `codegen.ts` at repo root:
   - schemas: Storefront (`https://{shop}.myshopify.com/api/2026-04/graphql.json`) + Customer Account API.
   - presets: `@shopify/hydrogen-codegen` (handles fragment masking, Money/Image types).
   - script: `"codegen": "graphql-codegen"`, `"codegen:watch": "graphql-codegen --watch"`.
   - Run on `predev` and `prebuild` hooks.
2.4. **Env validation** `lib/env.ts` using `@t3-oss/env-nextjs`:
   - Server: `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_STOREFRONT_API_TOKEN`, `SHOPIFY_STOREFRONT_API_VERSION`, `SHOPIFY_CUSTOMER_ACCOUNT_API_URL`, `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`, `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI`, `SHOPIFY_WEBHOOK_SECRET`, `IRON_SESSION_PASSWORD` (32+ chars), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_NOTIFY_TO`.
   - Client: `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN` (for image domain), `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`.
   - All Zod-validated. Build fails on missing.
2.5. **Env vars** (add to `.env.local` and Vercel):
   ```
   SHOPIFY_STORE_DOMAIN=aneira.myshopify.com
   NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=aneira.myshopify.com
   SHOPIFY_STOREFRONT_API_TOKEN=xxx
   SHOPIFY_STOREFRONT_API_VERSION=2026-04
   SHOPIFY_CUSTOMER_ACCOUNT_API_URL=https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql
   SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID=shp_xxx
   SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=https://aneira.com/api/auth/callback
   SHOPIFY_WEBHOOK_SECRET=xxx
   IRON_SESSION_PASSWORD=<32+ char secret>
   UPSTASH_REDIS_REST_URL=https://xxx.upstash.io
   UPSTASH_REDIS_REST_TOKEN=xxx
   SUPABASE_URL=https://xxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=xxx
   NEXT_PUBLIC_POSTHOG_KEY=xxx
   NEXT_PUBLIC_POSTHOG_HOST=https://app.posthog.com
   ```
2.6. **`next.config.mjs`** updates:
   - `images.remotePatterns`: add `cdn.shopify.com`.
   - Remove `res.cloudinary.com` once Phase 9 ships.
2.7. **`lib/safe-action.ts`** — base `next-safe-action` client. Default error handler maps to AppError; serializes user-safe messages only. Replaces `lib/errors.ts:withErrors()` god-node (rewrite call sites incrementally per community).
2.8. **`lib/upstash.ts`** — single Redis client. Used by rate limiter + webhook idempotency.
2.9. **`lib/rate-limit.ts`** — rewrite using `@upstash/ratelimit`. Same call signature so call sites unchanged.
2.10. Add `scripts/check-shopify.ts` — smoke test queries `shop { name }` and prints. Wire to `npm run check:shopify`.
2.11. Delete `scripts/check-env.ts` (replaced by `lib/env.ts` Zod validation at build time).

**Exit criteria:** `npm run check:shopify` prints store name. `npm run codegen` produces typed Product + Cart. `npm run build` passes with new env validator.

---

### Phase 3 — Catalog Migration (PLP, PDP, search, collections)
Read-side first — safer, fully reversible.

3.1. **Adapter swap**: rewrite `lib/catalog-adapter.ts` so existing call sites (`loadAllProducts`, `loadProductByHandle`, `loadProductsByCollection`, `loadRelatedFor`, `loadSignatureProducts`, `getCollection`, `getFeaturedProducts`, `searchProducts`) now call `lib/shopify/queries/*` under the hood. Keep public function signatures; map Shopify Product → existing UI shape inside the adapter. This isolates the change.
3.2. Cache strategy: `fetch(..., { next: { revalidate: 60, tags: [\`product-${handle}\`] } })`. Add `revalidateTag` calls in webhook route (Phase 8).
3.3. **PDP**: `app/product/[id]/page.tsx` — change route param from `[id]` to `[handle]` (Shopify identifies by handle). Update `generateMetadata`, structured data (JSON-LD with Shopify variants/prices).
3.4. **PLP**: `app/shop/page.tsx`, `app/shop/[filter]/page.tsx` — filter param maps to Shopify collection handle. Use `collection(handle:) { products(first:, filters:) }`.
3.5. **Featured / signature**: `getFeaturedProducts` → tagged collection (`featured`) or metafield boolean.
3.6. **Money formatting**: rewrite `lib/money.ts` `formatINR` to consume Shopify `MoneyV2` ({amount, currencyCode}). Drop `computeGst` (Shopify does it at checkout).
3.7. **Image component**: replace any Cloudinary URL builder usage on product images; Shopify images come URL-ready. Use Shopify's `image_transform` query params for sizing (`?width=800`).
3.8. Drop `prisma/seed.ts` product data — Shopify is now source of truth.

**Exit criteria:** Browse → PLP → PDP works end-to-end against Shopify with real products. Search returns results. Lighthouse PDP ≥ 90 performance.

---

### Phase 4 — Cart Migration
4.1. **Cart store**: rewrite `components/StoreProvider.tsx` — Zustand keeps ONLY ephemeral UI state (drawer open, last-added toast). Cart contents live on server (Shopify cart) and stream in via RSC.
4.2. **Cart ID cookie**: helper `getOrCreateCartId()` in `lib/shopify/cart.ts` — reads `cart_id` cookie; if absent, `cartCreate` and set cookie (httpOnly, secure, SameSite=Lax, 30d expiry).
4.3. **Server actions** (rewritten under `actions/cart.ts` using `next-safe-action`):
   - `addToCart({ variantId, quantity })` → `cartLinesAdd`.
   - `updateCartLine({ lineId, quantity })` → `cartLinesUpdate`.
   - `removeCartLine({ lineId })` → `cartLinesRemove`.
   - `clearCart()` → delete cookie + new `cartCreate`.
   - `getCart()` is server-fetched (not an action), called from RSC layouts.
   - Each action calls `revalidateTag('cart')` after mutation.
4.4. **Validators** in `lib/validators/cart.ts` — switch from product handle + size to Shopify variant GID (`gid://shopify/ProductVariant/123`). Used by `next-safe-action` `schema()`.
4.5. **Cart drawer** (`components/Drawers.tsx`) — render Shopify cart `lines` shape (variant title, price via `<Money>`, image via `<Image>`, quantity controls). UI unchanged, data wiring changed.
4.6. **Stock/inventory**: rely on `merchandise.availableForSale` and `quantityAvailable`. Disable Add button when sold out.
4.7. **Buyer identity**: on login, call `cartBuyerIdentityUpdate` with `customerAccessToken` so Shopify checkout pre-fills email + associates order with customer.
4.8. **Rate limit**: wrap mutation actions with Upstash limiter — 30 req/min per IP for cart ops to absorb bot traffic.

**Exit criteria:** Add → update → remove flows persist across reload. Cart count badge accurate. Logged-out and logged-in both work.

---

### Phase 5 — Checkout
5.1. **Checkout button** → redirect to `cart.checkoutUrl` returned by Storefront API. Shopify hosts the checkout page. Done.
5.2. Strip `actions/checkout.ts` (`createCheckoutDraft`, `createRazorpayCheckoutOrder`, `quoteCart`, `verifyAndCompleteOrder`). Delete `lib/razorpay.ts`, `app/api/webhooks/razorpay/route.ts`.
5.3. **Post-purchase**: Shopify renders a thank-you page. To add brand polish:
   - Use **Checkout UI Extensions** (Shopify Plus only) for custom blocks, OR
   - Customize Shopify's checkout settings (logo, fonts, accent color cream/gold/navy) — available on all plans.
5.4. **Return URL**: configure Shopify to redirect post-purchase back to a Next.js `/order/thanks?order_id=...` page that fetches order via Customer Account API or shows a generic "thank you" if guest.
5.5. **Abandoned cart**: enable Shopify's built-in abandoned cart email (no code).

**Exit criteria:** Test purchase with Razorpay test mode completes; order appears in Shopify Admin; confirmation email lands.

---

### Phase 6 — Customer Accounts (Customer Account API OAuth)
6.1. **OAuth2 + PKCE flow** in `app/api/auth/`:
   - `/api/auth/login` — generate PKCE `code_verifier` + `code_challenge`, store verifier in iron-session cookie, redirect to Shopify authorize URL.
   - `/api/auth/callback` — verify `state`, exchange `code` + `code_verifier` for access + refresh tokens (signed JWTs), seal into iron-session cookie. Verify token signature with `jose` + Shopify JWKS.
   - `/api/auth/logout` — call Shopify `logout` endpoint, destroy iron-session.
6.2. **Session helper** `lib/auth/session.ts` `getCustomerSession()` — reads iron-session, refreshes token via Shopify refresh endpoint if `exp` within 5 min, re-seals cookie. Returns `customerAccessToken` for Customer Account API queries.
6.3. **Account pages** (`app/account/*`) — rewrite to call Customer Account API (different endpoint from Storefront API):
   - `/account` — profile (`customer { firstName, lastName, emailAddress, phoneNumber }`).
   - `/account/orders` — `customer.orders(first: 20)`.
   - `/account/orders/[id]` — `order(id:)`.
   - `/account/addresses` — `customer.addresses` + `customerAddressCreate/Update/Delete` mutations.
6.4. **Middleware**: rewrite `middleware.ts` — replace NextAuth session check with iron-session cookie presence check (do NOT decrypt in middleware — too heavy; full verify happens in page server component). Same redirect logic for `/account/*`.
6.5. **Strip**: `lib/auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `lib/otp.ts`, `actions/auth.ts` OTP flows. OTP code can be deleted entirely — Customer Account API handles email verification natively.
6.6. **Login UI** — replace email/OTP form with single "Sign in" button that hits `/api/auth/login` (Shopify owns the login page UI). Style the button to match brand; the Shopify-hosted login screen inherits checkout branding.

**Exit criteria:** Login → redirect → callback → cookie set → `/account` renders profile from Shopify. Orders list shows real orders. Logout works.

---

### Phase 7 — Wishlist (decision D5 dependent)
If D5 = (b) Supabase table (recommended):
7.1. Create Supabase table:
   ```sql
   create table public.wishlist (
     customer_id text not null,
     variant_id text not null,
     created_at timestamptz not null default now(),
     primary key (customer_id, variant_id)
   );
   alter table public.wishlist enable row level security;
   create policy "service_role_all" on public.wishlist for all using (true);
   ```
   Migration applied via Supabase Studio or `supabase/migrations/` (use Supabase CLI, not Prisma).
7.2. `lib/supabase.ts` — `createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)` server-only singleton.
7.3. Rewrite `actions/wishlist.ts` using `next-safe-action` + Supabase client. Shopify `customerId` from `getCustomerSession()`.
7.4. Hydrate wishlist product details by batching Storefront `nodes(ids:)` query — one request returns all variants.
7.5. Logged-out users → localStorage-only via Zustand persist. On login, merge localStorage IDs into Supabase row, clear localStorage.

If D5 = (a) localStorage only: trivial — Zustand persist, no server code, no Supabase.

**Exit criteria:** Wishlist add/remove/list survives reload and (if signed in) cross-device.

---

### Phase 8 — Webhooks & Revalidation
8.1. New route `app/api/webhooks/shopify/route.ts` (Node runtime — needs raw body for HMAC):
   - Read raw body with `await req.text()` BEFORE parsing JSON.
   - Verify HMAC: `crypto.createHmac('sha256', env.SHOPIFY_WEBHOOK_SECRET).update(rawBody, 'utf8').digest('base64') === req.headers.get('x-shopify-hmac-sha256')`. Constant-time compare.
   - Idempotency: `await redis.set(\`webhook:\${headers['x-shopify-webhook-id']}\`, '1', { nx: true, ex: 86400 })`. If `null` returned → already processed → 200 OK.
   - Topics to subscribe (Admin → Notifications → Webhooks): `products/update`, `products/delete`, `collections/update`, `inventory_levels/update`, `orders/create` (only if you need a side-effect like CRM sync), `app/uninstalled`.
   - On product/collection events → `revalidateTag(\`product-\${handle}\`)`, `revalidateTag('collections')`, `revalidatePath('/shop')`.
8.2. Delete Razorpay webhook route + `lib/webhooks.ts` (`markEventProcessed`) — Upstash now owns idempotency.
8.3. Log webhook events to existing logger with topic + webhook ID for debugging.

**Exit criteria:** Edit a product in Shopify Admin → page rebuilds within seconds.

---

### Phase 9 — Tear-down
Once Phases 3–6 are stable in staging:

9.1. **Code deletion**:
   - `lib/razorpay.ts`, `app/api/webhooks/razorpay/route.ts`.
   - `actions/checkout.ts` (replaced).
   - `actions/admin/*` (Shopify Admin replaces all admin actions).
   - `lib/auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `lib/otp.ts`, `actions/auth.ts` OTP flows.
   - `lib/order-number.ts` — Shopify owns order numbering.
   - `lib/webhooks.ts` (`markEventProcessed`) — Upstash replaces it.
   - `lib/money.ts:computeGst`, `computeShipping`, `computeOrderTotals` — Shopify owns tax/shipping math.
   - `emails/OrderConfirmation.tsx`, `emails/ShippingUpdate.tsx`, `emails/AdminOrderNotification.tsx` — Shopify notifications replace these.
   - `app/admin/*` pages — replace with single redirect to `https://admin.shopify.com/store/<store>`.
   - `scripts/check-env.ts` (replaced by `lib/env.ts`), `scripts/create-admin.ts` (Shopify owns admin users), `prisma/seed.ts` (Shopify is source of truth).
   - `lib/db.ts` (Prisma singleton) — replaced by `lib/supabase.ts`.
   - `lib/cloudinary.ts`, `app/api/cloudinary/sign/route.ts` (unless non-product images still need uploads).
9.2. **Prisma teardown**: drop entire `prisma/` directory after exporting any data needed for Supabase migration (wishlist, enquiries). Run final `prisma migrate` is unnecessary — just drop the dependency and delete the schema.
9.3. **Supabase tables retained** (created fresh via Supabase migrations, not Prisma): `wishlist`, `enquiry`, `atelier_booking`, `contact_form` (or merge enquiry tables into a single polymorphic table). Use Supabase Studio or `supabase/migrations/`.
9.4. **Deps to uninstall**:
   ```
   npm rm next-auth @auth/prisma-adapter @prisma/client prisma
   npm rm razorpay bcryptjs
   npm rm cloudinary  # only if non-product images are gone
   ```
9.5. **Env vars to remove** from Vercel + `.env.local`: `AUTH_SECRET`, `NEXTAUTH_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `DATABASE_URL`, `DIRECT_URL`, `CLOUDINARY_*` (if 9.4 dropped Cloudinary).
9.6. Update `lib/env.ts` Zod schema — remove deleted vars. Build will fail loudly on any drift.
9.7. Run `npm run build` + `tsc --noEmit` — fix dangling imports.

**Exit criteria:** No dead code referencing Razorpay, Prisma, or NextAuth. Bundle size reduced. `tsc --noEmit` clean. `npm run build` passes.

---

### Phase 10 — Deploy
10.1. Vercel env vars (Production + Preview + Development) — all from §2.5.
10.2. Custom domain:
   - Apex `aneira.com` → Vercel A/CNAME.
   - `checkout.aneira.com` CNAME → `shops.myshopify.com` (Shopify-controlled; required for branded checkout URL on Basic plan).
   - Update Shopify Admin → Settings → Domains → set primary domain accordingly.
10.3. Update Customer Account API allowed redirect URIs to include production URL.
10.4. Update Shopify webhook URLs from dev tunnel (`ngrok` / `cloudflared`) to `https://aneira.com/api/webhooks/shopify`.
10.5. PostHog: add `aneira.com` to allowed origins.
10.6. Upstash: production Redis DB region = `ap-south-1` to match Vercel + Supabase.
10.7. Test full flow on production with a real ₹1 order via Razorpay test or live; refund immediately.
10.8. Switch Razorpay (inside Shopify Admin → Payments) from test to live mode.
10.9. Smoke-test checklist (see §7).
10.10. Vercel Analytics + Speed Insights enabled.

---

## 5. New Repo Layout (delta)

```
aneira2/
  codegen.ts                       # GraphQL Codegen config
  lib/
    env.ts                         # @t3-oss/env-nextjs + Zod
    safe-action.ts                 # next-safe-action base client
    upstash.ts                     # Redis singleton
    supabase.ts                    # Supabase client (replaces lib/db.ts)
    rate-limit.ts                  # rewritten on @upstash/ratelimit
    shopify/
      client.ts                    # Storefront API client
      customer-client.ts           # Customer Account API client
      cart.ts                      # getOrCreateCartId, cart helpers
      queries/                     # .graphql files
      mutations/                   # .graphql files
      fragments/                   # .graphql files
      generated/                   # codegen output
      errors.ts                    # Shopify userErrors → AppError
    auth/
      session.ts                   # iron-session helpers, token refresh
      pkce.ts                      # PKCE code_verifier/challenge
    catalog-adapter.ts             # rewritten; same exports, Shopify-backed
  app/
    api/
      auth/
        login/route.ts
        callback/route.ts
        logout/route.ts
      webhooks/
        shopify/route.ts           # Node runtime, HMAC verify, Redis idempotency
    product/[handle]/page.tsx      # renamed from [id]
    order/thanks/page.tsx
  scripts/
    check-shopify.ts
    migrate-products.ts            # one-shot, optional
  supabase/
    migrations/                    # SQL migrations (replaces prisma/migrations)
  tests/
    e2e/                           # Playwright
    unit/                          # Vitest
```

Removed (Phase 9):
```
prisma/                            # entire directory
app/api/webhooks/razorpay/
app/api/auth/[...nextauth]/
app/api/cloudinary/                # if Cloudinary fully dropped
app/admin/                         # all admin routes (Shopify Admin replaces)
actions/admin/
actions/checkout.ts (replaced)
actions/auth.ts (OTP flows)
lib/razorpay.ts
lib/auth.ts
lib/otp.ts
lib/order-number.ts
lib/db.ts                          # Prisma singleton
lib/webhooks.ts                    # markEventProcessed (Upstash replaces)
lib/cloudinary.ts
emails/Order*.tsx
emails/Shipping*.tsx
emails/AdminOrderNotification.tsx
scripts/check-env.ts               # replaced by lib/env.ts
scripts/create-admin.ts
```

---

## 6. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Shopify Basic = no Checkout UI Extensions, no Functions | Brand inconsistency at checkout | Use Checkout Editor (logo / accent / font upload). Match brand as closely as possible. Accept the gap; defer Plus until volume justifies. |
| Customer Account API is OAuth-only; PKCE + token refresh + cookie sealing add complexity | Auth bugs, session loss | Layer = `lib/auth/` with `jose` + `iron-session`. Cover with Vitest unit tests for PKCE + Playwright E2E for login flow. Reference Shopify's `customer-account-api-template` repo. |
| `next-safe-action` migration touches every server-action file | Refactor blast radius | Migrate one community at a time per phase boundaries (cart in Phase 4, account in Phase 6, wishlist in Phase 7, enquiry can stay on `withErrors` until last). |
| Upstash Redis adds external dep + latency | Cart action +30–80ms p95 | Use Upstash global / edge runtime when possible. Limiter is fail-open: on Redis error, allow the request. |
| `@t3-oss/env-nextjs` build-time fail surprises CI | Build breaks unexpectedly | Add all SHOPIFY_*, UPSTASH_*, SUPABASE_*, IRON_SESSION_PASSWORD vars to Vercel BEFORE first build of Phase 2. |
| Storefront API rate limits (per-IP cost-based) | 429s under load | Pass `Shopify-Storefront-Buyer-IP` header; rely on Next.js fetch cache + `revalidateTag` to keep request volume low. |
| GST rules differ from current `computeGst` | Tax mismatch | Configure Shopify Tax with India profile + HSN per product; validate with finance before launch. |
| Razorpay-via-Shopify settlement / refund flow differs from direct integration | Ops surprise | Test full happy path + refund in dev store before cutover. |
| Existing customer accounts (NextAuth) don't auto-migrate | User friction at launch | Either: (a) require re-signup on first visit, (b) bulk-import customers via Shopify Admin CSV + send password-set emails. Decide pre-launch. |
| URL/handle changes break SEO | Ranking loss | Mirror existing slugs exactly when creating Shopify products. Add 301 redirects in `next.config.mjs` for any drift. |
| Wishlist data lost if Prisma fully ripped | User upset | Export wishlist table → re-seed into Supabase wishlist table keyed by new Shopify customer ID (requires customer ID mapping during auth migration). |
| `withErrors()` god-node ([lib/errors.ts](aneira2/lib/errors.ts), 63 edges per graph) wraps every server action | Refactor blast radius across all action files | Keep `withErrors` signature stable; only swap what it wraps. Existing graph community boundaries match the phase boundaries above — refactor one community at a time. |

---

## 7. Cutover Smoke-Test Checklist

- [ ] Homepage loads, hero parallax, featured products render from Shopify.
- [ ] `/shop` renders all products, filters work.
- [ ] `/shop/necklaces` (collection) renders correctly.
- [ ] PDP `/product/<handle>` shows variants, prices in INR, images from Shopify CDN.
- [ ] Add to cart → drawer opens → quantity shown.
- [ ] Update quantity, remove line, clear cart all work.
- [ ] Checkout button redirects to Shopify checkout with cart contents.
- [ ] Complete test order with Razorpay test card.
- [ ] Order confirmation email arrives.
- [ ] `/account` requires login; OAuth flow completes.
- [ ] `/account/orders` shows the test order.
- [ ] Wishlist add/remove/list works (logged-in cross-device if D5=b).
- [ ] Edit product in Shopify Admin → frontend updates within 60s.
- [ ] Lighthouse PDP: Performance ≥ 90, A11y ≥ 95, SEO ≥ 95.
- [ ] No console errors, no 4xx/5xx in Vercel logs over a 10-min browse session.
- [ ] All enquiry/atelier forms still send emails via Resend.

---

## 8. Out of Scope (explicit)

- B2B / wholesale features (would require Shopify Plus).
- Multi-language / multi-currency expansion beyond IN + INR (Shopify Markets can do this later without code change).
- Subscriptions / recurring orders.
- POS integration.
- Custom checkout UI beyond Shopify Checkout Editor capabilities.
- Migrating away from Vercel.
- Replacing Resend for transactional emails (Shopify handles order emails; Resend stays for enquiry forms only).

---

## 9. Open Questions for User

1. Answer D1–D10 above.
2. SKU count today? (drives D10 migration approach.)
3. Existing customer count in Prisma? (drives whether bulk customer import is worth scripting.)
4. Live launch deadline? (drives whether Plus is justified for Checkout UI Extensions.)
5. Does Aneira already have a Shopify account, or starting fresh?
6. Custom domain registrar? (impacts DNS handoff for `checkout.` subdomain.)
7. Should `/admin/*` Next.js routes be deleted entirely, or kept as a thin redirect to `https://admin.shopify.com`?

---

**Next action:** Reply with answers to §3 D3, D5, D8, D9, D10 (D1, D2, D4, D6, D7 already locked) and §9 Q2–Q7. After that, Phase 0 begins.
