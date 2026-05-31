---
phase: 02-shopify-headless-scaffold
reviewed: 2026-05-31T00:00:00Z
depth: deep
files_reviewed: 22
files_reviewed_list:
  - aneira2/lib/env.ts
  - aneira2/lib/safe-action.ts
  - aneira2/lib/upstash.ts
  - aneira2/lib/supabase.ts
  - aneira2/lib/catalog-types.ts
  - aneira2/lib/auth/pkce.ts
  - aneira2/lib/auth/session.ts
  - aneira2/lib/shopify/client.ts
  - aneira2/lib/shopify/adapter.ts
  - aneira2/lib/shopify/fragments.ts
  - aneira2/lib/shopify/queries.ts
  - aneira2/lib/shopify/catalog.ts
  - aneira2/lib/shopify/customer-discovery.ts
  - aneira2/lib/shopify/webhook-verify.ts
  - aneira2/lib/rate-limit.ts
  - aneira2/lib/catalog-adapter.ts
  - aneira2/codegen.ts
  - aneira2/scripts/check-shopify.ts
  - aneira2/vitest.config.ts
  - aneira2/next.config.mjs
  - aneira2/.env.local
  - aneira2/.env.local.example
findings:
  blocker: 3
  warning: 11
  total: 14
status: issues_found
---

# Phase 2: Code Review Report — Shopify Headless Scaffolding

**Reviewed:** 2026-05-31
**Depth:** deep
**Files Reviewed:** 22
**Status:** issues_found

## Summary

Phase 2 lands the read-side plumbing for the Shopify migration (env validation, Storefront API client + fragments/queries, adapter, Customer Account OAuth helpers, Upstash rate-limit, Vitest harness). The Storefront catalog path, PKCE generators, HMAC webhook verifier, and adapter mapper are sound. Unit coverage on those three is good.

What is **not** ready to ship:

1. The Customer Account API discovery layer points at the wrong host — it will 404 in production and the OAuth login + token refresh paths are non-functional as written.
2. `SHOPIFY_CUSTOMER_ACCOUNT_API_URL` (called out in the plan §2.5) is missing from `env.ts`, so there is no source of the actual Customer Account GraphQL endpoint even after fixing discovery.
3. Token refresh has no single-flight protection. Shopify rotates refresh tokens on use; concurrent requests on the same session will destroy the session.

Items 1 and 2 are linked. Together they make Phase 6 (Customer Accounts) un-buildable on this foundation. They have to land before any `/api/auth/*` routes are written.

A handful of WARNING-level quality / hardening items follow. Test-coverage gaps from the brief (rate-limit, env, fallback, session, discovery) are itemised at the end.

Out of scope per the brief: pre-migration code under `actions/`, `components/`, `app/`; the stale `.next/middleware-manifest.json` crash; package.json still containing `next-auth`, `prisma`, `razorpay`, `bcryptjs`, `cloudinary` (plan defers to Phase 9).

Note on PKCE: 32 random bytes base64url-encoded (no padding) yields 43 characters of `[A-Za-z0-9_-]`. This is RFC 7636 §4.1 compliant (min 43, max 128, unreserved charset). SHA-256 with base64url(no-padding) is the correct `S256` challenge encoding. **No finding.**

---

## Blockers

### BL-01: Customer Account API discovery URLs target the wrong host — OAuth + refresh will 404 in production

**File:** `aneira2/lib/shopify/customer-discovery.ts:27, 31, 43`
**Severity:** BLOCKER

`shopOrigin()` resolves to `https://aneira.myshopify.com` (the storefront/admin domain). The Customer Account API OpenID discovery document does **not** live there. Per Shopify's Customer Account API docs, discovery lives under `https://shopify.com/authentication/{shop_id}/.well-known/openid-configuration`, and the Customer Account GraphQL endpoint is `https://shopify.com/{shop_id}/account/customer/api/{version}/graphql`. Hitting `https://aneira.myshopify.com/.well-known/openid-configuration` returns a 404, so `getOpenIdConfig()` throws on first call, which means `refreshAccessTokenIfNeeded()` throws, which means `getCustomerAccessToken()` throws, which means every account route fails.

