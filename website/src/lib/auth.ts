// Auth.js (NextAuth v5) configuration.
//
// Sessions are JWT cookies. The token carries the GitHub account id, which
// is what the database keys users by. Balances, plans and keys live in the
// database (src/lib/console.ts), never in the token.
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  session: { strategy: "jwt" },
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
      // Set once, at sign-in, from what GitHub said. Without a database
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
