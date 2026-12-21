// Gates /dashboard (and anything else under it) behind sign-in. Add
// more prefixes to `matcher` as gated areas grow; this does NOT check
// plan/subscription - that's a per-page or per-API-route check against
// session.user.plan (see src/lib/auth.ts), because "signed in" and
// "paid" are different gates and conflating them in middleware tends
// to produce confusing redirects.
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
