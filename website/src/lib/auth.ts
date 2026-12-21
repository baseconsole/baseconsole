// Auth.js (NextAuth v5) configuration.
//
// Deliberately stateless for v1: sessions are JWT-encoded cookies, not
// backed by a database. That means there is nowhere server-side to look
// up "is this user on the Pro plan" except what we put in the token
// itself. The `stripeCustomerId` and `plan` fields below are set once,
// right after a successful Stripe Checkout, via the `jwt` callback -
// see src/app/api/stripe/webhook/route.ts for why that handler can't
// finish the job alone (Stripe webhooks don't carry a browser session).
//
// This is fine to ship, but it has a real limit: changing someone's
// plan (a cancelled subscription, a manual upgrade) only takes effect
// the next time they sign in, because nothing refreshes an existing
// JWT mid-session. If that's not acceptable, the fix is a real data
// store (Cloudflare D1 is the natural choice on this stack) backing a
// database session strategy instead of JWT - that's a deliberate next
// decision, not done here, because it changes the auth provider setup
// and is worth deciding with real usage in front of you rather than
// guessing now.
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, trigger, session }) {
      // The checkout success page calls `update()` with the new plan
      // right after Stripe redirects back - see
      // src/app/dashboard/page.tsx and the checkout route's
      // success_url. This is the only place plan state gets written.
      if (trigger === "update" && session?.plan) {
        token.plan = session.plan;
        token.stripeCustomerId = session.stripeCustomerId;
      }
      token.plan ??= "free";
      return token;
    },
    async session({ session, token }) {
      session.user.plan = (token.plan as string) ?? "free";
      session.user.stripeCustomerId = token.stripeCustomerId as
        | string
        | undefined;
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
});
