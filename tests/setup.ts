/**
 * Sets default env vars for unit tests so `@/lib/env` can be imported without
 * throwing (its Zod schema is in `skipValidation` mode when NODE_ENV==='test',
 * but consumers still read concrete values).
 *
 * Individual test files can override per-test by mutating `process.env` BEFORE
 * `vi.resetModules()` + `await import(...)`.
 */

// process.env.NODE_ENV is typed readonly under @types/node — cast to mutate.
(process.env as { NODE_ENV?: string }).NODE_ENV ??= 'test';
process.env.SHOPIFY_STORE_DOMAIN ??= 'aneira.myshopify.com';
process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN ??= 'aneira.myshopify.com';
process.env.SHOPIFY_STOREFRONT_API_TOKEN ??= 'stub_token_for_tests';
process.env.SHOPIFY_STOREFRONT_API_VERSION ??= '2026-04';
process.env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID ??= 'stub_client_id';
process.env.SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI ??=
  'http://localhost:3000/api/auth/callback';
process.env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL ??=
  'https://shopify.com/00000000/account/customer/api/2026-04/graphql';
process.env.SHOPIFY_WEBHOOK_SECRET ??= 'stub_webhook_secret';
process.env.IRON_SESSION_PASSWORD ??=
  'dev_only_iron_session_password_at_least_32_chars_long_xxxxx';
