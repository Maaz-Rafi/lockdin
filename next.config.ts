// @ts-check

const isProd = process.env.NODE_ENV === 'production';
const localConnect = isProd ? '' : ' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*';
const devEval = isProd ? '' : " 'unsafe-eval'";
const reportOnlyCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devEval} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://*.supabase.co",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://checkout.razorpay.com https://api.razorpay.com https://lumberjack.razorpay.com${localConnect}`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://*.supabase.co",
  "frame-ancestors 'none'",
].join('; ');

// The cloned voice (Admin, AI Tutor) runs WebAssembly inside a worker. A worker follows the rules sent with its
// own script, so only the script files carry this permission and the pages stay as strict as before.
const scriptFileCsp = reportOnlyCsp.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A page that was open a moment ago comes back at once. What is on it is still asked for again by the page itself.
  experimental: { staleTimes: { dynamic: 30 } },
  images: {
    // Resized pictures are kept for a month instead of being made again.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },

  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-DNS-Prefetch-Control', value: 'off' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy', value: reportOnlyCsp },
      ],
    },
    {
      source: '/_next/static/:path*',
      headers: [{ key: 'Content-Security-Policy', value: scriptFileCsp }],
    },
    // Lockie, the avatars and the logo hardly ever change, so a browser keeps them for a week.
    ...['/lockie/:file(.*\\.webp)', '/avatars/:path*'].map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }],
    })),
    {
      source: '/admin/:path*',
      headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' }],
    },
    {
      source: '/community/:path*',
      headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
      ],
    },
  ],
};

export default nextConfig;
