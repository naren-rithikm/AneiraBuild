---
phase: 06-07-08-customer-account-webhooks-wishlist
reviewed: 2026-06-01T06:15:00Z
depth: deep
files_reviewed: 15
files_reviewed_list:
  - aneira2/lib/auth/oauth.ts
  - aneira2/lib/auth/id-token.ts
  - aneira2/app/api/auth/login/route.ts
  - aneira2/app/api/auth/callback/route.ts
  - aneira2/app/api/auth/logout/route.ts
  - aneira2/middleware.ts
  - aneira2/lib/auth.ts
  - aneira2/tests/unit/auth/oauth.test.ts
  - aneira2/lib/shopify/webhook-process.ts
  - aneira2/app/api/webhooks/shopify/route.ts
  - aneira2/tests/unit/shopify/webhook-process.test.ts
  - aneira2/supabase/migrations/0001_create_wishlist.sql
  - aneira2/lib/wishlist.ts
  - aneira2/actions/shopify-wishlist.ts
  - aneira2/tests/unit/wishlist.test.ts
findings:
  blocker: 2
  warning: 10
  info: 7
  total: 19
status: issues_found
build:
  typecheck: pass
  tests: 97 passed (11 files)
---

# Phase 6 / 7 / 8: Code Review Report — Customer Account API, Webhooks, Wishlist

**Reviewed:** 2026-06-01
**Depth:** deep
**Files Reviewed:** 15
**Status:** issues_found

## Summary

Three phases land in this window:

- **Phase 6** — Customer Account API OAuth2+PKCE login/callback/logout, id-token verification via jose, middleware swap from NextAuth JWT decode to a cookie-presence check.
- **Phase 8** — Shopify webhooks route with HMAC verify (Phase-2 verifier reused), Upstash idempotency + in-memory fallback, pure dispatch helper.
- **Phase 7** — Supabase-backed wishlist (SQL migration with RLS-but-no-policies, server-only lib helpers, next-safe-action wrappers).

### What works

- **PKCE + state-before-token-exchange is correct.** `state` is compared *before* the token POST (`callback/route.ts:39-43`). `code_verifier` is generated server-side, stored in iron-session, never appears in any URL or log, and is sent only in the body of the server-to-server POST.
- **id_token JWKS verification** is in place with `iss` + `aud` constraints (jose `jwtVerify`).
- **HMAC webhook verify** is reused from Phase 2 (constant-time compare + length check + base64-shape gate) — see `lib/shopify/webhook-verify.ts`.
- **`req.text()` is called before `JSON.parse`** so the verified bytes are exactly what was signed.
- **GID regex is tight enough for injection safety** (`^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9_-]+$`) — no whitespace, no `..`, no separators reinterpretable downstream. Semantic looseness noted under IN-05.
- **All Supabase queries are parameterised** via `@supabase/supabase-js` `.eq`/`.upsert`/`.delete` — no string interpolation, no SQL surface.
- **`server-only`** marker is present on every server-only module (`supabase.ts`, `wishlist.ts`, `webhook-verify.ts`, `webhook-process.ts`, `id-token.ts`, `session.ts`, `request-context.ts`).
- **iron-session `destroy()` is synchronous and does not need awaiting** — verified against `node_modules/iron-session/dist/index.js:253-261`. The `session.destroy()` calls without `await` at `callback/route.ts:41,66,75,87,103`, `logout/route.ts:13`, and `session.ts:80,172,191` are correct (the API style mismatch with `save()` is the only smell).
- **`session.oauth = undefined` followed by `save()` correctly removes the field** — iron-session serialises via JSON, which strips `undefined` keys.
- **Webhook route responds immediately after sync dispatch**; Shopify's ~10s timeout window is not at risk (revalidatePath/revalidateTag schedule background work and return).
- **97 tests pass; `tsc --noEmit` is clean.**

### What blocks ship

1. **The middleware `/account/*` gate is presence-only with no downstream validator** because no `/account/*` page exists yet in this codebase and `getCustomerAccessTokenReadOnly` has **zero callers**. The brief's premise ("page-level read-only check catches the forged cookie") is not yet true. Whether this is a BLOCKER vs WARNING depends entirely on whether Phase 6 is shipping a protected page; today it isn't. See **BL-01**.
2. **The OIDC `nonce` is generated, sent in the authorize URL, written into `session.oauth.nonce`, and never read.** `verifyIdToken` does not pass `nonce` to `jose.jwtVerify`, so the id_token's `nonce` claim is not bound to the login round-trip. PKCE+state cover the CSRF surface in practice, but the nonce-replay defense that the code looks like it implements isn't actually implemented. See **BL-02**.

The rest are tractable hardening / quality items.

---

## Blockers

### BL-01: `/account/*` gate is cookie-presence-only and has no downstream validator yet — any caller can forge a cookie named `aneira_session`

