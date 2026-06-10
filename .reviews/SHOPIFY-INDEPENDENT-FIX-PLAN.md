# Shopify-Independent Fix Plan

**Date:** 2026-06-09
**Driven by:** `.reviews/FULL-CODE-REVIEW-2026-06-09.md` + `.reviews/UI-REVIEW-2026-06-09.md`
**Goal:** Land every fix that does not require a live Shopify Storefront API token, dev store, or real product GIDs. Bring the site from "portfolio mock" to "deploy-ready except for cart→checkout."
**Estimated effort:** ~6–8 dev days across 4 stages.

---

## Scope

### IN scope (this plan)
- All 11 Critical findings except CR-01 (cart variant GIDs)
- All Warnings and Info except those flagged Shopify-dependent
- All UI a11y, brand, layout fixes
- Site infrastructure (sitemap, robots, manifest, favicons, JSON-LD, policy pages, FAQ, contact, cookie banner)
- Admin CMS hardening (password hash, env enforce, rate limit, Zod, upload allowlist, atomic writes, RBAC, audit log)
- Sanitization (HTML + JSON-LD)
- Security headers
- Account page scaffold completion (CSS classes + missing sub-routes as "coming soon" stubs)
- Newsletter wire-up (Resend, already in deps)
- Analytics (GA4 + PostHog) + Sentry scaffolding
- All 6-pillar UI fixes that don't depend on real variants

### OUT of scope (Shopify-dependent — defer to Week 3)
- CR-01 real `resolveVariantId` mapping to Shopify ProductVariant GIDs
- Cart→checkout end-to-end against live Shopify
- Search bar (`predictiveSearch` query)
- Filter sidebar, sort, pagination against live Shopify
- Variant swatches with availability/price/image state
- `/account/orders` data fetch (Storefront `customer.orders`)
- `/account/addresses` mutations (`customerAddressCreate/Update/Delete`)
- Inventory badge actually backed by Shopify (UI built; data wiring deferred)
- Order confirmation post-purchase page
- E2E cart→checkout Playwright test

---

## Stage 1 — Stop the bleeding (security + data integrity)

**Goal:** Fix every path an attacker could exploit, and any place data can be silently lost or corrupted. Must land before any other stage.

**Estimated:** 2 days.

### 1.1 — Admin auth hardening (CR-02)

**Files:** `lib/cms/auth.ts`, `app/admin/(panel)/layout.tsx`, `app/admin/auth/login/page.tsx`, `actions/admin/auth.ts`, `lib/env.ts`

**Tasks:**
1. Add to `lib/env.ts` server schema (required, no defaults):
   ```ts
   ADMIN_PASSWORD_HASH: z.string().min(60), // bcrypt format
   ADMIN_JWT_SECRET: z.string().min(32),
   ADMIN_USERNAME: z.string().min(1).default('admin'),
   ```
2. Add `bcryptjs` back to deps (was removed in Phase 9 tear-down — admin needs it).
3. `loginAction`: bcrypt compare against `ADMIN_PASSWORD_HASH`. No string equality fallback.
4. Remove the `'aneira-admin'` default password and any login-form copy that prints credentials.
5. Sign the admin session JWT with `ADMIN_JWT_SECRET` only. Boot-fail if missing.
6. Rate limit `loginAction` via existing `lib/rate-limit.ts`: 5 attempts / 15 min / IP, returning `RateLimitError`.
7. Add `import 'server-only'` to `lib/cms/auth.ts`.
8. Add `npm run admin:hash-password` script that bcrypt-hashes a CLI input and prints the hash for env paste.

**Acceptance:**
- Server boots only when both `ADMIN_PASSWORD_HASH` and `ADMIN_JWT_SECRET` are set.
- Wrong password returns a typed error; UI shows generic "Invalid credentials."
- 6th attempt within 15 min returns `RateLimitError` with retryAfter.
- Login form has zero credential hints.

### 1.2 — File upload allowlist (CR-03)

**Files:** `actions/admin/upload.ts` (or wherever `uploadImageAction` lives)

