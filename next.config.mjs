/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Allow override so a production build can run alongside an active `next dev`
  // that holds `.next/trace`. Set NEXT_DIST_DIR=.next-build before `next build`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'cdn.shopify.com' }
    ]
  }
};

export default nextConfig;