**Files:** `aneira2/middleware.ts:42-56`, `aneira2/lib/auth/session.ts:90-95`
**Severity:** BLOCKER **if** any `/account/*` page ships in this PR. **WARNING** otherwise — but must be enforced as a Phase-7-launch gate.
**Evidence:**

- `Glob app/account/**` returns no files. There is no `/account/*` page in this branch.
- `Grep getCustomerAccessTokenReadOnly|getCustomerAccessTokenInRouteHandler` across the entire `app/`, `components/`, `actions/` trees returns **only** the comment in `middleware.ts` and the definitions in `lib/auth/session.ts` plus the test file. **No production caller.**

The middleware does:

```ts
// middleware.ts:42-56
const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value;
// ...
if (isAccount) {
  if (!sessionCookie) {
    const url = new URL(LOGIN_PATH, req.url);
    url.searchParams.set('returnTo', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}
```

If an attacker sets a cookie called `aneira_session=anything` (no iron-session seal required), the middleware lets the request through. The brief's design assumes the page handler then calls `getCustomerAccessTokenReadOnly()`, which calls `getIronSession()`, which calls `unsealData()` on the bogus cookie. `unsealData` from `@hapi/iron` throws on a bad seal; iron-session catches that and returns an empty session (`{}`). The page then sees `session.accessToken === undefined` and bounces. That backstop is the design.

But the backstop has zero callers today. Once a `/account/*` RSC is added that doesn't explicitly call `getCustomerAccessTokenReadOnly` (or whose data fetch doesn't terminate on a null token), the forged-cookie gate becomes the *only* gate — and it's a no-op.

**Fix (either, prefer both):**

1. **Block the gap at the gate.** Either decode iron-session in middleware (requires the iron-session import to work in Edge — verify with a small spike; iron-session v8 is Edge-compatible because `@hapi/iron` v7+ uses Web Crypto) or move `/account/*` checking out of middleware and into a parent layout RSC that calls `getCustomerAccessTokenReadOnly`. Cookie-presence is too soft once consumers exist.
2. **Add a Phase-7 launch checklist item:** every new `/account/*` page must call `getCustomerAccessTokenReadOnly()` at the top (or be wrapped by `app/account/layout.tsx` that does). Land that layout *before* the first protected page.

If neither is feasible before merge, this stays WARNING under the explicit constraint "no `/account/*` page lands in this PR." Track the violation if any Phase 7+ page slips this check.

**Related dead code:** `getCustomerAccessTokenInRouteHandler`, `refreshAccessTokenIfNeeded`, and the `__resetRefreshFlights` test helper have no production callers either. The single-flight refresh machinery (which BL-03 from Phase 2 was about) is correctly built and tested but currently unreachable from the running app. Not a finding in itself — but it means the refresh contract is unverified end-to-end. See **IN-03**.

---

### BL-02: `nonce` is generated, stored, and sent — but never verified against the id_token's `nonce` claim

**Files:** `aneira2/app/api/auth/login/route.ts:32, 44`, `aneira2/app/api/auth/callback/route.ts:80-89`, `aneira2/lib/auth/id-token.ts:32-42`
**Severity:** BLOCKER (spec-compliance + defense-in-depth gap)

The login route generates `nonce = generateState()` (line 32), stores it in `session.oauth.nonce` (line 35 — `session.oauth = { state, codeVerifier, nonce, returnTo }`), and includes it in the authorize URL (`buildAuthorizeUrl(..., nonce )` line 32, propagated at `oauth.ts:32`). Shopify then echoes `nonce` into the id_token's `nonce` claim. **But `verifyIdToken(parsed.id_token)` never receives the expected nonce, and `id-token.ts:34-37` only sets `issuer` + `audience` on `jwtVerify` — no `nonce` option** (jose supports `expected.nonce` in its options).

Consequence: the nonce field is write-only. The OIDC defense it provides (id_token replay across login attempts: attacker captures a valid id_token issued for one PKCE round-trip and replays it through a separately-initiated callback) is not active. PKCE + state do cover most of the CSRF surface; nonce is the spec-mandated belt-and-braces against ID-token replay specifically.

**Fix:**

```ts
// lib/auth/id-token.ts — add expectedNonce
export async function verifyIdToken(
  idToken: string,
  expectedNonce?: string
): Promise<VerifiedIdToken> {
  const { jwks, openid } = await getJwks();
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: openid.issuer,
    audience: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
  });
  if (expectedNonce) {
    if (typeof payload.nonce !== 'string' || payload.nonce !== expectedNonce) {
      throw new Error('id_token nonce mismatch');
    }
  }
  // ... rest unchanged
}
```

```ts
// app/api/auth/callback/route.ts:82
const verified = await verifyIdToken(parsed.id_token, oauth.nonce);
```

