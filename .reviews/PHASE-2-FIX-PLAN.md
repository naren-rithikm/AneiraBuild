# Phase 2 Fix Plan — Bug & Issue Eradication

**Date:** 2026-05-31
**Branch:** `feat/shopify-headless`
**Driven by:** `.reviews/PHASE-2-REVIEW.md` + cavecrew diff review
**Goal:** Address every Blocker + Critical + Warning before Phase 3 work begins.

---

## Reconciliation Notes (evidence vs reviewer claims)

| Claim | Source | Verdict |
|---|---|---|
| Discovery URL is `shopify.com/authentication/{shop_id}/.well-known/openid-configuration` | gsd-reviewer BL-01 | **REJECTED.** [Shopify docs (authenticate-customers, JS extension)](https://shopify.dev/docs/storefronts/headless/building-with-the-customer-account-api/authenticate-customers?extension=javascript) state discovery URL = `https://${SHOP_STOREFRONT_DOMAIN}/.well-known/openid-configuration`. Storefront domain (`aneira.myshopify.com`) is correct. Original code stays. |
| `/.well-known/customer-account-api` is fabricated | gsd-reviewer BL-01 (secondary) | **ACCEPTED.** No docs reference. Drop `getCustomerAccountApiConfig()`. Replace with direct env var read. |
| Add `SHOPIFY_CUSTOMER_ACCOUNT_API_URL` to env | gsd-reviewer BL-02 | **ACCEPTED.** GraphQL endpoint URL needed for Phase 6 (user copies from Admin → Headless app). |
| Token refresh race destroys sessions | gsd-reviewer BL-03 | **ACCEPTED.** Critical for Phase 6. |
| Shopify errors typed wrong (single vs array) | cavecrew 🔴 (6 occurrences) | **ACCEPTED.** `@shopify/graphql-client` `errors` is structured: `{ message?, networkStatusCode?, graphQLErrors?: GraphQLError[] }` — my wrapper conflates response shape. Mirror upstream type. |
| `expires_in` unchecked → NaN | gsd-reviewer BL-03 + cavecrew | **ACCEPTED.** Zod parse the token response. |
| WR-01 discovery cache TTL | gsd-reviewer | **ACCEPTED.** Add TTL. |
| WR-02 `cookies().set()` in RSC will throw | gsd-reviewer | **ACCEPTED.** Add read-only helper + doc the contract. |
| WR-03 dead try/catch around `Buffer.from` | gsd-reviewer | **ACCEPTED.** Drop the try/catch + tighten test. |
| WR-04 wrong-data fallback risk | gsd-reviewer + brief §8 | **ACCEPTED.** Gate fallback behind stub-env detection. |
| WR-05 buyerIp never threaded | gsd-reviewer | **DEFERRED to Phase 3.** Needs RSC-level wiring; not in scope for Phase 2 plumbing. Documented. |
| WR-06 `data: T \| null` vs upstream `T \| undefined` | gsd-reviewer | **ACCEPTED.** Mirror upstream `ClientResponse<T>`. |
| WR-07 API version drift `2026-04` vs plan `2025-01` | gsd-reviewer | **PARTIAL ACCEPT.** Implementation tracks current docs (2026-04). Verify installed client supports it; if not, pin to whatever it knows. Update plan §2.5 to match implementation. |
| WR-08 `parseSpecsMetafield` silent failure | gsd-reviewer | **ACCEPTED.** Log on parse error, keep returning `[]`. |
| WR-09 implicit recursion in `loadProductsByCollection('all')` | gsd-reviewer | **ACCEPTED.** Add comment. |
| WR-10 `import 'server-only'` missing | gsd-reviewer | **ACCEPTED.** Add to supabase, shopify/client, auth/session, shopify/webhook-verify, supabase. |
| WR-11 typed action errors | gsd-reviewer | **ACCEPTED.** Discriminated union return from `handleServerError`. |
| Test gaps: rate-limit, env, catalog-adapter, session, discovery | both reviewers | **ACCEPTED.** Write before checkpoint commit. |
| `lib/cart-token.ts:29` uses `process.env.NODE_ENV` directly | cavecrew 🟡 | **DEFERRED.** Pre-migration file, will be touched in Phase 4 (cart migration). Track. |

---

## Fix Sequence

Each block is atomic. Run unit tests after each. Commit between blocks.

### Block 1 — Customer Account env vars + discovery cleanup (BL-02 + secondary BL-01)

1. Add to `lib/env.ts` server schema:
   - `SHOPIFY_CUSTOMER_ACCOUNT_API_URL` — `z.string().url().regex(/\/account\/customer\/api\/\d{4}-\d{2}\/graphql$/)`
2. Add to `.env.local` + `.env.local.example` with stub.
3. Delete `getCustomerAccountApiConfig()` from `lib/shopify/customer-discovery.ts` and the `/.well-known/customer-account-api` path.
4. Document: "discovery uses STOREFRONT domain per Shopify docs; Customer Account GraphQL endpoint comes from env."

### Block 2 — Customer-discovery cache TTL (WR-01)

1. Add `_openIdConfigExpiresAt: number` module var, 1h TTL.
2. Re-fetch when expired.
3. Unit test: cached call within TTL doesn't re-fetch; call after TTL re-fetches. Mock `global.fetch`.

### Block 3 — Token refresh hardening (BL-03)

1. **Single-flight:** in-process `Map<sessionId, Promise<string|null>>` keyed on iron-session cookie value (or `idToken.sub` once we parse it). On entry, if a promise is pending for the same key, return it.
2. **Token response validation:** Zod `TokenResponseSchema = { access_token, refresh_token?, id_token?, expires_in: positive int }`. `safeParse` before applying.
3. **5xx differentiation:** destroy on 4xx (`invalid_grant`); on 5xx, log warning + return current `accessToken` (let downstream API call see 401).
4. Unit tests:
   - happy path: refresh updates session
   - 401 destroys session
   - 5xx keeps session, returns current token
   - malformed body (missing `access_token`) destroys session, returns null
   - concurrent refresh: two `refreshAccessTokenIfNeeded()` produce one POST (`fetch` mocked, asserted on call count)

### Block 4 — Shopify error type correctness (cavecrew 🔴 × 6)

1. Import `ClientResponse` from `@shopify/storefront-api-client` (re-exported from `@shopify/graphql-client`).
2. Retype `StorefrontRequest` to `<T>(...) => Promise<ClientResponse<T>>`.
3. Drop the manual `errors: { message: string; ... }` shape.
4. Update all call sites in `lib/shopify/catalog.ts` — `errors.message` becomes:
   ```ts
   const errorMessage = (errors: ClientResponse['errors']) =>
     errors?.message ??
     errors?.graphQLErrors?.[0]?.message ??
     'Storefront API error';
   ```
5. Extract a single `assertNoErrors(response, opName)` helper to avoid repetition.

### Block 5 — RSC read-only session contract (WR-02)

1. Rename `getCustomerAccessToken()` → `getCustomerAccessTokenInRouteHandler()` (the one that may refresh).
2. Add `getCustomerAccessTokenReadOnly()` — never refreshes, returns null if expired. Safe for RSC.
3. Add JSDoc: "Mutation paths must call from a Route Handler / Server Action / Middleware only."
4. Phase 6 will wire middleware to refresh ahead of RSC.

### Block 6 — server-only guards (WR-10)

Add `import 'server-only';` to:
- `lib/supabase.ts`
- `lib/shopify/client.ts`
- `lib/auth/session.ts`
- `lib/shopify/webhook-verify.ts`
- `lib/upstash.ts`

(Skip `lib/shopify/adapter.ts` — pure mapper, safe in both contexts. Skip `lib/env.ts` — t3-env handles client/server split.)

### Block 7 — Wrong-data fallback gate (WR-04)

In `lib/catalog-adapter.ts`:
- Helper `isStubEnv()` → returns true when `SHOPIFY_STOREFRONT_API_TOKEN.startsWith('stub_')` or `NODE_ENV !== 'production'`.
- Only fall back to static seed when `isStubEnv()`. In production with real env, propagate the error (UI gets a proper 500 / cached stale page from Next).

### Block 8 — Typed action errors (WR-11)

In `lib/safe-action.ts`:
1. `ActionErrorCode = 'rate_limited' | 'validation' | 'action_error' | 'internal'`
2. `ActionErrorPayload = { code, message, retryAfterMs? }`
3. `RateLimitError extends ActionError` with `retryAfterMs`
4. `handleServerError` returns the discriminated union.

### Block 9 — Webhook verify clarity (WR-03)

1. Drop dead try/catch around `Buffer.from`.
2. Update test name + add a test case using `Buffer.alloc(32, 0).toString('base64')` (well-formed wrong-content HMAC of correct length) — exercises the `timingSafeEqual` branch.

### Block 10 — Storefront client response type (WR-06)

Mirror `ClientResponse<T>` from `@shopify/graphql-client`. Drop the bespoke `{ data: T | null; errors?: { message; ... } }`.

### Block 11 — Adapter logging (WR-08)

1. Thread `handle` into `parseSpecsMetafield(metafields, handle)`.
2. `logger.warn({ handle, ns, key, err }, 'adapter: specs metafield invalid JSON')` on catch.

### Block 12 — Recursion comment (WR-09)

Add comment block above the `'all'` special case in `loadProductsByCollection`.

### Block 13 — API version verify (WR-07)

1. `npm ls @shopify/graphql-client` → check installed version.
2. Inspect `node_modules/@shopify/graphql-client/dist/api-client-utilities/api-versions.js` for the version table.
3. If `2026-04` not in the table → pin `SHOPIFY_STOREFRONT_API_VERSION` to the highest version it knows. If `2026-04` is supported → leave as-is.
4. Either way: update `SHOPIFY_MIGRATION_PLAN.md §2.5` and §3 references to match the value actually shipped.

### Block 14 — Test coverage gaps (brief §7)

Write unit tests for:
- `lib/env.ts` (5 cases — incl. SKIP_ENV_VALIDATION honored)
- `lib/rate-limit.ts` (6 cases — memory + Upstash fail-open via mock)
- `lib/catalog-adapter.ts` (6 cases — fallback paths, `'all'` recursion, related exclusion). Mock `lib/shopify/catalog` with `vi.mock`.
- `lib/auth/session.ts` (5 cases — incl. race regression from Block 3)
- `lib/shopify/customer-discovery.ts` (2 cases — TTL behavior + URL targets storefront origin)

### Block 15 — Re-run full suite + build

1. `npm run test:run` — all green.
2. `SKIP_ENV_VALIDATION=1 npm run build` — passes.
3. `npm run typecheck` — clean.

### Block 16 — Commit + checkpoint

Single commit per block with rationale citing review ID.

---

## Edge Cases Identified (from review + analysis)

| # | Edge case | Where it bites | Handled in block |
|---|---|---|---|
| 1 | Concurrent token refresh on same session | All multi-RSC pages | Block 3 |
| 2 | Shopify 5xx transient during refresh | Random user-facing logouts | Block 3 |
| 3 | Token response missing `access_token` | NaN expiresAt → infinite refresh | Block 3 |
| 4 | Shopify returns array of GraphQL errors | All catalog reads (currently log `"undefined"`) | Block 4 |
| 5 | Cookie mutation from Server Component | First page that calls `getCustomerAccessToken` from RSC | Block 5 |
| 6 | OpenID JWKS rotation | Future JWT verify (Phase 6) fails until worker recycle | Block 2 |
| 7 | Production fallback to stale static products | Phase 5+ in prod after real env | Block 7 |
| 8 | Buyer-IP missing → server-IP rate budget exhausted | High-traffic days | Deferred to Phase 3 (documented WR-05) |
| 9 | Metafield JSON typo | PDP renders without specs, no signal | Block 11 |
| 10 | `loadProductsByCollection('all')` future refactor recursion | If anyone adds collection-call inside loadAllProducts | Block 12 |
| 11 | Supabase service-role leak into client bundle | First wishlist component import | Block 6 |
| 12 | API version not supported by installed client | Console warnings on every Storefront request | Block 13 |
| 13 | Webhook idempotency missing | Duplicate processing on Shopify retries | **Tracked for Phase 8** (out of Phase 2 scope) |
| 14 | `cart-token.ts` uses `process.env.NODE_ENV` directly | Type-unsafe, may be undefined in test | **Tracked for Phase 4** (cart rewrite) |
| 15 | `lib/shopify/errors.ts` (`userErrors → AppError`) missing | First cart mutation in Phase 4 | **Tracked for Phase 4** |
| 16 | Iron-session `cookies()` is async in Next 14+ but used inside `getSession()` | Already correct — `await cookies()` used | No action |

---

## Out-of-Scope (Phase boundary)

| Concern | Phase |
|---|---|
| `actions/checkout.ts`, `lib/razorpay.ts` removal | 5 + 9 |
| `app/admin/*` removal | 9 |
| Prisma teardown | 9 |
| Buyer-IP threading | 3 |
| `lib/shopify/errors.ts` (Shopify userErrors → AppError) | 4 |
| `getOrCreateCartId` cart helper | 4 |
| Webhook route + idempotency | 8 |
| Production observability (Sentry, etc.) | 10 |

---

## Definition of Done

Phase 2 fix work is complete when:

- [ ] All 14 review findings + 6 cavecrew findings addressed or explicitly deferred with a phase tag.
- [ ] `npm run test:run` — all unit tests pass (existing 30 + new ~24).
- [ ] `SKIP_ENV_VALIDATION=1 npm run build` — clean exit.
- [ ] `npm run typecheck` — clean exit.
- [ ] `SHOPIFY_MIGRATION_PLAN.md §2.5` updated to match shipped API version + env vars.
- [ ] Each block lands as its own commit with `fix(phase-2): <block ref>` message.
- [ ] No `🔴` or `BLOCKER` items remain open in `.reviews/PHASE-2-REVIEW.md` tracking.

After done: checkpoint commit + report to user. Phase 3 (catalog wiring to UI pages) starts on clean foundation.
