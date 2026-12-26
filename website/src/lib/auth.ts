// Auth.js (NextAuth v5) configuration.
//
// Sessions are JWT cookies. The token carries "<provider>:<account id>", which
// is what the database keys users by, so each way of signing in is its own
// account: nothing is linked by email address. Balances, plans and keys live
// in the database (src/lib/console.ts), never in the token.
//
// Workers fills process.env before this module loads (nodejs_compat), so the
// list of providers can be decided here.
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import { signInOptions } from "./sign-in-options";

const options = signInOptions();

/** The second half of an emailed link: the token is the whole proof. */
const EmailLink = Credentials({
  id: "email",
  name: "Email link",
  credentials: { token: {} },
  async authorize({ token }) {
    if (typeof token !== "string" || !token) return null;
    // Loaded here so that the middleware, which only reads cookies, does not
    // carry the database code.
    const { consumeLoginLink } = await import("./login-links");
    const email = await consumeLoginLink(token);
    return email ? { id: email, email } : null;
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub, ...(options.google ? [Google] : []), ...(options.email ? [EmailLink] : [])],
  session: { strategy: "jwt" },
  // Server actions work out the protocol from a forwarded header and the
  // middleware from the request URL. Saying it once keeps the session cookie
  // under one name for both.
  useSecureCookies: process.env.CONSOLE_ORIGIN ? process.env.CONSOLE_ORIGIN.startsWith("https:") : undefined,
  // Required outside Vercel: Auth.js only trusts the incoming request's
  // Host header by default on Vercel, where it controls the edge and
  // that header can't be spoofed. Everywhere else - including Cloudflare
  // Workers, our deploy target - it refuses to infer the callback URL
  // from the request and throws, which next-auth's generic error page
  // shows as "Configuration" with no further detail. This was caught by
  // clicking "Continue with GitHub" in production and getting that exact
  // error on /api/auth/signin/github, before any redirect to GitHub even
  // happened - so it's not a bad client ID/secret, it's this.
  trustHost: true,
  callbacks: {
    async jwt({ token, account }) {
      // Set once, at sign-in, from what the provider said. Without a database
      // adapter, Auth.js would otherwise give a new random id each time.
      if (account) token.uid = `${account.provider}:${account.providerAccountId}`;
      // Sessions from before the console have no id: sign in again.
      return token.uid ? token : null;
    },
    async session({ session, token }) {
      session.user.id = token.uid as string;
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
});