Also worth: validate the id_token's `azp` (authorized party) claim if Shopify sets it — jose lets you check this through `payload.azp` after verify.

**Test gap:** none for id-token verify today — see **WR-07**.

---

## Warnings

### WR-01: Webhook idempotency: `markProcessed` SET-NX runs *before* `dispatch` — a failed dispatch is silently un-retryable

**Files:** `aneira2/lib/shopify/webhook-process.ts:53-69`, `aneira2/app/api/webhooks/shopify/route.ts:16-38`

Sequence in `processShopifyWebhook`:

```ts
// line 53-59
if (webhookId) {
  const fresh = await deps.markProcessed(webhookId);
  if (!fresh) { /* skip */ return 200; }
}
// line 68 — fire-and-forget, sync
dispatch(topic, payload, deps);
return new Response('OK', { status: 200 });
```

The dedupe marker is committed (Upstash `SET NX EX 86400`) **before** `dispatch` runs. If `dispatch` throws synchronously (e.g. `revalidatePath` rejects, a future logger.warn errors, anything in a future `case` block), Shopify gets the 200, the marker is now in Redis for 24 hours, and **Shopify will not retry the webhook**. Even if you discover the failure in logs, you have no Shopify-side mechanism to re-deliver.

This is the classic "mark-before-do" trap. In your defence: today's dispatch only calls `revalidatePath`/`revalidateTag` (both `void`-returning and unlikely to throw) plus `logger.info/.warn`. The risk is low *today*. But the contract is wrong, and Phase 9+ dispatch will almost certainly add real side effects (Supabase writes for orders, email triggers via Resend) where throws are realistic.

**Timing — answer to brief item 2:** the route responds immediately after the synchronous `dispatch` returns. Next.js's `revalidatePath`/`revalidateTag` schedule background revalidation and return promptly; they do not block on cache rebuild. Shopify's ~10-second webhook timeout is not at risk in the current implementation.

Also note the secondary issue in the route: when Upstash itself errors, the code returns `true` and dispatches anyway (`app/api/webhooks/shopify/route.ts:24-27`). That fail-open behaviour is the *right* choice for delivery reliability — it prefers a possible duplicate dispatch over a missed one. Good. Worth a one-line code comment explaining the trade-off so future readers don't "fix" it.

**Fix (the bigger issue):** flip the order — dispatch first, mark on success:

```ts
// pseudo
try {
  await dispatchAsync(topic, payload, deps); // make dispatch returnable
} catch (err) {
  logger.error({ err, topic, webhookId }, 'webhook: dispatch failed');
  return new Response('Dispatch failed', { status: 500 }); // Shopify retries
}
if (webhookId) {
  await deps.markProcessed(webhookId); // commit only on success
}
return new Response('OK', { status: 200 });
```

But that re-introduces the "two webhooks racing on the same id" problem (both pass the empty-Redis check, both dispatch). The OAuth-2.1-style fix is a two-step token: SET NX EX 60 `processing:<id>` first, do work, then SET EX 86400 `done:<id>`. That's a bigger refactor; the minimum acceptable fix is to wrap `dispatch` in `try/catch` and `await deps.unmarkProcessed(webhookId)` (Upstash `DEL`) on error so retries are possible. Currently neither path exists.

**Open question for next architectural pass:** does this need to be transactionally exactly-once, or is at-least-once with idempotent handlers good enough? Storefront cache invalidation is naturally idempotent; future order writes won't be. Decide before Phase 8 hits Supabase writes.

---

### WR-02: `getCustomerAccessTokenReadOnly` returns null inside the 5-minute refresh window — every RSC that consumes it will see "logged out" 5 min before the actual expiry

**File:** `aneira2/lib/auth/session.ts:90-95`

```ts
export async function getCustomerAccessTokenReadOnly(): Promise<string | null> {
  const session = await getSession();
  if (!session.accessToken || !session.expiresAt) return null;
  if (session.expiresAt - Date.now() <= REFRESH_THRESHOLD_MS) return null; // <-- 5 min early
  return session.accessToken;
}
```

`REFRESH_THRESHOLD_MS = 5 * 60 * 1000` (line 50). The intent (per the docstring) is "return null if expired"; the implementation returns null inside the refresh window, not at expiry. Customer impact: 5 minutes before the access token actually expires, every account RSC starts returning the "logged out" state, the user gets bounced to `/api/auth/login`, login completes, repeat 55 minutes later (assuming 1-hour tokens). With Shopify's 7200-second customer access tokens this becomes a noticeable re-auth every couple of hours instead of every couple of days.

The threshold is in the read-only function because the intent is "page should call a route handler to refresh." But there's no route handler that consumes this signal today (BL-01 / IN-03), and once one does, the user shouldn't be logged-out-then-back-in — the access token is still valid for another 5 minutes.

**Fix:** distinguish "expired" from "needs refresh soon":

