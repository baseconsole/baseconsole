// Named middleware.ts, NOT proxy.ts, despite Next.js 16 renaming this
// convention to proxy.ts: @opennextjs/cloudflare (the adapter this
// project deploys through) does not yet recognize proxy.ts as the
// middleware entry point (tracked as opennextjs/opennextjs-cloudflare
// issue #1277). With proxy.ts, `opennextjs-cloudflare build` ran next
// build successfully but then failed in its own bundling step with
// "File server/middleware.js does not exist" - Next compiles proxy.ts
// into the same internal server/middleware.js output, but OpenNext's
// file-tracing step doesn't find or copy it because it's still looking
// for the old middleware.ts source convention. Separately, proxy.ts is
// locked to the Node.js runtime, which Cloudflare's workerd runtime
// doesn't support for middleware anyway - Workers needs Edge-style
// middleware, which this older convention provides.
//
// Two jobs:
//   1. Gate /dashboard (and anything else under it) behind sign-in.
//      Pages and actions check the user again themselves (see
//      src/lib/session.ts).
//   2. Keep signing in to one address (CONSOLE_ORIGIN). OAuth apps accept
//      only the callback addresses registered with them, and the session
//      cookie belongs to one host, so app. and platform. send their pages
//      there. The hosted API (/api/v1) is not matched here and stays on
//      every host. Set CONSOLE_ORIGIN to https://platform.baseconsole.dev
//      once that host's callback is registered with GitHub.
import { auth } from "@/lib/auth";
import { consoleOrigin } from "@/lib/sign-in-options";

export default auth((req) => {
  const host = req.nextUrl.hostname;
  const home = new URL(consoleOrigin());
  const { pathname, search } = req.nextUrl;
  const subdomain = /^(app|platform)\./.test(host);
  // When the console has its own host, the main domain's "/" stays the
  // product page but signing in moves there.
  const moved = home.hostname.startsWith("platform.") && host === home.hostname.slice("platform.".length) && pathname !== "/";
  if (host !== home.hostname && (subdomain || moved)) {
    const path = pathname === "/" ? "/dashboard" : pathname;
    return Response.redirect(new URL(path + search, home), 307);
  }
  if (subdomain && pathname === "/") return Response.redirect(new URL("/dashboard", req.url), 307);

  if (!req.auth && req.nextUrl.pathname.startsWith("/dashboard")) {
    const signInUrl = new URL("/login", req.url);
    signInUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return Response.redirect(signInUrl);
  }
});

export const config = {
  matcher: ["/", "/login/:path*", "/dashboard/:path*"],
};
