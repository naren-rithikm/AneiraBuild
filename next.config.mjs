/** @type {import('next').NextConfig} */

// Next.js dev (webpack HMR / React Refresh) evaluates modules via `eval`, which
// requires `'unsafe-eval'` in the CSP. Production never uses eval, so we ONLY
// relax it in development — otherwise the whole app fails to hydrate locally
// (filter button, cart, wishlist all dead) while staying strict in prod.
const IS_DEV = process.env.NODE_ENV !== 'production';
const SCRIPT_SRC = [
  "script-src 'self' 'unsafe-inline'",
  IS_DEV ? "'unsafe-eval'" : '',
  'https://sdk.cashfree.com',
]
  .filter(Boolean)
  .join(' ');

const ALLOWED_ORIGINS = (
  process.env.SERVER_ACTIONS_ALLOWED_ORIGINS ?? 'localhost:3000'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Site-wide security headers.
 *
 * CSP keeps the script + connect surfaces tight. The two relaxations:
 *   - `'unsafe-inline'` on script-src — Next.js inlines hydration markers
 *     (the `__next_f` chunks). A nonce-based CSP would require switching
 *     every `<script>` site-wide; revisit when we move to Next 15.
 *   - `'unsafe-inline'` on style-src — same reason for component styled
 *     attributes + Google Fonts inline declaration.
 *
 * If GA4 / PostHog get wired (Stage 3.6), add their script + connect hosts
 * to the relevant directives.
 */
const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload'
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()'
  },
  // Cross-origin isolation. COOP=same-origin prevents window.opener attacks
  // from cross-origin popups. CORP=same-site lets our static assets be loaded
  // by the site itself but blocks hot-linking from foreign origins.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "img-src 'self' https://cdn.shopify.com https://images.unsplash.com https://*.supabase.co https://*.cdninstagram.com https://*.fbcdn.net data: blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      // Cashfree JS SDK from sdk.cashfree.com; 'unsafe-eval' added in dev only.
      SCRIPT_SRC,
      "connect-src 'self' https://*.myshopify.com https://shopify.com https://*.upstash.io https://*.supabase.co https://*.i.posthog.com https://*.cashfree.com https://sandbox.cashfree.com",
      // Cashfree may render its checkout / 3-D Secure step in an iframe.
      "frame-src https://*.cashfree.com https://sandbox.cashfree.com",
      // Redirect-mode payment posts the form to Cashfree's hosted page.
      "form-action 'self' https://*.cashfree.com https://sandbox.cashfree.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'"
    ].join('; ')
  }
];

const nextConfig = {
  reactStrictMode: true,
  // Allow override so a production build can run alongside an active `next dev`
  // that holds `.next/trace`. Set NEXT_DIST_DIR=.next-build before `next build`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  experimental: {
    // Reject Server Action invocations whose Origin / Host headers are not
    // in this allow-list. Defense against CSRF-style cross-origin POSTs.
    serverActions: { allowedOrigins: ALLOWED_ORIGINS }
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'cdn.shopify.com' },
      // Supabase Storage public URLs — CMS image uploads.
      { protocol: 'https', hostname: '*.supabase.co' },
      // Instagram Graph API media. Tiles in InstagramSection
      // proxy through next/image so visitor IP / referer aren't
      // sent to Meta directly + we get AVIF/WebP transcoding.
      { protocol: 'https', hostname: '*.cdninstagram.com' },
      { protocol: 'https', hostname: '*.fbcdn.net' }
    ],
    // Prefer AVIF (~30% smaller than WebP at equal visual quality), fall
    // back to WebP for browsers that don't support it. JPEG/PNG remain
    // available implicitly for the long-tail.
    formats: ['image/avif', 'image/webp'],
    // 1-year cache lines up with Vercel's default + our /uploads policy.
    // Explicit so a config drift can't quietly shorten it.
    minimumCacheTTL: 31536000
  },
  async headers() {
    return [
      {
        // Apply site-wide.
        source: '/(.*)',
        headers: SECURITY_HEADERS
      },
      {
        // User-uploaded files: force download to defeat residual SVG/HTML
        // payloads that slip past the upload allowlist. `attachment`
        // makes the browser save rather than render — no script execution
        // even if a malicious file slips past the validator. Affects the
        // dev filesystem fallback path; prod uploads serve from Supabase
        // Storage and inherit those response headers separately.
        source: '/uploads/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Disposition', value: 'attachment' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
        ]
      }
    ];
  }
};

export default nextConfig;