The second helper, `getCustomerAccountApiConfig()`, fetches `${shopOrigin()}/.well-known/customer-account-api`, which is a fabricated path — no such well-known document exists. The helper is unused today, but it is wrong if/when it gets wired up.

The unit-test gap masks this: there are no tests for `customer-discovery.ts`, and the discovery layer never runs against a live Shopify shop in CI.

**Fix:**

1. Add `SHOPIFY_CUSTOMER_ACCOUNT_API_URL` (the GraphQL endpoint, e.g. `https://shopify.com/{shop_id}/account/customer/api/2025-01/graphql`) and `SHOPIFY_CUSTOMER_ACCOUNT_AUTH_ORIGIN` (e.g. `https://shopify.com/authentication/{shop_id}`) to `lib/env.ts`. See BL-02.
2. Rewrite discovery to use the auth origin, not the storefront origin:

```ts
// lib/shopify/customer-discovery.ts
export async function getOpenIdConfig(): Promise<OpenIdConfig> {
  if (_openIdConfig && _openIdConfigExpiresAt > Date.now()) return _openIdConfig;
  const url = `${env.SHOPIFY_CUSTOMER_ACCOUNT_AUTH_ORIGIN}/.well-known/openid-configuration`;
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) {
    throw new Error(`OpenID discovery failed: ${res.status} ${res.statusText} at ${url}`);
  }
  _openIdConfig = (await res.json()) as OpenIdConfig;
  _openIdConfigExpiresAt = Date.now() + 60 * 60 * 1000;
  return _openIdConfig;
}
```

3. Delete `getCustomerAccountApiConfig()` (the path is fabricated) and let callers read `env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL` directly.
4. Add an integration test against the dev store as part of the Phase 6 exit criteria: a CI smoke that asserts `getOpenIdConfig()` returns an object with `authorization_endpoint`, `token_endpoint`, `jwks_uri`.

---

### BL-02: `SHOPIFY_CUSTOMER_ACCOUNT_API_URL` is missing from `env.ts` despite being mandated by the plan

**File:** `aneira2/lib/env.ts:5-37`, `aneira2/.env.local`, `aneira2/.env.local.example:19-20`
**Severity:** BLOCKER (linked with BL-01)

`SHOPIFY_MIGRATION_PLAN.md` §2.5 lists `SHOPIFY_CUSTOMER_ACCOUNT_API_URL=https://shopify.com/<shop-id>/account/customer/api/2025-01/graphql` as required. `env.ts` declares `SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID` and `SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI` but not the API URL. There is therefore no compiled path to ever reach the Customer Account GraphQL API. `.env.local` and `.env.local.example` are also missing the var.

This is the wrong-data-not-bug-yet kind of gap: nothing breaks today because no caller talks to the Customer Account API yet, but Phase 6 cannot land without it, and the env-validation contract is silently incomplete.

**Fix:**

```ts
// lib/env.ts — add to server schema
SHOPIFY_CUSTOMER_ACCOUNT_API_URL: z
  .string()
  .url()
  .regex(/\/account\/customer\/api\/\d{4}-\d{2}\/graphql$/, 'Customer Account API URL must end in /account/customer/api/<version>/graphql'),
SHOPIFY_CUSTOMER_ACCOUNT_AUTH_ORIGIN: z.string().url(),
```

Mirror into `runtimeEnv` and add the two vars (with stub values) to `.env.local` and `.env.local.example`. While here, also re-derive the `_API_URL` and `_AUTH_ORIGIN` from a single `SHOPIFY_SHOP_ID` if you'd rather avoid drift between the two URLs.

---

### BL-03: Concurrent token refresh races destroy the session

**File:** `aneira2/lib/auth/session.ts:55-91`
**Severity:** BLOCKER

