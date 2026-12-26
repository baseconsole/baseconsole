// The one field auth.ts adds to the session token.
import "next-auth/jwt";

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
  }
}
