import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; " +
      "form-action 'self' https://baseconsole.dev https://app.baseconsole.dev https://platform.baseconsole.dev " +
      "https://github.com https://accounts.google.com",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  //
  // cacheComponents (and partialPrefetching, which depends on it) are
  // OFF here, deliberately - this project deploys to Cloudflare
  // Workers via @opennextjs/cloudflare, and Cache Components is not
  // supported there yet (tracked at
  // https://github.com/opennextjs/opennextjs-cloudflare/pull/1318).
  // With it on, `opennextjs-cloudflare build` succeeded and the
  // bundled Worker started, but every request to a dynamic route
  // (e.g. "/") either 500'd or hung until the Workers runtime killed
  // it with "Uncaught Error: ... your Worker's code had hung" and
  // "This promise was created by a request that has since ended, so
  // it can never settle." Root cause: Cache Components works by
  // constructing promises that deliberately never resolve, as a
  // sentinel for "this needs a real dynamic request" during
  // prerendering - harmless in a long-lived Node process, fatal in
  // Workers' per-request isolate model, which force-cancels any
  // promise still pending once its request ends.
  //
  // Practical effect of turning this off: routes go back to Next's
  // pre-16 default (dynamic unless explicitly cached), which is what
  // src/app/dashboard/page.tsx and src/app/login/page.tsx want anyway.
  // Their earlier `export const instant = false` lines are gone -
  // that route-segment config only exists when cacheComponents is on,
  // and fails the build ("requires nextConfig.cacheComponents to be
  // enabled") otherwise. Revisit all of this (re-adding `instant`
  // where it's wanted) once the tracking issue above closes and
  // Cache Components can go back on.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