**Tasks:**
1. Server-side `mime-types` sniff on first 32 bytes; reject if not in allowlist.
2. Allowlist: `image/jpeg`, `image/png`, `image/webp`, `image/avif`. Explicitly REJECT `image/svg+xml`, `image/svg`, `text/html`, `application/octet-stream`.
3. Max file size: 5 MB. Reject larger.
4. Filename: regenerate to `${nanoid()}.${safeExt}`. Never trust client filename.
5. Store under `public/uploads/<yyyy>/<mm>/<random>.<ext>`. Add `<yyyy>/<mm>` partitioning so directory listings don't grow unbounded.
6. Per-IP rate limit on upload: 30 / hour via `lib/rate-limit.ts`.
7. Add `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff` headers in `next.config.mjs` for `/uploads/*`.
8. Reject files with `\0`, `/`, `\\`, or `..` in any sniffed metadata.

**Acceptance:**
- SVG upload returns 415.
- HTML disguised as `.jpg` rejected by magic-byte check.
- 31st upload in an hour from same IP returns 429.
- Uploaded paths never echo client filename.

### 1.3 — CMS storage migration (CR-04)

**Files:** `lib/cms/store.ts`, `lib/cms/types.ts`, `supabase/migrations/0002_create_cms.sql` (new)

**Decision:** filesystem (`.data/`) is killed by Vercel's read-only filesystem. Two viable options:

**Option A (recommended): Supabase table.**
- Single row `cms` table with JSONB column `data`.
- Optimistic concurrency via `updated_at` column.
- `updateCms(patch)` uses a transaction: SELECT FOR UPDATE → merge → UPDATE WHERE updated_at = old.
- `readCms` SELECTs the single row; on miss returns `EMPTY_CMS` AND logs a warn.

**Option B: Upstash Redis.**
- Single key `cms:data`. SET on every write. Atomic.
- No concurrency control needed (last write wins). Lighter.
- Loses to Supabase on audit/history.

Pick A. Why: gives natural place to add `cms_history` row-versioning for the audit log in Stage 4.

**Tasks:**
1. Write `supabase/migrations/0002_create_cms.sql` with `cms` + `cms_history` tables and RLS.
2. Rewrite `lib/cms/store.ts` to use `getSupabase()`:
   - `readCms()` — SELECT, return parsed JSONB, default to `EMPTY_CMS` on first boot.
   - `updateCms(patch)` — read row, deep-merge patch, write back with version check.
   - On stale version, retry once; if still stale, throw `ConflictError`.
3. Drop all `fs` usage and `.data/` directory references.
4. Migrate any existing local `.data/cms.json` via a one-shot script `scripts/migrate-cms-to-supabase.ts`.
5. Update `.gitignore` — remove `.data/`.

**Acceptance:**
- Two concurrent writes don't lose data (second hits version mismatch, retries).
- Server crash mid-write doesn't corrupt the row.
- Deploy on Vercel works (no filesystem dependency).

### 1.4 — HTML sanitization (CR-05, CR-06)

**Files:** `app/page.tsx` (hero, collections), `app/product/[id]/page.tsx` (JSON-LD), wherever else `dangerouslySetInnerHTML` lives.

**Tasks:**
1. Add `npm i isomorphic-dompurify` (or use existing `sanitize-html` for server-only).
2. Create `lib/cms/sanitize.ts`:
   ```ts
   import sanitizeHtml from 'sanitize-html';
   export function cleanCmsHtml(html: string): string {
     return sanitizeHtml(html, {
       allowedTags: ['em', 'strong', 'br', 'span'],
       allowedAttributes: { span: ['class'] },
       allowedClasses: { span: ['word'] },
     });
   }
   ```
3. Wrap every `dangerouslySetInnerHTML` consumer.
4. JSON-LD: replace `JSON.stringify(...)` with `JSON.stringify(obj).replace(/</g, '\\u003c')` in `app/product/[id]/page.tsx`.
5. Apply same JSON-LD escape pattern to site-level JSON-LD (Stage 3.4).

