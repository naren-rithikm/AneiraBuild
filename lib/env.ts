import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

/**
 * Fall back to a harmless stub when a var is unset, so the whole app BOOTS and
 * BUILDS WITH NO KEYS configured — locally (no `.env`) AND in a deployed
 * environment (e.g. Vercel with no env vars). Without real Shopify keys the
 * catalog simply returns no products (see `lib/catalog-adapter.ts`) — there is
 * no mock/seed fallback — so a keyless deploy renders an empty but functional
 * site rather than crashing at boot/build.
 *
 * These defaults only apply when the var is MISSING — once you set a real
 * value (in `.env` or the host's env settings) it overrides the stub. So this
 * is "works without keys, uses real keys when present", in every environment.
 */
function withStub<T extends z.ZodTypeAny>(
  schema: T,
  stub: NonNullable<z.input<T>>
): z.ZodDefault<T> {
  return schema.default(stub);
}

export const env = createEnv({
  server: {
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    // Shopify Storefront API (public access token, server-only for IP forwarding)
    SHOPIFY_STORE_DOMAIN: withStub(
      z.string().regex(
        /^[a-z0-9-]+\.myshopify\.com$/,
        'must be the bare myshopify.com domain (no scheme or path), e.g. aneira.myshopify.com'
      ),
      'stub.myshopify.com'
    ),
    SHOPIFY_STOREFRONT_API_TOKEN: withStub(z.string().min(1), 'stub_storefront_token'),
    SHOPIFY_STOREFRONT_API_VERSION: z.string().default('2026-04'),

    // Shopify Customer Account API (OAuth2 + PKCE)
    SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID: withStub(z.string().min(1), 'stub-client-id'),
    SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI: withStub(
      z.string().url(),
      'http://localhost:3000/account/callback'
    ),
    SHOPIFY_CUSTOMER_ACCOUNT_API_URL: withStub(
      z
        .string()
        .url()
        .regex(
          /\/account\/customer\/api\/\d{4}-\d{2}\/graphql$/,
          'must end in /account/customer/api/<YYYY-MM>/graphql'
        ),
      'https://stub.account.myshopify.com/account/customer/api/2026-04/graphql'
    ),

    // Shopify webhooks
    SHOPIFY_WEBHOOK_SECRET: withStub(z.string().min(1), 'stub_webhook_secret'),

    // Iron-session cookie sealing
    IRON_SESSION_PASSWORD: withStub(
      z.string().min(32, 'IRON_SESSION_PASSWORD must be at least 32 characters'),
      'dev-insecure-iron-session-password-change-me'
    ),

    // Supabase (wishlist + enquiries store)
    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

    // Upstash Redis (rate limit + webhook idempotency). Optional in dev — falls back to in-memory.
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),

    // Resend (enquiry form emails + Tax Invoice emails for paid orders)
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().email().optional(),
    // Optional display name for the From header. When set, recipients
    // see e.g. "Aneira <rahul@aneira.co>" instead of the bare mailbox
    // — branded sender for a luxury invoice while still routing to
    // the same physical inbox. Composition happens in
    // `lib/email/from.ts`.
    EMAIL_FROM_NAME: z.string().min(1).max(80).optional(),
    EMAIL_NOTIFY_TO: z.string().email().optional(),

    // ── GST Tax Invoice (CGST Rule 46) ──
    // Seller block printed on every invoice. All required by Rule 46(a-c).
    // GSTIN is a 15-character alphanumeric (2-state-code + 10-PAN + entity
    // + Z + checksum). State code must match GSTIN's first two chars.
    INVOICE_SELLER_GSTIN: z
      .string()
      .regex(
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
        'GSTIN must be 15 chars in CGST Rule 46(a) format'
      )
      .optional(),
    INVOICE_SELLER_LEGAL_NAME: z.string().min(1).optional(),
    INVOICE_SELLER_ADDRESS_LINE1: z.string().min(1).optional(),
    INVOICE_SELLER_ADDRESS_LINE2: z.string().min(1).optional(),
    INVOICE_SELLER_CITY: z.string().min(1).optional(),
    INVOICE_SELLER_STATE: z.string().min(1).optional(),
    INVOICE_SELLER_STATE_CODE: z
      .string()
      .regex(/^[0-9]{2}$/, 'State code is 2 digits (TN = 33)')
      .optional(),
    INVOICE_SELLER_PIN: z.string().regex(/^[0-9]{6}$/).optional(),
    // Numbering: `<PREFIX>/<FY>/<seq>`. FY is auto-derived (2026-27 etc).
    // Operator can override the prefix or override the entire pattern via
    // INVOICE_NUMBER_PREFIX. Default keeps it short + brandable.
    INVOICE_NUMBER_PREFIX: z.string().min(1).default('ANE'),
    // Default HSN code for line items. 7113 = articles of jewellery
    // (gold/silver/platinum) under the GST Customs Tariff.
    INVOICE_HSN_CODE: z.string().regex(/^[0-9]{4,8}$/).default('7113'),
    // Supabase Storage private bucket where rendered invoice PDFs live.
    // Created via Supabase Dashboard before first run; signed URLs are
    // generated per /account/orders/[id] view, 10-minute expiry.
    INVOICE_STORAGE_BUCKET: z.string().min(1).default('invoices'),

    // Shiprocket — serviceability + COD eligibility. Optional in dev.
    SHIPROCKET_EMAIL: z.string().email().optional(),
    SHIPROCKET_PASSWORD: z.string().min(1).optional(),
    SHIPROCKET_TOKEN_TTL_MS: z.coerce.number().int().positive().default(86_400_000), // 24h
    // Pickup location name — must match exactly a pickup address
    // registered in Shiprocket Dashboard → Settings → Pickup Addresses.
    // The order creation API rejects unknown names with 422.
    SHIPROCKET_PICKUP_LOCATION: z.string().min(1).default('Primary'),
    // Optional Channel ID (Shiprocket "Channels" panel). Empty string =
    // Shiprocket defaults to "Custom" channel which is fine for our flow.
    SHIPROCKET_CHANNEL_ID: z.string().optional(),
    // Default jewellery dimensions + weight when per-product metafields
    // are not set. Most rings/earrings/pendants fit 6×6×4 cm + 50g; the
    // operator can override per-piece via product metafields later.
    SHIPROCKET_DEFAULT_LENGTH_CM: z.coerce.number().positive().default(6),
    SHIPROCKET_DEFAULT_BREADTH_CM: z.coerce.number().positive().default(6),
    SHIPROCKET_DEFAULT_HEIGHT_CM: z.coerce.number().positive().default(4),
    SHIPROCKET_DEFAULT_WEIGHT_KG: z.coerce.number().positive().default(0.05),
    // Shared secret presented by Shiprocket on inbound status webhooks
    // via the `x-api-key` header. Configured in Shiprocket Dashboard →
    // Webhooks. Required for prod; in dev the inbound endpoint
    // accepts requests without a header so operators can curl-test.
    SHIPROCKET_WEBHOOK_TOKEN: z.string().min(8).optional(),

    // Cashfree Payment Gateway. Optional — when unset, /checkout runs in
    // "stub" mode (renders the order summary + form, but the Pay button
    // returns a friendly "payment not configured" notice instead of opening
    // Cashfree). Set all three to go live.
    //   - CASHFREE_APP_ID / CASHFREE_SECRET_KEY: from Cashfree dashboard →
    //     Developers → API Keys (use the matching Sandbox/Production pair).
    //   - CASHFREE_MODE: 'sandbox' for test, 'production' when live.
    CASHFREE_APP_ID: z.string().min(1).optional(),
    CASHFREE_SECRET_KEY: z.string().min(1).optional(),
    // Default kept at 'sandbox' so dev / build / preview deploys boot
    // cleanly without the operator setting it. The runtime guard in
    // lib/cashfree/client.ts refuses to *call* the API on Vercel
    // production unless CASHFREE_MODE is explicitly set, so a missing
    // var can't silently route real money to a sandbox account.
    CASHFREE_MODE: z.enum(['sandbox', 'production']).default('sandbox'),

    // Instagram Graph API long-lived token for the homepage "Follow Along"
    // feed. Optional — without it the section shows the static grid.
    INSTAGRAM_ACCESS_TOKEN: z.string().min(1).optional(),

    // Custom admin CMS auth.
    //   - ADMIN_PASSWORD_HASH: bcrypt hash of the admin password. Generate
    //     via `npm run admin:hash <yourPassword>`.
    //   - ADMIN_SESSION_SECRET: HS256 key for the admin JWT cookie. ≥32 chars.
    //   - ADMIN_USERNAME: cosmetic display name in the panel; auth ignores it.
    //
    // BOTH _HASH and _SESSION_SECRET are optional in dev / test so the panel
    // is usable on a fresh checkout, but `lib/cms/auth.ts` REFUSES to verify
    // any login when NODE_ENV === 'production' and either is unset. Boot is
    // still allowed (so deploy probes don't hang), but every login attempt
    // returns "Admin not configured" until the operator sets them.
    ADMIN_PASSWORD_HASH: z.string().min(60).optional(),
    ADMIN_SESSION_SECRET: z.string().min(32).optional(),
    ADMIN_USERNAME: z.string().min(1).default('admin'),

    /**
     * Comma-separated owner usernames. Owner role can view audit log,
     * restore history versions, and perform destructive operations.
     * Anyone with a valid admin cookie but not in this list is "editor".
     * Empty in dev → every admin is owner via `isDevAdminBypass()`.
     */
    ADMIN_OWNERS: z.string().default(''),

  },
  client: {
    NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN: withStub(z.string().min(1), 'stub.myshopify.com'),
    NEXT_PUBLIC_POSTHOG_KEY: z.string().min(1).optional(),
    NEXT_PUBLIC_POSTHOG_HOST: z.string().url().optional(),
    // Public canonical site URL, no trailing slash. Drives sitemap +
    // robots.txt URLs. MUST be set on the prod domain at cutover, else
    // Google sees only vercel.app URLs and de-indexes the real site.
    NEXT_PUBLIC_SITE_URL: z.string().url().default('https://aneira.co'),
    // Optional public NAP (Name/Address/Phone) — emitted in Organization
    // and JewelryStore JSON-LD ONLY when set. Stub values in structured
    // data are worse than omitting it (Google cross-references against
    // Google Business Profile; a wrong number marks you as inconsistent).
    NEXT_PUBLIC_CONTACT_PHONE: z.string().min(6).optional(),
    NEXT_PUBLIC_CONTACT_EMAIL: z.string().email().optional(),
    // WhatsApp number in E.164 without the '+' (`919876543210`). The
    // floating WhatsApp button reads this; when unset, the button is
    // not rendered — better than a dead "+91 90000 00000" CTA in prod.
    NEXT_PUBLIC_WHATSAPP_E164: z
      .string()
      .regex(/^[0-9]{8,15}$/, 'WhatsApp number must be digits only, no + sign, 8-15 chars')
      .optional(),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    SHOPIFY_STORE_DOMAIN: process.env.SHOPIFY_STORE_DOMAIN,
    SHOPIFY_STOREFRONT_API_TOKEN: process.env.SHOPIFY_STOREFRONT_API_TOKEN,
    SHOPIFY_STOREFRONT_API_VERSION: process.env.SHOPIFY_STOREFRONT_API_VERSION,
    SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID: process.env.SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID,
    SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI: process.env.SHOPIFY_CUSTOMER_ACCOUNT_REDIRECT_URI,
    SHOPIFY_CUSTOMER_ACCOUNT_API_URL: process.env.SHOPIFY_CUSTOMER_ACCOUNT_API_URL,
    SHOPIFY_WEBHOOK_SECRET: process.env.SHOPIFY_WEBHOOK_SECRET,
    IRON_SESSION_PASSWORD: process.env.IRON_SESSION_PASSWORD,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
    EMAIL_NOTIFY_TO: process.env.EMAIL_NOTIFY_TO,
    INVOICE_SELLER_GSTIN: process.env.INVOICE_SELLER_GSTIN,
    INVOICE_SELLER_LEGAL_NAME: process.env.INVOICE_SELLER_LEGAL_NAME,
    INVOICE_SELLER_ADDRESS_LINE1: process.env.INVOICE_SELLER_ADDRESS_LINE1,
    INVOICE_SELLER_ADDRESS_LINE2: process.env.INVOICE_SELLER_ADDRESS_LINE2,
    INVOICE_SELLER_CITY: process.env.INVOICE_SELLER_CITY,
    INVOICE_SELLER_STATE: process.env.INVOICE_SELLER_STATE,
    INVOICE_SELLER_STATE_CODE: process.env.INVOICE_SELLER_STATE_CODE,
    INVOICE_SELLER_PIN: process.env.INVOICE_SELLER_PIN,
    INVOICE_NUMBER_PREFIX: process.env.INVOICE_NUMBER_PREFIX,
    INVOICE_HSN_CODE: process.env.INVOICE_HSN_CODE,
    INVOICE_STORAGE_BUCKET: process.env.INVOICE_STORAGE_BUCKET,
    SHIPROCKET_EMAIL: process.env.SHIPROCKET_EMAIL,
    SHIPROCKET_PASSWORD: process.env.SHIPROCKET_PASSWORD,
    SHIPROCKET_TOKEN_TTL_MS: process.env.SHIPROCKET_TOKEN_TTL_MS,
    SHIPROCKET_PICKUP_LOCATION: process.env.SHIPROCKET_PICKUP_LOCATION,
    SHIPROCKET_CHANNEL_ID: process.env.SHIPROCKET_CHANNEL_ID,
    SHIPROCKET_DEFAULT_LENGTH_CM: process.env.SHIPROCKET_DEFAULT_LENGTH_CM,
    SHIPROCKET_DEFAULT_BREADTH_CM: process.env.SHIPROCKET_DEFAULT_BREADTH_CM,
    SHIPROCKET_DEFAULT_HEIGHT_CM: process.env.SHIPROCKET_DEFAULT_HEIGHT_CM,
    SHIPROCKET_DEFAULT_WEIGHT_KG: process.env.SHIPROCKET_DEFAULT_WEIGHT_KG,
    SHIPROCKET_WEBHOOK_TOKEN: process.env.SHIPROCKET_WEBHOOK_TOKEN,
    CASHFREE_APP_ID: process.env.CASHFREE_APP_ID,
    CASHFREE_SECRET_KEY: process.env.CASHFREE_SECRET_KEY,
    CASHFREE_MODE: process.env.CASHFREE_MODE,
    INSTAGRAM_ACCESS_TOKEN: process.env.INSTAGRAM_ACCESS_TOKEN,
    ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
    ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET,
    ADMIN_USERNAME: process.env.ADMIN_USERNAME,
    ADMIN_OWNERS: process.env.ADMIN_OWNERS,
    NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN: process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_CONTACT_PHONE: process.env.NEXT_PUBLIC_CONTACT_PHONE,
    NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
    NEXT_PUBLIC_WHATSAPP_E164: process.env.NEXT_PUBLIC_WHATSAPP_E164,
  },
  skipValidation:
    !!process.env.SKIP_ENV_VALIDATION || process.env.NODE_ENV === 'test',
  emptyStringAsUndefined: true,
});
