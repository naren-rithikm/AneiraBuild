# Aneira Launch Countdown — 14-day plan to 2026-06-25

> **Deadline:** 2026-06-25 (Wed). **Today:** 2026-06-12 (Fri). **Budget:** 13 calendar days remaining.
>
> **Team:** Prajan (catalog/cart/editorial), Raghu (env/infra/build/observability). Claude pair-codes with Prajan on critical path. Claude Opus 4.8 (1M ctx) on Raghu's side.
>
> **Stakes:** First paid project. Site handles ₹50k–₹5L jewellery transactions. Security, accessibility, performance must clear production bar.

---

## 📍 SYNC POINT — 2026-06-12

Partner Raghu shipped 5 commits on Jun 12 (PRs #9 + #10) while I was off-thread:

| SHA | Subject | Impact |
|---|---|---|
| `ac44eac` | `feat(catalog): Shopify-only catalog, no mock seed; map category handles` | **BIG** — `lib/catalog-adapter.ts` no longer falls back to seed when Shopify is unreachable. Empty results returned + logged. Storefront renders blank until products exist in Shopify. |
| `4223ba5` | `docs(env): correct stub comment — keyless renders empty catalog, not seed` | Doc-only |
| `3496b16` | `perf(catalog): ISR revalidate=60 on home, collection & product pages` | Catalog pages now cache 60s. Webhook-triggered `revalidatePath` (Stage S4 plan) is mandatory to invalidate. |
| `7365f28` | `fix(shopify): dedupe GraphQL fragments so product/cart queries succeed` | **Was** causing PDP to 404 — `ProductFullFragment` embedded Money/Image twice via VariantFragment. Now fixed. |
| `9548927` | `feat(pdp): show price directly, remove the price-breakup panel` | PDP UI simplified; `deriveBreakup` and `<PriceBreakup>` removed. |

**New constant:** `KEY_TO_SHOPIFY_HANDLE` in `lib/shopify/adapter.ts` is now the **single source of truth** for storefront-key ⇄ Shopify-handle mapping. Current mapping:

| Internal frontend key | Shopify collection handle |
|---|---|
| `everyday-gold` | `everyday-gold` |
| `bridal-gold` | `bridal-lightweight` |
| `lab-diamond` | `lab-grown-diamonds` |
| `silver` | `92-5-silver` |

**Implications for the launch plan:**
1. **Empty-site risk:** until products land in Shopify, every page is blank. Day 1 setup MUST include products, not just collections.
2. **`lib/products.ts` still exists** for build-time `generateStaticParams` scaffolding but is no longer consulted at request time.
3. **Tests:** 176/176 pass on main as of 2026-06-12 17:15 IST.
4. **Day 1 priority shifted:** Shopify store + products + tokens FIRST. S3 (Customer Account API) moves to Day 2.
5. **`docs/SHOPIFY-JEWELLERY-STORE.md` collection-handle table** was outdated and is now fixed in this same plan-update PR.

See "Day 1" below for the rewritten task list reflecting these changes.

---

## 0. Operating principles (apply every day)

1. **Green gates before merge.** `npm run build` + `npx tsc --noEmit` + `npx vitest run` must pass before any PR is opened. No exceptions.
2. **Every feature gets a test.** Unit test minimum. Integration test for anything that hits Shopify/Supabase/Upstash. No "tested by smoke alone."
3. **Security as default**, not afterthought:
   - Sanitize HTML at the edge (`cleanCmsHtml` for storefront, `cleanCmsHtmlPreview` for admin).
   - Rate-limit every public action via Upstash.
   - HMAC-verify every webhook.
   - Validate every form input via Zod.
   - Use `'server-only'` on every server module that must not enter the client bundle.
4. **Commit small.** One commit = one change. Conventional commit messages. Push at end of each day minimum.
5. **Don't ship without `next build` clean** on `NODE_ENV=production`. Raghu's keyless build (PRs #6 + #7) keeps this true with no env; verify still green after every stage.
6. **Pause when unsure.** Better to ask Prajan/Raghu than make an architectural assumption.

---

## 1. Calendar at a glance

| Date | Day | Stage(s) | Owner | Gate |
|---|---|---|---|---|
| Jun 12 (Fri) | **1** | **Shopify store setup + smoke S1/S2** (live data) | Prajan (admin) + Claude (verify) | Real Shopify products visible on `/shop`; add-to-cart + checkout URL flow works |
| Jun 13 (Sat) | 2 | **S3 — Customer Account API** | Claude+Prajan | Sign-in via OTP works; `/account/orders` shows real Shopify orders |
| Jun 14 (Sun) | 3 | **S4 — Webhooks** + start D | Claude+Prajan | All 8 webhooks HMAC-verify; topic dispatcher revalidates ISR (critical now) |
| Jun 15 (Mon) | 4 | **D — Editorial pages** | Claude+Prajan | `/journal`, `/edits/[slug]`, `/maison`, `/atelier`, `/care`, `/press` render from CMS |
| Jun 16 (Tue) | 5 | **E — Service + policy + booking** + **G start** (Shiprocket) | Claude (E) + Raghu (G token) | `/faq`, `/privacy`, `/contact`, `/atelier/book` working |
| Jun 17 (Wed) | 6 | **G — Shiprocket finish** + **F — Storefront UX** | Claude (G+F) | Pincode check returns ETA + COD; filter+sort+OOS+sticky+notify-me live |
| Jun 18 (Thu) | 7 | **H — Reservation buffer (start)** | Claude+Prajan | Reservations table + Redis lock + 12-min hold lifecycle |
| Jun 19 (Fri) | 8 | **H — finish** + **I — Site infra** | Claude (H), Raghu (I) | Concurrency tests pass; sitemap.xml + robots.txt + manifest live |
| Jun 20 (Sat) | 9 | **J — Performance + a11y + Lighthouse** | Claude+Prajan | Lighthouse Mobile ≥90 perf, ≥95 a11y on home + PDP + shop |
| Jun 21 (Sun) | 10 | **K — Analytics + email + Sentry** | Raghu (lead) + Claude | PostHog events firing; Sentry catches a forced error; Resend test booking email lands |
| Jun 22 (Mon) | 11 | **Security audit + dependency scan** | Both | OWASP-10 checklist green; `npm audit` zero high/critical; manual pentest checklist green |
| Jun 23 (Tue) | 12 | **E2E test pass + bug fix sprint** | Both | Playwright E2E happy path + 5 edge cases pass; all P0/P1 bugs closed |
| Jun 24 (Wed) | 13 | **Production cutover + smoke** | Both + ops | DNS pointed; real Shopify env in Vercel; real Supabase + Upstash; full happy-path order succeeds |
| Jun 25 (Thu) | 14 | **Launch day** | Both | Monitor; bug-fix on the fly; retro at EOD |

**Note on weekday shift:** today (2026-06-12) is FRIDAY, not Thursday. Calendar re-anchored. Original plan said "Jun 12 (Thu)" — corrected throughout.

---

## 2. Daily playbooks

Each day has a **goal**, a **task list**, a **must-pass gate**, and a **risk** column.

---

### Day 1 — Fri Jun 12 — Shopify store creation + smoke S1/S2

**Why this displaced S3:** the partner shipped Shopify-only catalog (PR #9 + #10) on the same day. Static seed fallback removed — storefront shows blank until real Shopify products exist. Therefore Day 1 must be: create the store, populate 3+ real products, verify shipped S1/S2 code works against live data. S3 (Customer Account API) shifts to Day 2.

**Goal:** A working Shopify development store with 4 collections (matching `KEY_TO_SHOPIFY_HANDLE`), 3+ test products with metafields, env vars set in `.env.local` + Vercel, and storefront successfully rendering Shopify data end-to-end (browse → PDP → add to cart → Shopify checkout URL opens).

**Operator (Prajan) tasks — phases 1–6 below. Claude verifies between phases.**

#### Phase 1 — Shopify dev store (15 min)
1. Sign up at shopify.com/partners with `prajan200612@gmail.com`.
2. Stores → Add store → Create development store. Name: `Aneira` (handle `aneira-dev.myshopify.com` if `aneira.myshopify.com` taken).
3. Land in store admin.

#### Phase 2 — Store basics (20 min)
1. Settings → Store details: name, customer email `hello@aneira.co`, industry `Jewelry & accessories`, address Chennai, currency `INR ₹`, weight `Gram`, TZ `Chennai`.
2. Online Store → Themes → Preferences → enable password protection (hide default theme).
3. Settings → Taxes and duties → India → add `GST 3%` rate. Enable "All prices include tax".

#### Phase 3 — Custom app + API tokens (30 min)
1. Settings → Apps and sales channels → Develop apps → Create app `Aneira Storefront`.
2. Configure Storefront API scopes — enable 6:
   - `unauthenticated_read_product_listings`
   - `unauthenticated_read_product_inventory`
   - `unauthenticated_read_product_tags`
   - `unauthenticated_read_collection_listings`
   - `unauthenticated_write_checkouts`
   - `unauthenticated_read_selling_plans` (optional, harmless)
3. Configure Customer Account API:
   - Application type: `Web`
   - Callback URLs: `http://localhost:3000/api/auth/callback` AND `https://<vercel-url>/api/auth/callback`
   - JavaScript origins: same domains without `/api/auth/callback`
4. Install app.
5. Reveal + copy values:
   - Storefront API access token
   - Customer Account API client ID
   - Customer Account API URL (shape: `https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql`)
6. Set 7 env vars in `.env.local`:
   ```bash
   SHOPIFY_STORE_DOMAIN=<your-shop>.myshopify.com
   SHOPIFY_STOREFRONT_API_TOKEN=<token>
   SHOPIFY_STOREFRONT_API_VERSION=2026-04
   SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID=<id>
   SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI=http://localhost:3000/api/auth/callback
   SHOPIFY_CUSTOMER_ACCOUNT_API_URL=https://shopify.com/<shop-id>/account/customer/api/2026-04/graphql
   NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN=<your-shop>.myshopify.com
   ```
7. Restart `npm run dev`. Verify `lib/env.ts` validation passes (no `stub_` prefix → catalog adapter switches off stub mode).

#### Phase 4 — Collections (15 min)
Create 4 manual collections. **Handles MUST exactly match `KEY_TO_SHOPIFY_HANDLE` in `lib/shopify/adapter.ts`:**
| Title | Handle |
|---|---|
| Everyday Gold | `everyday-gold` |
| Bridal Lightweight | `bridal-lightweight` |
| Lab-Grown Diamonds | `lab-grown-diamonds` |
| 92.5 Silver | `92-5-silver` |

If Shopify auto-generates a different handle, edit it before saving. Verify by visiting `<shop>.myshopify.com/admin/collections/<handle>` for each.

#### Phase 5 — Aneira metafield definitions (20 min)
Settings → Custom data → Products → Add definition:

| Namespace + key | Type | Description |
|---|---|---|
| `aneira.specs` | JSON | PDP spec table |
| `aneira.materials` | Single-line text | Material disclosure |
| `aneira.care` | Multi-line text | Care guidance |
| `aneira.dispatch_window` | Single-line text | "Ships in 3–5 days" |

#### Phase 6 — 3 test products (45 min)
For each test product:
1. Products → Add product.
2. Title: e.g. `Ila Stack Trio`.
3. Description: 2 paragraphs editorial copy.
4. Media: upload 3+ unsplash placeholders (download from `images.unsplash.com/photo-1605100804763-247f67b3557e`).
5. Pricing: ₹100 to ₹500 (cheap so refunds are trivial).
6. Track inventory: ON, quantity 5.
7. Add variants if applicable:
   - **Product A** — `Aneira Test Ring` (single SKU, no options, just to verify no-variant path).
   - **Product B** — `Aneira Test Chain` (Option `Size` = `16"`, `18"`, `20"`).
   - **Product C** — `Aneira Test Earring` (Options `Size` = `5,6,7` and `Metal` = `18kt Yellow Gold`, `22kt Yellow Gold` — exercises multi-option picker).
8. Tags: at least `signature` on Product A (homepage spotlight).
9. Collections: assign each product to one of the 4 collections above.
10. Metafields: fill `aneira.specs` with valid JSON array of `{label, value}` rows.

**Claude verification (after phase 6):**
```bash
cd /d/Projects/Aneira/aneira2
npm run dev
# Visit http://localhost:3000/shop — should show 3 products
# Visit /shop/everyday-gold (or whichever collection) — filtered
# Visit /product/<handle> — PDP renders, variant picker works for B + C
# Open browser DevTools Network tab — verify requests to <shop>.myshopify.com/api/2026-04/graphql.json
# Click Add to Cart → drawer opens → Proceed to Checkout → URL contains <shop>.myshopify.com/cart/...
```

**Must-pass gate:**
- [ ] `/shop` shows 3 real Shopify products (NOT placeholder, NOT empty).
- [ ] `/shop/bridal-gold` filters correctly (proves handle-mapping works).
- [ ] PDP of Product B (Size only) shows size picker.
- [ ] PDP of Product C (Size + Metal) shows two pickers.
- [ ] Add to cart → cart drawer shows real Shopify line with title + image + price.
- [ ] Proceed to Checkout → redirected to `<shop>.myshopify.com/cart/...`.
- [ ] `npm run build` clean.
- [ ] 176/176 vitest pass.

**Risks for Day 1:**
| Risk | Likelihood | Mitigation |
|---|---|---|
| Shopify collection auto-generates wrong handle | High | Edit handle before save; verify URL slug exactly |
| Empty `/shop` page after env set | Medium | Check `SHOPIFY_STOREFRONT_API_TOKEN` doesn't start with `stub_`; check Network tab for 401/403 |
| PDP 404 ("piece has quietly moved") | Low (Raghu's fragment fix shipped) | If reappears, check `lib/shopify/queries.ts` for fragment duplication |
| Metafield value rejected | Medium | `aneira.specs` MUST be valid JSON array; use https://jsonlint.com |

**Output for Day 1:** screenshot of `/shop` with real products + `/product/<handle>` with variant picker → commit message `feat(day-1): live Shopify catalog smoke test complete` (docs-only commit recording what worked).

---

### Day 2 — Sat Jun 13 — Stage S3 Customer Account API

**Goal:** Customers log in via Shopify Customer Account OAuth2/PKCE flow. Account routes (`/account/orders`, `/account/profile`, `/account/wishlist`) read from Customer Account API. Logout works. Wishlist persists via Shopify customer metafield.

**Files to verify/build:**
- Verify: `app/api/auth/login/route.ts`, `callback/route.ts`, `logout/route.ts`, `lib/shopify/customer-discovery.ts` (already scaffolded — confirm correctness).
- Create: `lib/shopify/customer-api.ts` (Customer Account GraphQL queries: customer profile, orders, addresses, update address, update profile, wishlist metafield read/write).
- Create: `lib/auth/session.ts` — `getSession()`, `requireSession()`, `ensureFreshToken()` with single-flight Upstash lock.
- Create: `components/UserMenu.tsx` (logged-in avatar dropdown), `components/SignInButton.tsx` (logged-out CTA).
- Modify: `app/account/page.tsx`, `app/account/orders/page.tsx`, `app/account/orders/[id]/page.tsx`, `app/account/addresses/page.tsx`, `app/account/profile/page.tsx`, `app/account/wishlist/page.tsx`.
- Modify: `components/Nav.tsx` — show `<UserMenu>` vs `<SignInButton>` based on session.
- Tests: `tests/unit/auth/customer-account.test.ts` (10+ cases: state validation, expired token, refresh race, JWT/JWKS, missing nonce, cookie flags), `tests/integration/auth-flow.test.ts` (mocked OAuth round-trip).

**Task list:**
1. Create a test customer in Shopify admin (`Customers → Add customer → email test@example.com`).
2. Audit existing OAuth scaffold (3 route files + customer-discovery).
3. Implement `lib/shopify/customer-api.ts` with 4 queries (`fetchCustomer`, `fetchOrders`, `fetchAddresses`, `fetchWishlistMetafield`) + 2 mutations (`updateProfile`, `setWishlistMetafield`).
4. Implement `lib/auth/session.ts`. Use Upstash `SET NX EX` for single-flight token refresh.
5. Wire all 5 account pages.
6. Update Nav.
7. Write tests.
8. Smoke test: sign-in flow with the test customer (email OTP).
9. PR + merge.

**Must-pass gate:**
- [ ] Click "Sign in" → land on Shopify OAuth page → enter test email → receive OTP → enter OTP → redirected to `/account`.
- [ ] `/account/orders` shows real orders (create 1 test order Day 1 evening, ₹100 SKU, refund after).
- [ ] Add item to wishlist → log out → log in → wishlist persists.
- [ ] Log out → session cleared → Nav shows "Sign in".
- [ ] 186+ vitest pass (10+ new). tsc clean. `next build` clean.

**Risk:** OAuth/PKCE state cookie + JWT signature verify are the breakage points. Budget the full day. If blocked >2h on token verify, advisor call.

---

### Day 3 — Sun Jun 14 — Stage S4 Webhooks + start D

**Goal:** All 8 Shopify webhooks deliver, HMAC-verify, dedupe via Upstash, dispatch to the right downstream (revalidate, persist, release reservation). Start editorial page scaffolding.

**Task list (morning):**
1. Verify `app/api/webhooks/shopify/route.ts` + `lib/shopify/webhook-verify.ts` + `lib/shopify/webhook-process.ts`.
2. Wire `processWebhook` to call `revalidatePath` for catalog updates, persist orders to Supabase, release reservations (Stage H stubs OK), warn on `app/uninstalled`.
3. Configure all 8 webhooks in Shopify admin (test shop).
4. Hit "Send test notification" for each — verify Vercel logs show `HMAC verified` + `dispatched`.
5. Tests: `tests/unit/webhooks/shopify-process.test.ts` — happy + duplicate + malformed payload + unknown topic.

**Task list (afternoon — start D):**
6. Extend `lib/cms/public.ts` with `getJournalArticle(slug)`, `getEdits()`, `getMaison()`, `getAtelier()`, `getCare()`, `getCareTopic(slug)`, `getPress()` — each with `DEFAULT_*` fallback constants.
7. Create editorial components: `<EditorialHero>`, `<Pullquote>`, `<TwoColumn>`, `<DropCapParagraph>`, `<RelatedArticles>` in `components/editorial/`.
8. CSS: new `app/editorial.css`.

**Must-pass gate:** Webhook test notifications return 200 + log success; new CMS reader helpers have happy/empty tests.

**Risk:** Wrong `SHOPIFY_WEBHOOK_SECRET` → all webhooks 401. Confirm secret matches Shopify admin webhook config exactly.

---

### Day 4 — Mon Jun 15 — Stage D Editorial pages (full)

**Goal:** All 7 public editorial routes render from CMS with defaults fallback.

**Routes to build:**
- `/journal` — index of `CmsJournalArticle` with tag filter chips.
- `/journal/[slug]` — long-form article (drop cap, pullquote, related).
- `/edits/[slug]` — campaign landing.
- `/maison` — heritage timeline + craftsmen grid.
- `/atelier` — flagship info + booking CTA + map embed (allowlisted to Google/OSM).
- `/care` + `/care/[topic]` — 5-topic care guide.
- `/press` — outlets + features.

**Per page:**
1. Server component, async `getXxx()` from `lib/cms/public.ts`.
2. JSON-LD: `Article` for journal, `BreadcrumbList` everywhere, `Organization` on `/maison`.
3. `loading.tsx` skeleton.
4. `not-found.tsx` for slug-routes.
5. SEO `generateMetadata`.
6. Tests: 1 happy + 1 empty-CMS-fallback per route.

**Must-pass gate:** Curl each route → HTTP 200 → has JSON-LD `<script>` → has hero image rendered (from default if CMS empty).

**Risk:** Image rendering on editorial pages — CSP must allow Supabase. Already done in Stage S1, but verify again.

---

### Day 5 — Tue Jun 16 — Stage E Service + policy + booking + start G

**Goal:** Legal/contact/booking pages live. Atelier booking writes to Supabase + emails the team.

**Files to build:**
- `app/(legal)/{privacy,terms,returns,shipping,refund,cookies,faq}/page.tsx` — read `cms.policies[slug]` + `cms.faq[]`.
- `app/(service)/gift/page.tsx` — gift wrap + note + card (placeholder gift-card SKU).
- `app/(service)/contact/page.tsx` — form + WhatsApp quick-replies + atelier address.
- `app/(service)/stores/page.tsx` — from `cms.atelier`.
- `app/atelier/book/page.tsx` + `actions/storefront/atelier-booking.ts`.
- Migration `0006_create_atelier_bookings.sql`.
- Resend template `AtelierBookingNotification`.
- `/admin/bookings` admin page to list + mark status.

**Per form:**
1. Zod schema. Server action wraps Zod.
2. Honeypot field for spam.
3. Rate-limit via Upstash (5 submissions/hr per IP).
4. Idempotent insert (unique constraint on email + preferred_date for atelier).
5. Email via Resend with retry.
6. Test: schema rejects junk, rate-limit kicks in after 5, dedupe rejects same email/date.

**Must-pass gate:** Submit atelier booking → Supabase row appears → email lands at `hello@aneira.co`. Re-submit same email + date → rejected.

**Risk:** Resend free tier 100/day cap — fine for launch. Spam abuse possible — honeypot + rate-limit must both fire.

---

### Day 6 — Wed Jun 17 — Stage G Shiprocket pincode (finish) + Stage F Storefront UX

**Goal (morning):** Pincode → delivery ETA + COD eligibility on PDP + cart drawer + checkout. Raghu fetches Shiprocket creds; Claude codes the integration.

**G files:**
- `lib/shiprocket/client.ts` — token cache (24-hr), auto-refresh on 401, axios wrapper.
- `lib/shiprocket/pincode.ts` — `checkServiceability({ pincode, weight })` returns `{ serviceable, etaDays, codAvailable }`.
- `app/api/pincode/route.ts` — public endpoint, rate-limited (30/hr per IP), Upstash-cached per pincode (1-hour TTL).
- `components/PincodeCheck.tsx` — input + result UI on PDP + cart drawer.
- Tests: token refresh single-flight, serviceability happy path, 401 retry, malformed pincode, Chennai special-case (same-day).

**Goal (afternoon):** Start Stage F — filter sidebar + sort dropdown on `/shop`.

**F start:**
- `app/shop/page.tsx` — gain `searchParams` for filter (collection chips, price range, in-stock toggle).
- Add `nuqs` dep for URL-state binding.
- `components/FilterSidebar.tsx`.
- `components/SortDropdown.tsx`.

**Must-pass gate (G):** `/api/pincode?pincode=600088` returns `{ serviceable: true, etaDays: 2, codAvailable: true }`. Cache hit on second call (Upstash key present).

**Risk:** Shiprocket sandbox vs prod creds differ. Use sandbox for now; switch to prod on Day 13 cutover.

---

> **Note on Stage F squeeze:** the original plan had F spread across 2 days (Day 5–6). To make room for Day 1 Shopify-setup, F is now compressed into Day 6 afternoon alongside G finish. The full F scope (filter, sort, OOS, notify-me, sticky add-to-cart, free-shipping progress) MUST land Day 6. If anything slips, **defer to Day-12 quick-win sprint:** notify-me modal + sticky add-to-cart (low-impact polish). Filter + sort + OOS are non-negotiable for launch.

---

### Day 7 — Thu Jun 18 — Stage H Reservation buffer (start)

**Goal:** Adding to cart locks a stock slot for 12 minutes. Two parallel buyers → exactly one wins. Cron releases expired holds.

**Files:**
- Migration `0008_create_reservations.sql` — `{id, cart_id, variant_id, quantity, status, expires_at, created_at}`.
- `lib/inventory/reservations.ts` — `acquireReservation`, `releaseReservation`, `expireOldReservations`.
- `lib/inventory/lock.ts` — Upstash distributed lock via `SET NX EX`.
- Modify `actions/shopify-cart.ts` — wrap `addToCart` with reservation acquire (skip when no Supabase = stub mode).
- Modify `processWebhook` — on `orders/create`, transition held → confirmed. On `orders/cancelled`, held/confirmed → released.
- Cron route `app/api/cron/release-reservations/route.ts` — Vercel Cron, every 60s, calls `expireOldReservations()`.

**Tests:**
- Two concurrent `addToCart` for same variant with stock=1 → one acquires, other rejected with "out of stock".
- Reservation expires after 12 min → stock frees.
- Webhook `orders/create` transitions held → confirmed.
- Webhook replay (same idempotency key) → no double-decrement.
- Network retry on add → idempotency key dedupes.

**Must-pass gate:** Vitest concurrency test passes (`Promise.all` of 2 acquireReservation for stock=1 → exactly one succeeds).

**Risk:** Race conditions are the hardest class of bugs. Use Postgres `SELECT ... FOR UPDATE` + Redis lock layered defense.

---

### Day 8 — Fri Jun 19 — Stage H finish + Stage I Site infra

**Morning — Stage H finish:**
1. Wire Vercel Cron in `vercel.json`.
2. Frontend: when add-to-cart fails due to OOS race, show "this piece was just claimed" toast.
3. Stress-test: load test 10 concurrent buyers for stock=2 → exactly 2 succeed.
4. PR + merge.

**Afternoon — Stage I (Raghu lead):**
- `app/sitemap.ts` — dynamic, lists `/`, `/shop`, `/shop/[filter]`, `/product/[handle]`, `/journal`, `/journal/[slug]`, `/edits/[slug]`, `/care`, `/maison`, `/atelier`, `/press`, `/faq`, policies.
- `app/robots.ts` — allow all on prod, block all on preview deploys (Vercel env check).
- `app/manifest.ts` — PWA manifest, brand colors, icon set.
- `app/icon.tsx` + `app/apple-icon.tsx` — generated icons.
- Re-verify `next.config.mjs` security headers (Stage 1 work) — CSP, HSTS, X-Frame-Options, Permissions-Policy.
- Tests: each route's JSON-LD parses, sitemap returns all expected URLs.

**Must-pass gate:** `curl /sitemap.xml` returns valid XML with all live routes. `curl -I /` shows CSP, HSTS, X-Frame-Options headers. PWA installable on Chrome mobile emulator.

**Risk:** CSP must still allow Shopify CDN, Supabase, fonts. Re-check after every change.

---

### Day 9 — Sat Jun 20 — Stage J Performance + a11y + Lighthouse

**Goal:** Lighthouse Mobile ≥90 perf, ≥95 a11y on home + PDP + shop.

**Tasks:**
1. **LCP hero:** preload + `next/image priority` (or background-image preload header).
2. Audit ALL `<img>` → swap to `next/image` where possible. Static seed has unsplash; Shopify has cdn.shopify.com — both in remotePatterns.
3. **CLS:** explicit width/height on every image, including admin grid.
4. **A11y:** focus rings on every interactive element. Keyboard nav E2E. Skip-link. ARIA live regions on toasts. Color contrast pass (Aneira tokens audited — verify gold-on-cream is ≥4.5:1).
5. **`prefers-reduced-motion`:** already respected in `cinema.css`. Verify skeleton + parallax obey.
6. **Bundle audit:** `next build` output table — admin route ~193 KB OK (sanitize-html); public should stay ≤120 KB. Investigate any creep.
7. Run Lighthouse on prod build (local `next start`) for 5 routes: `/`, `/shop`, `/product/<handle>`, `/account`, `/admin/banners`.
8. Fix all Critical + Serious axe-core issues.

**Must-pass gate:** All 5 routes ≥90 perf, ≥95 a11y on Lighthouse Mobile.

**Risk:** Lighthouse perf is fickle — repeated runs vary ±5. If consistent <90, defer non-critical optimizations and document.

---

### Day 10 — Sun Jun 21 — Stage K Analytics + email + observability (Raghu lead)

**Goal:** PostHog events, Resend transactional emails working, Sentry catches errors. Cookie consent banner.

**Tasks:**
1. **PostHog:** install `posthog-js` + `posthog-node`. Init in `app/layout.tsx`. Track `view_product`, `add_to_cart`, `checkout_start`, `purchase` (via webhook). Identify on login.
2. **Sentry:** install `@sentry/nextjs`. Wrap `app/error.tsx` + `app/global-error.tsx`. Forced error in dev should appear in Sentry dashboard within 1 min.
3. **Resend:** verify `EMAIL_FROM` set. Templates: `AtelierBookingNotification`, `OrderReceiptCustomer`, `OrderReceiptOwner`, `NotifyMeRestock`.
4. **Cookie consent:** `components/CookieConsent.tsx` — only fire PostHog after consent. Persist choice in localStorage. EU/India cookie law compliance (we serve India only at launch).
5. Tests: PostHog event firing (mock fetch), Sentry capture, Resend send success/fail.

**Must-pass gate:** Trigger forced error → Sentry catches with stack trace + breadcrumbs. Add to cart → PostHog event fires after consent. Atelier booking email lands in test inbox.

**Risk:** Sentry rate-limit on free tier (5k events/mo) — sample at 10% for non-error transactions.

---

### Day 11 — Mon Jun 22 — Security audit pass

**Goal:** Pass OWASP Top-10 checklist + zero high-severity npm vulnerabilities + manual pentest checklist.

**OWASP Top-10 checklist:**
1. **A01 Broken Access Control** — `requireAdmin('owner')` on every destructive admin route. Verify `/admin/audit`, `/admin/history`, `/admin/media` (delete), restore action.
2. **A02 Cryptographic Failures** — HSTS header set. iron-session password ≥32 chars. Admin session JWT signed. No secrets in client bundle.
3. **A03 Injection** — Zod on every input. `sanitize-html` on every CMS HTML render. SQL via Supabase parameterized only. `dangerouslySetInnerHTML` only on pre-sanitized strings.
4. **A04 Insecure Design** — Reservation buffer concurrency. Webhook idempotency. Rate-limit on every public mutation.
5. **A05 Security Misconfiguration** — CSP strict (no `unsafe-eval`). All security headers set. Error pages don't leak stack traces in prod.
6. **A06 Vulnerable Dependencies** — `npm audit --production` zero high. `npm audit fix` applied or risk documented.
7. **A07 Identification & Auth Failures** — Shopify Customer Account OAuth correctly verifies JWT signature via JWKS. Admin login rate-limited 5/15min.
8. **A08 Software & Data Integrity** — Webhook HMAC SHA256 verified. No unsigned deserialization.
9. **A09 Logging** — Sentry + pino. PII redacted (no email/IP in error reports without consent).
10. **A10 SSRF** — All outbound URLs (map embeds, image URLs) allowlist-validated.

**Manual pentest checklist:**
- [ ] Admin panel reachable without auth in prod? Should 401/redirect.
- [ ] `/api/webhooks/shopify` with wrong HMAC → 401.
- [ ] `/api/admin/media` GET without admin cookie → 401.
- [ ] Public form (`/contact`, `/atelier/book`) without honeypot value → 200; with → rejected.
- [ ] Rate-limit kicks in after threshold (test admin login 6 times).
- [ ] CSP blocks `<script>alert(1)</script>` in a banner body.
- [ ] CSRF: cross-origin POST to server action → blocked by `SERVER_ACTIONS_ALLOWED_ORIGINS`.
- [ ] Cookie flags: `httpOnly`, `secure` (prod), `sameSite=lax`.
- [ ] No source maps in prod build (or set `productionBrowserSourceMaps: false`).
- [ ] `.env*` not committed.

**Tools:**
- `npm audit --production` + `npm audit --json | jq` for severity counts.
- `npx @next/bundle-analyzer` for accidental client-side secrets.
- Manual curl tests for header presence.
- Browser DevTools: Application → Cookies + Storage.

**Must-pass gate:** All 10 OWASP items + 10 pentest items checked. `npm audit --production` = 0 high/critical.

**Risk:** Finding criticals on Day 11 means scope cut. Have a P0/P1/P2 triage ready.

---

### Day 12 — Tue Jun 23 — E2E test pass + bug fix sprint

**Goal:** Playwright E2E covers happy path + 5 edge cases. All P0/P1 bugs from Day 11 closed.

**Setup:**
1. Install Playwright. Add `playwright.config.ts`, `tests/e2e/`.
2. CI hook (Vercel preview): run Playwright on every PR.

**Happy path E2E:**
- Browse home → click collection → click product → pick variant → add to cart → open drawer → proceed to checkout → arrive at Shopify-hosted checkout URL.

**5 edge cases:**
1. Two parallel buyers for stock=1 (concurrency).
2. Add OOS variant → Notify Me modal → submit email.
3. Log in via Customer Account → see real orders → log out.
4. Submit atelier booking → success email lands.
5. Admin login → edit banner → save → verify on public page (revalidatePath verified).

**Bug fix sprint (afternoon):**
- Fix all P0 (blockers) before EOD.
- Fix all P1 (high impact) if possible.
- Document P2 (post-launch) in `docs/POST-LAUNCH-BACKLOG.md`.

**Must-pass gate:** Playwright suite green. P0 count = 0.

**Risk:** Playwright is flaky on first setup. Use `retries: 2` and `--workers=1` if needed.

---

### Day 13 — Wed Jun 24 — Production cutover + smoke

**Goal:** Real production keys, real DNS, real test order completes end-to-end.

**Cutover steps (in order):**
1. **Supabase** — create prod project. Run all migrations (`0002` through `0008`). Set real `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in Vercel.
2. **Upstash** — create prod Redis. Set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in Vercel.
3. **Shopify** — switch to prod Shopify shop. Update `SHOPIFY_*` env vars. Update Customer Account callback URL.
4. **Resend** — verify DKIM/SPF on `aneira.co` domain. Set `EMAIL_FROM=hello@aneira.co`.
5. **Sentry** — create prod project. Set `SENTRY_DSN`.
6. **PostHog** — create prod project. Set `NEXT_PUBLIC_POSTHOG_KEY`.
7. **Shiprocket** — switch to prod token. Test pincode 600088.
8. **DNS** — point `aneira.co` to Vercel project. Wait for SSL provisioning.
9. **Smoke test (Prajan + Raghu, on a real card):**
   - Browse aneira.co → see real products.
   - Sign in with personal Shopify account.
   - Add a ₹100 test SKU → add to cart → proceed to checkout.
   - Pay with real card (refund after).
   - Verify order in Shopify admin.
   - Verify webhook fires → reservation released → audit entry logged.
   - Refund the order. Verify webhook fires → all cleaned up.
10. **Status check:** all dashboards (Vercel/Supabase/Upstash/Sentry/PostHog) green.

**Must-pass gate:** One real ₹100 order completes E2E. All env-driven dashboards show traffic.

**Risk:** SSL provisioning can take 15min–24h. Start DNS Day 12 evening if possible.

---

### Day 14 — Thu Jun 25 — Launch day

**Morning:**
1. Final smoke test on aneira.co.
2. Lighthouse run on prod. Document scores.
3. Soft launch announcement (no public PR yet — friends + family).

**Mid-day:**
4. Monitor Sentry + PostHog dashboards.
5. Fix any P0 bugs as they surface.

**Afternoon:**
6. Public announcement (whichever channel was chosen).
7. Stand by for first paid orders.

**EOD:**
8. **Retro:** what went well, what hurt, what to fix in post-launch sprint.
9. Create `docs/POST-LAUNCH-BACKLOG.md` for week-1 follow-ups.

**Must-pass gate:** Site stays up. Zero P0 bugs. At least 1 real order succeeds.

---

## 3. Always-on workstreams (don't skip)

These run alongside the daily plan — Raghu + Prajan rotate.

### 3.1 Test coverage growth

Each stage MUST land with:
- Unit tests for new logic.
- Integration test for any new external API call.
- Update to E2E suite (Day 12+) for new user-facing flow.

Target: 80%+ statement coverage by Day 12. `npx vitest --coverage` after Day 12.

### 3.2 Dependency hygiene

- `npm audit` daily before EOD commit. Fix high/critical immediately.
- No unpinned deps. Lock via `package-lock.json` (already committed).
- Don't add new deps unless absolutely required. If added, document why in commit message.

### 3.3 Documentation

Every stage updates `docs/`:
- `docs/ARCHITECTURE.md` — module boundaries, data flow.
- `docs/ENV.md` — every env var, default behavior.
- `docs/ADMIN-GUIDE.md` — operator manual.
- `docs/SHIPROCKET.md` — Stage G.
- `docs/CONCURRENCY.md` — Stage H.
- `docs/SECURITY.md` — OWASP checklist results (Day 11 output).
- `docs/POST-LAUNCH-BACKLOG.md` — Day 14 output.

### 3.4 Code review

Both partners review each other's PRs. Use the `caveman:cavecrew-reviewer` skill for fast structured findings. No merge without LGTM.

---

## 4. Cybersecurity requirements (HARD)

Per Prajan's brief: site MUST follow ALL cybersecurity measures. Below is the operational checklist.

### 4.1 Input validation
- Zod schema on every server action input.
- HTML allowlist via `lib/cms/sanitize-allowlist.ts` (shared by `cleanCmsHtml` + `cleanCmsHtmlPreview`).
- File upload magic-byte sniff in `lib/cms/upload-validate.ts`.
- URL allowlist in `lib/cms/schemas.ts:SAFE_URL_RE` (no `javascript:`, `data:`, `vbscript:`).

### 4.2 Authentication + session
- Admin: bcrypt-hashed password + iron-sealed JWT cookie + `httpOnly`/`secure`/`sameSite=lax`.
- Customer: Shopify Customer Account OAuth2 + PKCE + iron-sealed cookie.
- Session refresh via single-flight Upstash lock to prevent thundering herd.

### 4.3 Authorization
- `requireAdmin('editor')` on every CMS write.
- `requireAdmin('owner')` on destructive ops (audit view, history restore, media delete).
- RLS enabled on every Supabase table. No policies = server-only via service role key.

### 4.4 Rate limiting
- Admin login: 5/15min per IP.
- Admin upload: 30/hr per IP.
- Admin delete: 60/hr per IP.
- Public forms (contact, atelier booking, notify-me): 5/hr per IP.
- Pincode check: 30/hr per IP.

### 4.5 CSRF + cross-origin
- `SERVER_ACTIONS_ALLOWED_ORIGINS` env set to production domain.
- `frame-ancestors 'none'` in CSP.
- `X-Frame-Options: DENY` header.

### 4.6 Cryptography
- HSTS `max-age=63072000; includeSubDomains; preload` on every response.
- iron-session password ≥32 chars (verified by env Zod).
- Webhook HMAC SHA256 verified before any processing.
- JWT signature verified via JWKS (cached) for Customer Account tokens.

### 4.7 Secrets management
- Zero secrets in client bundle. `'server-only'` import on every secret-handling module.
- No `.env*` committed. Verified by `.gitignore`.
- Service role keys only in Vercel Server env, not Preview.

### 4.8 Webhook security
- HMAC SHA256 verify against `SHOPIFY_WEBHOOK_SECRET` for every Shopify webhook.
- Upstash dedupe via `SET NX EX` on webhook ID — 24-hour TTL.
- Reject webhook if HMAC mismatch (no fallback).

### 4.9 Logging + PII
- Pino for structured logs. PII (email, IP) ONLY in audit log (admin-only viewable, RLS enabled).
- Sentry tags scrub email/IP from breadcrumbs unless explicit opt-in.
- Cookie consent gates PostHog tracking.

### 4.10 Dependency security
- `npm audit --production` 0 high/critical, < 5 moderate at launch.
- Dependabot enabled on AneiraBuild for weekly PRs.
- All deps pinned via `package-lock.json`.

---

## 5. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Shopify Customer Account OAuth blocks on Day 1 | Medium | High (deadline slip) | Reserve 0.5 day buffer; advisor call if blocked >2h |
| Lighthouse perf <90 on Day 9 | Medium | Medium | Lazy-load below-fold images; reduce admin font-import for public bundle |
| Security audit finds critical on Day 11 | Low-Medium | High | Triage P0/P1/P2; fix P0 same day, P1 within Day 12, P2 backlog |
| Shiprocket sandbox vs prod mismatch | Medium | Medium | Switch to prod token Day 13; have Delhivery direct API as fallback |
| Concurrency race in reservation buffer | High | Critical | Defense-in-depth: Postgres `FOR UPDATE` + Redis lock + idempotency key |
| Vercel deploy fails Day 13 | Low | Critical | Keyless build already proven (Raghu PR #7); env vars pre-configured |
| DNS/SSL not ready Day 13 | Low | High | Trigger DNS Day 12 evening |
| Real test order fails Day 13 | Medium | Critical | Have a debug-friendly fallback URL; Sentry connected to catch errors |
| First paid order hits a bug Day 14 | Medium | Medium | Both partners on call; rollback to last green deploy if needed |

---

## 6. Definition of "launched" (DoD)

The site is launched when ALL of these are true:

- [ ] `aneira.co` resolves over HTTPS with valid SSL.
- [ ] Lighthouse Mobile: perf ≥90, a11y ≥95, SEO ≥95, best-practices ≥95 on `/`, `/shop`, `/product/[handle]`.
- [ ] OWASP Top-10 checklist all green.
- [ ] `npm audit --production` 0 high/critical.
- [ ] All 8 Shopify webhooks delivering + HMAC-verified.
- [ ] Customer can log in, see orders, log out, log back in.
- [ ] Atelier booking + contact form work + emails land.
- [ ] Pincode check returns correct ETA + COD for 5 random Indian pincodes.
- [ ] One real ₹100 order completes E2E. Refund issued. Webhook lifecycle confirmed.
- [ ] Sentry catching forced errors with stack trace.
- [ ] PostHog tracking events post-consent.
- [ ] All policies + FAQ + footer links work + render real CMS content.
- [ ] Admin panel reachable, all 13 editors save successfully, audit log records every save.
- [ ] No P0 bugs open. P1 bugs documented with fix ETA.

---

## 7. Communication cadence

- **Daily standup (15 min, EOD):** Prajan + Raghu sync on what shipped, what's blocked, what tomorrow looks like.
- **PR turnaround:** Review within 2 hours during business day. No PR sits overnight.
- **Blocker channel:** if blocked >2 hours, post in shared channel + ping the other partner.

---

## 8. Post-launch (Days 15+)

Reserved for post-launch but worth noting:

- Week-1 P2 backlog burn-down.
- First paid order retrospective.
- Stage L (modularity polish) + Stage M (full documentation) — these slipped from the 14-day window. Burn in week 2.
- Marketing — Instagram + Pinterest integration (already scaffolded in code).

---

## 9. References

- Master plan: `docs/superpowers/plans/2026-06-10-aneira-pre-shopify-completion.md`
- General Shopify setup: `docs/SHOPIFY-SETUP.md`
- Jewellery Shopify config: `docs/SHOPIFY-JEWELLERY-STORE.md`
- Brand voice + identity: see `aneira_identity_locked` memory.
