import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Auto-convert uploads to WebP/AVIF and serve at the right size per device
    formats: ['image/avif', 'image/webp'],

    // Quality 80 default, plus 75/90/95 for hero & catering illustrations
    qualities: [75, 80, 90, 95],

    // Breakpoints to generate responsive srcsets for
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],

    // Allow images from these external domains (add more as needed)
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '**.hofherrmeatco.com' },
    ],

    // Cache optimized images for 24h on the CDN
    minimumCacheTTL: 86400,

    // Disable the built-in loader for external images if using Cloudinary
    // loader: 'cloudinary', // uncomment if moving to Cloudinary later
  },

  // Keep server functions small (Netlify rejects huge uploads). Routes that read files with
  // path.join(process.cwd(), …) make Next trace whole folders — public/ alone is ~370MB.
  // public/ is served from the CDN anyway, so exclude it and add back only what the social
  // image renderer reads from disk.
  outputFileTracingExcludes: {
    '*': ['public/**/*', 'design-originals/**/*', '.git/**/*', '**/*.mp4', '**/*.mov', '**/*.glb', '**/*.gltf'],
  },
  outputFileTracingIncludes: {
    '/api/social/**': ['public/assets/*.{jpg,png,svg}', 'src/lib/social/fonts/**/*', 'node_modules/dictionary-en/index.{aff,dic}'],
    '/admin/social/**': ['public/assets/*.{jpg,png,svg}', 'src/lib/social/fonts/**/*', 'node_modules/dictionary-en/index.{aff,dic}'],
  },

  // Tree-shake heavy icon/animation barrel imports to minimize unused JS
  experimental: {
    optimizePackageImports: ['lucide-react', '@react-three/drei', 'gsap'],
  },

  // Compress all static assets
  compress: true,

  // Emit browser source maps in production for Lighthouse Best Practices & DevTools debugging (never fetched by end users)
  productionBrowserSourceMaps: true,

  // Enable React strict mode
  reactStrictMode: true,

  // Hide the Next.js dev indicator
  devIndicators: false,

  // Redirect legacy selections.html URLs to /selections
  async redirects() {
    return [
      {
        source: '/selections.html',
        destination: '/selections',
        permanent: true,
      },
      {
        source: '/hm/selections.html',
        destination: '/selections',
        permanent: true,
      },
      {
        source: '/cut-guide',
        destination: '/selections#cut-guide',
        permanent: true,
      },
      {
        source: '/bbq',
        destination: '/catering',
        permanent: true,
      },
      {
        source: '/press',
        destination: '/our-story#press',
        permanent: true,
      },
    ];
  },

  // Security & bfcache headers
  async headers() {
    const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true';
    const cspValue = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://m.stripe.network https://checkout.stripe.com https://maps.googleapis.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://cdn.sanity.io https://images.unsplash.com https://res.cloudinary.com https://*.stripe.com https://*.hofherrmeatco.com https://lh3.googleusercontent.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://api.stripe.com https://r.stripe.com https://m.stripe.network https://q.stripe.com https://*.sanity.io https://*.apicdn.sanity.io https://*.sanity-cdn.com wss://*.sanity.io",
      "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://m.stripe.network https://www.google.com",
      "media-src 'self' data: blob: https://cdn.sanity.io",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.stripe.com",
      "frame-ancestors 'self'",
    ].join('; ');

    return [
      {
        source: '/(.*)',
        headers: [
          ...(!allowIndexing ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] : []),
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: cspValue },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
      // Never cache the service worker script so browser always checks for updates
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      // Long-lived immutable cache for static media (images, videos, 3D models, fonts)
      {
        source: '/(assets|images|video-clips|team|OG|3D)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // Allow browser back/forward cache (bfcache) on public marketing pages while still preventing shared CDN caching
      {
        source: '/((?!api|admin|dashboard|checkout|login|register|reset-password|verify-email|studio|_next).*)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-cache, max-age=0, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
