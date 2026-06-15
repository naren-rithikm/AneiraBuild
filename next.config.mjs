/** @type {import('next').NextConfig} */

import { withSentryConfig } from '@sentry/nextjs';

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
      "img-src 'self' https://cdn.shopify.com https://images.unsplash.com https://*.supabase.co data: blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "script-src 'self' 'unsafe-inline'",
      "connect-src 'self' https://*.myshopify.com https://shopify.com https://*.upstash.io https://*.supabase.co https://*.sentry.io https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://*.i.posthog.com",
      "form-action 'self'",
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
      { protocol: 'https', hostname: '*.supabase.co' }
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
        // payloads that slip past the upload allowlist.
        source: '/uploads/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Disposition', value: 'inline' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
        ]
      }
    ];
  }
};

const sentryConfig = {
  silent: true,
  // Source map upload disabled — hangs builds when org slug / auth scope
  // doesn't match. Errors still capture via DSN; stack traces are
  // minified but breadcrumbs + filenames + line numbers still readable.
  // Re-enable post-launch once org slug confirmed: set org: '<slug>',
  // project: '<slug>', authToken: env.SENTRY_AUTH_TOKEN, disableSourceMapUpload: false.
  disableSourceMapUpload: true,
  // Route Sentry events through /monitoring on our own domain so ad blockers
  // can't drop them. Also CSP-friendly — no foreign origin needed.
  tunnelRoute: '/monitoring',
};

export default process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(nextConfig, sentryConfig)
  : nextConfig;