```ts
// Read-only: return token while it's still valid; null only at actual expiry.
if (session.expiresAt - Date.now() <= 0) return null;
return session.accessToken;
```

Pages that want to opportunistically refresh can do so via a Route Handler / Server Action; the RSC's job is just to read.

---

### WR-03: Login `safeReturnTo` allows `/\` and other browser-normalisable paths into the `returnTo` cookie

**File:** `aneira2/app/api/auth/login/route.ts:16-22`

```ts
function safeReturnTo(raw: string | null): string {
  if (!raw) return '/account';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/account';
  return raw;
}
```

This rejects `//evil.com/path` (good) but accepts:

- `/\evil.com` — some browsers (older IE, some Android WebViews) normalise `\` to `/` in URL paths. Modern Chrome/Firefox treat it as path. Risk is low but non-zero.
- `/%2f%2fevil.com` — accepted as a same-origin path; the consumer at callback does `new URL(returnTo, req.url)` which normalises `%2F` to `/` in path segment, keeping it same-origin. OK.
- `/account/../../api/auth/logout` — accepted, path-normalised by `new URL`, lands on `/api/auth/logout`. Same-origin, but unexpected destination.

The blast radius is bounded because `new URL(returnTo, req.url)` at the callback (`app/api/auth/callback/route.ts:100`) keeps things same-origin. The worst a malicious `returnTo` can do is land the user on an unexpected internal page after login. Still worth tightening.

**Fix:**

```ts
function safeReturnTo(raw: string | null): string {
  if (!raw) return '/account';
  // Single leading slash, no second slash, no backslash, no scheme-like prefix.
  if (!/^\/[^/\\]/.test(raw)) return '/account';
  // Cap length to avoid log-flooding via mile-long redirect URLs.
  if (raw.length > 512) return '/account';
  return raw;
}
```

Same `safeReturnTo` guard should be applied at callback consumption (`callback/route.ts:99`) — defence-in-depth in case the session payload is ever populated from outside the login route.

---

### WR-04: `buildLogoutUrl` omits `client_id` — OIDC RP-Initiated Logout 1.0 says it should be present

**Files:** `aneira2/lib/auth/oauth.ts:88-93`, `aneira2/app/api/auth/logout/route.ts:22-26`

Per the OIDC RP-Initiated Logout 1.0 spec, the logout request to `end_session_endpoint` SHOULD include the `client_id` so the provider can scope the post-logout redirect URI validation. The current helper sets only `id_token_hint` and `post_logout_redirect_uri`. Shopify's behaviour on the missing `client_id` is undocumented; some IdPs silently fall back to the `id_token_hint`'s `aud` claim, others reject the logout request.

**Fix:**

```ts
export interface LogoutUrlInput {
  endSessionEndpoint: string;
  postLogoutRedirectUri: string;
  clientId?: string;
  idTokenHint?: string;
}