**Acceptance:**
- A product description containing `</script>` does not break out of the JSON-LD block.
- Hero title with `<img onerror=alert(1)>` renders inert text.

### 1.5 — Zod validation on admin actions (CR-07)

**Files:** all `actions/admin/*.ts`

**Tasks:**
1. For each `save*Action`, `delete*Action`, `upload*Action`: wrap with `actionClient.inputSchema(...)`.
2. Schemas:
   - `saveHeroAction`: `{ titleLines: string[].max(4), label: string.max(80), primaryCtaText, primaryCtaHref: relative-path-regex, secondaryCtaText, secondaryCtaHref, backgroundImage: url().optional() }`
   - `saveJournalsAction`: `{ items: Array<{ tag, read, img: url(), title, excerpt }>.max(12) }`
   - `saveTestimonialsAction`: `{ items: Array<{ quote, avatar: url().optional(), name, context }>.max(20) }`
   - `saveCollectionsAction`: `{ items: Array<{ key, image: url(), eyebrow, titleHtml, ctaText, href: relative-path-regex }>.max(8) }`
   - `saveTrustAction`: `{ items: Array<{ title, body }>.max(8) }`
   - `saveMetalPricesAction`: `{ gold22kt: number.positive(), gold18kt: number.positive(), silver925: number.positive() }`
   - `saveProductAction`: full FEProduct shape via Zod.
   - `deleteProductAction`: `{ handle: string.regex(/^[a-z0-9-]+$/) }`
   - `uploadImageAction`: handled via multipart parse; validate size + MIME pre-Zod.
3. Reject with typed errors (existing `next-safe-action` discriminated union).

**Acceptance:**
- Each action rejects malformed input with a structured error.
- Tests for at least 3 actions (happy + sad path).

### 1.6 — Security headers (CR-10)

**File:** `next.config.mjs`

**Tasks:**
1. Add `headers()` async function returning these for all routes:
   ```js
   {
     'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
     'X-Content-Type-Options': 'nosniff',
     'X-Frame-Options': 'DENY',
     'Referrer-Policy': 'strict-origin-when-cross-origin',
     'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
     'Content-Security-Policy': "default-src 'self'; img-src 'self' https://cdn.shopify.com https://images.unsplash.com data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://app.posthog.com; connect-src 'self' https://*.myshopify.com https://shopify.com https://*.upstash.io https://*.supabase.co https://app.posthog.com https://www.google-analytics.com; frame-ancestors 'none';"
   }
   ```
2. Special override for `/uploads/*`: also `Content-Disposition: attachment` (defense against rare SVG bypass).
3. Document CSP modifications needed once GA4 + PostHog (Stage 3.6) lands so devs know what to relax.

**Acceptance:**
- `curl -I https://localhost` (or via build output) shows all 6 headers.
- Lighthouse "Best Practices" passes.
- Site still loads — no CSP violations in console.

### 1.7 — Server Actions origin allowlist (CR-11)

**File:** `next.config.mjs`

**Tasks:**
1. Add to `experimental`:
   ```js
   serverActions: { allowedOrigins: ['aneira.com', 'www.aneira.com', 'localhost:3000'] }
   ```
2. Use env var so prod/preview/local differ.

**Acceptance:**
- CSRF-style cross-origin POST to a server action is rejected.

### 1.8 — Buy Now race fix (CR-08)

**File:** `components/PDPView.tsx`