`refreshAccessTokenIfNeeded` has no single-flight / mutex. Two parallel requests on the same iron-session cookie (typical in a page that fires multiple RSC fetches, or even a single RSC plus a parallel server-action) will both see `expiresAt - now < 5 min`, both POST to `token_endpoint` with the **same** refresh token. Shopify (and any OAuth provider following RFC 6749 §10.4 and the OAuth 2.1 draft's refresh-token-rotation guidance, which Customer Account API implements) invalidates the refresh token on first use and issues a new one. The second concurrent POST therefore returns 4xx → `res.ok` is false → `session.destroy()` runs → user is silently logged out mid-render. Worse, the user is logged out on the very first multi-fetch page they land on after the 5-minute refresh window opens, which is non-deterministic and very hard to reproduce in dev.

Additional concern in the same function:

- On a 5xx from Shopify (intermittent server error, not a token-invalidation), the code also calls `session.destroy()`. A transient upstream blip logs the user out. Differentiate: destroy on 400/401 (`invalid_grant`), retry/return-stale on 5xx.
- `(await res.json()) as { ... }` is an unchecked cast. If Shopify returns an error body without `access_token`, the next line overwrites `session.accessToken` with `undefined` and `session.expiresAt = Date.now() + undefined * 1000` → `NaN`. Subsequent refresh checks (`expiresAt - Date.now() > THRESHOLD`) become `NaN > THRESHOLD` → `false` → infinite refresh attempts.

**Fix:**

1. Single-flight per session ID. Cheapest option: keep an in-process `Map<sessionId, Promise<string|null>>`; on entry, if a refresh is in-flight for this session, await its promise instead of issuing a second token request. For multi-instance serverless, use an Upstash `SET NX EX 30 refresh-lock:<sessionId>` and have the loser poll the cookie / sleep+retry. The in-process map is sufficient for Vercel's per-instance model and covers the realistic concurrency window (multi-RSC on one request).
2. Validate the token response with Zod before applying:

```ts
const TokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1).optional(),
  expires_in: z.number().int().positive(),
});
const parsed = TokenResponse.safeParse(await res.json());
if (!parsed.success) {
  logger.error({ err: parsed.error }, 'session: token refresh returned malformed body');
  session.destroy();
  return null;
}
```

3. Differentiate destroy vs retain:

```ts
if (!res.ok) {
  if (res.status >= 400 && res.status < 500) {
    session.destroy();
    return null;
  }
  // 5xx — keep session, return current token; caller will see API-side 401 if it's truly expired
  logger.warn({ status: res.status }, 'session: refresh upstream 5xx');
  return session.accessToken ?? null;
}
```

---

## Warnings

### WR-01: Discovery cache never expires — JWKS / endpoint rotation will not be picked up

**File:** `aneira2/lib/shopify/customer-discovery.ts:24-25, 29-39`
**Severity:** WARNING

`_openIdConfig` and `_customerApiConfig` are module-level singletons cached for the lifetime of the Node worker. The `next: { revalidate: 3600 }` option on `fetch` only affects Next's data cache for the underlying HTTP fetch; it does **not** expire the in-memory variable. A long-lived Vercel function instance will keep serving stale OpenID metadata indefinitely. This matters less for `authorization_endpoint` (rarely rotates) and more for `jwks_uri` once JWT verification is wired in Phase 6 — if Shopify rotates signing keys, you'll start failing token validation until the worker recycles.

**Fix:** Add a TTL to the in-memory cache:

```ts
let _openIdConfig: OpenIdConfig | null = null;
let _openIdConfigExpiresAt = 0;
const TTL_MS = 60 * 60 * 1000;

export async function getOpenIdConfig(): Promise<OpenIdConfig> {
  if (_openIdConfig && Date.now() < _openIdConfigExpiresAt) return _openIdConfig;
  // ... fetch ...
  _openIdConfig = parsed;
  _openIdConfigExpiresAt = Date.now() + TTL_MS;
  return _openIdConfig;
}
```

---

### WR-02: `destroySession()` and in-place `session.save()` can throw if called from a Server Component

**File:** `aneira2/lib/auth/session.ts:50-53, 89`
**Severity:** WARNING

`iron-session` v8's `getIronSessionFromCookieStore` path (which `getIronSession(await cookies(), …)` selects) calls `cookieStore.set()` inside `destroy()` and `save()`. In Next.js 14, `cookies()` is read-only inside Server Components — `set()` throws `"Cookies can only be modified in a Server Action or Route Handler"`. As written, `getCustomerAccessToken()` will throw on the refresh-path branch the moment it's called from a page-level RSC. Phase 6 plans (account profile RSC reading `customer { firstName, ... }`) will hit this.

**Fix:** Either:

- Document that `getCustomerAccessToken()` / `getSession()` mutation paths must run in Route Handlers / Server Actions / Middleware only, and have RSCs call a read-only `getCustomerAccessTokenReadOnly()` that never refreshes (returns null if expired, lets a Route Handler refresh on the next mutation), **or**
- Move refresh into middleware so it happens before any RSC runs and the cookie is already sealed when pages render.

The current code structure invites the wrong call site.

---

### WR-03: `webhook-verify.ts` try/catch around `Buffer.from(…, 'base64')` is dead — that call never throws

**File:** `aneira2/lib/shopify/webhook-verify.ts:12-17`
**Severity:** WARNING

`Buffer.from(str, 'base64')` in Node never throws for malformed input; it silently ignores non-base64 characters and returns a possibly-shorter Buffer. The `try / catch (err) { return false }` therefore can't fire. The function is still **correct** because the subsequent `received.length !== expected.length` check rejects truncated buffers (and the unit test on `'!!!not-base64!!!'` passes via the length check, not the catch). But the dead try/catch misleads readers into thinking there's input validation here.

**Fix:** Either drop the try/catch, or replace with explicit validation:

```ts
if (!/^[A-Za-z0-9+/]+={0,2}$/.test(hmacHeader)) return false;
const received = Buffer.from(hmacHeader, 'base64');
if (received.length !== expected.length) return false;
return timingSafeEqual(received, expected);
```

Also note: the unit test at `tests/unit/shopify/webhook-verify.test.ts:33` documents this as "returns false (no throw) when header HMAC is malformed base64" but the assertion passes via the wrong-length branch — the test name should be updated to reflect that, or the input changed to one that decodes to exactly 32 bytes to exercise the constant-time branch on a bad-but-correctly-sized HMAC.

---

### WR-04: Wrong-data risk in `loadProductByHandle` static fallback

**File:** `aneira2/lib/catalog-adapter.ts:64-74`
**Severity:** WARNING

When Shopify fetch throws (network, 5xx, rate-limit), `loadProductByHandle('some-handle')` returns `STATIC_BY_ID.get('some-handle')`. If `'some-handle'` happens to collide with a static seed ID (e.g. `'slim-rope-chain'`), the UI renders pre-migration data **as if it were the live Shopify product**, including potentially stale price, images, and description. With placeholder env this is intentional and harmless (every Shopify call fails today, every static fallback is the only available data). But once real Shopify env is wired and a real handle shares an ID with a seed, a transient Shopify blip will silently serve stale data with no signal in the UI.

Same risk in `loadProductsByCollection` (`p.collectionKey === collectionKey` filter against static seed) and `loadSignatureProducts` (`HOME_SIGNATURE_IDS` lookups).

**Fix:** Either:

- Gate the static fallback behind `env.NODE_ENV === 'development' && env.SHOPIFY_STOREFRONT_API_TOKEN.startsWith('stub_')` so production-prod always sees a real error rather than stale data, **or**
- Keep the fallback as "render the static seed but include a `__source: 'static-fallback'` marker", and refuse to use it once Phase 9 ships.

The brief calls this out (item 8) — confirming wrong-data risk is real and warrants a fix before any real env values land in Production.

---

### WR-05: `Shopify-Storefront-Buyer-IP` capability wired but never used

**File:** `aneira2/lib/shopify/client.ts:31-35`, `aneira2/lib/shopify/catalog.ts` (all `storefrontRequest` call sites)
**Severity:** WARNING

`storefrontRequest` supports a `buyerIp` option that sets the `Shopify-Storefront-Buyer-IP` header — required (per plan §6 / Shopify docs) to make the Storefront API's per-buyer-IP rate budget kick in instead of the per-server-IP budget. No catalog call site passes it. All Storefront traffic from Vercel functions therefore counts against the **Vercel egress IP's** shared budget, which under load is where Shopify will 429 first.

**Fix:** Thread `buyerIp` from `headers().get('x-forwarded-for')` / `headers().get('x-real-ip')` (whichever Vercel sets — `x-forwarded-for` first hop) through to every `fetchProductByHandle` / `fetchProducts` / `fetchCollectionByHandle` call. Pattern:

```ts
// in a server component / action
import { headers } from 'next/headers';
const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim();
const product = await fetchProductByHandle(handle, { buyerIp: ip });
```

Add `buyerIp?: string` to every catalog fetcher signature and forward.

---

### WR-06: `storefrontRequest` `data` typed as `T | null` but the underlying client returns `T | undefined`

**File:** `aneira2/lib/shopify/client.ts:18-27`
**Severity:** WARNING

`@shopify/graphql-client`'s `ClientResponse<T>` is `{ data?: T; errors?: ResponseErrors }`. The wrapper types it as `{ data: T | null; errors?: { ... } }` and casts via `result as Awaited<ReturnType<StorefrontRequest>>`. Today this is cosmetic — `if (!data)` and `data?.product ?? null` work for both `null` and `undefined` — but it's a footgun for anyone who later writes `data === null` checks.

Also: the wrapper's `errors` type omits `response?: Response` and types `message` as required when the underlying type makes it optional. Mismatch.

**Fix:** Mirror the upstream types instead of paraphrasing them:

```ts
import type { ClientResponse } from '@shopify/graphql-client';
export type StorefrontRequest = <T = unknown>(
  query: string,
  options?: { variables?: Record<string, unknown>; buyerIp?: string }
) => Promise<ClientResponse<T>>;
```

---

### WR-07: `SHOPIFY_STOREFRONT_API_VERSION` default drifted from plan (`2026-04` vs `2025-01`)

**File:** `aneira2/lib/env.ts:11`, `aneira2/codegen.ts:4`, `aneira2/.env.local:13`, `aneira2/.env.local.example:13`
**Severity:** WARNING

Plan §2.5 specifies `SHOPIFY_STOREFRONT_API_VERSION=2025-01`. Implementation defaults to `2026-04`. Given today's date (2026-05-31), `2026-04` is plausibly the latest stable; but the storefront-api-client bundled in `package.json` is `^1.0.10` from late 2024 and will `console.warn` with `"Unsupported_Api_Version"` if `2026-04` isn't in its `currentSupportedApiVersions` table. Verify the bundled client knows about `2026-04`; if not, either pin to a version it knows or bump the client.

**Fix:** Verify with `npm ls @shopify/graphql-client` and inspect `node_modules/@shopify/graphql-client/dist/api-client-utilities/api-versions.js`'s `LATEST_API_VERSION` constant against `2026-04`. If older, bump `@shopify/storefront-api-client` to a version cut after 2026-04 GA, or pin `SHOPIFY_STOREFRONT_API_VERSION=2025-01`. Update plan §2.5 either way to match reality.

---

### WR-08: `parseSpecsMetafield` silently swallows malformed data

**File:** `aneira2/lib/shopify/adapter.ts:70-90`
**Severity:** WARNING

On JSON parse failure or shape mismatch, the function returns `[]`. The PDP then renders without a specs table. For a jewellery product missing `Metal`, `Hallmark`, `Weight`, this is a customer-trust failure — Aneira ships hallmarked gold, the spec table is part of the value prop. Failing silent here means a merchandiser typo in the metafield JSON is invisible until a customer calls in.

**Fix:** Log + telemetry on parse failure so it surfaces in monitoring, but keep returning `[]` (don't crash the page):

```ts
} catch (err) {
  logger.warn(
    { handle: /* pass handle in */, namespace: node.namespace, key: node.key, err },
    'adapter: specs metafield is not valid JSON'
  );
  return [];
}
```

Same pattern for the post-parse shape mismatch path. Threading `handle` through requires changing `toFEProduct` to pass it to `parseSpecsMetafield`; trivial.

---

### WR-09: `loadProductsByCollection('all')` recurses but the recursion exit is implicit

**File:** `aneira2/lib/catalog-adapter.ts:49-52`
**Severity:** WARNING

`if (collectionKey === 'all') return loadAllProducts();` is fine today, but the only thing preventing infinite recursion is the absence of any path inside `loadAllProducts()` that calls back into `loadProductsByCollection('all')`. That coupling is invisible. If a future refactor adds a "by-collection" helper inside `loadAllProducts`, it self-recurses. Cheap to harden:

**Fix:** Either inline `loadAllProducts` call into the conditional with an explicit comment, or guard:

```ts
if (collectionKey === 'all') {
  // Special case: 'all' is not a Shopify collection handle; delegate to flat product list.
  return loadAllProducts();
}
```

Same comment for the static fallback line: `STATIC_PRODUCTS.filter(p => p.collectionKey === collectionKey)` will return `[]` for `'all'` if the recursion is ever broken, masking the bug.

---

### WR-10: Supabase service-role client — confirm no client-bundle leak path

**File:** `aneira2/lib/supabase.ts:1-24`
**Severity:** WARNING

The module reads `env.SUPABASE_SERVICE_ROLE_KEY` (server-only env, not `NEXT_PUBLIC_*`) and `@t3-oss/env-nextjs` will throw at bundle time if a client component imports this transitively. That's the right guardrail, **but** it's only enforced if `lib/supabase.ts` itself is not imported from anything reachable by a Client Component. Today nothing imports it (grep shows zero callers). Once Phase 7 (wishlist) wires it through a server action, double-check the import graph: any module imported by both `actions/wishlist.ts` (server) and `components/WishlistButton.tsx` (client) creates a leak path.

There's no `server-only` import at the top of `lib/supabase.ts`. Add it:

**Fix:**

```ts
import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
// ...
```

This makes any accidental client-bundle import fail at build time with a clear error. Apply the same `import 'server-only';` to `lib/env.ts`'s server section if possible (t3-env already handles this, but defense-in-depth is cheap), and to `lib/shopify/client.ts`, `lib/auth/session.ts`, `lib/shopify/webhook-verify.ts`.

---

### WR-11: `safe-action` `handleServerError` returns plain strings — loses error semantics

**File:** `aneira2/lib/safe-action.ts:12-22`
**Severity:** WARNING

Every non-`ActionError` reduces to `'Something went wrong. Please try again.'`. That's the right behavior for security (don't leak internal messages), but the wrapper also throws away the error **type / class / cause** — `next-safe-action`'s client-side `result.serverError` becomes just `'Something went wrong…'`, and the UI can't distinguish rate-limit-hit from validation-failed from upstream-down without re-checking via a second call. Plan §2.7 calls for "typed errors built-in"; that's not delivered yet.

**Fix:** Define a small discriminated-union error type and return it as the structured server error, not a string:

```ts
// lib/safe-action.ts
class RateLimitError extends ActionError {
  constructor(public retryAfterMs: number) {
    super('Too many requests, please slow down.');
    this.name = 'RateLimitError';
  }
}
// in handleServerError:
if (e instanceof RateLimitError) {
  return { code: 'rate_limited', message: e.message, retryAfterMs: e.retryAfterMs };
}
if (e instanceof ActionError) return { code: 'action_error', message: e.message };
logger.error({ err: e }, 'safe-action: unhandled');
return { code: 'internal', message: 'Something went wrong. Please try again.' };
```

Phase 4 cart actions will need this distinction (out-of-stock vs rate-limited vs network-down).

---

## Test Coverage Gaps (from the brief)

These are not findings against landed code — they are missing unit tests called out in section 7 of the brief. Adding them before Phase 3 protects the foundation.

| Module | Missing tests |
|---|---|
| `lib/rate-limit.ts` | (a) `MemoryStore` eviction kicks in at 50k entries; (b) sliding-window correctly rejects on 4th request inside 1s window with max=3; (c) `retryAfterMs` matches oldest-hit math; (d) `cfg.max < 1` throws; (e) `cfg.windowMs < 1000` throws; (f) Upstash limiter fail-open on Redis throw (mock `limiter.limit` to reject) returns `allowed: true`. |
| `lib/env.ts` | (a) Schema parses a known-good env; (b) missing required var throws on import; (c) `IRON_SESSION_PASSWORD < 32` throws; (d) `emptyStringAsUndefined` converts `SHOPIFY_STOREFRONT_API_TOKEN=""` to a validation error, not silent `undefined`; (e) `skipValidation` branch honored in test runs. |
| `lib/catalog-adapter.ts` | (a) Static fallback fires when `fetchProducts` throws; (b) Static fallback fires when `fetchProducts` returns `[]`; (c) `loadProductByHandle('unknown')` returns `undefined` when Shopify returns null AND static has no match; (d) `loadProductByHandle('slim-rope-chain')` returns static seed when Shopify throws; (e) `loadProductsByCollection('all')` does not recurse / infinite-loop; (f) `loadRelatedFor` excludes the query handle from results. Mock `lib/shopify/catalog` with Vitest `vi.mock`. |
| `lib/auth/session.ts` | (a) `refreshAccessTokenIfNeeded` short-circuits when `expiresAt - now > 5min`; (b) refresh path POSTs `grant_type=refresh_token` and updates session; (c) refresh failure 401 destroys session; (d) **race regression test** for BL-03 — two concurrent `refreshAccessTokenIfNeeded` calls produce exactly one POST (will fail until single-flight lands); (e) malformed token-endpoint response is rejected (will fail until Zod parse lands per BL-03 fix). |
| `lib/shopify/customer-discovery.ts` | (a) `getOpenIdConfig` caches across calls; (b) **cache TTL test** for WR-01 — assert config refetches after TTL_MS elapses (will fail until TTL lands); (c) discovery URL targets the auth origin not the storefront origin (will fail until BL-01 fix lands). Use `vi.fn()` for `fetch`. |

---

## Notes for the Plan Author (informational, not findings)

- The plan refers to `lib/shopify/customer-client.ts` (§5 repo layout) but the implementation ships `lib/shopify/customer-discovery.ts` instead. Either is fine; update the plan to match, or split discovery from a real GraphQL client wrapper when Phase 6 lands.
- The plan refers to `lib/shopify/errors.ts` (§2.2) for `userErrors → AppError` mapping. Not landed in Phase 2. Track for Phase 4 (cart mutations) where it's first needed.
- The plan refers to `lib/shopify/cart.ts` for `getOrCreateCartId`. Not landed in Phase 2; tracked for Phase 4 — fine.
- `package.json` retains `prisma`, `next-auth`, `razorpay`, `bcryptjs`, `cloudinary`. Plan defers teardown to Phase 9; explicitly not flagged.
- `lib/env.ts` does not declare `DATABASE_URL`, `AUTH_SECRET`, `RAZORPAY_*`, `CLOUDINARY_*` even though `.env.local` still ships them and pre-migration code still references them. This means **the legacy code paths read `process.env.*` directly, bypassing validation**. Acceptable while migrating, but `npm run build` won't catch legacy env regressions. Note for Phase 9 cleanup.

---

_Reviewed: 2026-05-31_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_
