// Augments next-auth's built-in Session/JWT types with the two custom
// fields auth.ts adds (plan, stripeCustomerId), so the rest of the app
// gets type-checking instead of `any`.
import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      plan: string;
      stripeCustomerId?: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    plan?: string;
    stripeCustomerId?: string;
  }
}