**Tasks:**
1. Wrap Buy Now click in `useTransition`. Show pending state on button.
2. AWAIT `syncAddToCart` before reading `checkoutUrl`.
3. If `checkoutUrl` still null after sync, fall back to opening cart drawer (don't redirect to null).

**Acceptance:**
- Buy Now disabled while syncing.
- Redirect only fires after server cart confirms checkoutUrl.

### 1.9 — `revalidatePath` syntax fix (CR-09)

**Files:** search repo for `revalidatePath('/shop/[filter]'` and similar route-spec literals.

**Tasks:**
1. Replace route-spec with real paths or `revalidateTag`. e.g. `revalidatePath('/shop/everyday-gold')` per collection, or `revalidateTag('collection:everyday-gold')` and tag fetches.

**Acceptance:**
- Editing a CMS product visibly updates `/shop/<filter>` within revalidation window.

---

## Stage 2 — Make commerce UI work (CTAs, states, account, drawers)

**Goal:** Bring the storefront from "looks ready" to "actually behaves like commerce." UI-only; backend wiring deferred where Shopify-bound.

**Estimated:** 2 days.

### 2.1 — PDP CTA inversion + states

**File:** `components/PDPView.tsx`

**Tasks:**
1. Swap classes: "Add to Cart" → `btn btn--primary`. "Buy It Now" → `btn btn--secondary`.
2. Add `disabled` state when no variant selected OR variant unavailable.
3. Add busy state during `useTransition`.
4. Add toast on `addToCart` failure (catch ActionError, RateLimitError).
5. Add focus ring + `aria-busy` attribute while busy.

### 2.2 — Out-of-stock UI

**Files:** `components/ProductCard.tsx`, `components/PDPView.tsx`

**Tasks:**
1. Read `product.variants[].available` and `product.variants[i].title` for the selected variant.
2. ProductCard: if every variant is unavailable, render `<span class="badge badge--sold-out">Sold out</span>` overlay.
3. PDP: if selected variant unavailable, disable Add to Cart and show "Sold out — notify me" placeholder (notify-me wiring is Shopify-blocked; UI present).
4. Add CSS for `.badge--sold-out` honoring brand palette (gold-soft on navy or navy on ivory).

### 2.3 — Account page CSS + scaffold sub-routes

**Files:** `app/account/page.tsx`, `app/account/orders/page.tsx` (new), `app/account/wishlist/page.tsx` (new), `app/account/addresses/page.tsx` (new), `app/account/profile/page.tsx` (new), `app/globals.css` (or `enhancements.css`)

**Tasks:**
1. Add `.account-nav`, `.account-nav-item` CSS (grid, padding, border, hover, focus).
2. Create stub pages for `/account/orders`, `/account/wishlist`, `/account/addresses`, `/account/profile`. Each renders "Coming soon — your orders will appear here once your first purchase syncs." Branded copy, link back to /shop. Marked `// TODO(shopify):` for real data wiring.
3. All four pages inherit `app/account/layout.tsx` guard.

### 2.4 — `not-found.tsx` / `error.tsx` / `loading.tsx` / `global-error.tsx`

**Files:** `app/not-found.tsx`, `app/error.tsx`, `app/loading.tsx`, `app/global-error.tsx`

**Tasks:**
1. `not-found.tsx`: Aneira-branded 404 with link to /shop and /. Sets `notFound()` status code.
2. `error.tsx` (client): "Something quiet went wrong." reset button. Logs to console + Sentry (Stage 3.6).
3. `global-error.tsx`: wraps RootLayout for app-shell errors. Same brand styling.
4. `loading.tsx` at root: brand-styled skeleton with skeleton ProductCard placeholders.
5. Add `loading.tsx` under `app/shop/`, `app/product/[id]/`, `app/account/`.

### 2.5 — Drawer focus trap + a11y

**File:** `components/Drawers.tsx`

**Tasks:**
1. When `drawer === 'cart' | 'wishlist' | 'mobile'`: set `inert` attribute on `<main>` and apply `aria-hidden="true"` to all sibling elements via a small helper.
2. On open: move focus to drawer close button.
3. On close: return focus to the trigger (track via `lastFocused` state in StoreProvider).
4. Add ESC handler (already exists in StoreProvider — verify it still fires).
5. Use the existing `inert` polyfill or accept Next 14's native support.

### 2.6 — DiscountModal a11y

**File:** `components/DiscountModal.tsx`

**Tasks:**
1. Wrap as `<dialog>` (or `role="dialog" aria-modal="true"` div) with proper `aria-labelledby`.
2. Add ESC handler.
3. Move focus into modal on open; return on close.
4. Replace placeholder-only inputs with explicit `<label>`:
   ```jsx
   <label htmlFor="dm-email">Email</label>
   <input id="dm-email" type="email" placeholder="you@example.com" />
   ```
5. Same for tel input.
6. Apply same labels to `Footer.tsx` newsletter input.

### 2.7 — Gold-on-cream contrast fix

**Files:** `app/globals.css` (search `color: var(--gold)`), `components/DiscountModal.tsx`

**Tasks:**
1. Replace `color: var(--gold)` text usage with `color: var(--navy)` for body copy and inputs.
2. Keep gold for decorative accents only (star fills, hairline borders, marquee tint).
3. Verify all text contrast ≥ 4.5:1 (WCAG AA) on cream surfaces.

### 2.8 — Cart + Wishlist count badges

**Files:** `components/Nav.tsx`, `components/StoreProvider.tsx`

**Tasks:**
1. Expose `cartCount` from `StoreProvider` (sum of qty across local lines).
2. Expose `wishlistCount` (Set size).
3. Render small badges next to nav icons. Hide at 0.
4. Animate count change with `cartBump`-style scale-pop (already wired).

### 2.9 — Mobile sticky add-to-cart bar (PDP)

**File:** `components/PDPView.tsx`

**Tasks:**
1. Render a `position: sticky; bottom: 0` bar on small screens only, containing price + Add to Cart button.
2. Hide via `@media (min-width: 768px) { display: none }`.
3. Honor brand colors (navy bg with cream text).

---

## Stage 3 — Site infra + compliance + analytics

**Goal:** Everything a buyer expects to find when they arrive at the site, plus measurement hooks.

**Estimated:** 2 days.

### 3.1 — Policy pages

**Files:** `app/(legal)/privacy/page.tsx`, `app/(legal)/terms/page.tsx`, `app/(legal)/returns/page.tsx`, `app/(legal)/shipping/page.tsx`, `app/(legal)/refund/page.tsx`, `app/(legal)/cookies/page.tsx`, `app/(legal)/faq/page.tsx`, `app/(legal)/contact/page.tsx`, `app/(legal)/layout.tsx`

**Tasks:**
1. Use route group `(legal)` for shared minimal-chrome layout.
2. Each page is MDX (or plain JSX with brand-styled prose).
3. Each accepts content edits from Admin CMS via a `legal` section in cms data → renders sanitized HTML.
4. Default content provided (placeholder copy + India-specific GST / consumer protection notes).
5. Add to Footer with 4-column "Legal / Help / Atelier / Connect" structure.

### 3.2 — Cookie consent banner

**Files:** `components/CookieConsent.tsx` (new), `app/layout.tsx`

**Tasks:**
1. Banner shows on first visit, persists choice in localStorage + cookie.
2. Three states: Accept all / Necessary only / Customize.
3. Block GA4/PostHog/Meta Pixel script load until consent. Use `next/script` `strategy="lazyOnload"` gated on consent.
4. India + GDPR compliant copy. Linked to `/cookies`.
5. Brand-styled (navy ribbon bottom, gold accent, dismissible).

### 3.3 — Sitemap, robots, manifest, favicons

**Files:** `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`, `app/icon.tsx`, `app/apple-icon.tsx`

**Tasks:**
1. `sitemap.ts`: enumerate static pages + dynamic catalog. For catalog, read static seed + CMS products (NOT live Shopify yet — TODO comment for Stage Shopify wiring).
2. `robots.ts`: allow `/`, block `/admin`, `/api/auth/*`, `/account`.
3. `manifest.ts`: brand name, short_name, theme/background colors from palette, icons.
4. `icon.tsx`: SVG-generated 32×32 favicon with Aneira mark.
5. `apple-icon.tsx`: 180×180 PNG.

### 3.4 — Site-level JSON-LD

**File:** `app/layout.tsx`

**Tasks:**
1. Inject Organization + WebSite JSON-LD in `<head>`.
2. Use the safe `JSON.stringify().replace(/</g, '\\u003c')` pattern.
3. Include `sameAs: [Instagram, WhatsApp]`, `logo`, `contactPoint`.

### 3.5 — Newsletter wire-up

**Files:** `actions/newsletter.ts` (new), `components/Footer.tsx`, `components/DiscountModal.tsx`, `lib/email.ts` (recreate; was killed in tear-down)

**Tasks:**
1. Recreate `lib/email.ts` thin wrapper around `resend` SDK.
2. Add `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_NOTIFY_TO` back to `lib/env.ts` (as required).
3. `subscribeNewsletterAction(email)` — Zod validate, rate-limit (3/IP/hour), store in Supabase `newsletter_subscribers` table (new migration `0003_create_newsletter.sql`).
4. Send welcome email via Resend with branded template.
5. Footer + DiscountModal forms wired to action; show success toast / error.

### 3.6 — Analytics + Sentry

**Files:** `lib/analytics/posthog.ts` (new), `app/layout.tsx`, `lib/sentry.ts` (new), `next.config.mjs`, `app/error.tsx`

**Tasks:**
1. Add deps: `posthog-js`, `@sentry/nextjs`.
2. PostHog: `NEXT_PUBLIC_POSTHOG_KEY` + `NEXT_PUBLIC_POSTHOG_HOST` (already in env.ts). Init in client component, gated on consent (Stage 3.2).
3. GA4: `gtag` via `next/script lazyOnload` gated on consent.
4. Sentry: server + client. Wraps `app/error.tsx` and webhook/auth routes.
5. Add `SENTRY_DSN` to `lib/env.ts` (optional).
6. Update CSP (Stage 1.6) to allow posthog, sentry, google-analytics domains.

### 3.7 — Branded 404 / 500 / under-construction

Already covered in Stage 2.4. Verified.

---

## Stage 4 — Admin hardening + observability

**Goal:** Make the admin CMS production-grade. Audit log, RBAC, recovery.

**Estimated:** 1.5 days.

### 4.1 — Admin RBAC

**Files:** `lib/cms/auth.ts`, `lib/env.ts`, `app/admin/(panel)/*`

**Tasks:**
1. Two roles: `editor` (CMS writes only) and `owner` (CMS + admin user mgmt).
2. JWT carries `role` claim.
3. `requireAdmin('owner')` vs `requireAdmin('editor')` helpers.
4. Add `ADMIN_OWNERS: z.string().transform(s => s.split(','))` env — list of usernames.
5. Page-level guard via layout; action-level guard via `requireAdmin`.

### 4.2 — Audit log

**Files:** `supabase/migrations/0004_create_admin_audit.sql` (new), `lib/cms/audit.ts` (new), all `actions/admin/*`

**Tasks:**
1. `admin_audit` table: id, actor, action, target (e.g. cms.hero, cms.products[handle]), diff (jsonb), created_at.
2. `logAdminAction({ action, target, diff })` helper.
3. Every `save*Action` / `delete*Action` / `uploadImageAction` calls it after success.
4. `app/admin/(panel)/audit/page.tsx` view — last 200 events, filterable.

### 4.3 — Version history + rollback for CMS

**Files:** `supabase/migrations/0002_create_cms.sql` (extend), `lib/cms/store.ts`

**Tasks:**
1. `cms_history` table mirrors `cms.data` per save with version + actor.
2. UI: `app/admin/(panel)/history/page.tsx` lists versions, shows diff vs current, "Restore this version" action.
3. Restore writes new version pointing back to the chosen version.

### 4.4 — Tests for admin actions

**Files:** `tests/unit/admin/*.test.ts` (new)

**Tasks:**
1. Test `loginAction`: wrong password, rate limit hit, success.
2. Test `uploadImageAction`: SVG rejected, oversized rejected, valid JPEG accepted, magic-byte mismatch rejected.
3. Test CMS Supabase store: concurrent write loses one (predictable winner via version), readCms returns EMPTY on first boot.
4. Test sanitize: `<script>` stripped, `<em>` preserved, JSON-LD escape `<` → `<`.
5. Aim for +20 tests minimum.

---

## Stage 5 — A11y + brand integrity pass

**Goal:** Lighthouse a11y ≥ 95, brand integrity audit complete.

**Estimated:** 0.5 day.

### 5.1 — Lighthouse pass

- Run on home, PDP, PLP, account, drawers open.
- Fix any contrast, label, alt-text, heading-order findings surfaced.

### 5.2 — Brand integrity check

- Verify italic `<em>` rule end-to-end: navy on light, gold-soft on dark.
- Verify palette token usage — no hex literals outside `globals.css`.
- Verify font stack falls back gracefully without Google Fonts (when CSP blocks them).

### 5.3 — Mobile pass

- 360px wide viewport: every page renders without horizontal scroll.
- Sticky bar on PDP works.
- Drawers full-screen on mobile, slide-in on desktop.
- Touch targets ≥ 44px.

---

## Dependencies + Sequencing

```
Stage 1 (security) ─────────────────────────────► must complete first
                  ╲
                   ╲► Stage 2 (UI) ──┐
                   ╱                  ├─► Stage 3 (infra) ───► Stage 5 (polish)
       Stage 4 (admin) ──────────────┘                          
```

- Stage 1.3 (CMS → Supabase) blocks Stage 4 (audit + history use Supabase tables).
- Stage 1.6 (CSP) blocks Stage 3.6 (analytics) — must update CSP when adding scripts.
- Stage 2.4 (`error.tsx`) blocks Stage 3.6 (Sentry wrap).
- Stage 3.5 (newsletter) requires `lib/email.ts` recreated; same module enables future order email if we ever add it back.

---

## Out-of-scope reminders (Shopify-deferred)

Re-link these tasks once Shopify env arrives:
1. CR-01: `resolveVariantId` uses real ProductVariant GIDs from `FEProduct.variants[].id`.
2. `/account/orders` data fetch via Storefront `customer.orders`.
3. `/account/addresses` mutations.
4. PLP search (`predictiveSearch`), filter (collection metafields), sort, pagination.
5. PDP variant swatches driven by `selectedOptions` + live availability/price/image.
6. Inventory badge wired to real `quantityAvailable`.
7. Cart → Shopify checkout end-to-end Playwright test.
8. Order confirmation post-purchase page.

---

## Definition of Done (this plan)

- [ ] All 10 of the Critical findings (CR-02 through CR-11) fixed and verified.
- [ ] CMS migrated off filesystem onto Supabase with concurrency control.
- [ ] Admin password hashed, env-enforced, rate-limited.
- [ ] Image upload allowlisted by magic bytes + size capped + per-IP rate-limited.
- [ ] All `dangerouslySetInnerHTML` consumers sanitized.
- [ ] Security headers set in `next.config.mjs`; Server Actions `allowedOrigins` configured.
- [ ] All Stage 2 UI fixes landed (CTA swap, states, account scaffold, drawer/modal a11y, count badges, mobile sticky bar).
- [ ] `not-found.tsx`, `error.tsx`, `global-error.tsx`, `loading.tsx` all branded.
- [ ] All 8 legal pages live with default copy + CMS-editable.
- [ ] Cookie consent banner live + gates analytics.
- [ ] Sitemap, robots, manifest, favicons all generated.
- [ ] Site-level JSON-LD safe-escaped.
- [ ] Newsletter subscribes to Supabase + sends welcome via Resend.
- [ ] GA4 + PostHog + Sentry wired (consent-gated).
- [ ] Admin RBAC (editor/owner), audit log, version history + rollback live.
- [ ] +20 new tests (admin actions, sanitize, CMS store).
- [ ] Lighthouse Performance ≥ 90, A11y ≥ 95, SEO ≥ 95, Best Practices ≥ 95 on homepage + PDP.
- [ ] `npm run build` ✓ · `tsc --noEmit` clean · 130+ unit tests pass.
- [ ] All work committed to a single `feat/sprint-1-shopify-independent` branch.

Once this plan is complete, the site is production-ready except for the cart→checkout flow (CR-01). At that point, plugging in the Shopify Storefront token + real product GIDs is the only remaining work to go live.
