/** @type {import('next').NextConfig} */

// Security headers ported from Pinnacle's posture, adapted for Next.js.
// CSP notes:
//  - 'unsafe-inline' script-src is required by Next's hydration runtime
//    (the framework injects inline bootstrap scripts). Everything else stays tight.
//  - challenges.cloudflare.com = optional Turnstile captcha widget.
//  - *.supabase.co in connect/img = auth/REST calls + signed photo URLs.
//  - frame-ancestors 'none' everywhere EXCEPT /book/* — the booking page is
//    meant to be embedded in an <iframe> on the business's own website.
const cspBase = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const securityHeaders = (frameAncestors) => [
  { key: "Content-Security-Policy", value: [...cspBase, `frame-ancestors ${frameAncestors}`].join("; ") },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig = {
  // No ESLint config is shipped; don't let a missing config fail CI builds.
  eslint: { ignoreDuringBuilds: true },

  async headers() {
    return [
      // Embeddable booking pages: any site may iframe them.
      { source: "/book/:path*", headers: securityHeaders("*") },
      // Everything else: never frameable (clickjacking protection).
      { source: "/((?!book/).*)", headers: securityHeaders("'none'") },
      // API responses must never be cached by intermediaries (Pinnacle rule).
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
