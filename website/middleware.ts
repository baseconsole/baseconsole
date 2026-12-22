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
// This gates /dashboard (and anything else under it) behind sign-in.
// Add more prefixes to `matcher` as gated areas grow; this does NOT
// check plan/subscription - that's a per-page or per-API-route check
// against session.user.plan (see src/lib/auth.ts), because "signed in"
// and "paid" are different gates and conflating them in middleware
// tends to produce confusing redirects.
import { auth } from "@/lib/auth";

export default auth((req) => {
  if (!req.auth) {
    const signInUrl = new URL("/login", req.url);
    signInUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return Response.redirect(signInUrl);
  }
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