export function buildLogoutUrl(input: LogoutUrlInput): string {
  const u = new URL(input.endSessionEndpoint);
  if (input.clientId) u.searchParams.set('client_id', input.clientId);
  if (input.idTokenHint) u.searchParams.set('id_token_hint', input.idTokenHint);
  u.searchParams.set('post_logout_redirect_uri', input.postLogoutRedirectUri);
  return u.toString();
}
```

And in `logout/route.ts:22-26`, pass `clientId: env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID`.

Also: the logout route destroys the local session *before* discovery succeeds (`logout/route.ts:13` → `19`). If discovery throws, the user is locally logged out, the warn-log fires, and they're redirected to `/`. That's the correct fail-mode (local logout is what matters most). Good.

---

### WR-05: `actions/shopify-wishlist.ts:hydrate` is a stub returning `[]` — but still calls Storefront API and throws away the result

**File:** `aneira2/actions/shopify-wishlist.ts:50-64`

```ts
async function hydrate(variantIds: string[], ctx: CatalogRequestContext) {
  if (variantIds.length === 0) return [];
  const products = await fetchProductsByIds(variantIds, ctx);
  // ... comment: stub returns empty hydration
  void products;
  return [] as WishlistEntry[];
}
```

This is intentionally a stub per the commit message, but:

1. The call to `fetchProductsByIds(variantIds, ctx)` still **happens** — it makes a real Storefront API request, throws if variant GIDs are passed where product GIDs are expected (likely), and the result is then thrown away (`void products`). That's a wasted API call (and rate-limit hit) for every `getWishlistAction` invocation. If the call throws, the action throws even though hydration was going to return `[]` anyway.
2. The TODO is in a comment only — no runtime warning, no telemetry, no failing test pinning the contract. Easy to forget.

**Fix (minimum):** remove the wasted Storefront call until the variantById query is wired:

```ts
async function hydrate(variantIds: string[], _ctx: CatalogRequestContext) {
  if (variantIds.length === 0) return [];
  logger.warn(
    { count: variantIds.length },
    'wishlist: hydrate is stubbed — variantById query pending'
  );
  return [] as WishlistEntry[];
}
```

And add a vitest skipped test (`test.skip`) that documents the missing contract so it shows up in test runs as a TODO.

---

### WR-06: `mergeWishlist` cap of 200 is enforced at the Zod input schema only; `lib/wishlist.ts:mergeWishlist` accepts arbitrary length

**Files:** `aneira2/actions/shopify-wishlist.ts:112` (cap), `aneira2/lib/wishlist.ts:76-92` (no cap)

```ts
// shopify-wishlist.ts:112
.inputSchema(z.object({ variantIds: z.array(variantIdSchema).max(200) }))
```

```ts
// lib/wishlist.ts:76-92 — no length guard
const rows = variantIds.map((variant_id) => ({ customer_id: customerId, variant_id }));
```

The cap is correct policy. But it's enforced only at the action layer. Any other future caller of `lib/wishlist.ts:mergeWishlist` (background job, migration script, future server action) inherits no cap. Defense-in-depth: enforce it at the library layer too.

**Fix:**

```ts
const MAX_MERGE_BATCH = 500; // generous lib-level cap
export async function mergeWishlist(customerId: string, variantIds: string[]): Promise<number> {
  if (variantIds.length === 0) return 0;
  if (variantIds.length > MAX_MERGE_BATCH) {
    throw new Error(`wishlist.merge: batch too large (${variantIds.length} > ${MAX_MERGE_BATCH})`);
  }
  // ...
}
```

Also worth: 200 is fine for migration-from-anonymous wishlist (the Aneira basket is small); confirm with product that 200 covers a realistic anon-session max.

---

### WR-07: id_token verification has zero unit-test coverage

**Files:** `aneira2/lib/auth/id-token.ts`, `aneira2/tests/`

Per the brief (item 7), this is the highest-value missing test surface. Suggested coverage:

| Test | Why it matters |
|---|---|
| Mock `getJwks` to return a known JWKS; sign a synthetic id_token with a `jose.SignJWT` and the matching key; assert `verifyIdToken` returns `{customerId, email}`. | Happy-path contract. |
| Sign with a *different* key from the same JWKS endpoint → assert reject. | Signature failure. |
| Sign with the right key but wrong `iss` → assert reject. | Issuer enforcement. |
| Sign with the right key but wrong `aud` → assert reject. | Audience enforcement. |
| Sign with a missing `sub` claim → assert reject. | Required claim. |
| **Once BL-02 is fixed:** sign with a mismatched `nonce` → assert reject. | Nonce binding. |

jose makes this surprisingly easy via `generateKeyPair('RS256')` + `exportJWK`. ~80 lines of test scaffolding.

---

### WR-08: Callback can produce a half-authenticated session (tokens set, customerId unset) when id_token is missing from token response

**File:** `aneira2/app/api/auth/callback/route.ts:79-97`

Lines 79-89 only set `customerId` if id_token verifies; lines 91-94 then unconditionally set `accessToken`, `refreshToken`, `idToken`, `expiresAt`. So if there's no `id_token` in the response, `customerId` stays unset (line 95: `if (customerId) session.customerId = customerId;`) and the session has tokens but no `customerId`.

Knock-on: `actions/shopify-wishlist.ts:requireCustomerId` (line 32-38) throws `UnauthorizedError` if `customerId` is missing. Result: a user with valid access token but missing id_token gets "you need to sign in" on every wishlist action. They appear logged-in (session cookie present, middleware lets them through `/account/*`) but can't use the wishlist.

Shopify's Customer Account API may return id_token only on first auth (not on refresh). At refresh time, `lib/auth/session.ts:performRefresh` line 197 conditionally writes id_token: `if (parsed.data.id_token) session.idToken = parsed.data.id_token;` — so it doesn't get cleared if missing on refresh. But `customerId` was set at first login and stays. The refresh case is fine.

What's wrong: the callback should treat `customerId` as a **required** outcome of a successful login. If `parsed.id_token` is missing, the login should fail explicitly (not silently produce a half-authenticated session). Today the code lets `parsed.id_token` be optional and accepts a login with no `customerId` populated.

**Fix:**

```ts
if (!parsed.id_token) {
  logger.warn('auth/callback: token response missing id_token — cannot derive customerId');
  session.destroy();
  return loginErrorRedirect(req, 'id_token_missing');
}
const verified = await verifyIdToken(parsed.id_token, oauth.nonce); // also picks up BL-02
session.customerId = verified.customerId;
// ... then set the rest
```

This makes the post-login invariant `customerId !== undefined ↔ session is authenticated` enforceable.

---

### WR-09: `lib/auth.ts` writes to `token.userId` / `token.role` whose JWT interface no longer declares those fields — typechecks via NextAuth's index signature, but reads cast `unknown` to `string`

**File:** `aneira2/lib/auth.ts:111-122`

```ts
async jwt({ token, user }) {
  if (user) {
    token.userId = user.id ?? token.userId;   // writes are typed unknown
    token.role = user.role ?? 'CUSTOMER';
  }
  return token;
},
async session({ session, token }) {
  if (token && session.user) {
    session.user.id = (token.userId as string) ?? session.user.id;  // unchecked cast
    session.user.role = (token.role as 'CUSTOMER' | 'ADMIN') ?? 'CUSTOMER';
  }
  return session;
},
```

The acknowledged "cast workaround" compiles because NextAuth's `JWT` interface has an index signature `[name: string]: unknown`. Writes succeed; reads via `as string` / `as 'CUSTOMER' | 'ADMIN'` compile but lose all type safety. If a future NextAuth callback path mutates these fields, the bug won't be caught at compile time.

This is acknowledged tech debt slated for Phase 9 NextAuth removal. WARNING (not BLOCKER) because:

1. No new code reads these — the only consumer remaining is `lib/auth-guards.ts:getSessionUser` which is itself legacy.
2. Phase 9 will delete the whole file.

But while it lives: the casts can silently corrupt the session if Shopify and NextAuth ever pretend the same user. Track for removal.

---

### WR-10: Webhook `processShopifyWebhook` reads `payload.handle` as `string | undefined` — type-safe at runtime, but doesn't reject other shopify-valid shapes

**File:** `aneira2/lib/shopify/webhook-process.ts:77`

```ts
const handle = typeof payload.handle === 'string' ? payload.handle : undefined;
```

The brief asks whether this crashes on numeric handle: it doesn't — the `typeof` guard rejects non-string and yields `undefined`. Good. But:

- For `products/update`, Shopify's webhook payload uses `handle` at the top level — confirmed by the spec, and the `typeof === 'string'` guard is safe.
- For `inventory_levels/update`, there's no `handle` at all. Code correctly ignores it (line 102 only revalidates the `inventory` tag).
- For `collections/update`, the payload uses `handle` — correct.

Concern: `payload.handle` could be a non-empty whitespace string (`'   '`), which would generate a useless `revalidateTag('product-   ')`. Tighten:

```ts
const handle = typeof payload.handle === 'string' && payload.handle.trim().length > 0
  ? payload.handle.trim()
  : undefined;
```

Also: cap `handle.length` (e.g. 256) defensively before string-interpolating into a revalidate tag, in case Shopify ever delivers a pathological payload. Low risk; cheap mitigation.

---

## Info

### IN-01: Both auth stacks are live simultaneously — NextAuth `[...nextauth]/route.ts` co-exists with the new `/api/auth/{login,callback,logout}`

**Files:** `aneira2/app/api/auth/[...nextauth]/route.ts`, the new Phase-6 routes

Phase 9 defers NextAuth teardown, so this is expected. Worth flagging:

- The catch-all `[...nextauth]` route matches `/api/auth/anything-not-{login,callback,logout}`. Concretely: `/api/auth/signin`, `/api/auth/signout`, `/api/auth/session`, `/api/auth/csrf`, etc. These are NextAuth surface and still functional.
- The new routes `/api/auth/login`, `/api/auth/callback`, `/api/auth/logout` are explicit and shadow the catch-all (Next.js explicit routes take precedence over catch-all). Good.
- Middleware exempts `/api/auth/*` from auth checks (`middleware.ts:31`) — actually unreachable since the matcher only catches `/admin/*` and `/account/*`, but harmless.

No action needed in this phase. Track for Phase 9: deleting `[...nextauth]/route.ts`, `lib/auth.ts`, `lib/auth-guards.ts` simultaneously.

---

### IN-02: Middleware skip for `/_next`, `/api/auth`, and `path.includes('.')` is dead code under current matcher

**File:** `aneira2/middleware.ts:29-35`, `:62-64`

```ts
matcher: ['/admin/:path*', '/account/:path*'],
```

The matcher means the middleware only runs for `/admin/*` and `/account/*`. So `pathname.startsWith('/_next') || pathname.startsWith('/api/auth') || pathname.includes('.')` (line 29-33) can never be true — those paths aren't matched in the first place. Defensive but unreachable.

Either widen the matcher (matches every request, then the early-out matters — but pays middleware cost for every request) or delete the dead branches. Cleanup is cheap; either is fine.

---

### IN-03: `getCustomerAccessTokenInRouteHandler`, `getCustomerAccessTokenReadOnly`, `refreshAccessTokenIfNeeded`, `__resetRefreshFlights` have zero production callers — single-flight refresh path is built + unit-tested but un-exercised end-to-end

Already mentioned under BL-01. Listed separately so the test-coverage plan reflects it: the Phase-2 BL-03 single-flight fix is unit-tested but no integration test (and no production code path) actually hits `refreshAccessTokenIfNeeded` through the request cycle. Suggest: add an integration test that mounts a tiny `/api/account/me` route, calls it twice in parallel, asserts a single token POST.

---

### IN-04: Discovery `shopOrigin()` reads `env.SHOPIFY_STORE_DOMAIN` but does not assert a trailing-slash invariant or scheme

**File:** `aneira2/lib/shopify/customer-discovery.ts:34-36`

```ts
function shopOrigin(): string {
  return `https://${env.SHOPIFY_STORE_DOMAIN}`;
}
```

If `.env.local` has `SHOPIFY_STORE_DOMAIN=https://aneira.myshopify.com` (operator error including the scheme), the result is `https://https://aneira.myshopify.com` and discovery fails opaquely. The env schema declares `z.string().min(1, 'e.g. aneira.myshopify.com')` — no domain shape validation.

**Fix:** tighten `env.ts`:

```ts
SHOPIFY_STORE_DOMAIN: z
  .string()
  .regex(/^[a-z0-9-]+\.myshopify\.com$/, 'must be the bare myshopify.com domain, no scheme'),
```

---

### IN-05: Callback's session-destruction is not exhaustive — two early-return branches leak stale PKCE material in the sealed cookie

**File:** `aneira2/app/api/auth/callback/route.ts:30-38`

Verdict on the brief's question "Session destruction on every failure branch in callback — exhaustive?" — **No, two branches return without destroying or clearing oauth:**

```ts
// line 30-32 — pre-exchange guard
if (!code || !state) {
  return loginErrorRedirect(req, 'missing_params');
}

// line 36-38 — pre-exchange guard
if (!oauth) {
  return loginErrorRedirect(req, 'no_oauth_state');
}
```

Both of these can fire when the cookie has a populated `oauth.{state, codeVerifier, nonce, returnTo}` from a previous incomplete login. The session is not destroyed, so the stale PKCE material survives until the next `session.save()` (which overwrites it) or a successful login (which clears it). Low severity:

1. The cookie is iron-sealed; an attacker cannot read `codeVerifier`.
2. `codeVerifier` is single-use against Shopify's authorization-code grant.
3. The first branch fires only on malformed callback URLs (provider-side bug, not attacker-controlled).

Still: the principle of least state argues for clearing.

**Verdict for the other branches:** `session.destroy()` correctly fires on state-mismatch (line 41), token-exchange-failed (line 66), malformed-token-response (line 75), id-token-invalid (line 87), and the catch-all (line 103). Five of seven branches are exhaustive.

**Fix:** clear `session.oauth` in the two pre-exchange guards too (or destroy the session — both work; destroy is heavier than needed since there's no authenticated state to wipe).

```ts
if (!code || !state) {
  if (session.oauth) { session.oauth = undefined; await session.save(); }
  return loginErrorRedirect(req, 'missing_params');
}
```

---

### IN-06: GID regex is injection-safe but semantically loose — accepts `gid://shopify/<AnyType>/...`

**File:** `aneira2/actions/shopify-wishlist.ts:29`, `aneira2/tests/unit/wishlist.test.ts:11`

```ts
const GID_RE = /^gid:\/\/shopify\/[A-Za-z]+\/[A-Za-z0-9_-]+$/;
```

The character classes prevent all the injection vectors (no `/`, no `..`, no whitespace, no special chars). Good. But the `[A-Za-z]+` for the type segment accepts `Product`, `Collection`, `Customer`, `Order`, `Cart`, etc. The wishlist only ever wants `ProductVariant`. Today the only consequence is that an authenticated customer could attempt to add `gid://shopify/Product/123` to their wishlist, which would succeed in Supabase but fail at hydration time (no `Product` looks like a `ProductVariant` to Shopify's `nodes` query).

**Fix (tighten the type segment):**

```ts
const GID_RE = /^gid:\/\/shopify\/ProductVariant\/[A-Za-z0-9_-]+$/;
```

Update wishlist tests accordingly. Same regex appears in both `actions/shopify-wishlist.ts:29` and `tests/unit/wishlist.test.ts:11` — extract to a single source.

---

### IN-07: Hydration round-trip in `toggleWishlistAction` does its own existence check then calls `addToWishlist`'s upsert — redundant but correct (out of perf scope per task brief)

**File:** `aneira2/actions/shopify-wishlist.ts:75-99`

The toggle action calls `listWishlistVariantIds` to compute `already`, then either `removeFromWishlist` or `addToWishlist`. `addToWishlist` is itself an upsert that already returns a "newly inserted?" boolean. So the toggle does one redundant `SELECT`. The user-visible result is still correct; toggle races between tabs resolve to the natural INSERT-ON-CONFLICT-DO-NOTHING semantics.

Performance (extra DB round-trip) is out of scope per the review brief. Listed as INFO so a future cleanup pass can trust the `addToWishlist` boolean instead:

```ts
const inserted = await addToWishlist(customerId, parsedInput.variantId);
if (inserted) {
  return { added: true, variantIds: [parsedInput.variantId, ...await listWishlistVariantIds(customerId)] };
}
await removeFromWishlist(customerId, parsedInput.variantId);
const ids = await listWishlistVariantIds(customerId);
return { added: false, variantIds: ids };
```

(One round-trip in the common case, two in the toggle-off case.)

---

## Build + Test Status (verified at review time)

- **`tsc --noEmit`** — pass (lib/auth.ts cast workaround compiles via NextAuth's JWT index signature; see WR-09).
- **`vitest run`** — 11 files / **97 tests pass**. No flakes. Includes:
  - 10 Phase-6 OAuth helper tests (`oauth.test.ts`)
  - 12 Phase-8 webhook dispatch tests (`webhook-process.test.ts`)
  - 10 Phase-7 wishlist schema tests (`wishlist.test.ts`)
- **Runtime declarations** — `runtime = 'nodejs'` set on all three auth routes (correct: `jose` JWKS fetch + iron-session both need Node), `runtime = 'nodejs'` on webhooks route (correct: `node:crypto` HMAC + Upstash REST client + `revalidatePath`), middleware Edge-only (correct: no Node API used).
- **`dynamic = 'force-dynamic'`** on auth + webhook routes — correct; these are not cacheable.

Nothing identified that should break `next build` once env values are real.

---

## Test Coverage Gaps Surfaced (from brief item 7)

Ranked by value:

1. **id_token verification** — see WR-07. Highest value; concrete test plan above.
2. **Webhook route handler (Upstash wiring)** — currently `webhook-process.test.ts` only tests the pure dispatcher. Missing: a test that injects a fake Upstash client into `route.ts:markProcessed` and verifies (a) SETNX-OK ⇒ dispatch fires; (b) SETNX-null ⇒ dispatch skipped; (c) Redis throw ⇒ dispatch fires anyway (fail-open). Mock via `vi.mock('@/lib/upstash')`.
3. **Callback route full flow** — mock `getOpenIdConfig`, mock `fetch` for the token endpoint, mock `verifyIdToken`, drive the route through happy + every error branch. Asserts every `session.destroy()` branch and the `oauth = undefined` cleanup; also covers IN-05 (would catch the two pre-exchange branches that don't clear oauth).
4. **Wishlist actions** — currently only Zod regex tested. Missing: mock `getSession` to return a session with `customerId`, mock `getSupabase`, assert each action's `revalidatePath` call, assert UnauthorizedError when `customerId` absent. ~40 lines.
5. **Middleware** — Next testing utilities exist (`new NextRequest(url)`). Worth: a test that an unset session cookie on `/account/foo` returns a 307 to `/api/auth/login?returnTo=%2Faccount%2Ffoo`; a test that any value of `aneira_session` (including obvious garbage) bypasses the gate (this test passing today is the BL-01 finding — keeping the test makes the gap visible).
6. **Login + logout routes** — lower priority; relatively thin logic, mostly URL building (already covered by `buildAuthorizeUrl`/`buildLogoutUrl` tests).

---

## Notes for the Plan Author (informational)

- The `/admin/*` rewrite to `/404` at `middleware.ts:47` is consistent with the stated Phase 9 intent (Shopify Admin replaces all in-app admin). One subtlety: the carve-out `pathname !== ADMIN_LOGIN` (i.e. `/admin/auth/login`) at line 37 still lets `/admin/auth/login` through to the page tree. There is no page at `/app/admin/auth/login/` in this branch (verified). So a current admin user who tries to hit `/admin/auth/login` gets a Next 404 from the app router rather than the rewritten 404 — same surface, fine. Consider removing the carve-out outright in Phase 9 cleanup.
- The webhook route's in-memory dedupe set (`inMemorySeen`, cap 10_000) is correctly bounded and the comment is honest about dev-only intent. Multi-instance dev (`next dev` with hot-reload) will lose this set on each reload — confirm with the brief that this is acceptable for dev-only.
- The Phase-2 review's BL-03 (single-flight refresh) is verifiably landed and tested. Confirmed via `tests/unit/auth/session.test.ts:92` `BL-03 regression` describe block.
- The Phase-2 review's WR-01 (discovery TTL) is landed (`customer-discovery.ts:29-32`, TTL = 1 hour, expiry-tracked variable). Confirmed.
- `lib/auth/oauth.ts:DEFAULT_SCOPE = 'openid email customer-account-api:full'` — verify against Shopify's published scopes for the API version you've configured. `customer-account-api:full` is the broad scope; if you only ever need profile + orders read, narrowing reduces blast radius on token theft.

---

_Reviewed: 2026-06-01_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_
