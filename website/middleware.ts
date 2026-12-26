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
//   2. Send the pages people sign in to on app.baseconsole.dev over to
//      baseconsole.dev. The GitHub OAuth app has one callback address, on
//      the main domain, so signing in on "app." fails. The hosted API
//      (/api/v1) is not matched here and stays on either host.
import { auth } from "@/lib/auth";

export default auth((req) => {
  if (req.nextUrl.hostname.startsWith("app.")) {
    const path = req.nextUrl.pathname === "/" ? "/dashboard" : req.nextUrl.pathname;
    return Response.redirect(new URL(path + req.nextUrl.search, "https://baseconsole.dev"), 307);
  }

  if (!req.auth && req.nextUrl.pathname.startsWith("/dashboard")) {
    const signInUrl = new URL("/login", req.url);
    signInUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return Response.redirect(signInUrl);
  }
});

export const config = {
  matcher: ["/", "/login", "/dashboard/:path*"],
};
